// Basic tests: run with `npm test`. Uses Node's built-in test runner, no extra packages.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../server');
const { checkPrompt, creatorsCheck } = require('../lib/checks');

let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
test.after(() => server.close());

for (const p of ['/', '/play', '/create', '/studio', '/academy', '/build-your-own', '/parents', '/safety', '/about']) {
  test(`page ${p} loads with security headers`, async () => {
    const res = await fetch(base + p);
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(await res.text(), /Vibe Code Play/);
  });
}

test('unknown page returns 404', async () => {
  assert.strictEqual((await fetch(base + '/nope')).status, 404);
});

test('vague prompt needs work and explains why', () => {
  const r = checkPrompt('make me a game');
  assert.strictEqual(r.result, 'needs-work');
  assert.ok(r.criteria.every((c) => c.justification && c.status));
});

test('strong prompt is ready', () => {
  const r = checkPrompt("I'm making a game where a hedgehog collects apples. Add a jump when I press space, only if it's on the ground. It should feel like a trampoline. Explain each part to me.");
  assert.strictEqual(r.result, 'ready');
});

test('personal information triggers a review', () => {
  const r = checkPrompt('My name is Sam and my email is sam@example.com, make a game');
  assert.strictEqual(r.review.recommended, true);
});

test('empty Creator\'s Check is not badge eligible and flags review', () => {
  const r = creatorsCheck({ intent: '', ownership: '', functionality: '', quality: '', improvement: '' });
  assert.strictEqual(r.badgeEligible, false);
  assert.strictEqual(r.review.recommended, true);
});

test('API returns a full check record', async () => {
  const res = await fetch(base + '/api/prompt-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'add a jump' }) });
  const r = await res.json();
  for (const k of ['checker', 'checkedAt', 'score', 'result', 'criteria', 'review', 'disclaimer']) assert.ok(k in r, k);
});

// fetch() won't set a Host header, so ask with http directly
const ask = (path, host, method = 'GET') => new Promise((resolve, reject) => {
  http.request(base + path, { method, headers: { host } }, (res) => {
    let body = ''; res.on('data', (d) => { body += d; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject).end();
});

test('the bare domain forwards to www and keeps the path', async () => {
  const r = await ask('/play?x=1', 'vibecodeplay.co.uk');
  assert.strictEqual(r.status, 301);
  assert.strictEqual(r.headers.location, 'https://www.vibecodeplay.co.uk/play?x=1');
  assert.strictEqual((await ask('/healthz', 'vibecodeplay.co.uk')).status, 200);
});

test('only the public address can be listed by search engines', async () => {
  const live = await ask('/', 'www.vibecodeplay.co.uk');
  assert.strictEqual(live.status, 200);
  assert.strictEqual(live.headers['x-robots-tag'], undefined);
  assert.strictEqual((await ask('/', 'vibe-code-play-staging.fly.dev')).headers['x-robots-tag'], 'noindex');
});

test('every page has its own address, no unfilled placeholders and no old name', async () => {
  const map = (await ask('/sitemap.xml', 'www.vibecodeplay.co.uk')).body;
  const urls = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.strictEqual(urls.length, 9);
  for (const u of urls) {
    const { body, status } = await ask(new URL(u).pathname, 'www.vibecodeplay.co.uk');
    assert.strictEqual(status, 200);
    assert.ok(body.includes(`<link rel="canonical" href="${u}">`), u);
    assert.doesNotMatch(body, /\{\{|playtinker|vibe ?build ?play/i);
  }
});

test('full screen is available on the Play page and in the Studio', async () => {
  for (const [page, button] of [['/play', 'game-full'], ['/studio', 'st-full']]) {
    const { body } = await ask(page, 'www.vibecodeplay.co.uk');
    assert.ok(body.includes(`id="${button}"`) && body.includes('/js/fullscreen.js'), page);
  }
  assert.strictEqual((await ask('/js/fullscreen.js', 'www.vibecodeplay.co.uk')).status, 200);
});

test('updates show straight away: scripts are versioned and always checked, pictures are kept', async () => {
  for (const page of ['/', '/play', '/studio', '/create', '/academy']) {
    const { body } = await ask(page, 'www.vibecodeplay.co.uk');
    const links = [...body.matchAll(/(?:src|href)="(\/(?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(links.length >= 2, page);
    for (const l of links) { assert.match(l, /\?v=[0-9a-f]{10}$/); assert.strictEqual((await ask(l, 'www.vibecodeplay.co.uk')).status, 200, l); }
  }
  const cache = async (p) => (await ask(p, 'www.vibecodeplay.co.uk')).headers['cache-control'];
  for (const p of ['/js/play.js', '/js/studio/util.js', '/css/site.css', '/games/games.json', '/games/hover-racer/game.js', '/games/hover-racer/index.html']) assert.strictEqual(await cache(p), 'no-cache', p);
  assert.strictEqual(await cache('/img/hover-racer.webp'), 'public, max-age=3600');
});
