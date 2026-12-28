// The Enchanted Forest Adventure: a fairy board game, starring whoever is playing.
// Roll the dice, collect Sweeties, decorate the Christmas tree and find the hidden crown!
// This one is made from HTML pictures and buttons instead of a drawing canvas.

// ---- 1. Settings you can remix (read from the web address) ----
const params = new URLSearchParams(location.search);
function num(key, normal, min, max) {          // read a number and keep it inside safe limits
  const n = parseFloat(params.get(key));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : normal;
}
const whole = (...a) => Math.round(num(...a)); // the same, but no halves (you can't roll 3.5!)
function pick(key, choices) {                  // read a word; the first choice is the normal one
  return choices.includes(params.get(key)) ? params.get(key) : choices[0];
}
const DICE = whole('dice', 6, 2, 6);           // the biggest number on the dice
const SPEED = num('speed', 1, 0.5, 3);         // 2 = everything moves twice as fast
const NEEDED = whole('needed', 5, 2, 8);       // Sweeties needed for a magical dress
const SWEETS = whole('sweets', 16, 8, 16);     // Sweeties waiting on the path
const SANTA = num('santa', 15, 0, 100) / 100;  // chance of Father Christmas after each roll
const GIFT = whole('gift', 5, 1, 10);          // golden extra rolls in his present
const CROWN = pick('crown', ['helpful', 'easy', 'exact']);   // how you find the crown
const DRESS = pick('dress', ['starter', 'pink', 'purple', 'blue', 'green', 'gold']);   // her first dress
const GLOW = /^#[0-9a-f]{6}$/i.test(params.get('glow')) ? params.get('glow') : '#ffe25c';   // firefly colour

// ---- 2. The board and everything on it ----
const SWEET_STONES = [2, 4, 7, 9, 12, 14, 17, 20, 22, 25, 26, 30, 32, 34, 37, 39];
const cfg = {
  diceSides: DICE,
  sweetiesNeeded: NEEDED,
  // Fewer Sweeties? Take them from evenly spread stones, so there are no long gaps.
  sweetieSpaces: Array.from({ length: SWEETS }, (_, i) => SWEET_STONES[Math.floor(i * SWEET_STONES.length / SWEETS)]),

  santaProbability: SANTA,  // checked after any roll, on any stone (0 to 1)
  santaExtraRolls: GIFT,
  santaDecorations: 2,      // tree decorations in his present
  santaMaxVisits: 4,        // most visits in one game
  santaRestRolls: 2,        // rolls to wait before he can visit again

  // The toadstool shop: landing on any of these stones opens it.
  shopSpaces: [27, 28, 29],

  // Tree decorations. `price` is in Sweeties. Picture: assets/deco-<id>.webp
  decorations: [
    { id: 'red',       name: 'Red bauble',  price: 1 },
    { id: 'blue',      name: 'Blue bauble', price: 1 },
    { id: 'gold',      name: 'Gold bauble', price: 1 },
    { id: 'cane',      name: 'Candy cane',  price: 1 },
    { id: 'bell',      name: 'Bell',        price: 1 },
    { id: 'snowflake', name: 'Snowflake',   price: 1 },
    { id: 'present',   name: 'Present',     price: 2 },
    { id: 'star',      name: 'Star',        price: 2 }
  ],
  // In her basket at the start, so there is always something to hang.
  startingDecorations: ['red', 'gold'],

  crownFirstSpace: 7,       // never hidden before this stone, so the first roll can't end the game
  bridgeLeadsTo: 7,         // after the bridge, the next hop is onto this stone
  // After this many trips round the path, stepping ACROSS the crown finds it too.
  // Before that, you must stop exactly on it. Infinity means "always exactly".
  crownEasyAfterTrips: { easy: 0, helpful: 1, exact: Infinity }[CROWN],

  // Times are in milliseconds. Dividing by SPEED makes them shorter, so the game is quicker.
  timing: { diceRoll: 1000 / SPEED, hop: 330 / SPEED, pause: 350 / SPEED, collect: 700 / SPEED },

  starterDress: DRESS,
  dresses: [
    { id: 'pink',   name: 'Pink' },
    { id: 'purple', name: 'Purple' },
    { id: 'blue',   name: 'Blue' },
    { id: 'green',  name: 'Green' },
    { id: 'gold',   name: 'Gold' }
  ],
  sweetieColours: ['red', 'orange', 'yellow', 'green', 'blue'],

  // The middle of every stepping stone: [across, down] in the picture's own units.
  // The first is START and the last is the bridge.
  boardSize: { width: 866, height: 766 },
  path: [
    [213, 648], [290, 634], [319, 586], [295, 541], [285, 494], [303, 453],
    [325, 413], [313, 380], [282, 349], [274, 302], [301, 265], [351, 244],
    [412, 233], [449, 202], [441, 164], [452, 129], [506, 123], [554, 131],
    [590, 150], [613, 185], [661, 209], [710, 236], [773, 258], [825, 281],
    [838, 320], [806, 350], [740, 364], [707, 399], [717, 444], [761, 478],
    [759, 531], [698, 547], [626, 550], [601, 596], [536, 606], [477, 585],
    [445, 551], [432, 508], [465, 471], [512, 436], [503, 395], [408, 364]
  ]
};

// The rules come first (sections 3 to 6). They never touch the screen, so they are easy to test.

const goalOf = cfg => cfg.path.length - 1;

// ---- 3. Starting a new game: hide the crown ----
// Everywhere the crown may hide: never START, never on a Sweetie or at the shop,
// and never on the early stones that the bridge skips.
function crownSpaces(cfg) {
  const out = [];
  for (let s = Math.max(1, cfg.crownFirstSpace, cfg.bridgeLeadsTo); s <= goalOf(cfg); s++) {
    if (!cfg.sweetieSpaces.includes(s) && !cfg.shopSpaces.includes(s)) out.push(s);
  }
  return out;
}

// The single source of truth for one game.
function newGame(cfg, rng) {
  const spaces = crownSpaces(cfg);
  return {
    status: 'playing',          // 'playing' | 'choosing-dress' | 'won'
    overlay: null,              // dialog on screen, if any
    position: 0,
    trips: 0,                   // complete journeys to the bridge
    rolls: 0,
    collected: [],              // spaces whose Sweetie has been taken (counts towards the dress)
    purse: 0,                   // Sweeties she can still spend at the shop
    basket: cfg.startingDecorations.slice(),   // decorations waiting to be hung
    tree: [],                   // hung decorations: { id, x, y } in percent of the tree picture
    extraRolls: 0,
    dress: null,                // null until she chooses one
    crown: spaces[Math.floor(rng() * spaces.length)],
    santaVisits: 0,
    lastSantaRoll: -Infinity
  };
}

const rollDie = (cfg, rng) => 1 + Math.floor(rng() * cfg.diceSides);

const sweetieAt = (cfg, st, space) =>
  cfg.sweetieSpaces.includes(space) && !st.collected.includes(space);

// Takes one extra roll from the present. Returns false if there are none.
function spendExtraRoll(st) {
  if (st.status !== 'playing' || st.extraRolls < 1) return false;
  st.extraRolls -= 1;
  return true;
}

// ---- 4. Moving: which stones will she step on? ----
// Works out the stones she will step on. Does not change the game.
function planMove(cfg, st, roll) {
  const goal = goalOf(cfg);
  const fromBridge = st.position === goal;
  // The first hop off the bridge lands on bridgeLeadsTo.
  const from = fromBridge ? cfg.bridgeLeadsTo - 1 : st.position;
  let to = Math.min(from + roll, goal);
  let foundOnTheWay = false;
  if (st.trips >= cfg.crownEasyAfterTrips && st.crown > from && st.crown < to) {
    to = st.crown;
    foundOnTheWay = true;
  }
  const steps = [];
  for (let s = from + 1; s <= to; s++) steps.push(s);
  return { fromBridge, steps, to, stoppedAtGoal: from + roll > goal && to === goal, foundOnTheWay };
}

// ---- 5. Landing: what happens on this stone? ----
// Moves her and returns what happened there, in the order to show it.
function land(cfg, st, plan, rng) {
  const goal = goalOf(cfg), events = [], space = plan.to;
  if (st.status !== 'playing') return events;
  st.position = space;
  st.rolls += 1;

  if (space === st.crown) {
    st.status = 'won';
    events.push({ type: 'crown', space, onTheWay: plan.foundOnTheWay });
    return events;
  }
  if (sweetieAt(cfg, st, space)) {
    st.collected.push(space);
    st.purse += 1;
    events.push({ type: 'sweetie', space, count: st.collected.length });
    if (st.collected.length === cfg.sweetiesNeeded) {
      st.status = 'choosing-dress';
      events.push({ type: 'dress' });
    }
  }
  if (cfg.shopSpaces.includes(space)) events.push({ type: 'shop' });

  // Father Christmas can pop up after any roll, wherever she is.
  const allowed = st.santaVisits < cfg.santaMaxVisits && st.rolls - st.lastSantaRoll > cfg.santaRestRolls;
  if (allowed && rng() < cfg.santaProbability) {
    st.santaVisits += 1;
    st.lastSantaRoll = st.rolls;
    st.extraRolls += cfg.santaExtraRolls;
    const decorations = [];
    for (let i = 0; i < cfg.santaDecorations; i++) decorations.push(cfg.decorations[Math.floor(rng() * cfg.decorations.length)].id);
    st.basket.push(...decorations);
    events.push({ type: 'santa', rolls: cfg.santaExtraRolls, decorations });
  }
  // The bridge comes last, so anything he brings can go straight on the tree.
  if (space === goal) {
    st.trips += 1;
    events.push({ type: 'bridge', stoppedShort: plan.stoppedAtGoal });
  }
  return events;
}

// First choice after five Sweeties, or a later change from the wardrobe.
function chooseDress(cfg, st, id) {
  if (st.collected.length < cfg.sweetiesNeeded) return false;
  if (!cfg.dresses.some(d => d.id === id)) return false;
  st.dress = id;
  if (st.status === 'choosing-dress') st.status = 'playing';
  return true;
}

// ---- 6. Shop and Christmas tree rules ----
// Swaps Sweeties from her purse for a decoration. Never touches dress progress.
function buyDecoration(cfg, st, id) {
  const d = cfg.decorations.find(x => x.id === id);
  if (!d || st.purse < d.price) return false;
  st.purse -= d.price;
  st.basket.push(id);
  return true;
}

// Keeps a decoration on the branches. The tree is a triangle in its picture.
function keepOnTree(x, y) {
  const yy = Math.min(82, Math.max(5, y)), half = 3 + (yy - 5) * 0.46;
  return { x: Math.min(50 + half, Math.max(50 - half, x)), y: yy };
}

// Takes one decoration out of the basket and hangs it.
function hangDecoration(st, basketIndex, x, y) {
  if (!(basketIndex in st.basket)) return false;
  const [id] = st.basket.splice(basketIndex, 1);
  st.tree.push(Object.assign({ id }, keepOnTree(x, y)));
  return true;
}
function moveDecoration(st, treeIndex, x, y) {
  if (!(treeIndex in st.tree)) return false;
  Object.assign(st.tree[treeIndex], keepOnTree(x, y));
  return true;
}

// The roomiest place left, for hanging by tap or keyboard.
function freeSpot(st) {
  let best = null, room = -1;
  for (let y = 16; y <= 80; y += 8) {
    const half = 1 + (y - 5) * 0.42;
    for (let x = 50 - half; x <= 50 + half + 0.01; x += half / 2) {
      const near = Math.min(60, ...st.tree.map(d => Math.hypot(d.x - x, (d.y - y) * 1.2)));
      const score = near - Math.hypot(x - 50, y - 48) * 0.12;
      if (score > room) { room = score; best = { x, y }; }
    }
  }
  return best;
}

// ---- 7. Sounds: every note is made by the browser, there are no sound files ----
let audio = null, silent = false;

function note(freq, start, length, volume, type) {
  const t = audio.currentTime + start, o = audio.createOscillator(), g = audio.createGain();
  o.type = type || 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume || 0.12, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + length + 0.05);
}
const run = (freqs, gap, length, volume, type) => freqs.forEach((f, i) => note(f, i * gap, length, volume, type));

const SOUNDS = {
  dice() { for (let i = 0; i < 7; i++) note(170 + (i * 67) % 130, i * 0.11, 0.07, 0.09, 'triangle'); },
  hop() { note(520, 0, 0.12, 0.05); note(700, 0.05, 0.12, 0.05); },
  sweetie() { run([784, 988, 1319], 0.08, 0.3, 0.1); },
  santa() { run([1568, 1319, 1568, 1319, 1568, 2093], 0.13, 0.25, 0.05, 'triangle'); },
  gift() { run([523, 659, 784, 1047, 1319], 0.07, 0.45, 0.09); },
  dress() { run([587, 740, 880, 1175, 1480, 1760], 0.09, 0.5, 0.08); },
  bridge() { run([659, 587, 784], 0.16, 0.4, 0.08); },
  win() {
    run([523, 659, 784, 1047, 784, 1047, 1319], 0.17, 0.5, 0.11, 'triangle');
    [523, 659, 784, 1047].forEach(f => note(f, 1.3, 1.6, 0.07));
  }
};

const sound = {
  setMuted(value) { silent = value; },
  play(name) {
    if (silent) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = audio || new AC();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      SOUNDS[name]();
    } catch (e) { /* the game works the same without sound */ }
  }
};

// The screen: find the parts of the page we need.
const $ = id => document.getElementById(id);
const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
const picture = src => { const i = el('img'); i.src = 'assets/' + src + '.webp'; i.alt = ''; return i; };

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

const game = $('game'), board = $('board'), view = $('board-view'), token = $('token'), die = $('die');
const goal = goalOf(cfg);
const stones = [];
let state;                                   // the one source of truth (section 3 makes it)
let player = '';                             // section 19 fills this in
let busy = false;                            // true while dice or fairy are moving
let skipping = false, wake = null;           // "Skip ahead"

// ---- 8. Waiting, so things happen one after another ----
function wait(ms) {
  if (skipping || calm.matches) ms = Math.min(ms, skipping ? 0 : 120);
  return new Promise(done => {
    const t = setTimeout(finish, ms);
    function finish() { clearTimeout(t); wake = null; done(); }
    wake = finish;
  });
}
const still = () => skipping || calm.matches;

// ---- 9. Building the board from the list of stones ----
const putOn = (node, space) => {
  node.style.left = 100 * cfg.path[space][0] / cfg.boardSize.width + '%';
  node.style.top = 100 * cfg.path[space][1] / cfg.boardSize.height + '%';
};
const colourOf = space => cfg.sweetieColours[cfg.sweetieSpaces.indexOf(space) % cfg.sweetieColours.length];

function buildBoard() {
  cfg.path.forEach((_, s) => {
    const li = el('li', 'stone'), label = el('span');
    label.textContent = s === 0 ? 'START' : s === goal ? 'Bridge' : s;
    li.append(label);
    li.classList.toggle('shop', cfg.shopSpaces.includes(s));
    li.classList.toggle('start', s === 0);
    li.classList.toggle('goal', s === goal);
    putOn(li, s);
    $('path').append(li);
    stones.push(li);
  });
  for (let i = 0; i < 14; i++) {
    const f = el('i');
    f.style.cssText = `left:${(i * 37 + 9) % 96}%;top:${(i * 53 + 14) % 88 + 6}%;animation-delay:${-i * 1.3}s`;
    document.querySelector('.fireflies').append(f);
  }
  for (let i = 0; i < cfg.sweetiesNeeded; i++) $('slots').append(el('span', 'slot'));

  // dice: opposite faces add up to seven
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const SIDE = { 1: '', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)' };
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const f = el('div', 'face');
    f.style.transform = SIDE[n] + ' translateZ(calc(var(--s)/2))';
    PIPS[n].forEach(p => { const d = el('i'); d.style.gridArea = `${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}`; f.append(d); });
    die.append(f);
  }
  cfg.dresses.forEach(d => {
    const b = el('button', 'dress'), name = el('span');
    b.type = 'button';
    b.dataset.dress = d.id;
    b.style.setProperty('--c', `var(--dress-${d.id})`);
    name.textContent = d.name;
    b.append(picture('dress-' + d.id), name);
    b.addEventListener('click', () => pickDress(d.id));
    $('dresses').append(b);
    new Image().src = `assets/fairy-${d.id}.webp`;        // ready before she needs it
    new Image().src = `assets/big-dress-${d.id}.webp`;
  });
}

// ---- 10. Drawing: make the screen match the game ----
function setImage(img, src) { if (img.getAttribute('src') !== src) img.src = src; }

function render() {
  stones.forEach((li, s) => {
    const sweet = sweetieAt(cfg, state, s), img = li.querySelector('.sweet-img');
    if (sweet && !img) { const i = picture('sweetie-' + colourOf(s)); i.className = 'sweet-img'; li.prepend(i); }
    if (!sweet && img) img.remove();
    li.classList.toggle('sweet', sweet);
    li.classList.toggle('here', s === state.position);
    li.setAttribute('aria-label', (s === 0 ? 'START' : s === goal ? 'Space ' + s + ', the Fairy Bridge' : 'Space ' + s) +
      (sweet ? ', Sweetie' : '') + (cfg.shopSpaces.includes(s) ? ', shop' : '') + (s === state.position ? `, ${player || 'the fairy'} is here` : ''));
  });
  const n = state.collected.length;
  $('sweetie-count').textContent = `${Math.min(n, cfg.sweetiesNeeded)}/${cfg.sweetiesNeeded}`;
  $('purse').textContent = state.purse;
  $('basket-count').textContent = state.basket.length;
  drawTree($('board-tree'));
  [...$('slots').children].forEach((slot, i) => {
    if (i < n && !slot.firstChild) slot.append(picture('sweetie-' + colourOf(state.collected[i])));
    if (i >= n) slot.replaceChildren();
  });
  $('extra-count').textContent = state.extraRolls;
  $('extra-count').setAttribute('aria-label', state.extraRolls + ' left');

  const dress = state.dress || cfg.starterDress;
  document.documentElement.style.setProperty('--dress', `var(--dress-${dress})`);
  setImage($('token-img'), `assets/fairy-${dress}.webp`);
  setImage($('win-fairy'), `assets/fairy-${dress}.webp`);
  setImage($('big-dress'), `assets/big-dress-${dress}.webp`);
  document.querySelectorAll('.dress').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dress === state.dress)));

  const canRoll = !busy && !state.overlay && state.status === 'playing';
  $('roll-btn').disabled = !canRoll;
  $('roll-btn').classList.toggle('ready', canRoll);
  $('extra-btn').disabled = !canRoll || state.extraRolls < 1;
  $('wardrobe-btn').disabled = !canRoll || !state.dress;
  $('wardrobe-text').textContent = state.dress ? 'Wardrobe' : `Collect ${cfg.sweetiesNeeded} Sweeties`;
  $('new-btn').disabled = busy;
  $('help-btn').disabled = busy;
  game.classList.toggle('busy', busy);
  game.classList.toggle('won', state.status === 'won');
}

// ---- 11. Decorating the tree: drag, tap or use the keyboard ----
const decoName = id => cfg.decorations.find(d => d.id === id).name;
function drawTree(box, onItem) {
  box.querySelectorAll('.deco').forEach(n => n.remove());
  state.tree.forEach((d, i) => {
    const n = onItem ? el('button', 'deco') : el('span', 'deco');
    n.style.left = d.x + '%';
    n.style.top = d.y + '%';
    n.append(picture('deco-' + d.id));
    if (onItem) { n.type = 'button'; n.setAttribute('aria-label', decoName(d.id) + ' on the tree. Use the arrow keys to move it.'); onItem(n, i); }
    box.append(n);
  });
}

function drawTreeDialog(text) {
  const left = state.basket.length;
  $('tree-text').textContent = text || (left ? 'Drag a decoration onto the tree, or tap it to hang it.'
    : state.tree.length ? 'It looks magical! You can still move the decorations around.'
      : 'You have no decorations yet. Look for Father Christmas and the shop!');
  drawTree($('big-tree'), (n, i) => {
    dragging(n, (x, y) => { moveDecoration(state, i, x, y); drawTreeDialog(); }, null);
    n.addEventListener('keydown', e => {
      const step = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
      if (!step) return;
      e.preventDefault();
      moveDecoration(state, i, state.tree[i].x + step[0], state.tree[i].y + step[1]);
      drawTreeDialog();
      $('big-tree').querySelectorAll('.deco')[i].focus();
    });
  });
  $('basket').replaceChildren(...state.basket.map((id, i) => {
    const b = el('button', 'item');
    b.type = 'button';
    b.setAttribute('aria-label', 'Hang ' + decoName(id));
    b.append(picture('deco-' + id));
    const hang = (x, y) => {
      hangDecoration(state, i, x, y);
      sound.play('sweetie');
      drawTreeDialog();
      ($('basket').querySelector('button') || $('dlg-tree').querySelector('[data-close]')).focus();
    };
    dragging(b, hang, () => { const s = freeSpot(state); hang(s.x, s.y); });
    return b;
  }));
  render();
}

// Drag with finger or mouse. `drop` gets the place on the tree; a plain tap or Enter calls `tap`.
function dragging(node, drop, tap) {
  let start = null, moved = false;
  const reset = () => { start = null; node.style.translate = ''; node.classList.remove('held'); };
  node.addEventListener('pointerdown', e => {
    if (e.button) return;
    start = [e.clientX, e.clientY];
    moved = false;
    node.setPointerCapture(e.pointerId);
  });
  node.addEventListener('pointermove', e => {
    if (!start) return;
    const dx = e.clientX - start[0], dy = e.clientY - start[1];
    if (!moved && Math.hypot(dx, dy) < 8) return;
    moved = true;
    node.classList.add('held');
    node.style.translate = `${dx}px ${dy}px`;
  });
  node.addEventListener('pointerup', e => {
    if (!start) return;
    reset();
    if (!moved) return;
    const r = $('big-tree').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100;
    if (x > -8 && x < 108 && y > -8 && y < 108) drop(x, y);
  });
  node.addEventListener('pointercancel', reset);
  node.addEventListener('click', () => { if (moved) { moved = false; return; } if (tap) tap(); });
}

// ---- 12. The shop ----
function drawShop(text) {
  $('shop-text').textContent = text || (state.purse ? 'Buy a decoration for the Christmas tree with your Sweeties.'
    : 'You have no Sweeties to spend just now. Come back when you find some!');
  const shown = cfg.sweetieColours;
  $('purse-row').replaceChildren(...Array.from({ length: state.purse }, (_, i) => picture('sweetie-' + shown[i % shown.length])));
  [...$('goods').children].forEach((b, i) => { b.disabled = state.purse < cfg.decorations[i].price; });
  render();
}
function buildShop() {
  cfg.decorations.forEach(d => {
    const b = el('button', 'good'), name = el('span'), price = el('span', 'price');
    b.type = 'button';
    name.textContent = d.name;
    for (let i = 0; i < d.price; i++) price.append(picture('sweetie-orange'));
    b.append(picture('deco-' + d.id), name, price);
    b.setAttribute('aria-label', `${d.name}, ${d.price} Sweetie${d.price > 1 ? 's' : ''}`);
    b.addEventListener('click', () => {
      if (!buyDecoration(cfg, state, d.id)) return;
      sound.play('gift');
      drawShop(`You bought a ${d.name.toLowerCase()}! Hang it on the tree at the bridge.`);
      if (b.disabled) $('dlg-shop').querySelector('[data-close]').focus();
    });
    $('goods').append(b);
  });
}

const extraRolls = n => n + (n === 1 ? ' extra roll' : ' extra rolls');
const say = text => { $('status').textContent = text; };

// ---- 13. Keeping the fairy in sight on small screens ----
function follow(space, instantly) {
  const [x, y] = cfg.path[space], k = board.clientWidth / cfg.boardSize.width;
  view.scrollTo({ left: x * k - view.clientWidth / 2, top: y * k - view.clientHeight * 0.58, behavior: instantly || still() ? 'auto' : 'smooth' });
}
function checkZoom() {
  const whole = game.classList.contains('whole');
  if (!whole) game.classList.toggle('can-zoom', board.clientWidth > view.clientWidth + 8 || board.clientHeight > view.clientHeight + 8);
  follow(state.position, true);
}

// ---- 14. Little animations ----
const TURN = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
let spins = 0;
function showDie(n, tumble) {
  if (tumble) spins += 2;
  const [x, y] = TURN[n];
  die.style.transition = tumble && !still() ? `transform ${cfg.timing.diceRoll}ms cubic-bezier(.2,.7,.3,1)` : 'none';
  // the small extra tilt lets two more sides peep out, so it looks solid
  die.style.transform = `rotateX(-14deg) rotateY(16deg) rotateX(${x + spins * 360}deg) rotateY(${y + spins * 360}deg)`;
  die.setAttribute('aria-label', 'Dice showing ' + n);
}

async function stepTo(space, ms) {
  token.style.setProperty('--hop', (still() ? 0 : ms) + 'ms');
  token.classList.remove('hop');
  void token.offsetWidth;
  token.classList.add('hop');
  putOn(token, space);
  follow(space);
  if (!skipping) sound.play('hop');
  await wait(ms);
  token.classList.remove('hop');
}

function sparkle(space, count) {
  if (calm.matches) return;
  for (let i = 0; i < count; i++) {
    const s = el('span', 'spark'), a = i / count * Math.PI * 2, far = 40 + (i % 3) * 26;
    putOn(s, space);
    board.append(s);
    s.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: `translate(${Math.cos(a) * far}px,${Math.sin(a) * far - 24}px) scale(1.5) rotate(160deg)`, opacity: 0 }],
      { duration: 800 + (i % 4) * 90, easing: 'ease-out' }).onfinish = () => s.remove();
  }
}

async function flySweet(space, index) {
  if (still()) return;
  const from = stones[space].getBoundingClientRect(), to = ($('slots').children[index] || $('purse')).getBoundingClientRect();
  const i = picture('sweetie-' + colourOf(space));
  i.className = 'flying-sweet';
  i.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px`;
  document.body.append(i);
  const dx = to.left - from.left, dy = to.top - from.top;
  i.animate([{ transform: 'none' }, { transform: `translate(${dx * 0.3}px,${dy * 0.3 - 90}px) scale(1.7)`, offset: 0.45 },
    { transform: `translate(${dx}px,${dy}px) scale(${to.width / from.width})` }], { duration: cfg.timing.collect, easing: 'ease-in-out', fill: 'forwards' });
  await wait(cfg.timing.collect);
  i.remove();
}

function confetti() {
  if (calm.matches) return;
  const c = $('confetti'), x = c.getContext('2d'), w = c.width = c.clientWidth, h = c.height = c.clientHeight;
  const colours = ['#ff5fa8', '#a66bff', '#4fb8ff', '#65d85a', '#ffd23f'];
  const bits = Array.from({ length: 110 }, (_, i) => ({ x: Math.random() * w, y: -Math.random() * h, v: 1.3 + Math.random() * 2.2, s: 5 + Math.random() * 7, a: Math.random() * 6, c: colours[i % 5] }));
  const end = performance.now() + 9000;
  (function draw(now) {
    x.clearRect(0, 0, w, h);
    if (now > end || !$('dlg-win').open) return;
    for (const b of bits) {
      b.y += b.v; b.a += 0.05;
      if (b.y > h + 10) b.y = -10;
      x.save(); x.translate(b.x + Math.sin(b.a) * 12, b.y); x.rotate(b.a); x.fillStyle = b.c;
      x.fillRect(-b.s / 2, -b.s / 3, b.s, b.s / 1.6); x.restore();
    }
    requestAnimationFrame(draw);
  })(performance.now());
}

// ---- 15. Pop-up cards ----
function openDialog(name) {
  state.overlay = name;
  render();
  const d = $('dlg-' + name);
  d.showModal();
  d.scrollTop = 0;
  return new Promise(done => d.addEventListener('close', () => {
    state.overlay = null;
    render();
    if (!$('roll-btn').disabled) $('roll-btn').focus({ preventScroll: true });
    done();
  }, { once: true }));
}

function openSanta(rolls, decorations) {
  const gift = $('gift'), btn = $('gift-btn');
  gift.classList.remove('open');
  $('gift-number').textContent = '+' + rolls;
  $('gift-word').textContent = rolls === 1 ? 'extra roll' : 'extra rolls';
  $('gift-decos').replaceChildren(...decorations.map(id => picture('deco-' + id)));
  $('gift-text').textContent = 'What could be inside?';
  btn.textContent = 'Open it!';
  btn.onclick = () => {
    if (gift.classList.contains('open')) return $('dlg-santa').close();
    gift.classList.add('open');
    sound.play('gift');
    $('gift-text').textContent = `You have ${extraRolls(rolls)}` + (decorations.length ? ` and ${decorations.length} decorations for the Christmas tree!` : '!');
    btn.textContent = 'Thank you!';
  };
  sound.play('santa');
  return openDialog('santa');
}

function openWardrobe(first) {
  $('t-dress').textContent = first ? `You collected all ${cfg.sweetiesNeeded} Sweeties! Choose your magical dress!` : 'Which dress would you like to wear?';
  return openDialog('dress');
}
function pickDress(id) {
  if (!chooseDress(cfg, state, id)) return;
  $('dlg-dress').close();
  sound.play('dress');
  token.classList.remove('twirl');
  void token.offsetWidth;
  token.classList.add('twirl');
  setTimeout(() => token.classList.remove('twirl'), 900);
  sparkle(state.position, 18);
  say(`What a beautiful ${cfg.dresses.find(d => d.id === id).name.toLowerCase()} dress! Now find the crown.`);
}

// ---- 16. One turn: roll, hop, land ----
async function takeTurn(useExtra) {
  if (busy || state.overlay || state.status !== 'playing') return;      // no double-clicks
  if (useExtra && !spendExtraRoll(state)) return;
  const thisGame = state;
  busy = true;
  skipping = false;
  render();

  const roll = rollDie(cfg, Math.random);
  die.classList.toggle('golden', !!useExtra);
  say('The dice is rolling…');
  sound.play('dice');
  showDie(roll, true);
  await wait(cfg.timing.diceRoll);
  showDie(roll);
  say(`You rolled ${roll === 6 ? 'a 6! Wow!' : 'a ' + roll + '!'}`);
  await wait(cfg.timing.pause);

  const plan = planMove(cfg, state, roll);
  if (plan.fromBridge) {
    say(`You rolled a ${roll}! Over the bridge you go!`);
  }
  stones[state.position].classList.remove('here');
  for (const s of plan.steps) {
    const crossing = plan.fromBridge && s === plan.steps[0];
    await stepTo(s, cfg.timing.hop * (crossing ? 2 : 1));
  }

  const events = land(cfg, state, plan, Math.random);
  if (!events.length) say(`You are on space ${state.position}. Roll again!`);

  for (const e of events) {
    if (e.type === 'sweetie') {
      sound.play('sweetie');
      sparkle(e.space, 12);
      const left = cfg.sweetiesNeeded - e.count;
      say(left > 0 ? `Yum! A Sweetie! ${left} more for a new dress.` : left ? 'Yum! Another Sweetie to spend at the shop!' : `Yum! That makes ${cfg.sweetiesNeeded}!`);
      stones[e.space].querySelector('.sweet-img').style.opacity = 0;
      await flySweet(e.space, e.count - 1);
      render();
      await wait(cfg.timing.pause);
    } else if (e.type === 'dress') {
      busy = false;
      await openWardrobe(true);
      busy = true;
    } else if (e.type === 'shop') {
      sound.play('bridge');
      say('You found the Toadstool Shop!');
      await wait(cfg.timing.pause);
      busy = false;
      drawShop();
      await openDialog('shop');
      say('Bye bye! Come again soon. Roll the dice!');
      busy = true;
    } else if (e.type === 'santa') {
      say('Look who it is!');
      await wait(cfg.timing.pause);
      busy = false;
      await openSanta(e.rolls, e.decorations);
      busy = true;
      say(`You have ${extraRolls(state.extraRolls)}. Roll again!`);
    } else if (e.type === 'bridge') {
      sound.play('bridge');
      say('You reached the bridge and the Christmas tree!');
      await wait(cfg.timing.pause * 2);
      busy = false;
      drawTreeDialog();
      await openDialog('tree');
      busy = true;
      say(`${e.stoppedShort ? 'The bridge is as far as you go this time.' : 'What a lovely tree!'} No crown yet! Roll to cross over to space ${cfg.bridgeLeadsTo}.`);
    } else if (e.type === 'crown') {
      say('What is that sparkling…? The crown!');
      const c = picture('crown');
      c.className = 'found';
      stones[e.space].append(c);
      sparkle(e.space, 24);
      sound.play('win');
      await wait(1300);
      busy = false;
      $('win-tree-btn').hidden = !state.basket.length;
      openDialog('win');
      confetti();
    }
  }
  if (state !== thisGame) return;
  busy = false;
  skipping = false;
  render();
  if (!state.overlay && !$('roll-btn').disabled) {
    (state.extraRolls && useExtra ? $('extra-btn') : $('roll-btn')).focus({ preventScroll: true });
  }
}

// ---- 17. Starting a game ----
function startGame() {
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  state = newGame(cfg, Math.random);
  busy = skipping = false;
  document.querySelectorAll('.found').forEach(n => n.remove());
  die.classList.remove('golden');
  showDie(6);
  token.style.setProperty('--hop', '0ms');
  putOn(token, 0);
  render();
  follow(0, true);
  say('Press Roll Dice to begin your adventure!');
}

// ---- 18. Sound on or off ----
let muted = false;
try { muted = localStorage.getItem('forest-muted') === '1'; } catch (e) { /* private browsing */ }
function showSound() {
  sound.setMuted(muted);
  $('sound-btn').classList.toggle('muted', muted);
  $('sound-btn').setAttribute('aria-pressed', String(!muted));
  $('sound-btn').setAttribute('aria-label', 'Sound');
  $('sound-text').textContent = muted ? 'Sound off' : 'Sound on';
}

// ---- 19. Whose adventure is it? ----
// The Play page puts the player's name after the # in the address, like #name=Lily.
// Browsers never send that part to the website, so the name stays on this device.
function showName() {
  const typed = new URLSearchParams(location.hash.slice(1)).get('name') || '';
  // Keep letters, spaces, hyphens and apostrophes only, and not too many of them.
  player = [...typed.replace(/[^\p{L}\p{M} '’-]/gu, '').trim()].slice(0, 16).join('');
  const owner = player ? player + '’s' : 'The';
  document.title = $('title').textContent = owner + ' Enchanted Forest Adventure';
  $('t-welcome').textContent = `Hello, ${player || 'little fairy'}!`;
  $('new-text').textContent = `${player || 'The fairy'} will go back to START and the crown will hide somewhere new.`;
  $('token').setAttribute('aria-label', player ? player + ' the fairy' : 'The fairy');
  $('win-fairy').alt = player ? player + ' the fairy' : 'The fairy';
  // Write it on the wooden sign, shrinking long names until they fit.
  const sign = $('sign-name');
  sign.textContent = owner;
  sign.style.setProperty('--fit', 1);
  sign.style.setProperty('--fit', Math.min(1, board.clientWidth * 0.19 / sign.offsetWidth));
}

// ---- 20. Connect the buttons, then begin ----
document.documentElement.style.setProperty('--glow', GLOW);
$('help-needed').textContent = NEEDED;
$('help-santa').hidden = SANTA === 0;
showName();
addEventListener('hashchange', () => { showName(); render(); });   // someone else's turn!
document.fonts.ready.then(showName);                               // measure again with the real lettering
buildBoard();
buildShop();
startGame();
showSound();
$('roll-btn').addEventListener('click', () => takeTurn(false));
$('extra-btn').addEventListener('click', () => takeTurn(true));
$('skip-btn').addEventListener('click', () => { skipping = true; showDie(Number(die.getAttribute('aria-label').slice(-1))); if (wake) wake(); });
$('wardrobe-btn').addEventListener('click', () => { if (!busy && state.dress) openWardrobe(false); });
$('help-btn').addEventListener('click', () => { if (!busy) openDialog('welcome'); });
$('new-btn').addEventListener('click', () => {
  if (busy) return;
  if (state.rolls && state.status !== 'won') openDialog('new'); else startGame();
});
$('new-yes').addEventListener('click', startGame);
$('again-btn').addEventListener('click', startGame);
$('win-tree-btn').addEventListener('click', () => {        // decorations left over at the end
  drawTreeDialog();
  $('dlg-tree').showModal();
  $('dlg-tree').addEventListener('close', () => { $('win-tree-btn').hidden = !state.basket.length; }, { once: true });
});
$('sound-btn').addEventListener('click', () => {
  muted = !muted;
  try { localStorage.setItem('forest-muted', muted ? '1' : '0'); } catch (e) { /* fine */ }
  showSound();
  sound.play('sweetie');
});
$('view-btn').addEventListener('click', () => {
  const whole = game.classList.toggle('whole');
  $('view-btn').textContent = whole ? 'Zoom in' : 'See whole forest';
  $('view-btn').setAttribute('aria-pressed', String(whole));
  checkZoom();
});
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
// A dress must be chosen the first time, so Escape cannot close that dialog.
$('dlg-dress').addEventListener('cancel', e => { if (!state.dress) e.preventDefault(); });
$('dlg-dress').addEventListener('close', () => { if (state.status === 'choosing-dress') $('dlg-dress').showModal(); });
new ResizeObserver(checkZoom).observe(view);
openDialog('welcome');
