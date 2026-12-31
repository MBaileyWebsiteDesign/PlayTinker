// Hedgehog Hop: a tiny runner game.
// Pick an animal, jump over logs, collect apples. Press SPACE or tap the screen to jump.

// ---- 1. Settings you can remix (read from the web address) ----
const params = new URLSearchParams(location.search);
const GRAVITY = Number(params.get('gravity') || 0.7);   // how fast you fall
const JUMP = Number(params.get('jump') || 13);          // how strong a jump is
const SPEED = Number(params.get('speed') || 5);         // how fast the world scrolls
const START_ANIMAL = params.get('animal') || 'hedgehog'; // who you start as
const COLOUR = params.get('colour') || '#8B5A2B';       // your animal's colour

// ---- 2. Set up the drawing area ----
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const FLOOR = H - 80;

// ---- 3. The things in our game ----
const hero = { x: 120, y: FLOOR, vy: 0, size: 34, onGround: true };
let logs = [];        // obstacles
let apples = [];      // collectables
let score = 0;
let best = 0;
let frame = 0;
let state = 'ready';  // 'ready' | 'playing' | 'over'
let wait = 0;         // a short pause after a bonk, so a late tap doesn't skip the animal picker

// ---- 4. Controls ----
function jump() {
  if (state !== 'playing') { if (wait <= 0) restart(); return; }
  if (hero.onGround) {
    hero.vy = -JUMP;      // negative = upwards on a canvas
    hero.onGround = false;
  }
}
addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); if (!e.repeat || state === 'playing') jump(); }
  if (state !== 'playing' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
    e.preventDefault();
    const step = e.code === 'ArrowRight' ? 1 : -1;
    chosen = (chosen + step + ANIMALS.length) % ANIMALS.length;   // % wraps round from the last animal to the first
  }
});
canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'playing') {
    // The canvas is stretched to fit the screen, so turn the tap into canvas numbers first
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left) * W / box.width, y = (e.clientY - box.top) * H / box.height;
    const tapped = ANIMALS.findIndex((a, i) => { const c = card(i); return x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h; });
    if (tapped >= 0) { chosen = tapped; return; }                 // tapped an animal: choose it, don't start yet
  }
  jump();
});

function restart() {
  logs = []; apples = []; score = 0; frame = 0;
  hero.y = FLOOR; hero.vy = 0; hero.onGround = true;
  state = 'playing';
}

// ---- 5. The animals: each has a name, a colour and its own drawing ----
// Every animal faces right, with its feet at y = 20. "air" is true in mid-jump, so legs can stretch out.
// They all jump the same way, so every animal is a fair choice.
function oval(x, y, w, h, colour, tilt = 0) { ctx.fillStyle = colour; ctx.beginPath(); ctx.ellipse(x, y, w, h, tilt, 0, Math.PI * 2); ctx.fill(); }
function line(points, width, colour) {
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath(); points.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke();
}
function shape(points, colour) { ctx.fillStyle = colour; ctx.beginPath(); points.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.fill(); }
function eye(x, y) { oval(x, y, 3.2, 3.8, INK); oval(x + 1, y - 1.3, 1.1, 1.1, '#fff'); }
const INK = '#172B45';

const ANIMALS = [
  { id: 'hedgehog', name: 'Hedgehog', colour: '#8B5A2B', paint(c, air) {
    line([[-12, 16], [air ? -20 : -12, 20]], 7, '#F2C79A'); line([[12, 16], [air ? 20 : 12, 20]], 7, '#F2C79A');
    for (let i = -3; i <= 3; i++) shape([[i * 8 - 6, -6], [i * 8, -30], [i * 8 + 6, -6]], c);
    oval(0, 0, 32, 20, c);
    oval(22, 4, 14, 12, '#F2C79A'); eye(26, 0); oval(36, 6, 4, 4, INK);
  } },
  { id: 'rabbit', name: 'Rabbit', colour: '#B9A79A', paint(c, air) {
    oval(-30, 2, 9, 9, '#fff');
    oval(12, -36, 5, 17, c, -0.35); oval(12, -36, 2.4, 12, '#F6B8C0', -0.35);
    oval(22, -37, 5, 17, c, 0.1); oval(22, -37, 2.4, 12, '#F6B8C0', 0.1);
    line(air ? [[-14, 8], [-32, 18]] : [[-18, 17], [-4, 17]], 8, c);
    line(air ? [[12, 8], [28, 16]] : [[13, 8], [14, 17]], 7, c);
    oval(-6, 2, 25, 17, c); oval(20, -12, 15, 13, c);
    oval(26, -7, 8, 6, '#fff'); eye(24, -15); oval(34, -10, 2.6, 2, '#E77F91');
  } },
  { id: 'kangaroo', name: 'Kangaroo', colour: '#C6804A', paint(c, air) {
    line(air ? [[-14, 4], [-30, 2], [-46, -8]] : [[-14, 8], [-30, 16], [-46, 17]], 9, c);
    line(air ? [[-8, 6], [-20, 14], [-34, 19]] : [[-8, 8], [-14, 17], [10, 17]], 8, c);
    oval(-6, 0, 18, 17, c); oval(4, -18, 11, 19, c, 0.35);
    oval(4, 2, 9, 10, '#F0D2AE'); line([[-3, -3], [4, 0], [11, -3]], 2, '#9A5E32');
    line([[10, -18], [20, -10], [24, -14]], 5, c);
    oval(11, -53, 4, 11, c, -0.3); oval(19, -54, 4, 11, c, 0.15);
    oval(17, -38, 11, 10, c); oval(27, -34, 8, 6, c); eye(20, -41); oval(34, -36, 3, 2.6, INK);
  } },
  { id: 'frog', name: 'Frog', colour: '#4FA84A', paint(c, air) {
    line(air ? [[-14, 4], [-32, 10], [-46, 20]] : [[-16, 6], [-30, 16], [-12, 17]], 8, c);
    line(air ? [[14, 6], [30, 14]] : [[14, 8], [18, 17], [24, 17]], 6, c);
    oval(-2, 4, 27, 14, c, -0.15); oval(16, -6, 17, 13, c); oval(8, 9, 18, 7, '#D9F0B4');
    oval(12, -19, 7, 7, c); oval(24, -18, 7, 7, c);
    oval(13, -20, 5, 5, '#fff'); oval(25, -19, 5, 5, '#fff'); eye(14, -20); eye(26, -19);
    line([[14, -2], [22, 1], [31, -4]], 2, INK);
  } },
  { id: 'squirrel', name: 'Squirrel', colour: '#C4552D', paint(c, air) {
    oval(-28, -12, 12, 22, c, -0.25); oval(-34, -30, 11, 9, c); oval(-28, -12, 5, 14, '#EFA071', -0.25);
    line(air ? [[-8, 10], [-26, 18]] : [[-10, 12], [-8, 17], [4, 17]], 7, c);
    line(air ? [[12, 6], [28, 12]] : [[12, 6], [15, 17]], 6, c);
    oval(-2, 2, 20, 15, c); oval(6, 7, 12, 9, '#FBE3CE');
    shape([[9, -20], [10, -37], [18, -22]], c); shape([[17, -21], [22, -36], [27, -19]], c);
    oval(18, -12, 13, 12, c); oval(25, -7, 7, 6, '#FBE3CE'); eye(21, -15); oval(32, -9, 2.8, 2.4, INK);
  } },
  { id: 'lamb', name: 'Lamb', colour: '#FFF8EC', paint(c, air) {
    [[-16, -26], [-6, -11], [8, 20], [16, 30]].forEach(([x, stretch]) => line([[x, 8], [air ? stretch : x, 18]], 6, '#5B4A44'));
    oval(-32, -4, 7, 6, c);
    for (let i = 0; i < 9; i++) oval(-4 + Math.cos(i * 0.7) * 19, -4 + Math.sin(i * 0.7) * 11, 10, 10, i % 2 ? c : '#E6DCCB');
    oval(-4, -4, 21, 13, c);
    oval(12, -17, 9, 4, '#5B4A44', 0.4); oval(24, -14, 11, 12, '#5B4A44'); oval(20, -26, 9, 7, c);
    oval(27, -16, 4, 4.6, '#fff'); eye(28, -16); oval(32, -8, 2.4, 1.8, '#F6B8C0');
  } },
  { id: 'cat', name: 'Cat', colour: '#F0A03C', paint(c, air) {
    line(air ? [[-24, 0], [-40, 2], [-48, -8]] : [[-24, 2], [-38, -8], [-34, -28]], 7, c);
    [[-18, -32], [-10, -20], [10, 24], [16, 32]].forEach(([x, stretch]) => line([[x, 6], [air ? stretch : x, 17]], 7, c));
    oval(-4, 1, 25, 13, c);
    [-14, -5, 4].forEach((x) => line([[x, -10], [x - 2, -2]], 3.5, 'rgba(110, 55, 10, 0.55)'));
    shape([[10, -18], [10, -36], [21, -24]], c); shape([[21, -24], [31, -36], [32, -17]], c);
    oval(21, -13, 14, 12, c); oval(26, -8, 8, 5.5, '#FFF1DC'); eye(17, -16); eye(28, -16); oval(26, -10, 2.4, 1.8, '#E77F91');
    line([[33, -8], [42, -10]], 1.2, INK); line([[33, -6], [42, -4]], 1.2, INK);
  } },
  { id: 'grasshopper', name: 'Grasshopper', colour: '#8DBF2E', paint(c, air) {
    line([[26, -14], [32, -30], [44, -36]], 2, '#55761A'); line([[23, -14], [24, -32], [34, -42]], 2, '#55761A');
    line([[6, 4], [air ? 16 : 4, 18]], 3.5, '#55761A'); line([[14, 3], [air ? 28 : 19, 18]], 3.5, '#55761A');
    oval(-8, 0, 30, 9, c, -0.08); oval(-12, -4, 25, 6, '#C7E37A', -0.12);
    line(air ? [[-4, 2], [-26, 6], [-46, 19]] : [[-4, 4], [-22, -24], [-30, 18]], 5.5, '#6E9A20');
    oval(22, -5, 11, 12, c); oval(26, -9, 5, 6, '#fff'); eye(27, -9); line([[25, 1], [31, 0]], 2, INK);
  } },
];
let chosen = Math.max(0, ANIMALS.findIndex((a) => a.id === START_ANIMAL));   // an unknown name gives the hedgehog
// A remixed colour paints every animal. Plain hedgehog brown means "use each animal's own colour".
const colourOf = (a) => (COLOUR.toLowerCase() === '#8b5a2b' ? a.colour : COLOUR);

// Where animal number i sits on the picker: four in a row, two rows
function card(i) { return { x: 42 + (i % 4) * 182, y: 112 + Math.floor(i / 4) * 140, w: 170, h: 128 }; }

// ---- 6. Update: move everything a tiny bit each frame ----
function update() {
  if (state !== 'playing') { wait--; return; }
  frame++;

  // Gravity pulls your animal down every frame
  hero.vy += GRAVITY;
  hero.y += hero.vy;
  if (hero.y >= FLOOR) { hero.y = FLOOR; hero.vy = 0; hero.onGround = true; }

  // Add a new log every so often, with a little randomness
  if (frame % Math.max(45, 110 - Math.floor(score / 5)) === 0) {
    logs.push({ x: W + 20, w: 30 + Math.random() * 30, h: 30 + Math.random() * 25 });
  }
  if (frame % 70 === 35) apples.push({ x: W + 20, y: FLOOR - 90 - Math.random() * 90 });

  logs.forEach((l) => (l.x -= SPEED));
  apples.forEach((a) => (a.x -= SPEED));
  logs = logs.filter((l) => l.x + l.w > -10);
  apples = apples.filter((a) => a.x > -20 && !a.eaten);

  // Collisions: is your animal's box touching another box?
  for (const l of logs) {
    if (hero.x + hero.size * 0.8 > l.x && hero.x - hero.size * 0.8 < l.x + l.w && hero.y > FLOOR - l.h) {
      state = 'over'; wait = 30;
      best = Math.max(best, score);
    }
  }
  for (const a of apples) {
    if (Math.abs(a.x - hero.x) < 30 && Math.abs(a.y - (hero.y - 20)) < 34) { a.eaten = true; score += 5; }
  }
  if (frame % 10 === 0) score++;
}

// ---- 7. Draw: paint the picture for this frame ----
function draw() {
  // sky and hills
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#8FD3FF'); sky.addColorStop(1, '#DDF4FF');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#9ED99B';
  for (let i = 0; i < 4; i++) {
    const x = ((i * 300 - frame * SPEED * 0.3) % 1200 + 1200) % 1200 - 200;
    ctx.beginPath(); ctx.arc(x, FLOOR + 40, 160, Math.PI, 0); ctx.fill();
  }
  // ground
  ctx.fillStyle = '#5DBB63'; ctx.fillRect(0, FLOOR, W, 14);
  ctx.fillStyle = '#8B5E3C'; ctx.fillRect(0, FLOOR + 14, W, H - FLOOR);

  // logs
  ctx.fillStyle = '#7A4A26';
  logs.forEach((l) => { ctx.fillRect(l.x, FLOOR - l.h, l.w, l.h); ctx.fillStyle = '#A8703F'; ctx.fillRect(l.x + 4, FLOOR - l.h + 4, l.w - 8, 6); ctx.fillStyle = '#7A4A26'; });

  // apples
  apples.forEach((a) => {
    ctx.fillStyle = '#E8423F'; ctx.beginPath(); ctx.arc(a.x, a.y, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3E8E41'; ctx.fillRect(a.x - 1, a.y - 17, 3, 7);
  });

  // your animal
  const animal = ANIMALS[chosen];
  const bob = hero.onGround ? Math.sin(frame / 3) * 2 : 0;
  ctx.save(); ctx.translate(hero.x, hero.y - 20 + bob);
  animal.paint(colourOf(animal), !hero.onGround);
  ctx.restore();

  // score
  ctx.fillStyle = '#172B45'; ctx.font = 'bold 26px sans-serif';
  ctx.fillText('Score ' + score, 20, 40);
  ctx.font = 'bold 16px sans-serif'; ctx.fillText('Best ' + best, 20, 64);

  if (state !== 'playing') drawPicker();
}

// The start and game-over screen: a title, eight animals to choose from and a play button
function drawPicker() {
  ctx.fillStyle = 'rgba(23,43,69,0.85)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff'; ctx.font = 'bold 42px sans-serif';
  ctx.fillText(state === 'ready' ? ANIMALS[chosen].name + ' Hop' : 'Bonk! Score ' + score + ' · Best ' + best, W / 2, 56);
  ctx.font = 'bold 22px sans-serif'; ctx.fillText('Choose your animal', W / 2, 92);

  ANIMALS.forEach((a, i) => {
    const c = card(i), picked = i === chosen;
    ctx.fillStyle = picked ? '#FFF3D6' : '#BFE3F5'; ctx.fillRect(c.x, c.y, c.w, c.h);
    if (picked) { ctx.strokeStyle = '#FF9F1C'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.strokeRect(c.x, c.y, c.w, c.h); }
    ctx.save(); ctx.translate(c.x + c.w / 2, c.y + 72); a.paint(colourOf(a), false); ctx.restore();
    ctx.fillStyle = INK; ctx.font = 'bold 21px sans-serif';
    ctx.fillText((picked ? '✓ ' : '') + a.name, c.x + c.w / 2, c.y + 118);
  });

  ctx.fillStyle = '#FF9F1C'; ctx.fillRect(W / 2 - 150, 402, 300, 50);
  ctx.fillStyle = INK; ctx.font = 'bold 28px sans-serif';
  ctx.fillText(state === 'ready' ? 'Play' : 'Play again', W / 2, 437);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif';
  ctx.fillText('Keyboard: ← → to choose, SPACE to play', W / 2, 482);
  ctx.textAlign = 'left';
}

// ---- 8. The game loop: update, draw, repeat about 60 times a second ----
function loop() { update(); draw(); requestAnimationFrame(loop); }
loop();
