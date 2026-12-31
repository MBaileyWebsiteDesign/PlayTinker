/**
 * Vibe Code Play website (www.vibecodeplay.co.uk).
 *
 * A deliberately small Express app:
 *  - wraps each page in /pages with a shared layout
 *  - serves static assets and the sandboxed games from /public
 *  - exposes two demo API endpoints that show the shape of the future AI gateway
 *
 *  - creator sign-in and the private admin portal (/admin)
 *
 * No AI keys are needed to run the concept. See docs/ARCHITECTURE.md.
 */
const express = require('express');
const fs = require('fs');
const crypto = require('node:crypto');
const path = require('path');
const { checkPrompt, creatorsCheck } = require('./lib/checks');
const { gameCheck } = require('./lib/game-check');
const { pip, status: pipStatus, estimate: pipEstimate } = require('./lib/pip');
const portal = require('./lib/portal');
const { currentUser } = require('./lib/accounts');
const { listTemplates } = require('./lib/studio-templates');
const { suggestUpgrades, applyUpgrade } = require('./lib/upgrades');

const app = express();
const PORT = process.env.PORT || 8080;
const PAGES_DIR = path.join(__dirname, 'pages');
// The public address, used for canonical links, sharing previews and the sitemap.
const SITE_HOST = 'www.vibecodeplay.co.uk';
const SITE_URL = `https://${SITE_HOST}`;
// Old addresses that should forward to SITE_HOST, e.g. "vibe-code-play.fly.dev".
// Only set REDIRECT_HOSTS once the domain is confirmed working, or those visitors get stranded.
const REDIRECT_HOSTS = new Set(['vibecodeplay.co.uk',
  ...String(process.env.REDIRECT_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)]);
REDIRECT_HOSTS.delete(SITE_HOST); // never redirect the site to itself
const layout = fs.readFileSync(path.join(__dirname, 'layout.html'), 'utf8');

const DESCRIPTION = 'A free place to turn your ideas into browser games. Describe it, code it step by step with AI as your helper, then play it. No adverts, any age.';

// Page registry: slug -> metadata. Order drives the main navigation.
const PAGES = {
  '':               { file: 'home',     title: 'Vibe it. Code it. Play it.', nav: null },
  'play':           { file: 'play',     title: 'Play',                    nav: 'Play',
                      description: 'Play free, original browser games with no adverts. Look inside each one to see how it works, then remix it.' },
  'create':         { file: 'create',   title: 'Create',                  nav: 'Create',
                      description: 'Learn how to turn an idea into a game, and test how clearly you explain it with the Prompt Builder.' },
  'studio':         { file: 'studio',   title: 'Creator Studio',          nav: 'Studio',
                      description: 'Make and test your own browser game with help from Pip, the robot guide. Free, with nothing to install.' },
  'academy':        { file: 'academy',  title: 'Academy',                 nav: 'Academy',
                      description: 'Seven levels of real software-making skills, from first ideas to releasing a finished game.' },
  'build-your-own': { file: 'build',    title: 'Build your own',          nav: 'Build your own',
                      description: 'The tools behind Vibe Code Play: ChatGPT, Claude, GitHub and Fly.io, and how to use them for your own projects.' },
  'parents':        { file: 'parents',  title: 'Parents & Educators',     nav: 'Parents & Educators',
                      description: 'How Vibe Code Play works for families and schools: free, no adverts, and private by default.' },
  'safety':         { file: 'safety',   title: 'Privacy & Safety',        nav: 'Privacy & Safety',
                      description: 'Our privacy and safety commitments, and how we use AI honestly.' },
  'about':          { file: 'about',    title: 'About',                   nav: 'About',
                      description: 'Why Vibe Code Play exists, where we are now and how to help.' },
  // Not in the menu, the sitemap or search engines
  'sign-in':        { file: 'sign-in',  title: 'Sign in',                 nav: null, hidden: true },
  'admin':          { file: 'admin',    title: 'Admin',                   nav: null, hidden: true },
};

// One public address: forward the bare domain (and any listed old addresses) to www.
// Every other host (staging, fly.dev) still works but asks search engines not to list it.
app.use((req, res, next) => {
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  if (REDIRECT_HOSTS.has(host) && req.path !== '/healthz') {
    const permanent = req.method === 'GET' || req.method === 'HEAD';
    return res.redirect(permanent ? 301 : 308, SITE_URL + req.originalUrl);
  }
  if (host !== SITE_HOST) res.set('X-Robots-Tag', 'noindex');
  next();
});

// Security headers. Games are additionally isolated in sandboxed iframes.
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "frame-src 'self'",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  });
  next();
});

// ---- Safe preview runner for creators' games ----
// Served with its own, much stricter policy: sandboxed opaque origin, no network at all,
// no forms, no storage. User code can only draw on its canvas and talk to the Studio.
const runnerHtml = fs.readFileSync(path.join(__dirname, 'sandbox', 'runner.html'), 'utf8');
app.get('/sandbox/run', (req, res) => {
  res.set({
    'Content-Security-Policy': [
      'sandbox allow-scripts',
      "default-src 'none'",
      "script-src 'unsafe-inline' blob:",
      "style-src 'unsafe-inline'",
      'img-src data: blob:',
      'media-src data: blob:',
      'font-src data:',
      "connect-src 'none'",
      "form-action 'none'",
      "base-uri 'none'",
      "frame-ancestors 'self'",
    ].join('; '),
    'Cache-Control': 'no-store',
  });
  res.type('html').send(runnerHtml);
});

app.use('/api/studio', express.json({ limit: '200kb' }));
app.use('/api/pip', express.json({ limit: '200kb' }));
app.use(express.json({ limit: '20kb' }));
// Games run in sandboxed iframes with no origin of their own, so the browser asks for the
// site's fonts with CORS. Allow that for fonts only; they hold nothing private.
app.use('/fonts', (req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); });
// Pictures and fonts can be kept for an hour. Code, styles and games must be checked every time, or
// people get a new page with an old script after an update. The check is tiny if nothing has changed.
app.use(express.static(path.join(__dirname, 'public'), {
  index: false,
  setHeaders: (res, file) => res.set('Cache-Control', /\.(js|css|json|html)$/.test(file) ? 'no-cache' : 'public, max-age=3600'),
}));

// A short code that changes whenever any script or style changes. It goes on the end of their
// addresses, so browsers that still hold an old copy fetch the new one.
const ASSET_VERSION = (() => {
  const hash = crypto.createHash('sha256');
  for (const dir of ['js', 'css']) {
    const root = path.join(__dirname, 'public', dir);
    for (const f of fs.readdirSync(root, { recursive: true }).map(String).sort()) if (/\.(js|css)$/.test(f)) hash.update(f).update(fs.readFileSync(path.join(root, f)));
  }
  return hash.digest('hex').slice(0, 10);
})();

// Fill the shared layout. The body goes in last, as-is, so page text is never treated as a placeholder.
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function fillLayout({ title, description, url, nav, page, body }) {
  const text = { title: escapeHtml(title), description: escapeHtml(description || DESCRIPTION), url, site: SITE_URL, nav, page };
  return layout
    .replace(/\{\{(title|description|url|site|nav|page)\}\}/g, (_, k) => text[k])
    .replace('{{body}}', () => body)
    .replace(/((?:src|href)="\/(?:js|css)\/[^"?]+\.(?:js|css))"/g, `$1?v=${ASSET_VERSION}"`);
}

function renderPage(slug) {
  const meta = PAGES[slug];
  const body = fs.readFileSync(path.join(PAGES_DIR, `${meta.file}.html`), 'utf8');
  const nav = Object.entries(PAGES)
    .filter(([, m]) => m.nav)
    .map(([s, m]) => `<a href="/${s}"${s === slug ? ' aria-current="page"' : ''}>${m.nav}</a>`)
    .join('');
  return fillLayout({ title: meta.title, description: meta.description, url: `${SITE_URL}/${slug}`, nav, page: meta.file, body });
}

// Cache rendered pages in production; re-read in development for fast editing.
const cache = new Map();
const isProd = process.env.NODE_ENV === 'production';

app.get(['/', '/:slug'], (req, res, next) => {
  const slug = req.params.slug || '';
  if (!Object.hasOwn(PAGES, slug)) return next();
  if (PAGES[slug].hidden) res.set('X-Robots-Tag', 'noindex');
  if (!isProd || !cache.has(slug)) cache.set(slug, renderPage(slug));
  res.type('html').send(cache.get(slug));
});

// ---- Demo API: the shape of the future AI gateway ----
app.post('/api/prompt-check', (req, res) => {
  const prompt = String(req.body?.prompt || '').slice(0, 2000);
  res.json(checkPrompt(prompt));
});

app.post('/api/creators-check', (req, res) => {
  const b = req.body || {};
  const input = ['intent', 'ownership', 'functionality', 'quality', 'improvement']
    .reduce((o, k) => ({ ...o, [k]: String(b[k] || '').slice(0, 1500) }), {});
  res.json(creatorsCheck(input));
});

// ---- Sign-in and admin ----
app.use('/api/account', portal.account);
app.use('/api/admin', portal.admin);

// ---- Creator Studio API ----
app.get('/api/studio/templates', (req, res) => res.json({ templates: listTemplates() }));

app.get('/api/pip/status', (req, res) => {
  const user = currentUser(req);
  res.set('Cache-Control', 'no-store').json({ ...pipStatus(user), user: user ? { username: user.username } : null });
});

// A rough size for the job before it's sent. Nothing is stored and no AI is used.
app.post('/api/pip/estimate', (req, res) => {
  const b = req.body || {};
  const { size, why, tooBig } = pipEstimate({ message: b.message, code: b.code, history: [] });
  res.json({ size, why, tooBig });
});

app.post('/api/pip', async (req, res, next) => {
  const b = req.body || {};
  const history = Array.isArray(b.history) ? b.history.slice(-6) : [];
  // Fly closes a connection that is silent for a minute, and a long game can take longer than that
  // to write. Spaces before JSON are harmless, so send one every so often to keep the line open.
  res.type('json');
  const alive = setInterval(() => res.write(' '), 20000);
  try {
    const r = await pip({ message: b.message, code: b.code, history, ip: req.get('fly-client-ip') || req.ip, user: currentUser(req) });
    res.end(JSON.stringify(r));
  } catch (err) {
    if (res.headersSent) res.end(JSON.stringify({ mode: 'error', reply: 'Something went wrong. Please try again.' }));
    else next(err);
  } finally { clearInterval(alive); }
});

// Big ready-made upgrades for the Versions tab
app.post('/api/studio/upgrades', (req, res) => res.json(suggestUpgrades((req.body || {}).code)));
app.post('/api/studio/upgrade', (req, res) => res.json(applyUpgrade((req.body || {}).code, String((req.body || {}).id || ''))));

app.post('/api/studio/check', (req, res) => {
  const b = req.body || {};
  res.json(gameCheck({ code: String(b.code || ''), runtime: b.runtime || null, testPlan: Array.isArray(b.testPlan) ? b.testPlan.slice(0, 50) : [] }));
});

app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /api/\nDisallow: /sandbox/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    Object.keys(PAGES).filter((s) => !PAGES[s].hidden).map((s) => `  <url><loc>${SITE_URL}/${s}</loc></url>`).join('\n')}\n</urlset>\n`));

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.use('/api', (err, req, res, next) => {
  if (!err.status || err.status >= 500) console.error('API error:', err.message);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: 'Something went wrong. Please try again.' });
});

app.use((req, res) => res.status(404).type('html').send(
  fillLayout({ title: 'Not found', url: SITE_URL, nav: '', page: 'notfound', body: '<section class="wrap pad center"><h1>Oops, that page wandered off.</h1><p><a class="btn btn-orange" href="/">Back home</a></p></section>' })
));

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => console.log(`Vibe Code Play running on http://localhost:${PORT}`));
}
module.exports = app;
