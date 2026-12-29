// Road Racer: a racing game seen through the driver's eyes.
// The car drives itself forward. Steer with LEFT and RIGHT, brake with DOWN,
// or hold the left or right side of the screen.

// ---- 1. Settings: try changing these! ----
const TITLE = 'Road Racer';
const CAR_SPEED = 100;             // your top speed, in miles an hour
const RIVAL_CARS = 4;              // how many cars you race against
const RIVAL_SPEED = 86;            // how fast rivals are (100 = as fast as you)
const CONES = 14;                  // obstacles in each race
const RAMPS = 3;                   // jump challenges in each race
const SPEED_TRAPS = 3;             // speed challenges in each race
const JUMP_POWER = 15;             // how high ramps throw you
const RACE_LENGTH = 4;             // how long each race is
const CORNERS = 1;                 // how bendy the road is (0 = straight)
const BG_COLOUR = '#8FD3FF';       // the sky
const GROUND_COLOUR = '#5DBB63';   // the grass
const ROAD_COLOUR = '#59616F';     // the road
const PLAYER_COLOUR = '#7B4DFF';   // your car
// Each car is better at something. 1 is normal, bigger is better.
const CARS = [
  { name: 'Rocket', good: 'Top speed', speed: 1.08, grip: 0.9, jump: 0.95 },
  { name: 'Gripper', good: 'Steering', speed: 1, grip: 1.3, jump: 1 },
  { name: 'Bouncer', good: 'Big jumps', speed: 1.02, grip: 1, jump: 1.3 },
];
const UPGRADES = [
  { name: 'Engine', good: 'Go faster', part: 'speed' },
  { name: 'Tyres', good: 'Steer better', part: 'grip' },
  { name: 'Springs', good: 'Jump further', part: 'jump' },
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
let message = '', messageTime = 0;

function start() {
  me = { x: 0, z: 0, speed: 0, height: 0, lift: 0 };
  things = []; rivals = []; time = 0; state = 'playing';
  for (let i = 0; i < RAMPS; i++) {
    const z = 5000 + (FINISH - 8000) * (i + 0.5) / RAMPS, x = Math.random() - 0.5;
    things.push({ type: 'ramp', z, x }, { type: 'water', z: z + 420, x: 0 });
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

  // Speed up towards your top speed. Grass and brakes slow you down.
  let top = CAR_SPEED * car.speed;
  if (Math.abs(me.x) > 1 && me.height === 0) top *= 0.45;
  if (keys.ArrowDown || keys.KeyS) top *= 0.4;
  me.speed += (top - me.speed) * (top > me.speed ? 0.012 : 0.05);
  const before = me.z;
  me.z += me.speed * 0.2;

  // Steering, and corners pushing you outwards
  const right = keys.ArrowRight || keys.KeyD || touch > 0, left = keys.ArrowLeft || keys.KeyA || touch < 0;
  const pace = me.speed / CAR_SPEED;
  if (me.height === 0) me.x += ((right ? 1 : 0) - (left ? 1 : 0)) * 0.03 * car.grip * Math.min(1, pace * 2);
  me.x -= bend(me.z) * pace * 0.009;
  me.x = Math.max(-1.8, Math.min(1.8, me.x));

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
    if (t.type === 'water') {
      if (me.height > 0) { score++; say('Great jump! +1 star'); } else { me.speed *= 0.4; say('Splash! Use the ramp'); }
    }
    if (t.type === 'trap') {
      if (me.speed >= trapSpeed()) { score++; say('Speed challenge! +1 star'); } else say('Too slow! ' + Math.round(me.speed) + ' mph');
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
function trapSpeed() { return Math.round(CAR_SPEED * car.speed * 0.8); }

// ---- 6. Draw: paint the picture every frame ----
// Things far away look smaller and closer to the horizon. That's called perspective.
function look(x, ahead) {
  const size = 200 / (ahead + 200);                        // 1 = right here, near 0 = far away
  const turn = bend(me.z + 900) * (1 - size) * (1 - size) * 260;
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
function drawRoad() {
  ctx.fillStyle = BG_COLOUR; ctx.fillRect(0, 0, W, H);
  const slide = -bend(me.z + 900) * 60;
  ctx.fillStyle = 'rgba(40,90,110,0.35)';
  for (let i = -1; i < 6; i++) { ctx.beginPath(); ctx.arc(i * 190 + slide, HORIZON + 50, 120, Math.PI, 0); ctx.fill(); }
  ctx.fillStyle = GROUND_COLOUR; ctx.fillRect(0, HORIZON, W, H - HORIZON);
  // The road is cut into strips, so it can bend. Far strips are longer, because they look tiny.
  let far = 4400 - me.z % 400;
  while (far > 0) {
    const near = Math.max(0, far - (far > 1600 ? 400 : 200)), odd = Math.round((far + me.z) / 200) % 2 === 0;
    const back = far + 12;                                 // the road overlaps a little, so no gaps show
    if (odd) patch(-9, 9, near, back, 'rgba(255,255,255,0.09)');
    patch(-1.1, 1.1, near, far, odd ? '#FFFFFF' : '#E8423F');
    patch(-1, 1, near, back, ROAD_COLOUR);
    if (odd) patch(-0.02, 0.02, near, far, '#FFFFFF');
    far = near;
  }
  const line = FINISH - me.z;
  if (line > 0 && line < 4000) for (let i = 0; i < 10; i++) patch(-1 + i * 0.2, -0.8 + i * 0.2, line, line + 90, i % 2 ? '#111111' : '#FFFFFF');
}
function drawThing(t, ahead) {
  if (t.type === 'water') { patch(-1, 1, ahead, ahead + 130, '#3D9BE0'); return; }
  if (t.type === 'ramp') {
    patch(t.x - 0.35, t.x + 0.35, Math.max(0, ahead - 160), ahead, '#FFD24A');
    const p = look(t.x, ahead); box(p, -182, 60, 364, 60, '#FF9842'); return;
  }
  const p = look(t.x, ahead);
  if (t.type === 'cone' && !t.hit) { box(p, -50, 14, 100, 14, '#C24E10'); box(p, -32, 60, 64, 48, '#FF7A2E'); box(p, -18, 100, 36, 42, '#FF7A2E'); box(p, -28, 62, 56, 14, '#FFFFFF'); }
  if (t.type === 'trap') {
    box(p, -590, 420, 26, 420, '#172B45'); box(p, 564, 420, 26, 420, '#172B45'); box(p, -590, 470, 1180, 110, '#7B4DFF');
    if (p.size > 0.12) words('GO ' + trapSpeed() + '+ MPH', p.x, p.y - 390 * p.size, 90 * p.size, '#FFFFFF', 'center');
  }
}
function drawRival(r, ahead) {
  const p = look(r.x, ahead);
  box(p, -105, 30, 45, 30, '#111111'); box(p, 60, 30, 45, 30, '#111111');
  box(p, -110, 95, 220, 72, r.colour); box(p, -78, 150, 156, 58, r.colour); box(p, -64, 140, 128, 40, '#22324A');
  box(p, -98, 78, 36, 18, '#B3122A'); box(p, 62, 78, 36, 18, '#B3122A');
}
function drawCockpit() {
  const shake = me.speed > 20 && me.height === 0 ? Math.sin(me.z / 40) * 1.5 : 0;
  ctx.fillStyle = PLAYER_COLOUR; ctx.beginPath(); ctx.ellipse(W / 2, H + 10 + shake, 330, 95, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#1B2433'; ctx.fillRect(0, H - 42 + shake, W, 60);
  const turning = (keys.ArrowRight || keys.KeyD || touch > 0 ? 1 : 0) - (keys.ArrowLeft || keys.KeyA || touch < 0 ? 1 : 0);
  ctx.save(); ctx.translate(W / 2, H + 14 + shake); ctx.rotate(turning * 0.5);
  ctx.strokeStyle = '#0C111B'; ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(0, 0, 80, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#0C111B'; ctx.fillRect(-78, -8, 156, 16); ctx.restore();
  words(Math.round(me.speed) + ' mph', 24, H - 12, 26, '#FFD24A');
  words('★ ' + score, W - 24, H - 12, 26, '#FFD24A', 'right');
}
function drawCards(title, line, cards) {
  ctx.fillStyle = 'rgba(10,18,34,0.82)'; ctx.fillRect(0, 0, W, H);
  words(title, W / 2, 80, 44, '#FFFFFF', 'center');
  words(line, W / 2, 124, 24, '#FFD24A', 'center');
  cards.forEach((c, i) => {
    const x = 30 + i * 250;
    ctx.fillStyle = i === choice ? '#FFD24A' : '#33435F'; ctx.fillRect(x, 160, 240, 210);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x + 6, 166, 228, 198);
    ctx.fillStyle = ['#FF4D4D', '#21B6AB', '#7B4DFF'][i]; ctx.fillRect(x + 60, 225, 120, 32); ctx.fillRect(x + 84, 200, 72, 28);
    ctx.fillStyle = '#111111'; ctx.fillRect(x + 72, 252, 26, 16); ctx.fillRect(x + 142, 252, 26, 16);
    words(c.name, x + 120, 312, 30, '#172B45', 'center'); words(c.good, x + 120, 344, 23, '#4A5568', 'center');
  });
  words('Tap one, or use the arrows and SPACE', W / 2, 425, 24, '#FFFFFF', 'center');
}
function draw() {
  drawRoad();
  const all = things.map((t) => ({ t, ahead: t.z - me.z })).concat(rivals.map((r) => ({ r, ahead: r.z - me.z })));
  all.filter((o) => o.ahead > 0 && o.ahead < 4000).sort((a, b) => b.ahead - a.ahead)
    .forEach((o) => { if (o.r) drawRival(o.r, o.ahead); else drawThing(o.t, o.ahead); });
  drawCockpit();
  ctx.fillStyle = 'rgba(10,18,34,0.7)'; ctx.fillRect(0, 0, W, 46);
  words('Race ' + race, 20, 32, 26, '#FFFFFF');
  words('Place ' + place + ' of ' + (rivals.length + 1), W / 2, 32, 26, '#FFD24A', 'center');
  words(Math.max(0, Math.ceil((FINISH - me.z) / 100)) + ' to go', W - 20, 32, 26, '#FFFFFF', 'right');
  if (messageTime > 0 && state === 'playing') words(message, W / 2, 110, 40, '#172B45', 'center');

  if (state === 'ready') drawCards(TITLE, 'Choose your car', CARS);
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
