// Sign-in, the admin portal, cost estimates and the spending limits.
process.env.ADMIN_PASSWORD = 'correct horse battery';
process.env.ANTHROPIC_API_KEY = 'test-key';
const test = require('node:test');
const assert = require('node:assert');
const app = require('../server');
const costs = require('../lib/costs');
const { db, saveSettings } = require('../lib/db');
const { templateCode } = require('../lib/studio-templates');

let server, base;
const realFetch = global.fetch;
let reply, calls = [];
const good = (usage = { input_tokens: 2000, output_tokens: 3000 }) => ({ ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', usage, content: [{ type: 'text', text: '{"reply":"Done","code":"const TITLE = 1;"}' }] }) });

test.before(() => new Promise((r) => {
  global.fetch = (url, opts) => {
    if (!String(url).startsWith('https://api.anthropic.com')) return realFetch(url, opts);
    calls.push(JSON.parse(opts.body));
    return reply();
  };
  server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); });
}));
test.after(() => { global.fetch = realFetch; server.close(); });
test.beforeEach(() => { calls = []; reply = async () => good(); db.exec('DELETE FROM usage; DELETE FROM users;'); saveSettings({ aiOn: true, access: 'users', dailyUsd: 1, dailyMessages: 20 }); });

async function ask(path, { method = 'GET', body, cookie, headers = {}, ip } = {}) {
  const res = await fetch(base + path, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(ip ? { 'fly-client-ip': ip } : {}), ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  const set = res.headers.get('set-cookie');
  return { status: res.status, set, cookie: set ? set.split(';')[0] : null, body: await res.json().catch(() => null) };
}
const adminCookie = async () => (await ask('/api/admin/sign-in', { method: 'POST', body: { password: 'correct horse battery' } })).cookie;
async function makeUser(cookie, username = 'RocketOtter') {
  const u = (await ask('/api/admin/users', { method: 'POST', cookie, body: { username, permission: true } })).body;
  const list = (await ask('/api/admin/users', { cookie })).body.users;
  const signedIn = await ask('/api/account/sign-in', { method: 'POST', body: { username, code: u.code } });
  return { ...u, id: list.find((x) => x.username === username).id, cookie: signedIn.cookie };
}
const pip = (cookie, message = 'make the basket faster') => ask('/api/pip', { method: 'POST', cookie, body: { message, code: templateCode('catcher') } }).then((r) => r.body);

test('every admin address is closed without an admin sign-in', async () => {
  const u = await makeUser(await adminCookie());
  for (const cookie of [undefined, 'vcp_admin=nonsense', u.cookie, u.cookie.replace('vcp_user', 'vcp_admin')]) {
    for (const [m, p] of [['GET', '/overview'], ['PUT', '/settings'], ['GET', '/users'], ['POST', '/users'], ['PATCH', '/users/1'], ['DELETE', '/users/1'], ['POST', '/users/1/code']]) {
      assert.strictEqual((await ask('/api/admin' + p, { method: m, cookie })).status, 401, m + p);
    }
  }
});

test('admin sign-in: safe cookie, slows guessing, stops at sign-out and when the password changes', async () => {
  const ok = await ask('/api/admin/sign-in', { method: 'POST', body: { password: 'correct horse battery' } });
  assert.match(ok.set, /HttpOnly/); assert.match(ok.set, /SameSite=Strict/);
  assert.strictEqual((await ask('/api/admin/overview', { cookie: ok.cookie })).status, 200);
  process.env.ADMIN_PASSWORD = 'a different password';
  assert.strictEqual((await ask('/api/admin/overview', { cookie: ok.cookie })).status, 401);
  process.env.ADMIN_PASSWORD = 'short';
  assert.strictEqual((await ask('/api/admin/sign-in', { method: 'POST', body: { password: 'short' } })).status, 503);
  process.env.ADMIN_PASSWORD = 'correct horse battery';
  await ask('/api/admin/sign-out', { method: 'POST', cookie: ok.cookie });
  assert.strictEqual((await ask('/api/admin/overview', { cookie: ok.cookie })).status, 401);
  for (let i = 0; i < 8; i++) assert.strictEqual((await ask('/api/admin/sign-in', { method: 'POST', ip: '9.9.9.9', body: { password: 'x' } })).status, 401);
  assert.strictEqual((await ask('/api/admin/sign-in', { method: 'POST', ip: '9.9.9.9', body: { password: 'correct horse battery' } })).status, 429);
});

test('changes from another website are refused', async () => {
  const cookie = await adminCookie();
  assert.strictEqual((await ask('/api/admin/settings', { method: 'PUT', cookie, body: { aiOn: false }, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.strictEqual((await ask('/api/admin/settings', { method: 'PUT', cookie, body: { aiOn: false }, headers: { 'Content-Type': 'text/plain' } })).status, 403);
  assert.strictEqual((await ask('/api/admin/settings', { method: 'PUT', cookie, body: { dailyUsd: 5000 } })).status, 400);
});

test('users: created with permission, code never stored, pause, new code and delete all work', async () => {
  const cookie = await adminCookie();
  assert.strictEqual((await ask('/api/admin/users', { method: 'POST', cookie, body: { username: 'NoPermission' } })).status, 400);
  const u = await makeUser(cookie);
  assert.match(u.code, /^[a-z]+-[a-z]+-[a-z]+-\d{3}$/);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM users').all()).includes(u.code));
  assert.strictEqual((await ask('/api/admin/users', { method: 'POST', cookie, body: { username: 'rocketotter', permission: true } })).status, 409);
  const me = async (c) => (await ask('/api/account', { cookie: c })).body.user;
  assert.deepStrictEqual(await me(u.cookie), { username: 'RocketOtter' });
  // Codes are forgiving about capitals and spaces
  assert.strictEqual((await ask('/api/account/sign-in', { method: 'POST', body: { username: 'ROCKETOTTER', code: ' ' + u.code.toUpperCase().replace(/-/g, ' ') } })).status, 200);
  await ask('/api/admin/users/' + u.id, { method: 'PATCH', cookie, body: { paused: true } });
  assert.strictEqual(await me(u.cookie), null);
  assert.strictEqual((await ask('/api/account/sign-in', { method: 'POST', body: { username: 'RocketOtter', code: u.code } })).status, 403);
  await ask('/api/admin/users/' + u.id, { method: 'PATCH', cookie, body: { paused: false } });
  const fresh = (await ask(`/api/admin/users/${u.id}/code`, { method: 'POST', cookie })).body.code;
  assert.strictEqual((await ask('/api/account/sign-in', { method: 'POST', body: { username: 'RocketOtter', code: u.code } })).status, 401);
  const again = await ask('/api/account/sign-in', { method: 'POST', body: { username: 'RocketOtter', code: fresh } });
  assert.strictEqual(again.status, 200);
  await pip(again.cookie);
  assert.strictEqual((await ask('/api/admin/users/' + u.id, { method: 'DELETE', cookie })).status, 200);
  assert.strictEqual(await me(again.cookie), null);
  assert.strictEqual(db.prepare('SELECT user_id FROM usage').get().user_id, null, 'costs stay, without a name');
});

test('AI is for signed-in users only until the admin opens it up', async () => {
  assert.strictEqual((await pip()).mode, 'demo');
  assert.strictEqual(calls.length, 0);
  const cookie = await adminCookie();
  const u = await makeUser(cookie);
  assert.strictEqual((await pip(u.cookie)).mode, 'claude');
  assert.deepStrictEqual(calls[0].thinking, { type: 'between_tools' });
  await ask('/api/admin/settings', { method: 'PUT', cookie, body: { access: 'everyone' } });
  assert.strictEqual((await pip()).mode, 'claude');
  await ask('/api/admin/settings', { method: 'PUT', cookie, body: { aiOn: false } });
  assert.strictEqual((await pip(u.cookie)).mode, 'demo');
});

test('real costs are recorded and shown, without any of the words', async () => {
  const cookie = await adminCookie();
  const u = await makeUser(cookie);
  await pip(u.cookie, 'make the basket faster than a cheetah');
  const o = (await ask('/api/admin/overview', { cookie })).body;
  assert.ok(Math.abs(o.today.usd - (2000 * 2 + 3000 * 10) / 1e6) < 1e-9);
  assert.strictEqual(o.recent[0].username, 'RocketOtter');
  assert.strictEqual(o.days.length, 30);
  assert.strictEqual(o.days.at(-1).messages, 1);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM usage').all()).includes('cheetah'));
});

test('the daily limit holds, even with several requests at once', async () => {
  saveSettings({ dailyUsd: 0.3, access: 'everyone' });
  reply = () => new Promise((r) => setTimeout(() => r(good({ input_tokens: 3000, output_tokens: 11000 })), 60));
  const modes = (await Promise.all([1, 2, 3, 4, 5, 6].map(() => pip()))).map((r) => r.mode);
  assert.strictEqual(modes.filter((m) => m === 'claude').length, 2);
  for (let i = 0; i < 4; i++) await pip();
  assert.ok(costs.spentToday() <= 0.3, String(costs.spentToday()));
});

test('each user has a daily number of messages', async () => {
  const cookie = await adminCookie();
  const u = await makeUser(cookie);
  await ask('/api/admin/users/' + u.id, { method: 'PATCH', cookie, body: { dailyMessages: 2 } });
  const got = [await pip(u.cookie), await pip(u.cookie), await pip(u.cookie)];
  assert.deepStrictEqual(got.map((r) => r.mode), ['claude', 'claude', 'demo']);
  assert.match(got[2].reply, /used all your AI messages/);
});

test('failed requests: refused ones are free, silent ones count the most they could cost', async () => {
  saveSettings({ access: 'everyone' });
  reply = async () => ({ ok: false, status: 401 });
  assert.strictEqual((await pip()).mode, 'demo');
  assert.strictEqual(costs.spentToday(), 0);
  reply = async () => { throw new Error('timeout'); };
  await pip();
  assert.ok(costs.spentToday() > 0.12);
  reply = async () => ({ ok: true, json: async () => ({ stop_reason: 'max_tokens', usage: { input_tokens: 10, output_tokens: 12000 }, content: [{ type: 'text', text: '{"reply":"' }] }) });
  const cut = await pip();
  assert.strictEqual(cut.code, null);
  assert.match(cut.reply, /too big/);
});

test('earlier messages with personal details are left out of what Claude sees', async () => {
  saveSettings({ access: 'everyone' });
  await ask('/api/pip', { method: 'POST', body: { message: 'add a rock', code: templateCode('catcher'), history: [{ role: 'user', text: 'my email is sam@example.com' }, { role: 'assistant', text: 'ok' }] } });
  assert.ok(!JSON.stringify(calls).includes('sam@example.com'));
});

test('estimates: questions are small, long games and long lists are bigger, too-long games are never sent', async () => {
  const est = (message, code) => costs.estimate({ message, code, extraChars: 3000, model: 'claude-sonnet-5-5' });
  assert.strictEqual(est('explain the game loop', templateCode('racer')).size, 'small');
  assert.strictEqual(est('make the basket faster', templateCode('catcher')).size, 'small');
  assert.notStrictEqual(est('make the ship faster', templateCode('racer')).size, 'small');
  assert.ok(!est('make the ship faster', templateCode('racer')).tooBig, 'every starter must fit in one AI job');
  const big = est('Make a new racing game with enemies, coins, power-ups, levels, a shop, a boss and a high score table', templateCode('blank'));
  assert.notStrictEqual(big.size, 'small');
  assert.ok(big.lowUsd < big.usd && big.usd < big.highUsd && big.highUsd <= big.maxUsd);
  saveSettings({ access: 'everyone' });
  const r = await ask('/api/pip', { method: 'POST', body: { message: 'make it blue', code: 'let a = 1;\n'.repeat(4000) } });
  assert.strictEqual(r.body.mode, 'demo');
  assert.strictEqual(calls.length, 0);
  const label = (await ask('/api/pip/estimate', { method: 'POST', body: { message: 'make it blue', code: 'x' } })).body;
  assert.deepStrictEqual(Object.keys(label).sort(), ['size', 'tooBig', 'why'], 'no money shown to creators');
});

test('estimates correct themselves after enough real requests', () => {
  const guess = () => costs.estimate({ message: 'make it blue', code: templateCode('catcher'), model: 'claude-sonnet-5-5' });
  const before = guess();
  for (let i = 0; i < 20; i++) costs.record({ model: 'claude-sonnet-5-5', est: before, status: 'ok', wroteCode: true, usage: { input_tokens: before.baseIn, output_tokens: before.baseOut * 2 } });
  const after = guess();
  assert.ok(after.usd > before.usd * 1.6 && after.baseOut === before.baseOut);
});

test('private pages are kept out of the sitemap and search engines', async () => {
  const map = await fetch(base + '/sitemap.xml').then((r) => r.text());
  assert.doesNotMatch(map, /admin|sign-in/);
  for (const p of ['/admin', '/sign-in']) {
    const res = await fetch(base + p);
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('x-robots-tag'), /noindex/);
  }
});
