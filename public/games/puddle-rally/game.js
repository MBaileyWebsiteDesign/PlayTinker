// Puddle Rally: a top-down racing game around a rainy park.
// Your car drives itself forward. Steer with LEFT and RIGHT, brake with DOWN.
// On a touch screen, hold the left or right half of the screen to steer.

// ---- 1. Settings you can remix (read from the web address) ----
const params = new URLSearchParams(location.search);
function num(key, normal, min, max) {          // read a number and keep it inside safe limits
  const n = parseFloat(params.get(key));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : normal;
}
const TOP_SPEED = num('speed', 180, 100, 320);      // your fastest speed, in pixels a second
const GRIP = num('grip', 7, 1, 12);                 // low = slidy, high = sticky
const RIVALS = num('rivals', 3, 0, 5);              // how many cars you race
const RIVAL_SPEED = num('rivalspeed', 85, 50, 120); // how fast they are, as a % of your speed
const LAPS = num('laps', 3, 1, 9);
const TRACK = params.get('track') === 'pond' ? 'pond' : 'park';
const AUTO = params.get('drive') !== 'manual';      // manual = hold UP to go
const COLOUR = params.get('colour') || '#9B8AFB';

// ---- 2. Set up the drawing area ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const ROAD = 84;                                    // how wide the road is

// ---- 3. The track: a few dots joined by a smooth curve ----
const DOTS = {
  park: [[95, 280], [120, 135], [265, 105], [400, 195], [540, 108], [690, 120], [712, 255], [612, 335], [680, 440], [520, 446], [400, 335], [270, 440], [115, 420]],
  pond: [[100, 280], [150, 135], [330, 105], [530, 110], [690, 170], [705, 330], [590, 438], [400, 400], [220, 440]],
}[TRACK];
const road = [];                                    // points every 5 pixels along the middle of the road
const SPACING = 5;
(function buildRoad() {
  const at = (i) => DOTS[(i + DOTS.length) % DOTS.length];
  let last = null;
  for (let i = 0; i < DOTS.length; i++) for (let t = 0; t < 1; t += 0.005) {
    // This sum (a Catmull-Rom curve) bends smoothly through dots b and c, using a and d as guides
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const curve = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
    const p = { x: curve(0), y: curve(1) };
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= SPACING) { road.push(p); last = p; }
  }
})();
const N = road.length, LAP = N * SPACING;
const wrap = (i) => ((Math.round(i) % N) + N) % N;
const directionAt = (i) => { const a = road[wrap(i - 2)], b = road[wrap(i + 2)]; return Math.atan2(b.y - a.y, b.x - a.x); };
// A spot on the road: how far along (pixels), and how far to one side of the middle
function spot(along, side) {
  const p = road[wrap(along / SPACING)], d = directionAt(along / SPACING);
  return { x: p.x - Math.sin(d) * side, y: p.y + Math.cos(d) * side, d };
}
const angleGap = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

const puddles = [[0.17, 14], [0.46, -14], [0.78, 12]].map(([part, side]) => ({ ...spot(part * LAP, side), r: 20 }));
const boosts = [[0.08, -8], [0.62, 6]].map(([part, side]) => ({ ...spot(part * LAP, side), r: 20 }));
const trees = [];
for (let i = 0; i < 400 && trees.length < 26; i++) {
  const t = { x: Math.random() * W, y: 70 + Math.random() * (H - 80), r: 13 + Math.random() * 8 };
  if (road.every((p) => Math.hypot(p.x - t.x, p.y - t.y) > ROAD / 2 + t.r + 6) && trees.every((o) => Math.hypot(o.x - t.x, o.y - t.y) > 34)) trees.push(t);
}

// ---- 4. The things in our game ----
let me, rivals = [], splashes = [];
let round = 1, raceTime = 0, bestTime = 0, place = 1;
let state = 'ready';                                // 'ready' | 'countdown' | 'racing' | 'finished'
let stateTime = 0, clock = 0, note = '', noteTime = 0;
const RIVAL_COLOURS = ['#E8423F', '#FFD24A', '#2D7DD2', '#FFFFFF', '#FF9842'];

function lineUp() {
  const s = spot(-30, 18);
  me = { x: s.x, y: s.y, angle: s.d, vx: 0, vy: 0, speed: 0, i: wrap(-30 / SPACING), along: -30, boost: 0, wet: 0, lost: 0, backwards: 0 };
  rivals = [];
  for (let k = 0; k < RIVALS; k++) rivals.push({ along: -30 - Math.floor((k + 1) / 2) * 45, side: k % 2 ? 18 : -18, lane: [-20, 22, 2, -8, 12][k], speed: 0, skill: 1 - k * 0.04, colour: RIVAL_COLOURS[k], number: k + 2, done: false });
  splashes = []; raceTime = 0; note = ''; noteTime = 0;
}
lineUp();

// ---- 5. Controls ----
const keys = {}, fingers = new Map();
const steering = () => {
  const f = [...fingers.values()];
  return (keys.ArrowRight || keys.KeyD || f.includes('right') ? 1 : 0) - (keys.ArrowLeft || keys.KeyA || f.includes('left') ? 1 : 0);
};
addEventListener('keydown', (e) => {
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) next();
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; fingers.clear(); });
const half = (e) => { const b = canvas.getBoundingClientRect(); return e.clientX - b.left < b.width / 2 ? 'left' : 'right'; };
canvas.addEventListener('pointerdown', (e) => { if (!next()) fingers.set(e.pointerId, half(e)); });
addEventListener('pointermove', (e) => { if (fingers.has(e.pointerId)) fingers.set(e.pointerId, half(e)); });
addEventListener('pointerup', (e) => fingers.delete(e.pointerId));
addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));
function next() {
  if (state === 'ready' || (state === 'finished' && stateTime > 1)) {
    if (state === 'finished' && place === 1) round++;       // win, and the next race is a bit faster
    lineUp(); setState('countdown'); return true;
  }
  return state === 'finished';
}
function setState(s) { state = s; stateTime = 0; }
function say(words) { note = words; noteTime = 1.6; }

// ---- 6. Update ----
function update(dt) {
  clock += dt; stateTime += dt; noteTime -= dt;
  splashes.forEach((s) => { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; }); splashes = splashes.filter((s) => s.life > 0);
  if (state === 'countdown' && stateTime > 3) setState('racing');
  if (state === 'racing') { raceTime += dt; driveMe(dt); }
  if (state === 'racing' || state === 'finished') rivals.forEach((r) => driveRival(r, dt));
  if (state === 'racing') {
    bumps();
    place = 1 + rivals.filter((r) => r.along > me.along).length;
    if (me.along >= LAPS * LAP) { bestTime = bestTime ? Math.min(bestTime, raceTime) : raceTime; setState('finished'); }
  }
}

// ---- 7. Driving: where you point and where you slide are different ----
function driveMe(dt) {
  const middle = road[me.i], offRoad = Math.hypot(me.x - middle.x, me.y - middle.y) > ROAD / 2 + 4;
  const go = AUTO || keys.ArrowUp || keys.KeyW || fingers.size > 0, brake = keys.ArrowDown || keys.KeyS;
  me.boost = Math.max(0, me.boost - dt); me.wet = Math.max(0, me.wet - dt);
  let target = go ? TOP_SPEED : 0;
  if (me.boost > 0) target *= 1.35;
  if (offRoad) target *= 0.45;                              // grass is slow
  if (brake) target *= 0.3;
  me.speed += (target - me.speed) * (target > me.speed ? 1.6 : 3) * dt;
  me.angle += steering() * 3.3 * Math.min(1, me.speed / 70) * dt;

  // GRIP decides how quickly your slide turns into the direction you are pointing
  const grip = Math.min(1, (me.wet > 0 ? GRIP * 0.25 : GRIP) * dt);
  me.vx += (Math.cos(me.angle) * me.speed - me.vx) * grip;
  me.vy += (Math.sin(me.angle) * me.speed - me.vy) * grip;
  me.x = Math.max(14, Math.min(W - 14, me.x + me.vx * dt));
  me.y = Math.max(68, Math.min(H - 14, me.y + me.vy * dt));

  for (const p of puddles) if (Math.hypot(me.x - p.x, me.y - p.y) < p.r + 6) {
    if (me.wet <= 0) { me.speed *= 0.8; for (let k = 0; k < 12; k++) splashes.push({ x: p.x, y: p.y, vx: Math.cos(k) * 90, vy: Math.sin(k) * 90, life: 0.5 }); }
    me.wet = 0.5;
  }
  for (const b of boosts) if (Math.hypot(me.x - b.x, me.y - b.y) < b.r + 6) me.boost = 1;
  followRoad(dt);
}

// ---- 8. How far round am I? ----
// We only look at road points close to the last one. That means you can't win by driving
// across the grass to the finish line: you have to go all the way round.
function followRoad(dt) {
  let nearest = 0, closest = Infinity;
  for (let k = -12; k <= 12; k++) {
    const p = road[wrap(me.i + k)], d = Math.hypot(me.x - p.x, me.y - p.y);
    if (d < closest) { closest = d; nearest = k; }
  }
  me.i = wrap(me.i + nearest); me.along += nearest * SPACING;
  me.lost = closest > ROAD * 0.8 ? me.lost + dt : 0;
  me.backwards = Math.abs(angleGap(me.angle, directionAt(me.i))) > 2 ? me.backwards + dt : 0;
  if (me.lost > 1.2 || me.backwards > 2.5) {                // lost? Pop back onto the road
    const p = road[me.i]; me.x = p.x; me.y = p.y; me.angle = directionAt(me.i);
    me.vx = me.vy = 0; me.speed = 40; me.lost = me.backwards = 0; say('Back on the road!');
  } else if (me.backwards > 0.7) say('Turn around!');
}

// ---- 9. Rivals follow the road, and slow down for bends ----
function driveRival(r, dt) {
  const bend = Math.abs(angleGap(directionAt(r.along / SPACING + 14), directionAt(r.along / SPACING)));
  // Keep it close: rivals ahead ease off a little, rivals behind try a little harder
  const catchUp = Math.max(-0.12, Math.min(0.1, (me.along - r.along) / 1500));
  let target = TOP_SPEED * RIVAL_SPEED / 100 * r.skill * (1 + (round - 1) * 0.04) * (1 + catchUp) * (1 - Math.min(0.3, bend * 0.25));
  if (r.along > LAPS * LAP + 60) target = 0;                // stop after the finish line
  r.speed += (target - r.speed) * 1.6 * dt;
  r.along += r.speed * dt;
  r.side += (r.lane - r.side) * 0.8 * dt;
  const s = spot(r.along, r.side);
  if (r.x === undefined) Object.assign(r, { x: s.x, y: s.y, angle: s.d });
  r.x += (s.x - r.x) * 0.3; r.y += (s.y - r.y) * 0.3; r.angle += angleGap(s.d, r.angle) * 0.2;
}
function bumps() {
  for (const r of rivals) {
    const dx = me.x - r.x, dy = me.y - r.y, d = Math.hypot(dx, dy) || 1;
    if (d < 25) { me.x += dx / d * (25 - d); me.y += dy / d * (25 - d); me.speed *= 0.985; r.speed *= 0.985; }
  }
}

// ---- 10. Draw ----
function circle(x, y, r, colour) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function text(words, x, y, size, colour, align) {
  ctx.font = '600 ' + size + 'px Fredoka, sans-serif'; ctx.fillStyle = colour; ctx.textAlign = align || 'left'; ctx.fillText(words, x, y); ctx.textAlign = 'left';
}
function line(width, colour, dash) {
  ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.setLineDash(dash || []); ctx.lineJoin = 'round';
  ctx.beginPath(); road.forEach((p) => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
}
function drawPark() {
  ctx.fillStyle = '#6DBB6A'; ctx.fillRect(0, 0, W, H);
  line(ROAD + 12, '#F6EBD2'); line(ROAD, '#59616F'); line(3, '#C9CED8', [14, 16]);
  // chequered start line
  const s = spot(0, 0); ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.d);
  for (let a = 0; a < 2; a++) for (let b = 0; b < 12; b++) { ctx.fillStyle = (a + b) % 2 ? '#172B45' : '#fff'; ctx.fillRect(a * 7 - 7, b * 7 - ROAD / 2, 7, 7); }
  ctx.restore();
  for (const p of puddles) { ctx.fillStyle = '#7CC4F0'; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r + 4, p.r - 3, p.d, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#D9F1FF'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(p.x, p.y, 11, 6, p.d, 0, Math.PI * 2); ctx.stroke(); }
  for (const b of boosts) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.d); ctx.strokeStyle = '#FFD24A'; ctx.lineWidth = 6;
    for (const x of [-12, 0, 12]) { ctx.beginPath(); ctx.moveTo(x - 5, -12); ctx.lineTo(x + 5, 0); ctx.lineTo(x - 5, 12); ctx.stroke(); } ctx.restore();
  }
  for (const t of trees) { circle(t.x + 3, t.y + 4, t.r, 'rgba(23,64,31,.35)'); circle(t.x, t.y, t.r, '#2F7D3B'); circle(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, '#4DA355'); }
}
function drawCar(x, y, angle, colour, number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = '#172B45';
  for (const [wx, wy] of [[-11, -11], [7, -11], [-11, 7], [7, 7]]) ctx.fillRect(wx, wy, 8, 4);
  ctx.beginPath(); ctx.roundRect(-18, -10, 36, 20, 7); ctx.fill();
  ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(-16, -8, 32, 16, 5); ctx.fill();
  ctx.fillStyle = '#BDEBFF'; ctx.fillRect(5, -6, 5, 12);
  if (number) { ctx.rotate(-angle); circle(0, 0, 7.5, '#fff'); text(String(number), 0, 4.5, 13, '#172B45', 'center'); }
  ctx.restore();
}
function drawCars() {
  for (const r of rivals) { const s = r.x === undefined ? spot(r.along, r.side) : r; drawCar(s.x, s.y, r.x === undefined ? s.d : r.angle, r.colour, r.number); }
  if (me.boost > 0) circle(me.x - Math.cos(me.angle) * 22, me.y - Math.sin(me.angle) * 22, 7 + Math.sin(clock * 40) * 2, '#FF9842');
  drawCar(me.x, me.y, me.angle, COLOUR);
  // An arrow above your car, so you can always find it
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#172B45'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(me.x - 9, me.y - 36); ctx.lineTo(me.x + 9, me.y - 36); ctx.lineTo(me.x, me.y - 23); ctx.closePath(); ctx.stroke(); ctx.fill();
  splashes.forEach((s) => { ctx.globalAlpha = s.life * 2; circle(s.x, s.y, 5, '#D9F1FF'); }); ctx.globalAlpha = 1;
}
const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
function drawScore() {
  ctx.fillStyle = '#172B45'; ctx.fillRect(0, 0, W, 50);
  text('Lap ' + Math.max(1, Math.min(LAPS, Math.floor(me.along / LAP) + 1)) + ' / ' + LAPS, 18, 36, 28, '#fff');
  if (RIVALS) text(nth(place) + ' of ' + (RIVALS + 1), 215, 36, 28, '#FFD24A');
  text('Time ' + raceTime.toFixed(1), 400, 36, 28, '#fff'); text('Race ' + round, W - 18, 36, 28, '#7CF0D8', 'right');
}
function banner(title, words, hint) {
  ctx.fillStyle = 'rgba(23,43,69,0.86)'; ctx.fillRect(0, 160, W, 190);
  text(title, W / 2, 224, 50, '#fff', 'center'); text(words, W / 2, 273, 28, '#FFD24A', 'center'); text(hint, W / 2, 322, 26, '#D6E4F5', 'center');
}
function bigWord(words, size) {
  ctx.font = '600 ' + size + 'px Fredoka, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 12; ctx.strokeStyle = '#172B45'; ctx.lineJoin = 'round';
  ctx.strokeText(words, W / 2, 285); ctx.textAlign = 'left'; text(words, W / 2, 285, size, '#fff', 'center');
}
function draw() {
  drawPark(); drawCars(); drawScore();
  if (state === 'ready') banner('Puddle Rally', 'Hold ◀ or ▶ to steer. Dodge puddles, hit the arrows!', 'Press SPACE or tap to start');
  if (state === 'countdown') bigWord(String(3 - Math.min(2, Math.floor(stateTime))), 130);
  if (state === 'racing' && stateTime < 0.8) bigWord('Go!', 130);
  else if (state === 'racing' && noteTime > 0) bigWord(note, 48);
  if (state === 'finished') banner(RIVALS ? (place === 1 ? 'You won!' : 'You came ' + nth(place)) : 'Finished!', 'Time ' + raceTime.toFixed(1) + '   Best ' + bestTime.toFixed(1), 'Press SPACE or tap ' + (place === 1 ? 'for the next race' : 'to try again'));
}

// ---- 11. The game loop ----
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
