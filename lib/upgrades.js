/**
 * Big upgrades for the Versions tab. Each one adds a real feature as its own labelled block of
 * code, so creators can read it, change it or go back to the version before. No AI is needed.
 *
 * An upgrade can have:
 *   code   a block added just above the game loop
 *   tick   a function to call after update(), 60 times a second
 *   paint  a function to call after draw()
 *   last   true to draw on top of everything else, for messages at the end of a game
 *   edits  [text to find, new text] pairs. Each must be found exactly once, or the upgrade
 *          isn't offered. That keeps it safe for games people have already changed.
 */
const vm = require('node:vm');

// What each starter calls things. x and y are the middle of the player.
const KINDS = {
  racer: { is: /^const CAR_SPEED\b/m, on: "state === 'playing'", x: 'W / 2', y: '330', ink: '#FFFFFF' },
  runner: { is: /^const GROUND_Y\b/m, on: "state === 'playing'", x: 'player.x + PLAYER_SIZE / 2', y: 'player.y + PLAYER_SIZE / 2', lives: true, light: true, ink: '#172B45',
    item: { x: 'W + 20', y: 'GROUND_Y - 110', move: 'NAME.x -= GAME_SPEED;', reach: 48 } },
  catcher: { is: /^const DROP_EVERY\b/m, on: "state === 'playing'", x: 'player.x', y: 'player.y', lives: true, ink: '#FFFFFF',
    item: { x: '40 + Math.random() * (W - 80)', y: '-20', move: 'NAME.y += 3;', reach: 62 } },
  dodge: { is: /^const GEMS_TO_WIN\b/m, on: "state === 'playing'", x: 'player.x', y: 'player.y', lives: true, ink: '#FFFFFF',
    item: { x: '50 + Math.random() * (W - 100)', y: '80 + Math.random() * (H - 130)', move: '', reach: 38 } },
  blank: { is: /^let coin = /m, on: 'true', x: 'player.x', y: 'player.y', light: true, ink: '#172B45' },
};
const kindOf = (code) => Object.keys(KINDS).find((k) => KINDS[k].is.test(code)) || null;

// Something that floats in now and then for the player to pick up
const pickup = (k, name, every, letter, colour, onTake) => `let ${name} = null, ${name}Wait = ${every};
function take${name[0].toUpperCase() + name.slice(1)}() {
  if (!(${k.on})) { ${name} = null; ${name}Wait = ${every}; return; }
  if (!${name}) {
    if (--${name}Wait <= 0) { ${name} = { x: ${k.item.x}, y: ${k.item.y}, life: 480 }; ${name}Wait = ${every}; }
    return;
  }
  ${k.item.move.replace('NAME', name)}
  if (Math.hypot(${name}.x - (${k.x}), ${name}.y - (${k.y})) < ${k.item.reach}) {
    ${onTake}
    ${name} = null;
  } else if (--${name}.life <= 0) ${name} = null;
}
function draw${name[0].toUpperCase() + name.slice(1)}() {
  if (!${name}) return;
  ctx.fillStyle = '${colour}'; ctx.beginPath(); ctx.arc(${name}.x, ${name}.y, 18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('${letter}', ${name}.x, ${name}.y + 8);
}`;

const all = ['racer', 'runner', 'catcher', 'dodge', 'blank'];
const FEATURES = [
  /* ---- Hover Racer ---- */
  { id: 'nitro', emoji: '🔥', title: 'Nitro boosts', for: ['racer'], blurb: 'Drive over glowing pads for a burst of speed.',
    how: 'Nitro pads are added to the same list as the crystals and ramps. When you drive over one, nitroTime counts down while your speed climbs past its normal limit.',
    test: 'Driving over a glowing blue pad makes the ship much faster for a moment',
    tick: 'runNitro();', edits: [["  if (t.type === 'ramp') {", "  if (t.type === 'nitro') { patch(t.x - 0.28, t.x + 0.28, ahead, ahead + 160, '#00E5FF'); return; }\n  if (t.type === 'ramp') {"]],
    code: () => `let nitroTime = 0;
function runNitro() {
  if (state !== 'playing') { nitroTime = 0; return; }
  if (!things.some((t) => t.type === 'nitro')) {
    for (let i = 0; i < 6; i++) things.push({ type: 'nitro', z: 2500 + Math.random() * (FINISH - 5000), x: Math.random() * 1.2 - 0.6 });
  }
  for (const t of things) {
    if (t.type !== 'nitro' || !t.done || t.used) continue;
    t.used = true;
    if (Math.abs(me.x - t.x) < 0.42 && me.height < 20) { nitroTime = 90; say('Nitro!'); }
  }
  if (nitroTime > 0) { nitroTime--; me.speed = Math.min(me.speed + 3, CAR_SPEED * car.speed * 1.35); }
}` },
  { id: 'boxes', emoji: '🎁', title: 'Mystery boxes', for: ['racer'], blurb: 'Hit a box for a surprise: turbo, stars, a super jump or slower rivals.',
    how: 'Math.random() picks one of four prizes. Try adding a fifth prize of your own!',
    test: 'Driving into a mystery box gives me one of four different surprises',
    tick: 'openBoxes();', edits: [["  if (t.type === 'ramp') {", "  if (t.type === 'mystery') { if (!t.used) { const q = look(t.x, ahead); box(q, -60, 150, 120, 120, '#FFD24A'); box(q, -48, 138, 96, 96, '#7B4DFF'); words('?', q.x, q.y - 60 * q.size, 90 * q.size, '#FFFFFF', 'center'); } return; }\n  if (t.type === 'ramp') {"]],
    code: () => `function openBoxes() {
  if (state !== 'playing') return;
  if (!things.some((t) => t.type === 'mystery')) {
    for (let i = 0; i < 6; i++) things.push({ type: 'mystery', z: 3000 + (FINISH - 5000) * i / 6, x: Math.random() * 1.2 - 0.6 });
  }
  for (const t of things) {
    if (t.type !== 'mystery' || !t.done || t.used) continue;
    t.used = true;
    if (Math.abs(me.x - t.x) > 0.4) continue;
    const prize = Math.floor(Math.random() * 4);
    if (prize === 0) { me.speed *= 1.4; say('Turbo!'); }
    if (prize === 1) { score += 2; say('+2 stars!'); }
    if (prize === 2) { me.lift = 18; me.height = 1; say('Super jump!'); }
    if (prize === 3) { rivals.forEach((r) => { r.speed *= 0.5; }); say('Rivals slowed!'); }
  }
}` },
  { id: 'night', emoji: '🌙', title: 'Blackout with headlights', for: ['racer'], blurb: 'The power fails! Race with only your headlights to see by.',
    how: 'A dark layer covers the road. It uses a gradient that is see-through near your ship, which looks like headlights.',
    test: 'I can still see crystals in time to dodge them in the dark',
    edits: [['  drawCockpit();\n', '  drawNight();\n  drawCockpit();\n']],
    code: () => `const NIGHT = 0.82;                 // how dark it is: 0 = day, 1 = pitch black
function drawNight() {
  const beam = ctx.createRadialGradient(W / 2, H, 120, W / 2, H - 60, 430);
  beam.addColorStop(0, 'rgba(5,8,25,0)');
  beam.addColorStop(1, 'rgba(5,8,25,' + NIGHT + ')');
  ctx.fillStyle = beam; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 30; i++) ctx.fillRect(i * 97 % W, 55 + i * 53 % 120, 2, 2);   // stars
}` },
  { id: 'rain', emoji: '🌧️', title: 'Rain and a slippery track', for: ['racer'], blurb: 'Rain pours down and your ship slides when you steer.',
    how: 'After you steer, a bit of that movement is kept and added again next time. That makes the car keep sliding, just like a wet track.',
    test: 'The ship slides a little after I stop steering',
    tick: 'slideInRain();', edits: [['  drawCockpit();\n', '  drawRain();\n  drawCockpit();\n']],
    code: () => `const SLIP = 0.025;                 // bigger = more slippery
let rainX = 0, rainSlide = 0;
function slideInRain() {
  if (state !== 'playing' || me.z < 100) { rainX = me.x; rainSlide = 0; return; }
  rainSlide = rainSlide * 0.93 + (me.x - rainX) * SLIP;
  me.x += rainSlide;
  rainX = me.x;
}
function drawRain() {
  ctx.strokeStyle = 'rgba(200,225,255,0.55)'; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 22);
  }
  ctx.stroke();
}` },
  { id: 'scenery', emoji: '🏙️', title: 'Towers and light rings', for: ['racer'], blurb: 'Fly past giant neon towers and through glowing rings.',
    how: 'Towers go in the same list as everything else, just further to the side. The perspective code makes them grow as you get closer.',
    test: 'Towers go past on both sides, and rings go over me without blocking the track',
    tick: 'buildCity();', edits: [["  if (t.type === 'ramp') {", `  if (t.type === 'tower') {
    const q = look(t.x, ahead); box(q, -130, t.tall, 260, t.tall + 300, '#1A1547'); box(q, -130, t.tall, 260, 14, '#FF4FA3');
    for (let i = 0; i < 6; i++) box(q, -95 + i % 2 * 110, t.tall - 60 - i * 70, 70, 26, i % 3 ? '#7CF0FF' : '#FFD24A');
    return;
  }
  if (t.type === 'ring') {
    const q = look(0, ahead); ctx.strokeStyle = '#B58CFF'; ctx.lineWidth = Math.max(1, 26 * q.size);
    ctx.beginPath(); ctx.arc(q.x, q.y - 60 * q.size, 640 * q.size, Math.PI, 0); ctx.stroke(); return;
  }
  if (t.type === 'ramp') {`]],
    code: () => `function buildCity() {
  if (state !== 'playing' || things.some((t) => t.type === 'tower')) return;
  for (let i = 0; i < 60; i++) {
    things.push({ type: 'tower', z: 400 + i * FINISH / 58, x: (i % 2 ? 1 : -1) * (2.1 + Math.random() * 1.8), tall: 450 + Math.random() * 500 });
  }
  for (let i = 1; i < 6; i++) things.push({ type: 'ring', z: i * FINISH / 6, x: 0 });
}` },
  { id: 'cup', emoji: '🏆', title: 'Championship cup', for: ['racer'], blurb: 'Earn points over four races and win gold, silver or bronze.',
    how: 'The game notices the moment a race ends and looks up your points in a list, using your place to choose which one.',
    test: 'Points are added after each race, and a medal shows after four races',
    tick: 'countCup();', paint: 'drawCup();', last: true,
    code: () => `const CUP_POINTS = [10, 7, 5, 3, 1];  // points for 1st, 2nd, 3rd...
let cupTotal = 0, cupRaces = 0, cupBefore = 'ready';
function countCup() {
  const ended = cupBefore === 'playing' && state !== 'playing';
  const began = cupBefore !== 'playing' && state === 'playing';
  if (began && cupRaces >= 4) { cupTotal = 0; cupRaces = 0; }    // start a new cup
  if (ended) { cupRaces++; cupTotal += CUP_POINTS[place - 1] || 0; }
  cupBefore = state;
}
function drawCup() {
  if (state !== 'won' && state !== 'lost') return;
  const medal = cupTotal >= 34 ? 'GOLD' : cupTotal >= 24 ? 'SILVER' : cupTotal >= 14 ? 'BRONZE' : 'no';
  const text = cupRaces >= 4 ? 'Cup finished: ' + medal + ' medal, ' + cupTotal + ' points!' : 'Cup race ' + cupRaces + ' of 4: ' + cupTotal + ' points';
  words(text, W / 2, 465, 26, '#7CF0D8', 'center');
}` },
  { id: 'overtake', emoji: '💨', title: 'Overtaking bonus', for: ['racer'], blurb: 'Win a star every time you reach a new best place.',
    how: 'The game remembers your best place in this race. Moving up past it earns a star, so you can\'t cheat by going back and forth.',
    test: 'Passing a rival for the first time earns a star',
    tick: 'spotOvertakes();',
    code: () => `let bestPlace = 99;
function spotOvertakes() {
  if (state !== 'playing' || me.z < 300) { bestPlace = 99; return; }
  if (bestPlace === 99) bestPlace = place;
  if (place < bestPlace) { score += bestPlace - place; bestPlace = place; say('Overtake! +1 star'); }
}` },

  /* ---- Runner ---- */
  { id: 'doublejump', emoji: '🦘', title: 'Double jump', for: ['runner'], blurb: 'Jump again in mid-air to clear bigger gaps.',
    how: 'jumpsUsed counts your jumps. Landing sets it back to 0, so you get two each time.',
    test: 'I can jump twice before landing, but not three times',
    edits: [['  if (player.onGround) { player.vy = -JUMP_POWER; player.onGround = false; }', '  if (player.onGround) jumpsUsed = 0;\n  if (jumpsUsed < MAX_JUMPS) { player.vy = -JUMP_POWER; player.onGround = false; jumpsUsed++; }']],
    code: () => `const MAX_JUMPS = 2;                // try 3!
let jumpsUsed = 0;` },
  { id: 'birds', emoji: '🐦', title: 'Swooping birds', for: ['runner'], blurb: 'Birds fly over at jump height, so you must choose when to jump.',
    how: 'Birds move faster than the ground and bob up and down using Math.sin, which makes a smooth wave.',
    test: 'Birds fly over my head if I stay on the ground',
    tick: 'moveBirds();', paint: 'drawBirds();',
    code: () => `let birds = [], birdClock = 0;
function moveBirds() {
  if (state !== 'playing') { birds = []; birdClock = 0; return; }
  if (++birdClock % 260 === 0) birds.push({ x: W + 30, y: GROUND_Y - 175 });
  for (const b of birds) {
    b.x -= GAME_SPEED + 2;
    b.bob = Math.sin(birdClock / 12) * 12;
    const hit = Math.hypot(b.x - (player.x + PLAYER_SIZE / 2), b.y + b.bob - (player.y + PLAYER_SIZE / 2)) < 38;
    if (hit && player.hurt === 0) { lives--; player.hurt = 60; if (lives <= 0) state = 'over'; }
  }
  birds = birds.filter((b) => b.x > -40);
}
function drawBirds() {
  ctx.strokeStyle = '#172B45'; ctx.lineWidth = 6;
  for (const b of birds) {
    const flap = Math.sin(birdClock / 4) * 12, y = b.y + (b.bob || 0);
    ctx.beginPath(); ctx.moveTo(b.x - 24, y - flap); ctx.lineTo(b.x, y); ctx.lineTo(b.x + 24, y - flap); ctx.stroke();
  }
}` },

  /* ---- Catcher and Gem Dash bosses ---- */
  { id: 'stormboss', emoji: '⛈️', title: 'Storm cloud boss', for: ['catcher'], blurb: 'At 10 points a giant cloud attacks. Survive it for a big bonus.',
    how: 'The boss is its own little game inside your game: it arrives, attacks for 12 seconds, then leaves and pays you 10 points.',
    test: 'The boss arrives at 10 points, and surviving gives me 10 more',
    tick: 'moveBoss();', paint: 'drawBoss();',
    code: () => `let boss = null, bossBeaten = false;
function moveBoss() {
  if (state !== 'playing') { boss = null; bossBeaten = false; return; }
  if (!boss && !bossBeaten && score >= 10) boss = { x: W / 2, time: 0 };
  if (!boss) return;
  boss.time++;
  boss.x = W / 2 + Math.sin(boss.time / 45) * (W / 2 - 90);
  if (boss.time % 50 === 0) things.push({ x: boss.x, y: 110, bad: true, speed: FALL_SPEED + 2 });
  if (boss.time > 720) { boss = null; bossBeaten = true; score += 10; }
}
function drawBoss() {
  if (!boss) return;
  ctx.fillStyle = '#5C6480';
  for (const [dx, r] of [[-45, 30], [0, 42], [45, 30]]) { ctx.beginPath(); ctx.arc(boss.x + dx, 90, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#FFD24A'; ctx.fillRect(boss.x - 22, 82, 12, 12); ctx.fillRect(boss.x + 10, 82, 12, 12);
  ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('BOSS! Hold on: ' + Math.ceil((720 - boss.time) / 60), W / 2, 205);
}` },
  { id: 'ghost', emoji: '👻', title: 'A ghost that hunts you', for: ['dodge'], blurb: 'After 4 gems a ghost appears and follows you everywhere.',
    how: 'Every moment, the ghost works out the direction to you and takes a small step that way. That is a simple kind of game AI.',
    test: 'The ghost follows me, but I can outrun it',
    tick: 'moveGhost();', paint: 'drawGhost();',
    code: () => `const GHOST_SPEED = 1.8;
let ghost = null;
function moveGhost() {
  if (state !== 'playing') { ghost = null; return; }
  if (!ghost && score >= 4) ghost = { x: player.x < W / 2 ? W - 30 : 30, y: H / 2 };
  if (!ghost) return;
  const dx = player.x - ghost.x, dy = player.y - ghost.y, far = Math.hypot(dx, dy) || 1;
  ghost.x += dx / far * GHOST_SPEED; ghost.y += dy / far * GHOST_SPEED;
  if (far < PLAYER_SIZE + 20 && player.hurt === 0) { lives--; player.hurt = 60; if (lives <= 0) state = 'over'; }
}
function drawGhost() {
  if (!ghost) return;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(ghost.x, ghost.y, 22, Math.PI, 0); ctx.fill(); ctx.fillRect(ghost.x - 22, ghost.y - 1, 44, 24);
  ctx.fillStyle = '#1B1340'; ctx.fillRect(ghost.x - 11, ghost.y - 6, 7, 10); ctx.fillRect(ghost.x + 4, ghost.y - 6, 7, 10);
}` },

  /* ---- Blank starter: turn it into a proper game ---- */
  { id: 'chaser', emoji: '👾', title: 'A chasing monster', for: ['blank'], blurb: 'A monster hunts you. If it catches you, you lose your points.',
    how: 'The monster works out the direction to you and takes a small step that way, over and over.',
    test: 'The monster follows me, and being caught sets my score to 0',
    tick: 'moveMonster();', paint: 'drawMonster();',
    code: () => `const MONSTER_SPEED = 2;
let monster = { x: W - 40, y: H - 40 };
function moveMonster() {
  const dx = player.x - monster.x, dy = player.y - monster.y, far = Math.hypot(dx, dy) || 1;
  monster.x += dx / far * MONSTER_SPEED; monster.y += dy / far * MONSTER_SPEED;
  if (far < PLAYER_SIZE / 2 + 18) { score = 0; monster = { x: player.x < W / 2 ? W - 40 : 40, y: H - 40 }; }
}
function drawMonster() {
  ctx.fillStyle = '#D93A3F'; ctx.beginPath(); ctx.arc(monster.x, monster.y, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(monster.x - 11, monster.y - 7, 8, 8); ctx.fillRect(monster.x + 3, monster.y - 7, 8, 8);
}` },
  { id: 'timer', emoji: '⏱️', title: '30-second challenge', for: ['blank'], blurb: 'Race the clock, see your score, then try to beat your best.',
    how: 'The game runs 60 times a second, so counting to 1800 makes 30 seconds.',
    test: 'The game stops after 30 seconds and shows my best score',
    tick: 'countDown();', paint: 'drawClock();', last: true,
    code: () => `const ROUND_SECONDS = 30;
let ticksLeft = ROUND_SECONDS * 60, finalScore = 0, bestRound = 0;
function countDown() {
  if (ticksLeft > 0) { ticksLeft--; finalScore = score; if (ticksLeft === 0) bestRound = Math.max(bestRound, score); } else score = finalScore;
}
function playAgain(e) {
  if (ticksLeft > 0 || (e.type === 'keydown' && e.code !== 'Space')) return;
  score = 0; ticksLeft = ROUND_SECONDS * 60;
}
addEventListener('keydown', playAgain);
canvas.addEventListener('pointerdown', playAgain);
function drawClock() {
  ctx.fillStyle = '#172B45'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('Time ' + Math.ceil(ticksLeft / 60), W - 20, 36);
  if (ticksLeft > 0) return;
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.font = 'bold 44px sans-serif';
  ctx.fillText('Time! Score ' + finalScore, W / 2, H / 2 - 10);
  ctx.font = 'bold 22px sans-serif'; ctx.fillText('Best ' + bestRound + '. Tap, or press SPACE, to play again', W / 2, H / 2 + 34);
}` },
  { id: 'morecoins', emoji: '🪙', title: 'A screen full of coins', for: ['blank'], blurb: 'Five extra coins to chase, so there\'s always one nearby.',
    how: 'The extra coins live in a list, and one loop checks them all. Change the 5 to add more.',
    test: 'Extra coins add 1 each and come back somewhere else',
    tick: 'checkExtraCoins();', paint: 'drawExtraCoins();',
    code: () => `const placeCoin = () => ({ x: 30 + Math.random() * (W - 60), y: 60 + Math.random() * (H - 90) });
const extraCoins = Array.from({ length: 5 }, placeCoin);
function checkExtraCoins() {
  for (const c of extraCoins) {
    if (Math.hypot(c.x - player.x, c.y - player.y) < PLAYER_SIZE / 2 + 12) { score++; Object.assign(c, placeCoin()); }
  }
}
function drawExtraCoins() {
  ctx.fillStyle = COIN_COLOUR;
  for (const c of extraCoins) { ctx.beginPath(); ctx.arc(c.x, c.y, 11, 0, Math.PI * 2); ctx.fill(); }
}` },
  { id: 'walls', emoji: '🧱', title: 'Walls to steer around', for: ['blank'], blurb: 'Turn the empty screen into a little maze.',
    how: 'If you overlap a wall, the game works out the shortest way out and pushes you there.',
    test: 'I can\'t walk through any wall',
    tick: 'hitWalls();', paint: 'drawWalls();',
    code: () => `const WALLS = [                       // left, top, width, height
  [200, 110, 24, 170], [560, 220, 24, 180], [320, 330, 150, 24], [330, 130, 130, 24],
];
function hitWalls() {
  const r = PLAYER_SIZE / 2;
  for (const [x, y, w, h] of WALLS) {
    const left = player.x + r - x, right = x + w - (player.x - r), up = player.y + r - y, down = y + h - (player.y - r);
    const least = Math.min(left, right, up, down);
    if (least <= 0) continue;                       // not touching this wall
    if (least === left) player.x -= left; else if (least === right) player.x += right;
    else if (least === up) player.y -= up; else player.y += down;
  }
}
function drawWalls() {
  ctx.fillStyle = '#8A5A3C';
  for (const [x, y, w, h] of WALLS) ctx.fillRect(x, y, w, h);
}` },

  /* ---- Power-ups ---- */
  { id: 'magnet', emoji: '🧲', title: 'Magnet power-up', for: ['catcher', 'runner', 'dodge'], blurb: 'Grab the magnet and good things fly towards you.',
    how: 'While the magnet is on, each good thing moves a small part of the way towards you every moment.',
    test: 'After I grab the M, good things move towards me for a few seconds',
    tick: 'takeMagnet(); pullThings();', paint: 'drawMagnet();',
    code: (k, kind) => `${pickup(k, 'magnet', 700, 'M', '#D93A3F', 'magnetTime = 360;')}
let magnetTime = 0;
function pullThings() {
  if (!(${k.on})) { magnetTime = 0; return; }
  if (magnetTime <= 0) return;
  magnetTime--;
  const good = ${{ catcher: 'things.filter((t) => !t.bad)', runner: 'coins.filter((c) => c.x < 520)', dodge: 'gem ? [gem] : []' }[kind]};
  for (const g of good) { g.x += (${k.x} - g.x) * 0.06; ${kind === 'catcher' ? '' : `g.y += (${k.y} - g.y) * 0.06; `}}
}` },
  { id: 'shield', emoji: '🛡️', title: 'Shield power-up', for: ['catcher', 'runner', 'dodge'], blurb: 'Catch the bubble and nothing can hurt you for six seconds.',
    how: 'When you pick it up, the game remembers your lives. If you lose one while the shield is on, it gives it straight back.',
    test: 'I don\'t lose lives while the blue ring is around me',
    tick: 'takeBubble(); useShield();', paint: 'drawBubble(); drawShield();',
    code: (k) => `${pickup(k, 'bubble', 900, 'S', '#3D9BE0', 'shieldTime = 360; shieldLives = lives;')}
let shieldTime = 0, shieldLives = 0;
function useShield() {
  if (shieldTime > 0 && lives < shieldLives) { lives = shieldLives; if (state === 'over') state = 'playing'; }
  if (${k.on}) { if (shieldTime > 0) { shieldTime--; shieldLives = lives; } } else shieldTime = 0;
}
function drawShield() {
  if (shieldTime <= 0 || (shieldTime < 90 && shieldTime % 20 < 10)) return;    // flashes when nearly over
  ctx.strokeStyle = '#7CD4FF'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(${k.x}, ${k.y}, 46, 0, Math.PI * 2); ctx.stroke();
}` },
  { id: 'heart', emoji: '❤️', title: 'Extra life hearts', for: ['catcher', 'runner', 'dodge'], blurb: 'Rare hearts give you one more chance.',
    how: 'It uses the same trick as other pick-ups: wait, appear, then check how far away you are.',
    test: 'Picking up a heart adds one life',
    tick: 'takeHeart();', paint: 'drawHeart();',
    code: (k) => pickup(k, 'heart', 1100, '♥', '#E0457B', 'lives++;') },

  /* ---- For (nearly) every game ---- */
  { id: 'levels', emoji: '🎨', title: 'Levels with new scenery', for: all, blurb: 'The world changes colour as you go, and it gets trickier.',
    how: 'The level is worked out by dividing your progress into equal steps. Each level picks the next colour from a list.',
    test: 'The background changes when I reach level 2',
    tick: 'checkLevel();', paint: 'drawLevel();', edits: [['ctx.fillStyle = BG_COLOUR;', 'ctx.fillStyle = levelColour();']],
    code: (k, kind) => `const LEVEL_COLOURS = [BG_COLOUR, ${k.light ? "'#FFC9A8', '#D9C8FF', '#BDF2DC', '#FFE28A'" : "'#3A1B4F', '#123F3C', '#4A1F2B', '#1F3560'"}];
let level = 1, levelTime = 0;
const levelColour = () => LEVEL_COLOURS[(level - 1) % LEVEL_COLOURS.length];
function checkLevel() {
  const now = ${kind === 'racer' ? 'race' : `1 + Math.floor(score / ${kind === 'dodge' ? 4 : 8})`};
  if (now > level) levelTime = 110;
  level = now;
  if (levelTime > 0) levelTime--;${{ catcher: '\n  if (' + k.on + ') for (const t of things) t.y += Math.min(3, (level - 1) * 0.4);   // things fall faster', runner: '\n  if (' + k.on + ') for (const o of obstacles.concat(coins)) o.x -= Math.min(4, (level - 1) * 0.5);   // everything comes faster' }[kind] || ''}
}
function drawLevel() {
  if (levelTime <= 0) return;
  ctx.fillStyle = '${k.ink || '#172B45'}'; ctx.font = 'bold 46px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('${kind === 'racer' ? 'New place!' : "Level ' + level + '!"}', W / 2, 150);
}` },
  { id: 'sound', emoji: '🔊', title: 'Sound effects', for: all, blurb: 'Hear a chime when you score and a thud when you\'re hit.',
    how: 'An oscillator makes a tone. Sliding it up sounds happy, and sliding it down sounds like a bump. No sound files are needed.',
    test: 'I hear a sound when I score',
    tick: 'playSounds();',
    code: (k, kind) => `// Browsers only allow sound after a real tap or key press, so we wait for one.
let audio = null, heardScore = 0, heardHealth = 0;
function wakeSound(e) { if (e.isTrusted && !audio && window.AudioContext) audio = new AudioContext(); }
addEventListener('pointerdown', wakeSound);
addEventListener('keydown', wakeSound);
function beep(from, to, seconds) {
  if (!audio) return;
  const tone = audio.createOscillator(), volume = audio.createGain(), now = audio.currentTime;
  tone.frequency.setValueAtTime(from, now); tone.frequency.exponentialRampToValueAtTime(to, now + seconds);
  volume.gain.setValueAtTime(0.15, now); volume.gain.exponentialRampToValueAtTime(0.001, now + seconds);
  tone.connect(volume); volume.connect(audio.destination);
  tone.start(now); tone.stop(now + seconds);
}
function playSounds() {
  if (score > heardScore) beep(520, 1040, 0.16);
  heardScore = score;${kind === 'racer' ? '\n  if (me.speed < heardHealth * 0.7 && state === \'playing\') beep(200, 70, 0.3);   // a sudden slow-down is a bump\n  heardHealth = me.speed;' : k.lives ? '\n  if (lives < heardHealth) beep(200, 70, 0.3);\n  heardHealth = lives;' : ''}
}` },
  { id: 'sparkles', emoji: '✨', title: 'Sparkle explosions', for: all, blurb: 'A burst of sparks every time you score.',
    how: 'Each spark is a tiny object with its own speed. Gravity pulls them down and they vanish when their life runs out.',
    test: 'Sparks fly out when I score',
    tick: 'moveSparks();', paint: 'drawSparks();',
    code: (k) => `let sparks = [], sparkScore = 0;
function moveSparks() {
  if (score > sparkScore) {
    for (let i = 0; i < 18; i++) sparks.push({ x: ${k.x}, y: ${k.y}, vx: Math.random() * 10 - 5, vy: Math.random() * -8, life: 40, colour: ['#FFD24A', '#FF6FB5', '#21B6AB'][i % 3] });
  }
  sparkScore = score;
  for (const s of sparks) { s.x += s.vx; s.y += s.vy; s.vy += 0.35; s.life--; }
  sparks = sparks.filter((s) => s.life > 0);
}
function drawSparks() {
  for (const s of sparks) { ctx.fillStyle = s.colour; ctx.fillRect(s.x - 4, s.y - 4, 4 + s.life / 6, 4 + s.life / 6); }
}` },
  { id: 'combo', emoji: '⚡', title: 'Combo bonuses', for: ['catcher', 'runner', 'dodge', 'blank'], blurb: 'Score quickly three times or more for bonus points.',
    how: 'A short timer starts each time you score. Score again before it runs out and your combo grows.',
    test: 'Scoring three times quickly shows a combo and gives extra points',
    tick: 'countCombo();', paint: 'drawCombo();',
    code: (k, kind) => `const COMBO_TIME = ${kind === 'dodge' ? 200 : 130};            // how long you have, in 60ths of a second
let combo = 0, comboLeft = 0, comboScore = 0;
function countCombo() {
  if (score < comboScore) combo = 0;                  // a new game has started
  if (score > comboScore) { combo++; comboLeft = COMBO_TIME; if (combo >= 3) score++; }
  comboScore = score;
  if (comboLeft > 0) comboLeft--; else combo = 0;
}
function drawCombo() {
  if (combo < 3) return;
  ctx.fillStyle = '#FF6FB5'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Combo x' + combo + '!  +1', W / 2, 84);
}` },
  { id: 'medals', emoji: '🥇', title: 'Medals and best score', for: ['catcher', 'runner', 'dodge'], blurb: 'Earn bronze, silver or gold, and try to beat your best.',
    how: 'When the game ends, your score is compared with three targets. Change MEDALS to make them easier or harder.',
    test: 'A medal and my best score show when the game ends',
    tick: 'keepBest();', paint: 'drawMedal();', last: true,
    code: (k, kind) => `const MEDALS = ${kind === 'dodge' ? '[4, 7, 10]' : '[8, 16, 30]'};           // points for bronze, silver and gold
let bestScore = 0;
function keepBest() { bestScore = Math.max(bestScore, score); }
function drawMedal() {
  if (state !== 'over' && state !== 'won') return;
  const won = MEDALS.filter((m) => score >= m).length;
  ctx.textAlign = 'center'; ctx.font = 'bold 26px sans-serif'; ctx.fillStyle = '#FFFFFF';
  ctx.fillText((won ? ['', 'Bronze', 'Silver', 'Gold'][won] + ' medal!' : 'Next medal: ' + MEDALS[0] + ' points') + '  Best ' + bestScore, W / 2, H / 2 + 80);
  if (!won) return;
  ctx.fillStyle = ['', '#CD7F32', '#C0C7D0', '#FFD24A'][won];
  ctx.beginPath(); ctx.arc(W / 2, H / 2 - 95, 34, 0, Math.PI * 2); ctx.fill();
}` },
  { id: 'face', emoji: '😀', title: 'Bring your character to life', for: ['catcher', 'runner', 'dodge', 'blank'], blurb: 'Give your player eyes that blink and a happy smile.',
    how: 'The eyes and smile are drawn at your player\'s position, so they always follow. A clock makes the eyes close now and then.',
    test: 'The face stays on my character and blinks',
    paint: 'drawFace();',
    code: (k, kind) => `let faceClock = 0;
function drawFace() {
  if (!(${k.on})) return;
  const x = ${k.x}, y = ${k.y}${kind === 'catcher' ? ' - 2' : ''}, size = ${{ catcher: '18', dodge: 'PLAYER_SIZE', runner: 'PLAYER_SIZE / 2', blank: 'PLAYER_SIZE / 2' }[kind]};
  const blink = ++faceClock % 180 < 8;
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x + side * size * 0.4, y - size * 0.2, size * 0.27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#172B45'; ctx.beginPath(); ctx.arc(x + side * size * 0.4, y - size * 0.2, blink ? 1 : size * 0.13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#172B45'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y + size * 0.15, size * 0.35, 0.3, Math.PI - 0.3); ctx.stroke();
}` },
  { id: 'trail', emoji: '🌈', title: 'Rainbow trail', for: ['catcher', 'runner', 'dodge', 'blank'], blurb: 'Leave a fading rainbow behind you as you move.',
    how: 'The game remembers your last 24 positions and draws a circle at each one, fainter as they get older.',
    test: 'A rainbow follows me when I move',
    tick: 'leaveTrail();', paint: 'drawTrail();',
    code: (k, kind) => `let trail = [];
function leaveTrail() {
  if (!(${k.on})) { trail = []; return; }
  ${kind === 'runner' ? 'for (const t of trail) t.x -= GAME_SPEED;            // the world moves past you\n  ' : ''}trail.unshift({ x: ${k.x}, y: ${k.y} });
  if (trail.length > 24) trail.pop();
}
function drawTrail() {
  trail.forEach((t, i) => {
    if (i < 6) return;                                // leave a gap so it doesn't cover you
    ctx.globalAlpha = 0.5 * (1 - i / 24);
    ctx.fillStyle = 'hsl(' + i * 18 + ' 90% 60%)';
    ctx.beginPath(); ctx.arc(t.x, t.y, 13 - i * 0.35, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;
}` },
];

/* ---- Remixes: change lots of settings at once. These never run out. ---- */
const theme = (id, emoji, name, light, dark, c) => ({
  id: 'theme-' + id, emoji, title: `${name} theme`, blurb: 'New colours for everything in your game.', remix: true,
  how: 'Nothing about how the game plays has changed. Only the colour settings at the top are different.',
  test: 'Everything is still easy to see in the new colours',
  set: (k) => ({ BG_COLOUR: k.light ? light : dark, PLAYER_COLOUR: c[0], GROUND_COLOUR: c[1], ROAD_COLOUR: c[2], GOOD_COLOUR: c[3], COIN_COLOUR: k.light ? c[4] : c[3], GEM_COLOUR: c[3], BAD_COLOUR: c[5], OBSTACLE_COLOUR: c[5], ENEMY_COLOUR: c[5] }),
});
const HARDER = { CAR_SPEED: 1.15, RIVAL_SPEED: 1.06, CONES: 1.5, GAME_SPEED: 1.2, OBSTACLE_EVERY: 0.85, FALL_SPEED: 1.3, DROP_EVERY: 0.8, BAD_CHANCE: 1.3, ENEMY_SPEED: 1.25, ENEMY_COUNT: 1.4, PLAYER_SPEED: 1.1, TIME_LIMIT: 0.85 };
const LIMITS = { CAR_SPEED: [50, 200], RIVAL_SPEED: [50, 105], CONES: [2, 50], GAME_SPEED: [3, 13], OBSTACLE_EVERY: [55, 200], FALL_SPEED: [1, 9], DROP_EVERY: [14, 100], BAD_CHANCE: [0.05, 0.6], ENEMY_SPEED: [1, 7], ENEMY_COUNT: [1, 9], PLAYER_SPEED: [3, 16], TIME_LIMIT: [20, 180] };
const scale = (power) => (k, read) => Object.fromEntries(Object.entries(HARDER).filter(([n]) => read(n) !== null).map(([n, by]) => {
  const v = read(n) * by ** power, [lo, hi] = LIMITS[n], whole = !['BAD_CHANCE', 'FALL_SPEED', 'ENEMY_SPEED', 'GAME_SPEED'].includes(n);
  let to = Math.max(lo, Math.min(hi, v));
  to = whole ? (to > read(n) ? Math.ceil(to) : Math.floor(to)) : Math.round(to * 100) / 100;
  return [n, to];
}));
const REMIXES = [
  { id: 'hard', emoji: '🌶️', title: 'Hard mode', blurb: 'Turn up several settings together for a real challenge.', remix: true, set: scale(1),
    how: 'Lots of settings changed a little at once. Have a look at the top of the code to see which.', test: 'It is harder, but still possible to win' },
  theme('candy', '🍬', 'Candy', '#FFE3F1', '#4A1942', ['#D6338A', '#F49AC1', '#8E5BB5', '#FFD24A', '#C2410C', '#6B2D8B']),
  theme('space', '🚀', 'Outer space', '#CFD8FF', '#070B24', ['#7B4DFF', '#5B628F', '#3A3F66', '#7CF0D8', '#5B21B6', '#D93A3F']),
  { id: 'chill', emoji: '🌊', title: 'Chill mode', blurb: 'Slow things down so anyone can enjoy it, even little ones.', remix: true, set: scale(-1),
    how: 'The same settings as hard mode, turned the other way.', test: 'A beginner can play it without help' },
  theme('jungle', '🌴', 'Jungle', '#DDF5C9', '#0E2F1C', ['#C2571A', '#3F8F3A', '#6B5A3E', '#FFD24A', '#9A3412', '#7A2E1D']),
  theme('ice', '❄️', 'Frozen', '#E6F7FF', '#0F2F4A', ['#1D6FB8', '#F4FBFF', '#7C93A8', '#FFE28A', '#B45309', '#C0397B']),
];

/* ---- Reading and changing the code ---- */
const LABEL = '// ---- Upgrade: ';
const parses = (code) => { try { new vm.Script(code); return true; } catch (e) { return false; } };   // checks spelling only: never runs it
const reader = (code) => (name) => { const m = code.match(new RegExp(`^const ${name} = (-?[\\d.]+);`, 'm')); return m ? Number(m[1]) : null; };

// Returns the new code, or null if this upgrade doesn't fit
function build(code, u) {
  const kind = kindOf(code), k = KINDS[kind];
  if (!kind) return null;
  let out = code;
  if (u.remix) {
    for (const [name, value] of Object.entries(u.set(k, reader(code)))) {
      const v = typeof value === 'number' ? String(value) : `'${value}'`;
      out = out.replace(new RegExp(`^(const ${name} = )(?:-?[\\d.]+|'#[0-9A-Fa-f]{3,8}');`, 'm'), (m, start) => `${start}${v};`);
    }
    return out !== code && parses(out) ? out : null;
  }
  if (!u.for.includes(kind) || code.includes(LABEL + u.title)) return null;
  for (const [find, put] of u.edits || []) {
    if (out.split(find).length !== 2) return null;
    out = out.replace(find, () => put);
  }
  const at = out.search(/^\/\/ -+ (\d+\. )?Game loop/m), loopAt = out.lastIndexOf('function loop(');
  if (loopAt < 0) return null;
  const cut = at > 0 && at < loopAt ? at : loopAt;
  let before = out.slice(0, cut), after = out.slice(cut);
  for (const [call, extra] of [['update();', u.tick], ['draw();', u.paint]]) {
    if (!extra) continue;
    if (!after.includes(call)) return null;
    if (u.last && call === 'draw();') {
      if (!/^ +requestAnimationFrame\(loop\);$/m.test(after)) return null;
      after = after.replace(/^( +)(requestAnimationFrame\(loop\);)$/m, (m, indent, next) => `${indent}${extra}\n${indent}${next}`);
      continue;
    }
    after = after.replace(new RegExp(`^( *)${call.replace(/[()]/g, '\\$&')}$|${call.replace(/[()]/g, '\\$&')}`, 'm'),
      (m, indent) => (indent === undefined ? `${call} ${extra}` : `${m}\n${indent}${extra}`));
  }
  out = `${before}${LABEL}${u.title} ----\n${u.code(k, kind)}\n\n${after}`;
  return parses(out) ? out : null;
}

const pick = ({ id, emoji, title, blurb, remix }) => ({ id, emoji, title, blurb, kind: remix ? 'remix' : 'feature' });

// Everything that fits this game right now: new features first, then remixes
function suggestUpgrades(code) {
  const src = String(code || '');
  if (!kindOf(src)) return { ok: false, reason: 'These upgrades are made for the starter games, and this code has changed too much for them to fit.', upgrades: [] };
  if (!parses(src)) return { ok: false, reason: 'There\'s a mistake in the code at the moment. Fix it first, then upgrades will show here.', upgrades: [] };
  return { ok: true, upgrades: [...FEATURES, ...REMIXES].filter((u) => build(src, u)).map(pick) };
}

function applyUpgrade(code, id) {
  const u = [...FEATURES, ...REMIXES].find((x) => x.id === id);
  const out = u && parses(String(code || '')) ? build(String(code), u) : null;
  if (!out) return { ok: false, reply: 'That upgrade doesn\'t fit your code any more. Pick another one.' };
  return { ok: true, code: out, title: u.title, summary: `Upgrade: ${u.title}`, testIdeas: [u.test],
    reply: `I've built your upgrade: ${u.emoji} ${u.title}. ${u.blurb}\n\nHow it works: ${u.how}\n\n${u.remix ? 'The settings I changed are at the top of the code.' : `Look for "Upgrade: ${u.title}" in the code to see it or change it.`} Don't like it? Go back in Versions.` };
}

module.exports = { suggestUpgrades, applyUpgrade, FEATURES, REMIXES, kindOf, LABEL };
