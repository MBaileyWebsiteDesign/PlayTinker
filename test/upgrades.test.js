// Upgrades must fit together in any order, and the finished game must still run and be winnable.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { suggestUpgrades, applyUpgrade, FEATURES, REMIXES, kindOf } = require('../lib/upgrades');
const { listTemplates, templateCode } = require('../lib/studio-templates');

const KINDS = listTemplates().map((t) => t.id);
const noop = () => {};
function load(code) {
  const pen = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop: noop })), set: (t, k, v) => { t[k] = v; return true; } });
  const world = { document: { getElementById: () => ({ width: 800, height: 500, getContext: () => pen, addEventListener: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 }) }) }, addEventListener: noop, requestAnimationFrame: noop, performance };
  world.window = world;
  vm.createContext(world); vm.runInContext(code, world);
  return (s) => vm.runInContext(s, world);
}
const step = (code) => code.slice(code.lastIndexOf('function loop(')).split('\n').filter((l) => !/^function|requestAnimationFrame|spare = |^}/.test(l)).map((l) => l.replace(/while \(.*?\) \{/, '{').replace('spare -= 1 / 60;', '')).join('\n');
const add = (code, id) => { const r = applyUpgrade(code, id); assert.ok(r.ok, id); return r.code; };
const wiggle = `for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) if (Math.random() < 0.05) keys[k] = !keys[k];`;
const drive = {
  blank: wiggle,
  catcher: `if (state !== 'playing') start(); ${wiggle}`,
  dodge: `if (state !== 'playing') start(); ${wiggle}`,
  runner: `if (state !== 'playing') start(); if (Math.random() < 0.03) jump();`,
  racer: `if (state !== 'playing') { wait = 0; choice = Math.floor(Math.random() * 3); choose(); } ${wiggle}`,
};
const sane = { blank: 'player.x + player.y + score', catcher: 'player.x + score + lives', dodge: 'player.x + player.y + score + lives', runner: 'player.y + score + lives', racer: 'me.x + me.z + me.speed + score' };
const play = (kind, code, frames) => {
  const run = load(code);
  run(`for (let f = 0; f < ${frames}; f++) { ${drive[kind]}\n${step(code)} }`);
  assert.ok(Number.isFinite(run(sane[kind])), kind);
  return run;
};

test('every starter offers at least five upgrades, even after five new features', () => {
  for (const id of KINDS) {
    let code = templateCode(id);
    assert.strictEqual(kindOf(code), id);
    for (let i = 0; i < 5; i++) {
      const u = suggestUpgrades(code).upgrades;
      assert.ok(u.length >= 5 && u.slice(0, 5).every((x) => x.kind === 'feature'), `${id} round ${i}`);
      code = add(code, u[0].id);
      assert.ok(!suggestUpgrades(code).upgrades.some((x) => x.id === u[0].id), 'a used feature is not offered again');
    }
  }
});

test('each upgrade works on its own', () => {
  for (const id of KINDS) for (const u of suggestUpgrades(templateCode(id)).upgrades) play(id, add(templateCode(id), u.id), 2500);
});

test('all upgrades work together, in different orders, and five are still on offer at the end', () => {
  for (const id of KINDS) for (let round = 0; round < 4; round++) {
    const ids = suggestUpgrades(templateCode(id)).upgrades.filter((u) => u.kind === 'feature').map((u) => u.id).sort(() => Math.random() - 0.5);
    const code = ids.reduce(add, templateCode(id));
    play(id, code, 5000);
    assert.ok(suggestUpgrades(code).upgrades.length >= 5, id);
  }
});

test('hard and chill mode can be repeated without breaking a game', () => {
  for (const id of KINDS) for (const mode of ['hard', 'chill']) {
    let code = templateCode(id);
    for (let i = 0; i < 12; i++) { const r = applyUpgrade(code, mode); if (!r.ok) break; code = r.code; }
    play(id, code, 2500);
  }
});

test('a fully upgraded race can still be won', () => {
  const code = suggestUpgrades(templateCode('racer')).upgrades.filter((u) => u.kind === 'feature').map((u) => u.id).reduce(add, templateCode('racer'));
  const wins = [0, 1, 2, 3].filter(() => {
    const run = load(code);
    return run(`choose(); for (let f = 0; f < 9000 && state === 'playing'; f++) {
      const ramp = things.find((t) => t.type === 'ramp' && !t.done && t.z < me.z + 1500);
      const bad = [...things.filter((t) => t.type === 'cone' && !t.done && t.z < me.z + 900), ...rivals.filter((r) => r.z < me.z + 500)].filter((o) => o.z > me.z).sort((a, b) => a.z - b.z)[0];
      const goal = ramp ? ramp.x : bad && Math.abs(bad.x - me.x) < 0.5 ? bad.x + (bad.x > 0 ? -0.6 : 0.6) : 0;
      keys.ArrowRight = me.x < goal - 0.04; keys.ArrowLeft = me.x > goal + 0.04;\n${step(code)} } state`) === 'won';
  });
  assert.ok(wins.length >= 1);
});

test('changed or broken code is handled kindly', () => {
  const mine = templateCode('runner').replace('if (player.onGround) { player.vy = -JUMP_POWER; player.onGround = false; }', 'player.vy = -5;');
  const ids = suggestUpgrades(mine).upgrades.map((u) => u.id);
  assert.ok(!ids.includes('doublejump') && ids.includes('birds'));
  assert.strictEqual(applyUpgrade(mine, 'doublejump').ok, false);
  assert.match(suggestUpgrades(templateCode('blank') + '\nfunction (').reason, /mistake/);
  assert.match(suggestUpgrades('console.log("hi")').reason, /changed too much/);
  for (const c of [undefined, null, 5, {}]) { assert.strictEqual(suggestUpgrades(c).ok, false); assert.strictEqual(applyUpgrade(c, 'sound').ok, false); }
  assert.strictEqual(applyUpgrade(templateCode('blank'), '__proto__').ok, false);
});

test('checking code never runs it', () => {
  global.ran = false;
  suggestUpgrades(templateCode('blank') + '\nglobalThis.ran = true; while (true) {}');
  assert.strictEqual(global.ran, false);
});

test('every upgrade explains itself', () => {
  for (const u of [...FEATURES, ...REMIXES]) for (const k of ['emoji', 'title', 'blurb', 'how', 'test']) assert.ok(u[k], `${u.id} ${k}`);
});
