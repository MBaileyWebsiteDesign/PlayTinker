// Caterpillar Crunch: a snake-style game with a happy ending.
// Eat leaves to grow. Eat enough and your caterpillar turns into a butterfly!
// Steer with the ARROW KEYS (or W A S D), or swipe.

// ---- 1. Settings you can remix (read from the web address) ----
const params = new URLSearchParams(location.search);
function num(key, normal, min, max) {          // read a number and keep it inside safe limits
  const n = parseFloat(params.get(key));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : normal;
}
const SPEED = num('speed', 6, 2, 14);          // squares moved every second
const LEAVES = num('leaves', 8, 3, 30);        // leaves needed to become a butterfly
const STONES = num('stones', 3, 0, 6);         // extra stones in each new garden
const LIVES = num('lives', 3, 1, 9);
const EDGES = params.get('edges') === 'fence' ? 'fence' : 'wrap';
const COLOUR = params.get('colour') || '#9B8AFB';

// ---- 2. The garden is a grid of squares ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const CELL = 40, COLS = 20, ROWS = 11, TOP = 60;   // TOP leaves room for the score
const same = (a, b) => a.x === b.x && a.y === b.y;

// ---- 3. The things in our game ----
let body = [];        // the caterpillar: a list of squares, head first
let oldTail = null;   // where the tail was one step ago (for smooth drawing)
let dir = { x: 1, y: 0 };
let turns = [];       // turns waiting to happen (see section 4)
let growing = 0;
let stones = [], leaf = null, flower = null;
let garden = 1, eaten = 0, score = 0, best = 0, lives = LIVES;
let state = 'ready';  // 'ready' | 'waiting' | 'playing' | 'bump' | 'butterfly' | 'over'
let stepTimer = 0;    // counts up to 1, then the caterpillar moves one square
let stateTime = 0, clock = 0;

// ---- 4. Controls: a short queue of turns ----
// If you press UP then LEFT very quickly, both turns are remembered and happen one after
// the other. Without the queue, fast turns would get lost and the game would feel unfair.
function turn(x, y) {
  if (state === 'ready' || state === 'over') { start(); return; }
  if (state === 'waiting') {
    if (x === -dir.x && y === -dir.y) body.reverse();   // facing the wrong way? Turn right round
    dir = { x, y }; stepTimer = 1; state = 'playing'; return;     // move straight away
  }
  if (state !== 'playing' || turns.length >= 2) return;
  const last = turns.length ? turns[turns.length - 1] : dir;
  if (x === last.x || y === last.y) return;             // already going that way, or straight back
  turns.push({ x, y });
}
const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) turn(...KEYS[e.code]); }
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) start(); }
});
let swipe = null;     // where the finger was when it last made a turn
canvas.addEventListener('pointerdown', (e) => { swipe = { x: e.clientX, y: e.clientY }; start(); });
addEventListener('pointermove', (e) => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
  swipe = { x: e.clientX, y: e.clientY };
  if (Math.abs(dx) > Math.abs(dy)) turn(Math.sign(dx), 0); else turn(0, Math.sign(dy));
});
addEventListener('pointerup', () => { swipe = null; });
addEventListener('pointercancel', () => { swipe = null; });

function start() {
  if (state !== 'ready' && !(state === 'over' && stateTime > 0.6)) return;
  garden = 1; eaten = 0; score = 0; lives = LIVES;
  newGarden();
}

// ---- 5. Making a garden ----
function newGarden() {
  placeCaterpillar();
  stones = [];
  const wanted = Math.min(30, (garden - 1) * STONES);
  for (let tries = 0; stones.length < wanted && tries < 400; tries++) {
    const s = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) };
    if (Math.abs(s.y - 5) < 2 || stones.some((o) => same(o, s))) continue;   // keep the start clear
    stones.push(s);
    if (!allReachable()) stones.pop();        // never trap a leaf behind stones
  }
  leaf = freeSquare(); flower = null;
}
function placeCaterpillar() {
  body = [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 3, y: 5 }];
  dir = { x: 1, y: 0 }; turns = []; growing = 0; stepTimer = 0; oldTail = null;
  setState('waiting');
}
// Spread out from one square like spilled water. If the water touches every empty square,
// then every leaf can be reached. Each empty square must also have two ways in or out,
// so the caterpillar never has to enter a dead end.
function allReachable() {
  const blocked = new Set(stones.map((s) => s.x + ',' + s.y));
  const open = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !blocked.has(x + ',' + y);
  const seen = new Set(['5,5']), todo = [[5, 5]];
  while (todo.length) {
    const [x, y] = todo.pop();
    const next = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => open(a, b));
    if (next.length < 2) return false;
    for (const [a, b] of next) if (!seen.has(a + ',' + b)) { seen.add(a + ',' + b); todo.push([a, b]); }
  }
  return seen.size === COLS * ROWS - stones.length;
}
function freeSquare() {
  const free = [];
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    const s = { x, y };
    if (![...body, ...stones, leaf, flower].some((o) => o && same(o, s))) free.push(s);
  }
  return free[Math.floor(Math.random() * free.length)] || null;
}
function setState(s) { state = s; stateTime = 0; }

// ---- 6. Update ----
function update(dt) {
  clock += dt; stateTime += dt;
  if (state === 'bump' && stateTime > 1.1) { if (lives > 0) placeCaterpillar(); else { best = Math.max(best, score); setState('over'); } }
  if (state === 'butterfly' && stateTime > 3) { garden++; eaten = 0; newGarden(); }
  if (state !== 'playing') return;
  if (flower && (flower.time -= dt) <= 0) flower = null;
  stepTimer += dt * Math.min(16, SPEED + (garden - 1) * 0.5);   // each garden is a little faster
  if (stepTimer >= 1) { stepTimer -= 1; step(); }
}

// ---- 7. One step: add a new head, take away the tail ----
function step() {
  if (turns.length) dir = turns.shift();
  const head = { x: body[0].x + dir.x, y: body[0].y + dir.y };
  if (EDGES === 'wrap') { head.x = (head.x + COLS) % COLS; head.y = (head.y + ROWS) % ROWS; }
  const outside = head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS;
  const solid = growing > 0 ? body : body.slice(0, -1);   // the tail moves away, unless we are growing
  if (outside || stones.some((s) => same(s, head)) || solid.some((b) => same(b, head))) {
    lives--; stepTimer = 0; setState('bump'); return;
  }
  oldTail = body[body.length - 1];
  body.unshift(head);                                     // new head...
  if (growing > 0) growing--; else body.pop();            // ...and the old tail goes (or we get longer)

  if (flower && same(head, flower)) { score += 5; flower = null; }
  if (leaf && same(head, leaf)) {
    score++; eaten++; growing++;
    if (eaten >= LEAVES) { score += 10; setState('butterfly'); return; }
    leaf = freeSquare();
    if (eaten % 4 === 0) { flower = freeSquare(); if (flower) flower.time = 7; }
  }
}

// ---- 8. Draw ----
const px = (x) => x * CELL + CELL / 2, py = (y) => TOP + y * CELL + CELL / 2;
function circle(x, y, r, colour) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function drawLeaf(x, y, size, colour) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6 + Math.sin(clock * 2) * 0.12);
  ctx.fillStyle = colour; ctx.strokeStyle = '#17401F'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-size, 0); ctx.quadraticCurveTo(0, -size, size, 0); ctx.quadraticCurveTo(0, size, -size, 0); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-size * 1.3, 0); ctx.lineTo(size * 0.6, 0); ctx.stroke();
  ctx.restore();
}
function drawGarden() {
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    ctx.fillStyle = (x + y) % 2 ? '#7CC576' : '#86CE80'; ctx.fillRect(x * CELL, TOP + y * CELL, CELL, CELL);
  }
  if (EDGES === 'fence') { ctx.strokeStyle = '#7A4A26'; ctx.lineWidth = 8; ctx.strokeRect(4, TOP + 4, W - 8, H - TOP - 8); }
  for (const s of stones) {
    circle(px(s.x), py(s.y) + 3, 17, '#4F5B66'); circle(px(s.x), py(s.y), 16, '#8D99A6'); circle(px(s.x) - 5, py(s.y) - 5, 5, '#B9C3CD');
  }
  if (leaf && state !== 'butterfly') drawLeaf(px(leaf.x), py(leaf.y), 17, '#D7F25C');
  if (flower && (flower.time > 2 || Math.sin(clock * 8) > -0.3)) {
    for (let i = 0; i < 6; i++) circle(px(flower.x) + Math.cos(i * 1.047) * 9, py(flower.y) + Math.sin(i * 1.047) * 9, 6, '#FFFFFF');
    circle(px(flower.x), py(flower.y), 6, '#FF9842');
  }
}
function drawCaterpillar() {
  // Slide each part smoothly from its last square to its new one
  const slide = state === 'playing' ? Math.min(1, stepTimer) : 1;
  ctx.save(); ctx.beginPath(); ctx.rect(0, TOP, W, H - TOP); ctx.clip();
  const shakeX = state === 'bump' ? Math.sin(stateTime * 40) * Math.max(0, 5 - stateTime * 10) : 0;
  for (let i = body.length - 1; i >= 0; i--) {
    const from = body[i + 1] || oldTail || body[i];        // each part comes from where the next one is now
    let dx = body[i].x - from.x, dy = body[i].y - from.y;
    if (Math.abs(dx) > 1) dx = -Math.sign(dx);             // it went off one side and came back on the other
    if (Math.abs(dy) > 1) dy = -Math.sign(dy);
    const x = px(body[i].x - dx * (1 - slide)) + shakeX, y = py(body[i].y - dy * (1 - slide));
    for (const ox of [0, x > W - CELL ? -W : x < CELL ? W : 0]) for (const oy of [0, y > H - CELL ? TOP - H : y < TOP + CELL ? H - TOP : 0]) {
      if (EDGES === 'fence' && (ox || oy)) continue;
      if (i === 0) drawHead(x + ox, y + oy, dx, dy);
      else { circle(x + ox, y + oy, 17, '#172B45'); circle(x + ox, y + oy, 14.5, COLOUR); if (i % 2) { ctx.globalAlpha = 0.35; circle(x + ox, y + oy, 9, '#fff'); ctx.globalAlpha = 1; } }
    }
  }
  ctx.restore();
}
function drawHead(x, y, dx, dy) {
  ctx.strokeStyle = '#172B45'; ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x + dy * side * 7, y + dx * side * 7); ctx.lineTo(x + dx * 20 + dy * side * 11, y + dy * 20 + dx * side * 11); ctx.stroke();
    circle(x + dx * 20 + dy * side * 11, y + dy * 20 + dx * side * 11, 3.5, '#172B45');
  }
  circle(x, y, 19, '#172B45'); circle(x, y, 16.5, COLOUR);
  for (const side of [-1, 1]) {
    const ex = x + dx * 6 + dy * side * 7, ey = y + dy * 6 + dx * side * 7;
    circle(ex, ey, 5.5, '#fff');
    if (state === 'bump') { ctx.fillStyle = '#172B45'; ctx.fillRect(ex - 4, ey - 1, 8, 2.5); } else circle(ex + dx * 2, ey + dy * 2, 2.8, '#172B45');
  }
}
function drawButterfly(t) {
  const x = W / 2 + Math.sin(t * 2.4) * 60, y = 340 - t * 65, flap = 0.35 + Math.abs(Math.sin(t * 7)) * 0.65;
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(x, y); ctx.scale(side * flap, 1);
    ctx.strokeStyle = '#172B45'; ctx.lineWidth = 4;
    for (const [ex, ey, rx, ry, c] of [[38, -22, 36, 30, COLOUR], [30, 24, 26, 24, '#FF9842']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    circle(42, -24, 11, '#fff'); ctx.restore();
  }
  ctx.fillStyle = '#172B45'; ctx.beginPath(); ctx.ellipse(x, y, 7, 34, 0, 0, Math.PI * 2); ctx.fill();
}
function text(words, x, y, size, colour, align) {
  ctx.font = '600 ' + size + 'px Fredoka, sans-serif'; ctx.fillStyle = colour; ctx.textAlign = align || 'left'; ctx.fillText(words, x, y); ctx.textAlign = 'left';
}
function drawScore() {
  ctx.fillStyle = '#17401F'; ctx.fillRect(0, 0, W, TOP);
  text('Score ' + score, 18, 41, 30, '#fff');
  text('Garden ' + garden, 210, 41, 30, '#D7F25C');
  text('Leaves ' + eaten + ' / ' + LEAVES, 395, 41, 30, '#fff');
  text('♥ ' + Math.max(0, lives), W - 18, 41, 30, '#FFB3A8', 'right');
}
function banner(title, line) {
  ctx.fillStyle = 'rgba(15,45,22,0.8)'; ctx.fillRect(0, 170, W, 160);
  text(title, W / 2, 242, 50, '#fff', 'center'); text(line, W / 2, 295, 28, '#D7F25C', 'center');
}
function draw() {
  drawGarden();
  if (state === 'butterfly') { drawButterfly(stateTime); text('You grew into a butterfly!', W / 2, 440, 40, '#17401F', 'center'); } else if (body.length) drawCaterpillar();
  drawScore();
  if (state === 'ready') banner('Caterpillar Crunch', 'Press SPACE or tap to start');
  if (state === 'waiting') text('Press an arrow key or swipe to go', W / 2, 440, 32, '#17401F', 'center');
  if (state === 'over') banner('Score ' + score + '   Best ' + best, 'Press SPACE or tap to try again');
}

// ---- 9. The game loop ----
// Screens refresh at different speeds, so we measure real time and always update in
// steps of 1/60 of a second. The game runs at the same speed on every computer.
let before = 0, spare = 0;
function loop(now) {
  spare = Math.min(0.1, spare + (now - before) / 1000 || 0); before = now;
  while (spare >= 1 / 60) { update(1 / 60); spare -= 1 / 60; }
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
