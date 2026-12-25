// Pop Block Puzzle: drag the coloured pieces into the tray until every bubble is covered.
// Based on a real silicone pop-it block puzzle (7 by 8 tray, 15 pieces).
// Plain JavaScript, no libraries. Every section is numbered so you can find it from Inspect.
(function () {
  // ---- 1. Settings you can remix (read from the web address) ----
  // Each Remix slider adds one of these to the address, e.g. ?diff=hard&minPiece=4
  var params = new URLSearchParams(location.search);
  function num(key, min, max) {
    var raw = params.get(key);
    if (raw === null || raw === '' || isNaN(Number(raw))) return null;
    return Math.min(max, Math.max(min, Math.round(Number(raw))));
  }
  var REMIX = {
    mode: /^(climb|classic)$/.test(params.get('mode') || '') ? params.get('mode') : null,
    diff: /^(easy|normal|hard|expert)$/.test(params.get('diff') || '') ? params.get('diff') : null,
    level: num('level', 1, 13),           // which level to start the climb on
    minPiece: num('minPiece', 2, 8),      // smallest piece, in bubbles
    maxPiece: num('maxPiece', 2, 8),      // biggest piece, in bubbles
    hints: num('hints', 0, 10),           // 10 means unlimited
    timer: num('timer', 0, 20),           // seconds per bubble, 0 = no countdown
    colours: /^(all|three|one)$/.test(params.get('colours') || '') ? params.get('colours') : null,
    tray: /^#[0-9a-f]{6}$/i.test(params.get('tray') || '') ? params.get('tray') : null
  };
  var remixed = Object.keys(REMIX).some(function (k) { return REMIX[k] !== null; });

  // ---- 2. Levels, difficulties and the real toy's pieces ----
  var LEVELS = [[4,4],[4,5],[5,5],[5,6],[6,6],[6,7],[7,7],[7,8],[8,8],[8,9],[9,9],[9,10],[10,10]];
  var DIFFS = {
    easy:   { sizes: [3,3,4],   hints: Infinity, preview: 'full',    flip: false, limitPer: 0, colors: 'all' },
    normal: { sizes: [3,4,4,5], hints: 3,        preview: 'full',    flip: true,  limitPer: 0, colors: 'all' },
    hard:   { sizes: [4,5,5,6], hints: 1,        preview: 'outline', flip: true,  limitPer: 0, colors: 'three' },
    expert: { sizes: [4,5,6,6], hints: 0,        preview: 'none',    flip: true,  limitPer: 7, colors: 'one' }
  };
  var PALETTE = ['#f4e22e','#9acd32','#b266d8','#e93a2e','#2f9fe8','#2457cc','#36b8ea','#d946a0','#f26cb6','#f4782c','#a35ccb','#1f4fc2','#f7d92b','#a8d63a','#f08a2e'];
  var THREE = ['#2f9fe8', '#e93a2e', '#f4e22e'];
  var ONE = '#f0b429';
  var DEFS = [
    { id: 'yellowC', color: '#f4e22e', cells: [[0,0],[1,0],[0,1],[0,2],[1,2]] },
    { id: 'limeT',   color: '#9acd32', cells: [[2,0],[2,1],[2,2],[1,1]] },
    { id: 'purpleC', color: '#b266d8', cells: [[3,0],[4,0],[3,1],[3,2],[4,2]] },
    { id: 'redT',    color: '#e93a2e', cells: [[5,0],[5,1],[5,2],[4,1]] },
    { id: 'skyI',    color: '#2f9fe8', cells: [[6,0],[6,1],[6,2],[6,3]] },
    { id: 'navyL',   color: '#2457cc', cells: [[0,3],[1,3],[1,4],[1,5]] },
    { id: 'limeL',   color: '#a8d63a', cells: [[2,3],[3,3],[2,4]] },
    { id: 'cyanS',   color: '#36b8ea', cells: [[4,3],[5,3],[5,4],[6,4]] },
    { id: 'pinkI',   color: '#d946a0', cells: [[0,4],[0,5],[0,6],[0,7]] },
    { id: 'pinkS',   color: '#f26cb6', cells: [[3,4],[2,5],[3,5],[2,6]] },
    { id: 'yellowD', color: '#f7d92b', cells: [[4,4],[4,5]] },
    { id: 'orangeL', color: '#f4782c', cells: [[1,6],[1,7],[2,7]] },
    { id: 'orangeD', color: '#f08a2e', cells: [[5,5],[5,6]] },
    { id: 'violetL', color: '#a35ccb', cells: [[6,5],[6,6],[6,7],[5,7]] },
    { id: 'blueO',   color: '#1f4fc2', cells: [[3,6],[4,6],[3,7],[4,7]] }
  ];

  // ---- 3. The puzzle maker: always makes a puzzle that can be solved ----
  /*GEN-START*/
  /* Splits a cols x rows rectangle into connected pieces. Returns a list of cell lists. */
  function generate(cols, rows, sizes) {
    var g = [], pcs = [], x, y;
    for (y = 0; y < rows; y++) { g.push([]); for (x = 0; x < cols; x++) g[y].push(-1); }
    var dirs = [[1,0],[-1,0],[0,1],[0,-1]];
    for (y = 0; y < rows; y++) for (x = 0; x < cols; x++) {
      if (g[y][x] !== -1) continue;
      var k = sizes[Math.floor(Math.random() * sizes.length)];
      var id = pcs.length, cells = [[x, y]];
      g[y][x] = id;
      while (cells.length < k) {
        var cand = [];
        cells.forEach(function (c) {
          dirs.forEach(function (d) {
            var nx = c[0] + d[0], ny = c[1] + d[1];
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || g[ny][nx] !== -1) return;
            if (!cand.some(function (q) { return q[0] === nx && q[1] === ny; })) cand.push([nx, ny]);
          });
        });
        if (!cand.length) break;
        var pick = cand[Math.floor(Math.random() * cand.length)];
        g[pick[1]][pick[0]] = id;
        cells.push(pick);
      }
      if (cells.length === 1) {
        /* a lone cell joins a neighbouring piece */
        var join = -1;
        for (var i = 0; i < dirs.length && join < 0; i++) {
          var ax = x + dirs[i][0], ay = y + dirs[i][1];
          if (ax >= 0 && ay >= 0 && ax < cols && ay < rows && g[ay][ax] !== -1 && g[ay][ax] !== id) join = g[ay][ax];
        }
        if (join >= 0) { g[y][x] = join; pcs[join].push([x, y]); continue; }
      }
      pcs.push(cells);
    }
    return pcs;
  }
  /*GEN-END*/

  // Remix settings change the difficulty you start on (or Normal if none is chosen).
  if (remixed) {
    var rd = DIFFS[REMIX.diff || 'normal'];
    if (REMIX.minPiece !== null || REMIX.maxPiece !== null) {
      var lo = REMIX.minPiece !== null ? REMIX.minPiece : rd.sizes[0];
      var hi = REMIX.maxPiece !== null ? REMIX.maxPiece : rd.sizes[rd.sizes.length - 1];
      if (lo > hi) { var sw = lo; lo = hi; hi = sw; }
      rd.sizes = [];
      for (var sz = lo; sz <= hi; sz++) rd.sizes.push(sz);
    }
    if (REMIX.hints !== null) rd.hints = REMIX.hints >= 10 ? Infinity : REMIX.hints;
    if (REMIX.timer !== null) rd.limitPer = REMIX.timer;
    if (REMIX.colours) rd.colors = REMIX.colours;
    rd.remixed = true;
    if (REMIX.tray) document.documentElement.style.setProperty('--board', REMIX.tray);
  }
  // Inside the Vibe Build Play page the title is already shown, so hide ours to save space.
  try { if (window.self !== window.top) document.documentElement.classList.add('embedded'); } catch (e) { document.documentElement.classList.add('embedded'); }

  // ---- 4. Game state: everything the game needs to remember ----
  var $ = function (s) { return document.querySelector(s); };
  var gridEl = $('#grid'), layerEl = $('#layer'), previewEl = $('#preview'), trayEl = $('#tray');
  var msgEl = $('#msg'), winEl = $('#win');

  var COLS = 7, ROWS = 8;
  var mode = 'climb', diff = 'normal', level = 0;
  var cell = 48, pieces = [], occ = [], selId = null, drag = null;
  var secs = 0, limit = 0, timer = null, solved = false, result = '', hints = 0, hintsLeft = 0, suppress = false;
  var soundOn = true, ac = null, msgTimer = null, wave = false;
  var store = { mode: 'climb', diff: 'normal', best: {}, top: {} };
  // Saved progress. Inside the Vibe Build Play sandbox storage is switched off, so this quietly does nothing.

  try {
    var raw = JSON.parse(localStorage.getItem('popblock-v2') || 'null');
    if (raw) {
      if (raw.mode === 'climb' || raw.mode === 'classic') store.mode = raw.mode;
      if (DIFFS[raw.diff]) store.diff = raw.diff;
      if (raw.best && typeof raw.best === 'object') store.best = raw.best;
      if (raw.top && typeof raw.top === 'object') store.top = raw.top;
    }
  } catch (e) {}
  mode = store.mode; diff = store.diff;
  if (REMIX.mode) mode = REMIX.mode;
  if (REMIX.diff) diff = REMIX.diff;
  if (remixed && mode === 'climb' && REMIX.level) level = REMIX.level - 1;
  function save() {
    if (remixed) return; // a remix never overwrites your saved best times
    store.mode = mode; store.diff = diff;
    try { localStorage.setItem('popblock-v2', JSON.stringify(store)); } catch (e) {}
  }

  function norm(cs) {
    var mc = Math.min.apply(null, cs.map(function (c) { return c[0]; }));
    var mr = Math.min.apply(null, cs.map(function (c) { return c[1]; }));
    return cs.map(function (c) { return [c[0] - mc, c[1] - mr]; });
  }
  function orient(p) {
    var cs = p.base;
    if (p.flip) cs = cs.map(function (c) { return [-c[0], c[1]]; });
    for (var i = 0; i < p.rot; i++) cs = cs.map(function (c) { return [-c[1], c[0]]; });
    cs = norm(cs);
    return {
      cells: cs,
      w: Math.max.apply(null, cs.map(function (c) { return c[0]; })) + 1,
      h: Math.max.apply(null, cs.map(function (c) { return c[1]; })) + 1
    };
  }
  function byId(id) { return pieces.filter(function (p) { return p.id === id; })[0]; }
  function fmt(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  function canPlace(cs, x, y) {
    for (var i = 0; i < cs.length; i++) {
      var X = x + cs[i][0], Y = y + cs[i][1];
      if (X < 0 || Y < 0 || X >= COLS || Y >= ROWS || occ[Y][X] !== null) return false;
    }
    return true;
  }
  function place(p, x, y) {
    orient(p).cells.forEach(function (c) { occ[y + c[1]][x + c[0]] = p.id; });
    p.pos = { x: x, y: y };
  }
  function unplace(p) {
    for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (occ[y][x] === p.id) occ[y][x] = null;
    p.pos = null;
  }

  // ---- 5. Sound: a tiny "pop" made with the Web Audio API ----
  function poke() {
    if (!soundOn) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
  }
  function pop(pitch) {
    if (!soundOn || !ac) return;
    try {
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = 'sine';
      o.frequency.setValueAtTime(pitch || 560, t);
      o.frequency.exponentialRampToValueAtTime(170, t + 0.09);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(g); g.connect(ac.destination);
      o.start(t); o.stop(t + 0.12);
    } catch (e) {}
  }

  // ---- 6. Sizing: pick a bubble size that fits the screen ----
  function calcCell() {
    var wide = window.innerWidth >= 900;
    var byW = Math.floor((Math.min(window.innerWidth, 520) - 32 - 20) / COLS);
    var byH = wide ? Math.floor((window.innerHeight - 190) / ROWS) : Math.floor(window.innerHeight * 0.46 / ROWS);
    var c = wide ? Math.min(62, byH) : Math.min(58, byW, byH);
    return Math.max(28, c);
  }
  function buildGrid() {
    cell = calcCell();
    gridEl.style.fontSize = cell + 'px';
    gridEl.style.width = (cell * COLS) + 'px';
    gridEl.style.height = (cell * ROWS) + 'px';
    Array.prototype.slice.call(gridEl.querySelectorAll('.slot')).forEach(function (n) { n.remove(); });
    var frag = document.createDocumentFragment();
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      var s = document.createElement('div');
      s.className = 'slot';
      s.style.left = c + 'em'; s.style.top = r + 'em';
      frag.appendChild(s);
    }
    gridEl.insertBefore(frag, layerEl);
  }

  // ---- 7. Drawing: build the tray and pieces out of HTML boxes ----
  function pieceEl(o, size, color, cls, delayFn) {
    var el = document.createElement('div');
    el.className = 'pe' + (cls ? ' ' + cls : '');
    el.style.fontSize = size + 'px';
    el.style.width = o.w + 'em';
    el.style.height = o.h + 'em';
    el.style.setProperty('--c', color);
    o.cells.forEach(function (c, i) {
      var d = document.createElement('div');
      d.className = 'pc';
      d.style.left = c[0] + 'em'; d.style.top = c[1] + 'em';
      if (delayFn) d.style.setProperty('--d', delayFn(c, i) + 'ms');
      d.appendChild(document.createElement('i'));
      el.appendChild(d);
    });
    return el;
  }

  function renderBoard() {
    layerEl.innerHTML = '';
    pieces.forEach(function (p) {
      if (!p.pos) return;
      var o = orient(p);
      var popNow = p.pop || wave;
      var el = pieceEl(o, cell, p.color, popNow ? 'pop' : '', function (c, i) {
        return wave ? (p.pos.x + c[0] + p.pos.y + c[1]) * 45 : i * 35;
      });
      el.style.fontSize = cell + 'px';
      el.style.left = (p.pos.x * cell) + 'px';
      el.style.top = (p.pos.y * cell) + 'px';
      p.pop = false;
      attach(el, p, 'board');
      layerEl.appendChild(el);
    });
    wave = false;
  }
  function renderTray() {
    trayEl.innerHTML = '';
    var t = Math.max(18, Math.round(cell * 0.6));
    var left = pieces.filter(function (p) { return !p.pos; });
    left.forEach(function (p) {
      var wrap = document.createElement('div');
      wrap.className = 'tcell' + (p.id === selId ? ' sel' : '');
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'button');
      wrap.setAttribute('aria-label', 'Loose piece, press to rotate');
      var el = pieceEl(orient(p), t, p.color);
      wrap.appendChild(el);
      attach(wrap, p, 'tray');
      wrap.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selId = p.id; p.rot = (p.rot + 1) % 4; render(); focusSel(); }
      });
      trayEl.appendChild(wrap);
    });
    if (!left.length) {
      var e = document.createElement('p');
      e.className = 'empty';
      e.textContent = 'Every piece is on the tray.';
      trayEl.appendChild(e);
    }
  }
  function focusSel() {
    var s = trayEl.querySelector('.tcell.sel');
    if (s) { try { s.focus({ preventScroll: true }); } catch (e) {} }
  }
  function showTime() {
    var el = $('#time');
    if (limit) {
      var left = Math.max(0, limit - secs);
      el.textContent = fmt(left) + ' left';
      el.classList.toggle('warn', left <= 15);
    } else {
      el.textContent = fmt(secs);
      el.classList.remove('warn');
    }
  }
  function render() {
    if (!drag) sweepGhosts();
    renderBoard();
    renderTray();
    var n = pieces.filter(function (p) { return p.pos; }).length;
    var lead = mode === 'climb' ? 'Level ' + (level + 1) + ' · ' + COLS + '×' + ROWS + ' · ' : '';
    $('#count').textContent = lead + n + ' of ' + pieces.length + ' placed';
    showTime();
  }
  function toast(t) {
    msgEl.textContent = t;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(function () { msgEl.textContent = ''; }, 3200);
  }

  // ---- 8. Timer, winning and running out of time ----
  function startTimer() {
    if (timer || solved) return;
    timer = setInterval(function () {
      secs++;
      showTime();
      if (limit && secs >= limit) lose();
    }, 1000);
  }
  function stopTimer() { clearInterval(timer); timer = null; }
  function bestKey() { return mode + '|' + diff + '|' + COLS + 'x' + ROWS; }
  function checkWin() {
    if (solved || !pieces.every(function (p) { return p.pos; })) return;
    solved = true; result = 'win'; stopTimer(); wave = true;
    var txt = (mode === 'climb' ? 'Level ' + (level + 1) + ' cleared in ' : 'Finished in ') + fmt(secs);
    txt += hints ? ' with ' + hints + (hints === 1 ? ' hint.' : ' hints.') : '.';
    if (!hints) {
      var key = bestKey(), prev = store.best[key];
      if (!prev || secs < prev) { store.best[key] = secs; if (prev) txt += ' New best for this size.'; }
      else txt += ' Best for this size: ' + fmt(prev) + '.';
    }
    var btn = $('#again');
    if (mode === 'climb') {
      if (!store.top[diff] || level + 1 > store.top[diff]) store.top[diff] = level + 1;
      if (level + 1 < LEVELS.length) {
        var nx = LEVELS[level + 1];
        btn.textContent = 'Next level (' + nx[0] + '×' + nx[1] + ')';
        $('#winHead').textContent = 'Level clear';
      } else {
        btn.textContent = 'Start again';
        $('#winHead').textContent = 'All levels cleared';
        txt += ' You finished every size.';
      }
      txt += ' Furthest on ' + diff + ': level ' + store.top[diff] + '.';
    } else {
      btn.textContent = 'Play again';
      $('#winHead').textContent = 'Solved';
    }
    save();
    $('#winTxt').textContent = txt;
    winEl.hidden = false;
    for (var i = 0; i < 6; i++) setTimeout(function (k) { pop(380 + k * 70); }.bind(null, i), i * 90);
    render();
  }
  function lose() {
    if (solved) return;
    finishPress(true);
    solved = true; result = 'lose'; stopTimer();
    $('#winHead').textContent = 'Time is up';
    $('#winTxt').textContent = 'You placed ' + pieces.filter(function (p) { return p.pos; }).length + ' of ' + pieces.length + ' pieces.';
    $('#again').textContent = 'Try again';
    winEl.hidden = false;
    pop(180);
    render();
  }

  // ---- 9. Dragging and tapping pieces ----
  /* One press at a time, tracked on window so a lost mouse-up (Mac ctrl-click,
     trackpad drag lock, leaving the window) can always be detected and cleaned up. */
  var press = null;
  function stopListening() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('blur', onCancel);
  }
  function sweepGhosts() {
    Array.prototype.slice.call(document.querySelectorAll('.ghost')).forEach(function (g) { g.remove(); });
  }
  function finishPress(cancel) {
    var pr = press;
    stopListening();
    press = null;
    if (!pr) { if (drag) endDrag(true); sweepGhosts(); return; }
    suppress = true; setTimeout(function () { suppress = false; }, 80);
    if (pr.moved) endDrag(cancel);
    else if (!cancel) tap(pr.p, pr.from);
  }
  function onMove(e) {
    if (!press || e.pointerId !== press.id) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { finishPress(false); return; }
    if (!press.moved && Math.hypot(e.clientX - press.sx, e.clientY - press.sy) > 7) {
      press.moved = true;
      beginDrag(press.p, press.from, press.el, e);
    }
    if (press.moved) moveDrag(e);
  }
  function onUp(e) { if (press && e.pointerId === press.id) finishPress(false); }
  function onCancel() { finishPress(true); }

  function attach(el, p, from) {
    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && (e.button !== 0 || e.ctrlKey)) return;
      if (solved) return;
      e.preventDefault();
      if (press || drag) finishPress(true);
      press = { p: p, from: from, el: el, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onCancel);
      poke();
    });
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
  }
  document.addEventListener('contextmenu', function (e) {
    if (press || drag) { e.preventDefault(); finishPress(true); }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) finishPress(true); });

  function tap(p, from) {
    selId = p.id;
    if (from === 'tray') { p.rot = (p.rot + 1) % 4; pop(300); }
    else { unplace(p); pop(240); }
    render();
  }
  function makeGhost() {
    if (drag.ghost) drag.ghost.remove();
    var g = pieceEl(orient(drag.p), cell, drag.p.color, 'ghost');
    g.style.fontSize = cell + 'px';
    document.body.appendChild(g);
    drag.ghost = g;
  }
  function beginDrag(p, from, el, e) {
    selId = p.id;
    drag = { p: p, from: from, el: el, ghost: null, x: e.clientX, y: e.clientY, lift: e.pointerType === 'mouse' ? 0 : cell * 1.6, gx: 0, gy: 0, ok: false };
    if (from === 'board') unplace(p);
    el.style.opacity = from === 'board' ? '0' : '0.3';
    makeGhost();
    startTimer();
    moveDrag(e);
  }
  function moveDrag(e) {
    drag.x = e.clientX; drag.y = e.clientY;
    updateDrag();
  }
  function updateDrag() {
    var o = orient(drag.p);
    var left = drag.x - o.w * cell / 2;
    var top = drag.y - o.h * cell / 2 - drag.lift;
    drag.ghost.style.transform = 'translate(' + left + 'px,' + top + 'px)';
    var gr = gridEl.getBoundingClientRect();
    drag.gx = Math.round((left - gr.left) / cell);
    drag.gy = Math.round((top - gr.top) / cell);
    previewEl.innerHTML = '';
    var near = drag.gx + o.w > 0 && drag.gy + o.h > 0 && drag.gx < COLS && drag.gy < ROWS;
    drag.ok = false;
    if (!near) return;
    var ok = canPlace(o.cells, drag.gx, drag.gy);
    drag.ok = ok;
    var pv = DIFFS[diff].preview;
    if (pv === 'none') return;
    o.cells.forEach(function (c) {
      var X = drag.gx + c[0], Y = drag.gy + c[1];
      if (X < 0 || Y < 0 || X >= COLS || Y >= ROWS) return;
      var d = document.createElement('div');
      d.className = 'pv ' + (pv === 'full' ? (ok ? 'ok' : 'bad') : 'neutral');
      d.style.left = (X * cell) + 'px'; d.style.top = (Y * cell) + 'px';
      d.style.width = cell + 'px'; d.style.height = cell + 'px';
      previewEl.appendChild(d);
    });
  }
  function endDrag(cancel) {
    var d = drag;
    drag = null;
    if (!d) { sweepGhosts(); return; }
    d.ghost.remove();
    sweepGhosts();
    previewEl.innerHTML = '';
    if (!cancel && d.ok) {
      place(d.p, d.gx, d.gy);
      d.p.pop = true;
      pop(560);
      render();
      checkWin();
    } else {
      if (!cancel && d.from === 'board') toast('That spot is taken, so the piece went back to the tray.');
      render();
    }
  }

  /* tap an empty bubble to drop the selected piece */
  gridEl.addEventListener('click', function (e) {
    if (suppress || solved || e.target.closest('.pe')) return;
    var p = byId(selId);
    if (!p || p.pos) { toast('Pick a loose piece first, then tap a bubble.'); return; }
    var gr = gridEl.getBoundingClientRect();
    var col = Math.floor((e.clientX - gr.left) / cell), row = Math.floor((e.clientY - gr.top) / cell);
    var o = orient(p);
    var x = Math.min(Math.max(col - Math.floor(o.w / 2), 0), COLS - o.w);
    var y = Math.min(Math.max(row - Math.floor(o.h / 2), 0), ROWS - o.h);
    poke();
    if (!canPlace(o.cells, x, y)) { toast('That piece does not fit there. Try rotating it.'); return; }
    place(p, x, y); p.pop = true; startTimer(); pop(560); render(); checkWin();
  });

  // ---- 10. Buttons and keys: rotate, flip, hint ----
  function target() {
    if (drag) return drag.p;
    var p = byId(selId);
    if (p && !p.pos) return p;
    var first = pieces.filter(function (q) { return !q.pos; })[0];
    if (first) selId = first.id;
    return first;
  }
  function rotate() {
    var p = target(); if (!p || solved) return;
    p.rot = (p.rot + 1) % 4; pop(300);
    if (drag) updateDragGhost(); else render();
  }
  function flip() {
    var p = target(); if (!p || solved) return;
    p.flip = !p.flip; pop(300);
    if (drag) updateDragGhost(); else render();
  }
  function updateDragGhost() { makeGhost(); updateDrag(); }
  $('#rot').addEventListener('click', function () { poke(); rotate(); });
  $('#flip').addEventListener('click', function () { poke(); flip(); });
  document.addEventListener('keydown', function (e) {
    if (e.target && /^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'Escape') { finishPress(true); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'r' || e.key === 'R') rotate();
    if (e.key === 'f' || e.key === 'F') flip();
  });

  function hintLabel() {
    var b = $('#hint'), h = DIFFS[diff].hints;
    if (h === Infinity) { b.textContent = 'Hint'; b.disabled = false; }
    else { b.textContent = 'Hint (' + hintsLeft + ')'; b.disabled = hintsLeft <= 0; }
  }
  $('#hint').addEventListener('click', function () {
    poke();
    if (solved || hintsLeft <= 0) return;
    var left = pieces.filter(function (p) { return !p.pos; });
    if (!left.length) return;
    var p = left[Math.floor(Math.random() * left.length)];
    p.rot = 0; p.flip = false;
    var o = orient(p), x = p.sol.x, y = p.sol.y, bumped = {}, n = 0;
    o.cells.forEach(function (c) { var id = occ[y + c[1]][x + c[0]]; if (id && !bumped[id]) { bumped[id] = 1; n++; } });
    Object.keys(bumped).forEach(function (id) { unplace(byId(id)); });
    place(p, x, y); p.pop = true; hints++; selId = null;
    if (hintsLeft !== Infinity) hintsLeft--;
    hintLabel();
    startTimer(); pop(620);
    toast('Hint: one piece placed' + (n ? ', ' + n + (n === 1 ? ' piece' : ' pieces') + ' moved back to the tray.' : '.'));
    render(); checkWin();
  });
  $('#new').addEventListener('click', function () { poke(); newGame(); });
  $('#restart').addEventListener('click', function () { poke(); level = 0; newGame(); });
  $('#again').addEventListener('click', function () {
    poke();
    if (result === 'win' && mode === 'climb') level = level + 1 < LEVELS.length ? level + 1 : 0;
    newGame();
  });
  $('#snd').addEventListener('click', function () {
    soundOn = !soundOn;
    this.textContent = soundOn ? 'Sound on' : 'Sound off';
    this.setAttribute('aria-pressed', String(soundOn));
    if (soundOn) { poke(); pop(560); }
  });
  $('#mode').addEventListener('change', function () { mode = this.value; level = 0; save(); newGame(); });
  $('#diff').addEventListener('change', function () { diff = this.value; save(); newGame(); });

  function rulesText() {
    var d = DIFFS[diff], parts = [];
    if (mode === 'climb') {
      parts.push('pieces of ' + d.sizes[0] + ' to ' + d.sizes[d.sizes.length - 1] + ' bubbles');
      if (d.colors === 'three') parts.push('three colours only');
      if (d.colors === 'one') parts.push('every piece the same colour');
    } else {
      parts.push('your 15 photo pieces');
    }
    if (d.flip) parts.push('some pieces start mirrored, so use Flip');
    parts.push(d.hints === Infinity ? 'unlimited hints' : d.hints === 0 ? 'no hints' : d.hints + (d.hints === 1 ? ' hint' : ' hints'));
    parts.push(d.preview === 'full' ? 'green or red fit preview' : d.preview === 'outline' ? 'plain outline while dragging, no fit colours' : 'no preview while dragging');
    if (d.limitPer) parts.push('a countdown of ' + d.limitPer + ' seconds per bubble');
    if (d.remixed) parts.push('remixed settings');
    var s = parts.join(', ');
    return s.charAt(0).toUpperCase() + s.slice(1) + '.';
  }

  // ---- 11. Setting up a new puzzle ----
  function newGame() {
    stopTimer(); finishPress(true);
    var d = DIFFS[diff];
    secs = 0; solved = false; result = ''; hints = 0; hintsLeft = d.hints; selId = null; drag = null; wave = false;
    winEl.hidden = true; msgEl.textContent = '';
    var defs = [];
    if (mode === 'classic') {
      COLS = 7; ROWS = 8;
      defs = DEFS.map(function (x) { return { id: x.id, color: x.color, cells: x.cells }; });
    } else {
      COLS = LEVELS[level][0]; ROWS = LEVELS[level][1];
      generate(COLS, ROWS, d.sizes).forEach(function (cells, i) {
        var color = d.colors === 'one' ? ONE : d.colors === 'three' ? THREE[Math.floor(Math.random() * 3)] : PALETTE[i % PALETTE.length];
        defs.push({ id: 'p' + i, color: color, cells: cells });
      });
    }
    limit = d.limitPer ? COLS * ROWS * d.limitPer : 0;
    occ = [];
    for (var y = 0; y < ROWS; y++) { occ.push([]); for (var x = 0; x < COLS; x++) occ[y].push(null); }
    pieces = defs.map(function (df) {
      var mc = Math.min.apply(null, df.cells.map(function (c) { return c[0]; }));
      var mr = Math.min.apply(null, df.cells.map(function (c) { return c[1]; }));
      return { id: df.id, color: df.color, base: norm(df.cells), sol: { x: mc, y: mr }, rot: Math.floor(Math.random() * 4), flip: d.flip && Math.random() < 0.5, pos: null, pop: false };
    });
    for (var i = pieces.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = pieces[i]; pieces[i] = pieces[j]; pieces[j] = t;
    }
    $('#mode').value = mode; $('#diff').value = diff;
    $('#restart').hidden = mode !== 'climb';
    $('#rules').textContent = rulesText();
    $('#sub').textContent = 'Fit all ' + pieces.length + ' pieces into the ' + COLS + ' by ' + ROWS + ' tray so that every bubble is covered.' + (mode === 'climb' ? ' Each cleared level makes the tray bigger.' : '');
    hintLabel();
    buildGrid();
    render();
  }

  var rt = null;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { if (!drag) { buildGrid(); render(); } }, 120);
  });

  newGame();
})();

