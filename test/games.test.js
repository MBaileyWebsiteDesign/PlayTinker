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
    for (const p of g.params) {
      assert.ok(p.key && p.label && p.hint, JSON.stringify(p));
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
