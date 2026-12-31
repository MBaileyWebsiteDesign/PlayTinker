// Game library tests: every listed game has its files, and Pop Block Puzzle always makes solvable puzzles.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const app = require('../server');

const GAMES = path.join(__dirname, '..', 'public', 'games');
const games = JSON.parse(fs.readFileSync(path.join(GAMES, 'games.json'), 'utf8'));

let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
test.after(() => server.close());

for (const g of games) {
  test(`${g.id}: files exist, code parses, settings are valid`, () => {
    for (const f of ['index.html', 'game.js']) assert.ok(fs.existsSync(path.join(GAMES, g.id, f)), f);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', g.image)), g.image);
    new vm.Script(fs.readFileSync(path.join(GAMES, g.id, 'game.js'), 'utf8'));
    // The site's security policy blocks inline scripts, so the page must load game.js instead.
    assert.doesNotMatch(fs.readFileSync(path.join(GAMES, g.id, 'index.html'), 'utf8'), /<script>/);
    const code = fs.readFileSync(path.join(GAMES, g.id, 'game.js'), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l));
    for (const p of g.params) {
      assert.ok(p.key && p.label && p.hint, JSON.stringify(p));
      // Remix shows the line of code each setting changes, so that line must exist.
      assert.ok(code.some((l) => l.includes(`'${p.key}'`)), `${p.key} is not read in game.js`);
      if (p.type === 'select') assert.ok(p.options.some(([v]) => v === p.value), p.key);
      else if (p.type !== 'color') assert.ok(p.value >= p.min && p.value <= p.max, p.key);
    }
  });
}

// Load the puzzle's pieces, levels and generator straight from the real game file.
function loadPop() {
  const src = fs.readFileSync(path.join(GAMES, 'pop-block-puzzle', 'game.js'), 'utf8');
  const grab = (re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
  const code = [
    grab(/var LEVELS = [\s\S]*?;\n/),
    grab(/var DIFFS = \{[\s\S]*?\n  \};\n/),
    grab(/var DEFS = \[[\s\S]*?\n  \];\n/),
    grab(/\/\*GEN-START\*\/[\s\S]*\/\*GEN-END\*\//),
  ].join('\n');
  const ctx = {};
  vm.runInNewContext(code + '\nthis.out = { LEVELS, DIFFS, DEFS, generate };', ctx);
  return ctx.out;
}
function assertTiling(pieces, cols, rows, label) {
  const seen = new Set();
  for (const cells of pieces) {
    for (const [x, y] of cells) {
      assert.ok(x >= 0 && y >= 0 && x < cols && y < rows, `${label}: cell outside tray`);
      const k = x + ',' + y;
      assert.ok(!seen.has(k), `${label}: overlap at ${k}`);
      seen.add(k);
    }
    // every piece must be one connected shape
    const left = new Set(cells.map(([x, y]) => x + ',' + y));
    const stack = [cells[0].join(',')]; left.delete(stack[0]);
    while (stack.length) {
      const [x, y] = stack.pop().split(',').map(Number);
      for (const k of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map((c) => c.join(','))) if (left.delete(k)) stack.push(k);
    }
    assert.strictEqual(left.size, 0, `${label}: piece not connected`);
  }
  assert.strictEqual(seen.size, cols * rows, `${label}: not every bubble covered`);
}

test('pop-block-puzzle: the 15 photo pieces fill the 7x8 tray exactly', () => {
  const { DEFS } = loadPop();
  assert.strictEqual(DEFS.length, 15);
  assertTiling(DEFS.map((d) => d.cells), 7, 8, 'photo set');
});

test('pop-block-puzzle: generate() always makes a valid puzzle, for every size, difficulty and remix', () => {
  const { LEVELS, DIFFS, generate } = loadPop();
  const sizeSets = Object.values(DIFFS).map((d) => d.sizes);
  for (let lo = 2; lo <= 8; lo++) for (let hi = lo; hi <= 8; hi++) {
    const s = []; for (let k = lo; k <= hi; k++) s.push(k); sizeSets.push(s);
  }
  for (const [cols, rows] of LEVELS) for (const sizes of sizeSets) for (let run = 0; run < 8; run++) {
    assertTiling(generate(cols, rows, sizes), cols, rows, `${cols}x${rows} sizes ${sizes}`);
  }
});

test('pop-block-puzzle: page is served and fonts can load inside the sandbox', async () => {
  const page = await fetch(base + '/games/pop-block-puzzle/index.html');
  assert.strictEqual(page.status, 200);
  assert.match(await page.text(), /<script src="game\.js"><\/script>/);
  const font = await fetch(base + '/fonts/fredoka-latin-600-normal.woff2');
  assert.strictEqual(font.status, 200);
  assert.strictEqual(font.headers.get('access-control-allow-origin'), '*');
});

// ---- Play the canvas games with robot players, without a browser ----
function loadGame(id, query = '') {
  const noop = () => {};
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop: noop, width: 10 })), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = { width: 800, height: 500, getContext: () => ctx2d, addEventListener: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 }) };
  const world = { location: { search: query }, document: { getElementById: () => canvas }, addEventListener: noop, requestAnimationFrame: noop, URLSearchParams, console };
  vm.createContext(world);
  vm.runInContext(fs.readFileSync(path.join(GAMES, id, 'game.js'), 'utf8'), world);
  return (code) => vm.runInContext(code, world);
}
const robots = {
  'caterpillar-crunch': `
    if (state === 'ready' || state === 'over') start();
    if (state === 'waiting') turn(1, 0);
    if (state === 'playing' && !turns.length) {
      // breadth-first search for a safe way to the leaf
      const key = (p) => p.x + ',' + p.y, full = new Set([...body.slice(0, -1), ...stones].map(key));
      const move = (p, d) => { const q = { x: p.x + d.x, y: p.y + d.y }; if (EDGES === 'wrap') { q.x = (q.x + COLS) % COLS; q.y = (q.y + ROWS) % ROWS; } return q; };
      const ok = (p) => p.x >= 0 && p.y >= 0 && p.x < COLS && p.y < ROWS && !full.has(key(p));
      const dirs = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }], seen = new Set([key(body[0])]);
      let q = dirs.map((d) => ({ p: move(body[0], d), d })).filter((o) => ok(o.p)), pick = q[0];
      while (q.length) { const o = q.shift(); if (seen.has(key(o.p))) continue; seen.add(key(o.p)); if (leaf && same(o.p, leaf)) { pick = o; break; } dirs.forEach((d) => { const n = move(o.p, d); if (ok(n)) q.push({ p: n, d: o.d }); }); }
      if (pick) turn(pick.d.x, pick.d.y);
    }`,
  'moon-post': `
    if (state !== 'playing') { if (stateTime > 0.7 || state === 'ready') next(); }
    else {
      const pad = pads.find((p) => p.times === 1), away = (pad.x1 + pad.x2) / 2 - ship.x, clear = Math.abs(away) < (pad.x2 - pad.x1) / 2 - 22;
      const want = Math.max(-45, Math.min(45, away * 0.6));
      keys.ArrowRight = ship.vx < want - 4; keys.ArrowLeft = ship.vx > want + 4;
      const room = (clear ? pad.y - LEGS : Math.min(...ground) - LEGS - 25) - ship.y;
      keys.ArrowUp = ship.vy > (clear ? Math.min(75, Math.max(18, room * 0.7)) : Math.max(-20, Math.min(50, room * 0.7)));
    }`,
  'puddle-rally': `
    if (state === 'ready' || state === 'finished') next();
    const goal = road[wrap(me.i + 11)], gap = angleGap(Math.atan2(goal.y - me.y, goal.x - me.x), me.angle);
    keys.ArrowRight = gap > 0.08; keys.ArrowLeft = gap < -0.08; keys.ArrowUp = true;`,
};
const play = (run, id, seconds, until = 'false') => run(`(() => { for (let f = 0; f < ${seconds} * 60; f++) { ${robots[id]}\n update(1 / 60); if (f % 30 === 0) draw(); if (${until}) return true; } return false; })()`);

for (const id of Object.keys(robots)) {
  test(`${id}: works at the lowest and highest of every setting, and with silly values`, () => {
    const g = games.find((x) => x.id === id);
    const queries = ['?' + g.params.map((p) => `${p.key}=banana`).join('&')];
    for (const p of g.params) for (const v of p.options ? p.options.map((o) => o[0]) : p.type === 'color' ? ['#ff0000'] : [p.min, p.max]) queries.push(`?${p.key}=${v}`);
    for (const q of queries) {
      const run = loadGame(id, q); play(run, id, 40);
      const me = { 'caterpillar-crunch': 'body[0].x + body[0].y + score', 'moon-post': 'ship.x + ship.y + score', 'puddle-rally': 'me.x + me.y + me.along' }[id];
      assert.ok(Number.isFinite(run(me)), q);
    }
  });
}

test('caterpillar-crunch: gardens can be finished, with or without a fence', () => {
  for (const q of ['', '?edges=fence', '?stones=6']) for (let i = 0; i < 5; i++) assert.ok(play(loadGame('caterpillar-crunch', q), 'caterpillar-crunch', 400, 'garden === 4'), q);
});
test('caterpillar-crunch: two quick turns are both remembered, and turning straight back is ignored', () => {
  const run = loadGame('caterpillar-crunch');
  run('start(); turn(1, 0); turn(-1, 0)'); assert.strictEqual(run('turns.length'), 0);
  run('turn(0, -1); turn(-1, 0); step(); step()');
  assert.strictEqual(run('body[0].x + "," + body[0].y + "," + lives'), '4,4,3');
});
test('moon-post: a careful pilot can land on moon after moon', () => {
  let crashes = 0;
  for (let i = 0; i < 20; i++) { const run = loadGame('moon-post'); assert.ok(play(run, 'moon-post', 600, "moon === 11 || state === 'over'")); assert.strictEqual(run('moon'), 11); crashes += 3 - run('ships'); }
  assert.ok(crashes <= 6, `${crashes} crashes in 200 landings`);
});
test('moon-post: doing nothing always ends in a bump, never a delivery', () => {
  for (let i = 0; i < 30; i++) { const run = loadGame('moon-post'); run("next(); for (let f = 0; f < 1200 && state === 'playing'; f++) update(1 / 60)"); assert.strictEqual(run('state'), 'crashed'); }
});
test('puddle-rally: races finish on both tracks, and laps cannot be skipped', () => {
  for (const q of ['', '?track=pond', '?drive=manual', '?rivals=0']) assert.ok(play(loadGame('puddle-rally', q), 'puddle-rally', 90, "state === 'finished'"), q);
  // Jumping straight across the grass must not count as going round
  const run = loadGame('puddle-rally'); play(run, 'puddle-rally', 6);
  const before = run('me.along');
  run('{ const p = road[wrap(me.i + N / 2)]; me.x = p.x; me.y = p.y; me.vx = me.vy = 0; } update(1 / 60)');
  assert.ok(Math.abs(run('me.along') - before) <= 65);
});

// ---- The Enchanted Forest: play whole games using only its rules (sections 1 to 6) ----
function loadForest(query = '') {
  const src = fs.readFileSync(path.join(GAMES, 'enchanted-forest', 'game.js'), 'utf8');
  const world = { location: { search: query }, URLSearchParams };
  vm.createContext(world);
  vm.runInContext(src.slice(0, src.indexOf('// ---- 7.')) + `
    function playForest() {
      const st = newGame(cfg, Math.random);
      const hidden = st.crown;
      while (st.status !== 'won' && st.rolls < 20000) {
        land(cfg, st, planMove(cfg, st, rollDie(cfg, Math.random)), Math.random);
        if (st.status === 'choosing-dress') chooseDress(cfg, st, 'pink');
      }
      return { won: st.status === 'won', fair: st.position === hidden && !cfg.sweetieSpaces.includes(hidden) && !cfg.shopSpaces.includes(hidden), rolls: st.rolls, dress: st.dress, found: st.collected.length, visits: st.santaVisits, extra: st.extraRolls };
    }`, world);
  return (code) => vm.runInContext(code, world);
}
test('enchanted-forest: every game can be won, at the lowest and highest of every setting and with silly values', () => {
  const g = games.find((x) => x.id === 'enchanted-forest');
  const queries = ['', '?' + g.params.map((p) => `${p.key}=banana`).join('&'), '?' + g.params.map((p) => `${p.key}=-99999`).join('&'), '?dice=2&crown=exact&sweets=8&needed=8'];
  for (const p of g.params) for (const v of p.options ? p.options.map((o) => o[0]) : p.type === 'color' ? ['#ff0000'] : [p.min, p.max]) queries.push(`?${p.key}=${v}`);
  for (const q of queries) {
    const run = loadForest(q);
    for (let i = 0; i < 100; i++) { const r = run('playForest()'); assert.ok(r.won && r.fair, `${q} ${JSON.stringify(r)}`); }
  }
});
test('enchanted-forest: normal settings match the Remix sliders, and the sliders really change the rules', () => {
  const g = games.find((x) => x.id === 'enchanted-forest');
  const names = { dice: 'DICE', speed: 'SPEED', needed: 'NEEDED', sweets: 'SWEETS', santa: 'SANTA * 100', gift: 'GIFT', crown: 'CROWN', dress: 'DRESS', glow: 'GLOW' };
  for (const p of g.params) assert.strictEqual(loadForest()(names[p.key]), p.value, p.key);
  const many = (q) => { const run = loadForest(q); return Array.from({ length: 300 }, () => run('playForest()')); };
  const rolls = (q) => many(q).reduce((t, r) => t + r.rolls, 0);
  assert.ok(rolls('?crown=easy') < rolls('?crown=helpful') && rolls('?crown=helpful') < rolls('?crown=exact'));
  assert.ok(many('?santa=0').every((r) => r.visits === 0));
  assert.ok(many('?santa=100&gift=3').every((r) => r.extra === r.visits * 3 && r.visits <= 4));
  assert.ok(many('?needed=2&crown=exact').every((r) => (r.found >= 2) === (r.dress === 'pink')));
  assert.strictEqual(loadForest('?sweets=8')('new Set(cfg.sweetieSpaces).size'), 8);
});
test('enchanted-forest: no child\'s name is built in, and the player\'s name is never put where the server can see it', () => {
  for (const f of ['index.html', 'game.js', 'styles.css']) assert.doesNotMatch(fs.readFileSync(path.join(GAMES, 'enchanted-forest', f), 'utf8'), /Emily|Smartie/i, f);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'play.js'), 'utf8'), /'#name=' \+ encodeURIComponent\(player\)/);
});

test('hedgehog-hop: every animal can be chosen, drawn and played', () => {
  const g = games.find((x) => x.id === 'hedgehog-hop');
  const ids = g.params.find((p) => p.key === 'animal').options.map((o) => o[0]);
  assert.deepStrictEqual([...loadGame('hedgehog-hop')('ANIMALS.map((a) => a.id)')], ids);
  for (const id of ids) {
    const run = loadGame('hedgehog-hop', `?animal=${id}`);
    assert.strictEqual(run('ANIMALS[chosen].id'), id);
    // A robot that jumps when a log is close should get well past the first few logs.
    const score = run(`jump(); let top = 0;
      for (let f = 0; f < 1500 && state === 'playing'; f++) { if (logs.some((l) => l.x > hero.x && l.x - hero.x < 75)) jump(); update(); draw(); top = score; } top`);
    assert.ok(score > 60, `${id} scored ${score}`);
  }
  assert.strictEqual(loadGame('hedgehog-hop', '?animal=banana')('ANIMALS[chosen].id'), 'hedgehog');
});

test('hedgehog-hop: animals keep their own colour unless it is remixed', () => {
  assert.strictEqual(loadGame('hedgehog-hop', '?animal=frog&colour=%238b5a2b')('colourOf(ANIMALS[chosen])'), '#4FA84A');
  assert.strictEqual(loadGame('hedgehog-hop', '?animal=frog&colour=%23ff0000')('colourOf(ANIMALS[chosen])'), '#ff0000');
});

/* ---- Rotten apples in Hedgehog Hop ---- */
test('hedgehog-hop: rotten apples only appear when switched on', () => {
  const count = (query, before = '') => loadGame('hedgehog-hop', query)(`${before}; let n = 0; restart(); hero.size = -999;
    for (let f = 0; f < 6000; f++) { update(); n += apples.filter((a) => a.rotten && !a.seen && (a.seen = true)).length; } n`);
  assert.strictEqual(count(''), 0);
  assert.strictEqual(count('?rotten=banana'), 0);
  assert.ok(count('?rotten=on') > 10);
  assert.ok(count('', 'rottenOn = true') > 10, 'the start-screen switch works too');
});

test('hedgehog-hop: a rotten apple means blast-off, then game over, for every animal', () => {
  for (let i = 0; i < 8; i++) {
    const run = loadGame('hedgehog-hop', '?rotten=on');
    run(`chosen = ${i}; restart(); score = 20; apples.push({ x: hero.x, y: hero.y - 20, rotten: true }); update(); draw();`);
    assert.strictEqual(run('state'), 'blastoff');
    assert.strictEqual(run('score'), 20, 'no points for a rotten apple');
    run('for (let f = 0; f < 200; f++) { jump(); update(); draw(); }');
    assert.strictEqual(run('state'), 'blastoff', 'tapping cannot skip or restart it');
    assert.ok(run('blast.y') < -40 && run('flames.length >= 0'), 'the animal has flown away');
    run('for (let f = 0; f < 60; f++) { update(); draw(); }');
    assert.strictEqual(run('state + ending'), 'overPfffft!');
    run('for (let f = 0; f < 40; f++) update(); jump();');
    assert.strictEqual(run('state + ending + blast.time'), 'playingBonk!250', 'you can play again');
  }
});

test('hedgehog-hop: good apples still score, and a careful player can always avoid the rotten ones', () => {
  const run = loadGame('hedgehog-hop');
  run('restart(); apples.push({ x: hero.x, y: hero.y - 20 }); update()');
  assert.strictEqual(run('state + score'), 'playing5');
  // Look ahead: try every moment to jump, keep the ones that miss everything, and take the middle one
  const careful = `(()=>{ if(!hero.onGround)return; const sim=(delay)=>{let y=FLOOR,vy=0,air=false;for(let f=1;f<=delay+60;f++){if(f===delay){vy=-JUMP}vy+=GRAVITY;y+=vy;if(y>=FLOOR){y=FLOOR;vy=0;if(f>delay)return f;}
 for(const l of logs){const x=l.x-SPEED*f;if(hero.x+27.2>x&&hero.x-27.2<x+l.w&&y>FLOOR-l.h)return 0}
 for(const a of apples)if(a.rotten&&Math.abs(a.x-SPEED*f-hero.x)<30&&Math.abs(a.y-(y-20))<34)return 0}return 1};
 const next=logs.find(l=>l.x+l.w>hero.x-28);if(!next)return;const reach=Math.floor((next.x-hero.x-27.2)/SPEED);const good=[];for(let d=1;d<=reach;d++)if(sim(d))good.push(d);
 const clears=good.filter(d=>next.x+next.w-SPEED*(d+36)<hero.x-27);const mid=clears[Math.floor(clears.length/2)];if(mid===1||(clears.length&&clears[clears.length-1]===1))jump();})()`;
  const survived = (query) => { let n = 0; for (let i = 0; i < 40; i++) { const g = loadGame('hedgehog-hop', query); n += g(`restart(); for (let f = 0; f < 2400 && state === 'playing'; f++) { ${careful}; update(); } state`) === 'playing'; } return n; };
  assert.strictEqual(survived(''), 40, 'without rotten apples');
  assert.ok(survived('?rotten=on') >= 39, 'with rotten apples');
});

/* ---- Hover Racer: the library game is the Studio starter with Remix settings ---- */
const HOVER_BOT = `if (state !== 'playing') { wait = 0; choose(); }
  { const ramp = things.find((t) => t.type === 'ramp' && !t.done && t.z < me.z + 1500);
    const bad = [...things.filter((t) => t.type === 'cone' && !t.done && t.z < me.z + 900), ...rivals.filter((r) => r.z < me.z + 500)].filter((o) => o.z > me.z).sort((a, b) => a.z - b.z)[0];
    const goal = ramp ? ramp.x : bad && Math.abs(bad.x - me.x) < 0.5 ? bad.x + (bad.x > 0 ? -0.6 : 0.6) : 0;
    keys.ArrowRight = me.x < goal - 0.04; keys.ArrowLeft = me.x > goal + 0.04; }
  update(); if (f % 40 === 0) draw();`;

test('hover-racer: matches the Studio starter, apart from the settings', () => {
  const rest = (code) => code.slice(code.indexOf('// Each ship is better at something.'));
  const library = fs.readFileSync(path.join(GAMES, 'hover-racer', 'game.js'), 'utf8');
  assert.strictEqual(rest(library), rest(fs.readFileSync(path.join(__dirname, '..', 'templates', 'racer.js'), 'utf8')), 'change both files together');
});

test('hover-racer: works at the lowest and highest of every setting, and with silly values', () => {
  const g = games.find((x) => x.id === 'hover-racer');
  const queries = ['?' + g.params.map((p) => `${p.key}=banana`).join('&')];
  for (const p of g.params) for (const v of p.options ? p.options.map((o) => o[0]) : p.type === 'color' ? ['%23ff0000'] : [p.min, p.max]) queries.push(`?${p.key}=${v}`);
  for (const q of queries) {
    const run = loadGame('hover-racer', q);
    run(`for (let f = 0; f < 3000; f++) { ${HOVER_BOT} }`);
    assert.ok(Number.isFinite(run('me.x + me.z + me.speed + score')) && run('me.z') > 0, q);
  }
});

test('hover-racer: a careful player can win', () => {
  assert.ok([1, 2, 3].some(() => { const run = loadGame('hover-racer'); return run(`choose(); for (let f = 0; f < 9000 && state === 'playing'; f++) { ${HOVER_BOT} } state`) === 'won'; }));
});
