// Hover Racer: super-fast hovering ships on a glowing track, high above a city.
// Your ship flies itself forward. Steer with LEFT and RIGHT, brake with DOWN,
// or hold the left or right side of the screen.

// ---- 1. Settings you can remix (read from the web address) ----
const params = new URLSearchParams(location.search);
function num(key, normal, min, max) {          // read a number and keep it inside safe limits
  const n = parseFloat(params.get(key));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : normal;
}
const TITLE = 'Hover Racer';
const VIEW = params.get('view') === 'driver' ? 'driver' : 'behind';   // the camera
const CAR_SPEED = num('speed', 100, 50, 200);         // your top speed (the dial shows 6 times this)
const RIVAL_CARS = num('rivals', 4, 0, 7);            // how many ships you race against
const RIVAL_SPEED = num('rivalspeed', 86, 50, 120);   // how fast rivals are (100 = as fast as you)
const CONES = num('crystals', 14, 0, 50);             // glowing obstacles in each race
const RAMPS = num('ramps', 3, 0, 8);                  // jump challenges in each race
const SPEED_TRAPS = num('gates', 3, 0, 8);            // speed challenges in each race
const JUMP_POWER = num('jump', 15, 10, 30);           // how high ramps throw you
const RACE_LENGTH = num('length', 4, 2, 10);          // how long each race is
const CORNERS = num('corners', 1, 0, 2);              // how bendy the track is (0 = straight)
const BG_COLOUR = '#24104F';                          // the evening sky
const GROUND_COLOUR = '#101A4A';                      // the city far below
const ROAD_COLOUR = '#3B4670';                        // the track
const PLAYER_COLOUR = params.get('colour') || '#21B6AB';   // your ship
// Each ship is better at something. 1 is normal, bigger is better.
const CARS = [
  { name: 'Rocket', good: 'Top speed', speed: 1.08, grip: 0.9, jump: 0.95, stripe: '#FF5A5F' },
  { name: 'Gripper', good: 'Steering', speed: 1, grip: 1.3, jump: 1, stripe: '#FFFFFF' },
  { name: 'Bouncer', good: 'Big jumps', speed: 1.02, grip: 1, jump: 1.3, stripe: '#FFD24A' },
];
const UPGRADES = [
  { name: 'Engine', good: 'Go faster', part: 'speed' },
  { name: 'Stabilisers', good: 'Steer better', part: 'grip' },
  { name: 'Boosters', good: 'Jump further', part: 'jump' },
];

// ---- 2. Drawing area ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const HORIZON = 190;               // where the road meets the sky
const FINISH = RACE_LENGTH * 10000;

// ---- 3. Game objects ----
// "x" is across the road: -1 is the left edge, 0 the middle, 1 the right edge.
// "z" is how far along the road something is.
let car = { ...CARS[0] };
let me = { x: 0, z: 0, speed: 0, height: 0, lift: 0 };
let things = [], rivals = [];
let state = 'ready';               // 'ready' | 'playing' | 'won' | 'lost'
let race = 1, score = 0, place = 1, time = 0, choice = 0, wait = 0;
let message = '', messageTime = 0, scrape = 0;

function start() {
  me = { x: 0, z: 0, speed: 0, height: 0, lift: 0, tilt: 0 };
  things = []; rivals = []; time = 0; state = 'playing';
  for (let i = 0; i < RAMPS; i++) {
    const z = 5000 + (FINISH - 8000) * (i + 0.5) / RAMPS, x = Math.random() - 0.5;
    things.push({ type: 'ramp', z, x }, { type: 'gap', z: z + 420, x: 0 });
  }
  for (let i = 0; i < SPEED_TRAPS; i++) {
    things.push({ type: 'trap', z: 3500 + (FINISH - 5000) * i / SPEED_TRAPS, x: 0 });
  }
  for (let i = 0; i < CONES; i++) {
    const z = 2500 + Math.random() * (FINISH - 4000);
    const nearRamp = things.some((t) => t.type === 'ramp' && z > t.z - 900 && z < t.z + 900);
    if (!nearRamp) things.push({ type: 'cone', z, x: Math.random() * 1.6 - 0.8 });
  }
  for (let i = 0; i < RIVAL_CARS; i++) {
    rivals.push({ z: 250 + i * 220, x: i % 2 ? 0.5 : -0.5, speed: 0, skill: 1 - i * 0.03, colour: ['#FF4D4D', '#FFD24A', '#3D7BFF', '#FFFFFF', '#FF9842', '#21B6AB', '#FF6FB5'][i % 7] });
  }
  say('Go!');
}
function say(words) { message = words; messageTime = 80; }

// ---- 4. Controls: keyboard and touch ----
const keys = {};
let touch = 0;                     // -1 = holding left, 1 = holding right
addEventListener('keydown', (e) => {
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (!e.repeat && state !== 'playing') {
    if (e.code === 'ArrowLeft') choice = (choice + 2) % 3;
    if (e.code === 'ArrowRight') choice = (choice + 1) % 3;
    if (e.code === 'Space' || e.code === 'Enter') choose();
  }
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointerdown', (e) => {
  const x = across(e);
  if (state === 'playing') { touch = x < 0.5 ? -1 : 1; return; }
  choice = Math.min(2, Math.floor(x * 3));
  choose();
});
addEventListener('pointermove', (e) => { if (touch) touch = across(e) < 0.5 ? -1 : 1; });
addEventListener('pointerup', () => { touch = 0; });
addEventListener('pointercancel', () => { touch = 0; });
function across(e) {               // where the finger is: 0 = left edge, 1 = right edge
  const box = canvas.getBoundingClientRect();
  return Math.max(0, Math.min(0.999, (e.clientX - box.left) / box.width));
}

// Pick a car at the start, or an upgrade after winning
function choose() {
  if (wait > 0) return;
  if (state === 'ready') car = { ...CARS[choice] };
  if (state === 'won') { car[UPGRADES[choice].part] += 0.08; race++; }
  start();
}

// ---- 5. Update: drive, steer and bump ----
function bend(z) {                 // how sharply the road turns: minus is left, plus is right
  if (z < 1500) return 0;
  return CORNERS * (Math.sin(z / 2300) + Math.sin(z / 1100) * 0.5);
}
function update() {
  if (wait > 0) wait--;
  if (messageTime > 0) messageTime--;
  if (state !== 'playing') return;
  time += 1 / 60;

  // Speed up towards your top speed. Brakes slow you down.
  let top = CAR_SPEED * car.speed;
  if (keys.ArrowDown || keys.KeyS) top *= 0.4;
  me.speed += (top - me.speed) * (top > me.speed ? 0.012 : 0.05);
  const before = me.z;
  me.z += me.speed * 0.2;

  // Steering, and corners pushing you outwards
  const right = keys.ArrowRight || keys.KeyD || touch > 0, left = keys.ArrowLeft || keys.KeyA || touch < 0;
  const pace = me.speed / CAR_SPEED;
  if (me.height === 0) me.x += ((right ? 1 : 0) - (left ? 1 : 0)) * 0.03 * car.grip * Math.min(1, pace * 2);
  me.x -= bend(me.z) * pace * 0.009;
  me.tilt += (((right ? 1 : 0) - (left ? 1 : 0)) * 0.3 - me.tilt) * 0.15;   // lean into the turn
  // The energy rails stop you falling off, but scraping them slows you down
  if (Math.abs(me.x) > 0.92) {
    me.x = Math.sign(me.x) * 0.92;
    if (me.height === 0) { me.speed *= 0.985; scrape = 6; }
  }
  if (scrape > 0) scrape--;

  // Jumping: lift pushes you up, gravity pulls you down
  if (me.height > 0 || me.lift > 0) {
    me.height += me.lift; me.lift -= 0.8;
    if (me.height <= 0) { me.height = 0; me.lift = 0; }
  }

  for (const t of things) {
    if (t.done || t.z < before || t.z >= me.z) continue;   // did we drive past it just now?
    t.done = true;
    const near = Math.abs(me.x - t.x);
    if (t.type === 'cone' && near < 0.24 && me.height < 15) { me.speed *= 0.5; t.hit = true; say('Bump!'); }
    if (t.type === 'ramp' && near < 0.42 && me.height === 0) { me.lift = JUMP_POWER * car.jump; me.height = 1; }
    if (t.type === 'gap') {
      if (me.height > 0) { score++; say('Great jump! +1 star'); } else { me.speed *= 0.4; say('Mind the gap! Use the ramp'); }
    }
    if (t.type === 'trap') {
      if (me.speed >= trapSpeed()) { score++; say('Speed challenge! +1 star'); } else say('Too slow! ' + dial(me.speed));
    }
  }

  for (const r of rivals) {
    const fast = CAR_SPEED * RIVAL_SPEED / 100 * r.skill * (1 + (race - 1) * 0.04);
    r.speed += (fast - r.speed) * 0.014;
    r.z += r.speed * 0.2;
    const gap = r.z - me.z;
    if (gap > 0 && gap < 70 && Math.abs(r.x - me.x) < 0.4 && me.height < 25) { me.speed = Math.min(me.speed, r.speed * 0.75); say('Watch out!'); }
  }
  place = 1 + rivals.filter((r) => r.z > me.z).length;

  // First across the line wins
  if (me.z >= FINISH) { state = place === 1 ? 'won' : 'lost'; choice = 0; wait = 45; touch = 0; }
}
function dial(speed) { return Math.round(speed * 6) + ' km/h'; }
function trapSpeed() { return Math.round(CAR_SPEED * car.speed * 0.8); }

// ---- 6. Draw: paint the picture every frame ----
// Things far away look smaller and closer to the horizon. That's called perspective.
const CAMERA = VIEW === 'driver' ? 0 : 95;                  // how far the camera is behind you
const NEAREST = 200 / (CAMERA + 200);                      // how big things look right beside you
function look(x, ahead) {
  const size = 200 / (ahead + CAMERA + 200);               // 1 = touching the camera, near 0 = far away
  const away = Math.max(0, 1 - size / NEAREST);
  const turn = bend(me.z + 900) * away * away * 260;
  return { size, x: W / 2 + turn + (x - me.x) * 520 * size, y: HORIZON + (H - HORIZON + me.height * 1.2) * size };
}
function patch(x1, x2, near, far, colour) {                // a flat shape lying on the road
  const a = look(x1, near), b = look(x2, near), c = look(x2, far), d = look(x1, far);
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.fill();
}
function box(p, dx, dy, w, h, colour) {                    // a rectangle that shrinks with distance
  ctx.fillStyle = colour;
  ctx.fillRect(p.x + dx * p.size, p.y - dy * p.size, w * p.size, h * p.size);
}
function words(text, x, y, size, colour, align) {
  ctx.font = 'bold ' + size + 'px sans-serif'; ctx.textAlign = align || 'left';
  ctx.fillStyle = colour; ctx.fillText(text, x, y);
}
function poly(p, points, colour) {                         // a shape made of corners, also shrinks with distance
  ctx.fillStyle = colour; ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(p.x + x * p.size, p.y - y * p.size);
  ctx.fill();
}
function drawSky() {
  ctx.fillStyle = BG_COLOUR; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {                            // a sunset, built from thin see-through layers
    ctx.fillStyle = 'rgba(255,95,150,0.09)'; ctx.fillRect(0, HORIZON - 100 + i * 11, W, 110);
  }
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 26; i++) ctx.fillRect(i * 137 % W, 50 + i * 41 % 70, 2, 2);
  // City towers slide sideways as the track bends. % makes them repeat for ever.
  const slide = bend(me.z + 900) * -70 - me.x * 12;
  for (let i = 0; i < 26; i++) {
    const x = ((i * 47 + slide) % 1200 + 1200) % 1200 - 100, tall = 26 + i * 37 % 74, wide = 26 + i * 13 % 22;
    ctx.fillStyle = i % 3 ? '#1A1547' : '#2A1D63'; ctx.fillRect(x, HORIZON - tall, wide, tall);
    ctx.fillStyle = ['#FFD24A', '#7CF0FF', '#FF8AC4'][i % 3];
    for (let w = 0; w < 5; w++) ctx.fillRect(x + 5 + w * 11 % (wide - 9), HORIZON - tall + 7 + w * 23 % (tall - 12), 3, 4);
  }
}
function drawRoad() {
  drawSky();
  ctx.fillStyle = GROUND_COLOUR; ctx.fillRect(0, HORIZON, W, H - HORIZON);
  // The track is cut into strips, so it can bend. Far strips are longer, because they look tiny.
  let far = 4400 - me.z % 400;
  while (far > -CAMERA) {
    const near = Math.max(-CAMERA, far - (far > 1600 ? 400 : 200)), number = Math.round((far + me.z) / 200), odd = number % 2 === 0;
    const back = far + 12;                                 // the track overlaps a little, so no gaps show
    // City lights rushing past far below
    for (let i = 0; i < 4; i++) {
      const spot = number * 7 + i * 5, x = (i % 2 ? 1 : -1) * (1.5 + spot % 11 * 0.45);
      patch(x, x + 0.16, near, near + (far - near) * 0.4, ['#3E57C9', '#8A3FB5', '#2AA8C4'][spot % 3]);
    }
    patch(-1.14, 1.14, near, back, '#0A0E2B');             // the edge of the floating track
    patch(-1, 1, near, back, ROAD_COLOUR);
    if (odd) patch(-1, 1, near, far, 'rgba(255,255,255,0.05)');
    patch(-1.1, -1.01, near, far, odd ? '#FF4FA3' : '#7CF0FF');   // glowing energy rails
    patch(1.01, 1.1, near, far, odd ? '#FF4FA3' : '#7CF0FF');
    if (odd) { patch(-0.35, -0.325, near, far, '#8FA0D8'); patch(0.325, 0.35, near, far, '#8FA0D8'); }
    far = near;
  }
  const line = FINISH - me.z;
  if (line > -CAMERA && line < 4000) for (let i = 0; i < 10; i++) patch(-1 + i * 0.2, -0.8 + i * 0.2, line, line + 90, i % 2 ? '#111111' : '#FFFFFF');
}
function drawThing(t, ahead) {
  if (t.type === 'gap') {                                  // a hole in the track, with warning lights
    patch(-1.14, 1.14, ahead, ahead + 130, GROUND_COLOUR);
    patch(-1, 1, ahead - 14, ahead, '#FF5A3C'); patch(-1, 1, ahead + 130, ahead + 144, '#FF5A3C'); return;
  }
  if (t.type === 'ramp') {
    patch(t.x - 0.35, t.x + 0.35, Math.max(-CAMERA, ahead - 180), ahead, '#FFB21E');
    for (let i = 0; i < 3; i++) patch(t.x - 0.25, t.x + 0.25, Math.max(-CAMERA, ahead - 160 + i * 55), Math.max(-CAMERA, ahead - 135 + i * 55), '#FFF3B0');
    const p = look(t.x, ahead); box(p, -182, 60, 364, 60, '#FF7A2E'); box(p, -182, 60, 364, 10, '#FFF3B0'); return;
  }
  const p = look(t.x, ahead);
  if (t.type === 'cone' && !t.hit) {                       // a spinning energy crystal
    const spin = 24 + Math.abs(Math.sin(me.z / 90)) * 26;
    poly(p, [[-62, 0], [62, 0], [44, 12], [-44, 12]], '#0A0E2B');
    poly(p, [[0, 130], [spin, 70], [0, 14], [-spin, 70]], '#FF5A3C'); poly(p, [[0, 130], [spin * 0.4, 70], [0, 14], [-spin, 70]], '#FFB38A');
  }
  if (t.type === 'trap') {                                 // a speed gate you fly through
    box(p, -600, 440, 34, 440, '#1A1547'); box(p, 566, 440, 34, 440, '#1A1547');
    box(p, -590, 440, 10, 440, '#7CF0FF'); box(p, 580, 440, 10, 440, '#7CF0FF');
    box(p, -600, 520, 1200, 120, '#1A1547'); box(p, -600, 520, 1200, 10, '#FF4FA3'); box(p, -600, 410, 1200, 10, '#7CF0FF');
    if (p.size > 0.12) words('GO ' + dial(trapSpeed()) + '+', p.x, p.y - 435 * p.size, 78 * p.size, '#FFFFFF', 'center');
  }
}
function drawShip(p, colour, flame, stripe = '#FFFFFF') {                      // seen from behind. flame: 0 = engines off, 1 = full power
  const flick = flame * (0.8 + Math.random() * 0.4);
  poly(p, [[-120, 2], [0, -8], [120, 2], [0, 12]], 'rgba(124,240,255,0.35)');        // glow underneath
  for (const s of [-1, 1]) poly(p, [[s * 88, 36], [s * 128, 104], [s * 112, 30]], stripe);   // fins
  poly(p, [[-118, 26], [-74, 64], [-30, 82], [30, 82], [74, 64], [118, 26], [66, 12], [-66, 12]], colour);
  poly(p, [[-118, 26], [118, 26], [66, 12], [-66, 12]], 'rgba(0,0,0,0.35)');          // shadow along the bottom
  poly(p, [[-12, 82], [12, 82], [18, 26], [-18, 26]], stripe);                     // racing stripe
  poly(p, [[-30, 80], [-16, 108], [16, 108], [30, 80]], '#0C1433'); poly(p, [[-18, 86], [-10, 102], [2, 102], [-4, 86]], '#7CF0FF');
  for (const s of [-1, 0, 1]) {                             // three engines
    const x = p.x + s * 50 * p.size, y = p.y - (s ? 38 : 42) * p.size;
    ctx.fillStyle = '#0C1433'; ctx.beginPath(); ctx.arc(x, y, 19 * p.size, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3D9BFF'; ctx.beginPath(); ctx.arc(x, y, (6 + 9 * flick) * p.size, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#D6F6FF'; ctx.beginPath(); ctx.arc(x, y, (3 + 5 * flick) * p.size, 0, Math.PI * 2); ctx.fill();
  }
}
function drawRival(r, ahead) { drawShip(look(r.x, ahead), r.colour, 0.6); }

// Your own ship, or the cockpit if VIEW is 'driver'
function drawCockpit() {
  const fast = me.speed / CAR_SPEED;
  if (fast > 0.85) {                                       // speed lines
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, d = 230 + Math.random() * 120;
      ctx.moveTo(W / 2 + Math.cos(a) * d * 1.5, HORIZON + Math.sin(a) * d); ctx.lineTo(W / 2 + Math.cos(a) * (d + 70) * 1.5, HORIZON + Math.sin(a) * (d + 70));
    }
    ctx.stroke();
  }
  if (VIEW === 'driver') {
    ctx.fillStyle = PLAYER_COLOUR; ctx.beginPath(); ctx.moveTo(W / 2 - 330, H); ctx.lineTo(W / 2 - 60, H - 84); ctx.lineTo(W / 2 + 60, H - 84); ctx.lineTo(W / 2 + 330, H); ctx.fill();
    ctx.fillStyle = '#0C1433'; ctx.fillRect(0, H - 42, W, 42);
    ctx.save(); ctx.translate(W / 2, H - 8); ctx.rotate(me.tilt * 1.6);
    ctx.fillStyle = '#26315F'; ctx.fillRect(-85, -14, 170, 22); ctx.fillStyle = '#7CF0FF'; ctx.fillRect(-85, -26, 16, 34); ctx.fillRect(69, -26, 16, 34); ctx.restore();
  } else {
    const ground = look(me.x, 0), hover = Math.sin(me.z / 160) * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(ground.x, ground.y, 78, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(W / 2, HORIZON + (H - HORIZON) * NEAREST - 10 - me.height * 0.35 + hover); ctx.rotate(me.tilt);
    drawShip({ x: 0, y: 0, size: NEAREST }, PLAYER_COLOUR, Math.min(1.5, fast), car.stripe); ctx.restore();
  }
  if (scrape > 0) {                                        // sparks when you touch a rail
    const side = Math.sign(me.x);
    for (let i = 0; i < 10; i++) { ctx.fillStyle = i % 2 ? '#FFD24A' : '#FFFFFF'; ctx.fillRect(W / 2 + side * (70 + Math.random() * 50), H - 130 + Math.random() * 60, 5, 5); }
  }
  ctx.fillStyle = 'rgba(10,14,43,0.75)'; ctx.fillRect(12, H - 46, 190, 36); ctx.fillRect(W - 112, H - 46, 100, 36);
  words(dial(me.speed), 24, H - 19, 27, '#7CF0FF');
  words('★ ' + score, W - 24, H - 19, 27, '#FFD24A', 'right');
}
function drawCards(title, line, cards) {
  ctx.fillStyle = 'rgba(10,18,34,0.82)'; ctx.fillRect(0, 0, W, H);
  words(title, W / 2, 80, 44, '#FFFFFF', 'center');
  words(line, W / 2, 124, 24, '#FFD24A', 'center');
  cards.forEach((c, i) => {
    const x = 30 + i * 250;
    ctx.fillStyle = i === choice ? '#FFD24A' : '#33435F'; ctx.fillRect(x, 160, 240, 210);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x + 6, 166, 228, 198);
    ctx.fillStyle = '#1A1547'; ctx.fillRect(x + 6, 166, 228, 112);
    drawShip({ x: x + 120, y: 262, size: 0.72 }, PLAYER_COLOUR, i === choice ? 1 : 0.3, c.stripe || car.stripe);
    words(c.name, x + 120, 312, 30, '#172B45', 'center'); words(c.good, x + 120, 344, 23, '#4A5568', 'center');
  });
  words('Tap one, or use the arrows and SPACE', W / 2, 425, 24, '#FFFFFF', 'center');
}
function draw() {
  drawRoad();
  const all = things.map((t) => ({ t, ahead: t.z - me.z })).concat(rivals.map((r) => ({ r, ahead: r.z - me.z })));
  all.sort((a, b) => b.ahead - a.ahead);                   // furthest first, so near things cover far ones
  const show = (o) => { if (o.r) drawRival(o.r, o.ahead); else drawThing(o.t, o.ahead); };
  all.filter((o) => o.ahead > 0 && o.ahead < 4000).forEach(show);
  drawCockpit();
  if (VIEW !== 'driver') all.filter((o) => o.ahead <= 0 && o.ahead > -70).forEach(show);   // just behind you
  ctx.fillStyle = 'rgba(10,18,34,0.7)'; ctx.fillRect(0, 0, W, 46);
  words('Race ' + race, 20, 32, 26, '#FFFFFF');
  words('Place ' + place + ' of ' + (rivals.length + 1), W / 2, 32, 26, '#FFD24A', 'center');
  words(Math.max(0, Math.ceil((FINISH - me.z) / 100)) + ' to go', W - 20, 32, 26, '#FFFFFF', 'right');
  if (messageTime > 0 && state === 'playing') {
    ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0A0E2B'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center';
    ctx.strokeText(message, W / 2, 110); words(message, W / 2, 110, 40, '#FFFFFF', 'center');
  }

  if (state === 'ready') drawCards(TITLE, 'Choose your ship', CARS);
  if (state === 'won') drawCards('You win! ' + time.toFixed(1) + ' seconds', 'Choose an upgrade for the next race', UPGRADES);
  if (state === 'lost') {
    ctx.fillStyle = 'rgba(10,18,34,0.82)'; ctx.fillRect(0, 0, W, H);
    words('You came number ' + place, W / 2, 220, 48, '#FFFFFF', 'center');
    words('Win to earn an upgrade. Tap or press SPACE to play again', W / 2, 275, 24, '#FFD24A', 'center');
  }
}

// ---- 7. Game loop: update, draw, repeat ----
// Some screens refresh faster than others, so we count real time to keep races fair.
let last = 0, spare = 0;
function loop(now) {
  spare = Math.min(0.1, spare + ((now || 0) - last) / 1000); last = now || 0;
  while (spare >= 1 / 60) { update(); spare -= 1 / 60; }
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
