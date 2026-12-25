// Moon Post: a lander-style game. You are the moon's postal worker.
// Land gently on a pad to deliver each parcel, before your fuel runs out.
// UP or SPACE fires the engine. LEFT and RIGHT steer. On a touch screen, hold the
// left, middle or right of the screen (two fingers at once is fine).

// ---- 1. Settings you can remix (read from the web address) ----
const params = new URLSearchParams(location.search);
function num(key, normal, min, max) {          // read a number and keep it inside safe limits
  const n = parseFloat(params.get(key));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : normal;
}
const GRAVITY = num('gravity', 3, 1, 7) * 10;       // how hard the moon pulls you down
const ENGINE = num('engine', 9, 8, 20) * 10;        // how hard the engine pushes
const FUEL = num('fuel', 100, 40, 300);             // fuel for each parcel
const SAFE_SPEED = num('safe', 45, 20, 100);        // land slower than this
const TILT = params.get('steer') === 'tilt';        // true = the ship turns like a real rocket
const COLOUR = params.get('colour') || '#FF9842';

// ---- 2. Set up the drawing area ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const GAP = 20;                                     // the ground has a point every 20 pixels
const FOOT = 17, LEGS = 24;                         // the ship's feet: how far out, how far down

// ---- 3. The things in our game ----
let ship = { x: W / 2, y: 90, vx: 0, vy: 0, angle: 0, fuel: FUEL };
let ground = [], pads = [], puffs = [];
let moon = 1, score = 0, best = 0, ships = 3;
let state = 'ready';                                // 'ready' | 'playing' | 'landed' | 'crashed' | 'over'
let message = '', stateTime = 0, clock = 0;
const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * 380, r: Math.random() * 1.6 + 0.5 }));

// ---- 4. Controls: keyboard and touch both fill in the same three answers ----
const keys = {}, fingers = new Map();
const pressing = {
  left: () => !!(keys.ArrowLeft || keys.KeyA) || [...fingers.values()].includes('left'),
  right: () => !!(keys.ArrowRight || keys.KeyD) || [...fingers.values()].includes('right'),
  engine: () => !!(keys.ArrowUp || keys.KeyW || keys.Space) || [...fingers.values()].includes('engine'),
};
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if (!e.repeat && ['Space', 'Enter', 'ArrowUp'].includes(e.code) && next()) return;
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; fingers.clear(); });
function zone(e) {
  const box = canvas.getBoundingClientRect(), across = (e.clientX - box.left) / box.width;
  return across < 0.3 ? 'left' : across > 0.7 ? 'right' : 'engine';
}
canvas.addEventListener('pointerdown', (e) => { if (!next()) fingers.set(e.pointerId, zone(e)); });
addEventListener('pointermove', (e) => { if (fingers.has(e.pointerId)) fingers.set(e.pointerId, zone(e)); });
addEventListener('pointerup', (e) => fingers.delete(e.pointerId));
addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));

// Move on from a message screen. Returns true if it did something.
function next() {
  if (state === 'playing') return false;
  if (stateTime < 0.6 && state !== 'ready') return true;        // a short pause, so nobody skips by accident
  if (state === 'ready' || state === 'over') { moon = 1; score = 0; ships = 3; newMoon(); }
  else if (state === 'landed') { moon++; newMoon(); }
  else if (ships > 0) launch();                                 // same moon, new ship
  else { best = Math.max(best, score); setState('over'); }
  return true;
}
function setState(s) { state = s; stateTime = 0; }

// ---- 5. Making a moon ----
function newMoon() {
  // Hills: add a slow wave and a quick wave together, starting at random places
  const a = Math.random() * 6, b = Math.random() * 6;
  ground = [];
  for (let i = 0; i <= W / GAP; i++) ground.push(395 + Math.sin(i * 0.33 + a) * 38 + Math.sin(i * 0.9 + b) * 22);
  // Two pads: a wide one, and a small one worth double. Later moons have smaller pads.
  const wide = Math.max(4, 7 - Math.floor((moon - 1) / 2)), small = Math.max(3, wide - 2);
  const swap = Math.random() < 0.5;
  pads = [];
  addPad(swap ? small : wide, 2, 18, swap ? 2 : 1);
  addPad(swap ? wide : small, 22, 38, swap ? 1 : 2);
  launch();
}
function addPad(size, from, to, times) {
  const i = from + Math.floor(Math.random() * (to - from - size + 1));
  const y = Math.min(420, ground[i + Math.floor(size / 2)]);
  for (let k = i; k <= i + size; k++) ground[k] = y;            // make the ground flat here
  pads.push({ x1: i * GAP, x2: (i + size) * GAP, y, times });
}
function launch() {
  ship = { x: W / 2, y: 90, vx: Math.random() < 0.5 ? -15 : 15, vy: 0, angle: 0, fuel: FUEL };
  puffs = []; setState('playing');
}
function groundAt(x) {                                          // height of the ground between two points
  const i = Math.max(0, Math.min(ground.length - 2, Math.floor(x / GAP))), part = x / GAP - i;
  return ground[i] * (1 - part) + ground[i + 1] * part;
}
// Later moons pull a little harder, but never so hard that the engine can't win
const gravityNow = () => Math.min(GRAVITY * (1 + (moon - 1) * 0.06), ENGINE * 0.75);
const speedNow = () => Math.hypot(ship.vx, ship.vy);

// ---- 6. Update: forces change speed, speed changes position ----
function update(dt) {
  clock += dt; stateTime += dt;
  puffs.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
  puffs = puffs.filter((p) => p.life > 0);
  if (state !== 'playing') return;

  ship.vy += gravityNow() * dt;                                 // gravity never stops pulling
  const steer = (pressing.right() ? 1 : 0) - (pressing.left() ? 1 : 0);
  if (TILT) {
    ship.angle = Math.max(-1.4, Math.min(1.4, ship.angle + steer * 2.2 * dt));
  } else {
    if (steer && ship.fuel > 0) { ship.vx += steer * ENGINE * 0.5 * dt; ship.fuel -= 4 * dt; puff(-steer * 20, -4, -steer * 90, 0, 0.25); }
    ship.angle += (steer * 0.18 - ship.angle) * 0.12;           // just a little lean, for looks
  }
  if (pressing.engine() && ship.fuel > 0) {
    const a = TILT ? ship.angle : 0;                            // push the way the ship is pointing
    ship.vx += Math.sin(a) * ENGINE * dt;
    ship.vy -= Math.cos(a) * ENGINE * dt;
    ship.fuel -= 12 * dt;
    puff(-Math.sin(a) * 22, Math.cos(a) * 22, -Math.sin(a) * 160, Math.cos(a) * 160, 0.4);
  }
  ship.fuel = Math.max(0, ship.fuel);
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  if (ship.x < 20 || ship.x > W - 20) { ship.x = Math.max(20, Math.min(W - 20, ship.x)); ship.vx = 0; }
  if (ship.y < 80) { ship.y = 80; ship.vy = Math.max(0, ship.vy); }

  // Has a foot (or the middle) touched the ground?
  if ([-FOOT, 0, FOOT].some((f) => ship.y + LEGS >= groundAt(ship.x + f))) touchDown();
}
function puff(x, y, vx, vy, life) {
  puffs.push({ x: ship.x + x, y: ship.y + y, vx: vx + (Math.random() - 0.5) * 40, vy: vy + (Math.random() - 0.5) * 40, life, size: 5 + Math.random() * 5 });
}

// ---- 7. Touching down: three questions ----
function touchDown() {
  const pad = pads.find((p) => ship.x - FOOT >= p.x1 - 4 && ship.x + FOOT <= p.x2 + 4);   // 4 pixels of kindness
  const speed = Math.round(speedNow());
  let problem = '';
  if (!pad) problem = 'You missed the landing pad';
  else if (speed > SAFE_SPEED) problem = 'Too fast! Your speed was ' + speed + ', keep it under ' + SAFE_SPEED;
  else if (TILT && Math.abs(ship.angle) > 0.3) problem = 'Too tilted! Land with your feet down';

  if (problem) {
    ships--; message = problem; setState('crashed');
    for (let i = 0; i < 26; i++) puff(0, 0, Math.cos(i) * 110, Math.sin(i) * 110, 0.9);
  } else {
    ship.y = pad.y - LEGS; ship.angle = 0;
    const points = (50 + Math.round(ship.fuel / FUEL * 50)) * pad.times;       // saving fuel earns more
    score += points; message = '+' + points + ' points' + (pad.times > 1 ? ' (small pad, double!)' : ''); setState('landed');
  }
}

// ---- 8. Draw ----
function circle(x, y, r, colour) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function text(words, x, y, size, colour, align) {
  ctx.font = '600 ' + size + 'px Fredoka, sans-serif'; ctx.fillStyle = colour; ctx.textAlign = align || 'left'; ctx.fillText(words, x, y); ctx.textAlign = 'left';
}
function drawMoon() {
  ctx.fillStyle = '#0E1533'; ctx.fillRect(0, 0, W, H);
  stars.forEach((s) => circle(s.x, s.y, s.r, '#C9D3FF'));
  circle(650, 160, 46, '#2D7DD2'); circle(636, 148, 15, '#5DBB63'); circle(668, 172, 19, '#5DBB63');   // home!
  if (!ground.length) return;
  ctx.fillStyle = '#B9B4D0'; ctx.strokeStyle = '#EDEAFB'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-9, H + 9); ground.forEach((y, i) => ctx.lineTo(i * GAP, y)); ctx.lineTo(W + 9, H + 9); ctx.closePath(); ctx.fill(); ctx.stroke();
  for (const p of pads) {
    const mid = (p.x1 + p.x2) / 2;
    ctx.fillStyle = '#21B6AB'; ctx.fillRect(p.x1, p.y - 4, p.x2 - p.x1, 12);
    circle(p.x1 + 4, p.y - 6, 5, '#FFD24A'); circle(p.x2 - 4, p.y - 6, 5, '#FFD24A');
    text(p.times > 1 ? '×2' : 'POST', mid, p.y + 35, 25, '#172B45', 'center');
  }
}
function drawParcel(x, y) {
  ctx.fillStyle = '#C98B4F'; ctx.fillRect(x - 9, y - 8, 18, 16); ctx.fillStyle = '#fff'; ctx.fillRect(x - 2, y - 8, 4, 16);
}
function drawShip() {
  puffs.forEach((p) => { ctx.globalAlpha = Math.min(1, p.life * 3); circle(p.x, p.y, p.size, p.life > 0.25 ? '#FFD24A' : '#FF7A45'); });
  ctx.globalAlpha = 1;
  if (state === 'crashed' || state === 'over') { if (state === 'crashed') drawParcel(ship.x, ship.y + 12); return; }   // the parcel always survives
  ctx.save(); ctx.translate(ship.x, ship.y); ctx.rotate(ship.angle);
  ctx.strokeStyle = '#EDEAFB'; ctx.lineWidth = 4;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 9, 8); ctx.lineTo(s * FOOT, LEGS - 2); ctx.moveTo(s * FOOT - 6, LEGS - 2); ctx.lineTo(s * FOOT + 6, LEGS - 2); ctx.stroke(); }
  if (state === 'playing') drawParcel(0, 16);
  ctx.fillStyle = COLOUR; ctx.beginPath(); ctx.ellipse(0, -4, 19, 17, 0, 0, Math.PI * 2); ctx.fill();
  circle(0, -7, 10, '#172B45'); circle(0, -7, 8, '#BDEBFF'); circle(-3, -10, 2.5, '#fff');
  ctx.restore();
  if (state === 'landed') { const pad = pads.find((p) => ship.x >= p.x1 - 20 && ship.x <= p.x2 + 20); drawParcel(ship.x + (pad && ship.x > (pad.x1 + pad.x2) / 2 ? -32 : 32), ship.y + LEGS - 12); }
}
function drawDials() {
  ctx.fillStyle = 'rgba(8,12,32,0.8)'; ctx.fillRect(0, 0, W, 54);
  text('Fuel', 16, 37, 28, '#fff');
  ctx.fillStyle = '#39406B'; ctx.fillRect(80, 16, 130, 24);
  const part = ship.fuel / FUEL;
  ctx.fillStyle = part > 0.25 ? '#21B6AB' : '#FF7A45'; ctx.fillRect(80, 16, 130 * part, 24);
  // Words as well as colours, so everyone can read the dial
  const ok = speedNow() <= SAFE_SPEED;
  text('Speed ' + Math.round(speedNow()) + (ok ? ' ✓ safe' : ' ✗ too fast'), 228, 37, 28, ok ? '#7CF0D8' : '#FFB08A');
  text('Moon ' + moon, 660, 37, 28, '#fff', 'right'); text('Ships ' + ships, W - 16, 37, 28, '#fff', 'right');
}
function banner(title, line, hint) {
  ctx.fillStyle = 'rgba(8,12,32,0.82)'; ctx.fillRect(0, 130, W, 190);
  text(title, W / 2, 194, 48, '#fff', 'center'); text(line, W / 2, 243, 28, '#FFD24A', 'center'); text(hint, W / 2, 292, 26, '#C9D3FF', 'center');
}
function draw() {
  drawMoon(); drawDials();
  if (state !== 'ready') drawShip();
  if (state === 'playing' && moon === 1 && stateTime < 5) text('Hold: ◀ left      ▲ engine      right ▶', W / 2, H - 12, 26, '#172B45', 'center');
  if (state === 'ready') banner('Moon Post', 'Land gently to deliver each parcel', 'Press SPACE or tap to start');
  if (state === 'landed' && stateTime > 0.6) banner('Delivered!', message, 'Press SPACE or tap for the next moon');
  if (state === 'crashed' && stateTime > 0.6) banner('Bump!', message, 'Press SPACE or tap to carry on');
  if (state === 'over') banner('Score ' + score + '   Best ' + best, 'You reached moon ' + moon, 'Press SPACE or tap to play again');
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
