// Creator Studio tests: Pip (practice mode + Claude gateway), game checks and the safe runner.
const test = require('node:test');
const assert = require('node:assert');
const app = require('../server');
const { respond } = require('../lib/pip-demo');
const { templateCode, listTemplates } = require('../lib/studio-templates');
const { gameCheck } = require('../lib/game-check');
const { saveSettings } = require('../lib/db');

let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
test.after(() => server.close());

const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

test('studio page loads', async () => {
  const res = await fetch(base + '/studio');
  assert.strictEqual(res.status, 200);
  assert.match(await res.text(), /Creator Studio|chat-form/);
});

test('safe runner has a strict sandbox policy with no network', async () => {
  const res = await fetch(base + '/sandbox/run');
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /sandbox allow-scripts/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /allow-same-origin/);
});

test('every starter game follows the contract', () => {
  for (const t of listTemplates()) {
    assert.match(t.code, /getElementById\('game'\)/, t.id);
    assert.match(t.code, /requestAnimationFrame/, t.id);
    assert.match(t.code, /^const TITLE = /m, t.id);
    assert.ok(t.tests.length >= 4, t.id);
    const r = gameCheck({ code: t.code, runtime: { errors: [], draws: true, colours: 10, fps: 60, listens: { keyboard: true, touch: true }, blocked: [] }, testPlan: [] });
    assert.ok(r.criteria.find((c) => c.id === 'safe').status === 'pass', t.id);
  }
});

test('practice-mode Pip changes settings and explains them', () => {
  const r = respond({ message: 'make the basket faster and the background purple', code: templateCode('catcher') });
  assert.match(r.code, /^const PLAYER_SPEED = 11\.2;/m);
  assert.match(r.code, /^const BG_COLOUR = '#7B4DFF';/m);
  assert.strictEqual(r.explain.length, 2);
  assert.ok(r.focus);
});

test('practice-mode Pip asks when a request is ambiguous', () => {
  const r = respond({ message: 'make it faster', code: templateCode('catcher') });
  assert.strictEqual(r.code, null);
  assert.match(r.reply, /Which part/);
});

test('practice-mode Pip keeps values in a safe range', () => {
  const r = respond({ message: 'make the basket 999 wide', code: templateCode('catcher') });
  assert.match(r.code, /^const PLAYER_SIZE = 300;/m);
});

test('Pip API blocks personal information before any AI call', async () => {
  const r = await post('/api/pip', { message: 'my email is sam@example.com, add a jump', code: templateCode('runner') });
  assert.strictEqual(r.mode, 'blocked');
  assert.strictEqual(r.code, null);
});

test('Pip API coaches prompting on every message', async () => {
  const r = await post('/api/pip', { message: 'jump higher', code: templateCode('runner') });
  assert.ok(r.coach && typeof r.coach.score === 'number');
  assert.match(r.code, /^const JUMP_POWER = 21;/m);
});

test('Pip uses Claude when a key is set, and validates the reply', async () => {
  const pipPath = require.resolve('../lib/pip');
  delete require.cache[pipPath];
  process.env.ANTHROPIC_API_KEY = 'test-key';
  saveSettings({ access: 'everyone' });
  const realFetch = global.fetch;
  let sent;
  global.fetch = async (url, opts) => {
    sent = { url, body: JSON.parse(opts.body), headers: opts.headers };
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: '```json\n{"reply":"Added a double jump!","code":"const TITLE = \'X\';\\n","summary":"double jump","explain":["a"],"testIdeas":["b"]}\n```' }] }) };
  };
  try {
    const { pip } = require('../lib/pip');
    const r = await pip({ message: 'add a double jump', code: templateCode('runner'), history: [{ role: 'assistant', text: 'hi' }, { role: 'user', text: 'hello' }], ip: 't' });
    assert.strictEqual(r.mode, 'claude');
    assert.strictEqual(r.summary, 'double jump');
    assert.match(r.code, /TITLE/);
    assert.strictEqual(sent.url, 'https://api.anthropic.com/v1/messages');
    assert.strictEqual(sent.headers['x-api-key'], 'test-key');
    assert.strictEqual(sent.body.messages[0].role, 'user');
    assert.match(sent.body.messages.at(-1).content, /<game_code>/);
  } finally {
    global.fetch = realFetch;
    saveSettings({ access: 'users' });
    delete process.env.ANTHROPIC_API_KEY;
    delete require.cache[pipPath];
  }
});

test('game check flags unsafe code and errors, and explains why', async () => {
  const code = templateCode('blank') + "\nfetch('https://example.com');\n";
  const r = await post('/api/studio/check', { code, runtime: { errors: [{ message: 'x is not defined', line: 3 }], draws: true, fps: 60, listens: { keyboard: true, touch: true }, blocked: [] }, testPlan: [] });
  assert.strictEqual(r.kind, 'game-check');
  assert.strictEqual(r.criteria.find((c) => c.id === 'safe').status, 'missing');
  assert.strictEqual(r.criteria.find((c) => c.id === 'runs').status, 'missing');
  assert.strictEqual(r.review.recommended, true);
  assert.strictEqual(r.shareReady, false);
  assert.ok(r.criteria.every((c) => c.justification));
});

test('a tested, working starter is share-ready', () => {
  const plan = [1, 2, 3].map((i) => ({ text: 't' + i, status: 'pass' }));
  const r = gameCheck({ code: templateCode('dodge'), runtime: { errors: [], draws: true, colours: 9, fps: 60, listens: { keyboard: true, touch: true }, blocked: [] }, testPlan: plan });
  assert.strictEqual(r.shareReady, true);
});

/* ---- New games in practice mode: match the idea or say so ---- */
const RACE = 'I want to make a racing game from the drivers pov. I want there to be speed challenges, jump challenges, obsiticals and races. I want a choice of cars at the start with different advantages on each car, but over wining you can upgrade your car.';

test('asking for a racing game gives a racing game, not a jumping one', () => {
  const r = respond({ message: RACE, code: templateCode('blank') });
  assert.strictEqual(r.template, 'racer');
  assert.match(r.reply, /already has: the driver's view, speed challenges, jumping, obstacles, races against others, a choice at the start and upgrades/);
  assert.doesNotMatch(r.reply, /Not in it yet/);
  assert.match(r.code, /^const VIEW = 'driver';/m);
  assert.match(respond({ message: 'make a racing game', code: '' }).code, /^const VIEW = 'behind';/m);
});

test('the Prompt Builder\'s suggested prompt also starts the right game', () => {
  const { checkPrompt } = require('../lib/checks');
  const next = checkPrompt(RACE + ' I haven\'t started yet.').improvedPrompt;
  assert.strictEqual(respond({ message: next, code: templateCode('blank') }).template, 'racer');
});

test('with no matching starter, Pip says so and leaves the game alone', () => {
  for (const m of ['make me a maze game with jumping', 'I want to make a quiz game about cats', 'create a football game', 'make a game about a penguin who sells hats']) {
    const r = respond({ message: m, code: templateCode('catcher') });
    assert.strictEqual(r.code, null, m);
    assert.match(r.reply, /left your game as it is/, m);
  }
});

test('starters can still be asked for by name, and "my game" is never replaced', () => {
  for (const t of listTemplates()) assert.strictEqual(respond({ message: `start a new ${t.name} game`, code: '' }).template, t.id, t.name);
  for (const m of ['make my racing game faster', 'make the game faster', 'make my game harder']) assert.ok(!respond({ message: m, code: templateCode('racer') }).replaceAll, m);
});

test('every Hover Racer idea chip changes a setting', () => {
  const code = templateCode('racer');
  for (const [m, re] of [['Make the ship faster', /^const CAR_SPEED = 140;/m], ['More rivals', /^const RIVAL_CARS = 5;/m], ['More ramps please', /^const RAMPS = 4;/m], ['More corners please', /^const CORNERS = 1\.4;/m], ['Make the background purple', /^const BG_COLOUR = '#7B4DFF';/m], ['make the rivals slower', /^const RIVAL_SPEED = 78;/m], ['make my car red', /^const PLAYER_COLOUR = '#FF4D4D';/m], ['20 cones', /^const CONES = 20;/m]]) {
    const r = respond({ message: m, code }); assert.match(r.code || r.reply, re, m);
  }
});

test('Hover Racer can be won by steering well, but not by letting go of the wheel', () => {
  const vm = require('node:vm');
  const noop = () => {};
  const race = (steer) => {
    const pen = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
    const world = { document: { getElementById: () => ({ width: 800, height: 500, getContext: () => pen, addEventListener: noop }) }, addEventListener: noop, requestAnimationFrame: noop };
    vm.createContext(world); vm.runInContext(templateCode('racer'), world);
    return vm.runInContext(`choose(); for (let f = 0; f < 9000 && state === 'playing'; f++) { ${steer}; update(); } draw(); state`, world);
  };
  assert.strictEqual(race(''), 'lost');
  const aim = `{ const ramp = things.find((t) => t.type === 'ramp' && !t.done && t.z < me.z + 1500);
    const bad = [...things.filter((t) => t.type === 'cone' && !t.done && t.z < me.z + 900), ...rivals.filter((r) => r.z < me.z + 500)].filter((o) => o.z > me.z).sort((a, b) => a.z - b.z)[0];
    const goal = ramp ? ramp.x : bad && Math.abs(bad.x - me.x) < 0.5 ? bad.x + (bad.x > 0 ? -0.6 : 0.6) : 0;
    keys.ArrowRight = me.x < goal - 0.04; keys.ArrowLeft = me.x > goal + 0.04; }`;
  assert.ok([1, 2, 3].some(() => race(aim) === 'won'));
});

test('the Hover Racer camera can be switched both ways', () => {
  const start = templateCode('racer');
  const inside = respond({ message: 'Change the camera view', code: start }).code;
  assert.match(inside, /^const VIEW = 'driver';/m);
  assert.match(respond({ message: 'put the camera behind the ship', code: inside }).code, /^const VIEW = 'behind';/m);
});
