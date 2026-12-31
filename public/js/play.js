// Game library: Play, Inspect, Remix.

// ---- Who is playing? ----
// There are no accounts yet, so the player types a name and it stays in this browser only.
// When accounts arrive, make playerName() return the logged-in player's name. Nothing else needs to change.
const PLAYER_KEY = 'vibecodeplay.player';
function playerName() {
  try { return localStorage.getItem(PLAYER_KEY) || ''; } catch (e) { return ''; }
}
function rememberPlayer(name) {
  try { if (name) localStorage.setItem(PLAYER_KEY, name); else localStorage.removeItem(PLAYER_KEY); } catch (e) { /* private browsing */ }
}

(async function () {
  const lib = document.getElementById('library');
  const studio = document.getElementById('studio');
  if (!lib) return;
  const games = await (await fetch('/games/games.json')).json();
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let player = playerName();
  // Some games star the player: "Lily's Enchanted Forest"
  const titleOf = (g) => (player && g.namedTitle ? g.namedTitle.replace('{name}', () => player) : g.title);

  lib.innerHTML = games.map((g) => `
    <article class="card game-card">
      <img class="cover" src="${g.image}" alt="">
      <h3 data-title="${g.id}">${esc(titleOf(g))}</h3>
      <p>${g.blurb}</p>
      <p class="small">${g.controls} · <span class="tag">${g.visibility}</span></p>
      <div class="actions">
        <a class="btn btn-orange btn-sm" href="?game=${g.id}#play">Play</a>
        <a class="btn btn-teal btn-sm" href="?game=${g.id}#inspect">Inspect</a>
        <a class="btn btn-lilac btn-sm" href="?game=${g.id}#remix">Remix</a>
      </div>
    </article>`).join('') + `
    <article class="card mint">
      <h3>Your game here?</h3>
      <p>Games made by creators can appear here once they pass the Creator's Check <b>and</b> a parent or guardian allows public sharing.</p>
      <a class="btn btn-dark btn-sm" href="/create">Start creating</a>
    </article>`;

  const id = new URLSearchParams(location.search).get('game');
  const game = games.find((g) => g.id === id);
  if (!game) return;
  studio.hidden = false;
  document.getElementById('studio-controls').textContent = game.controls;
  const frame = document.getElementById('game-frame');
  const base = `/games/${game.id}/index.html`;
  // The name goes after the #, which browsers keep to themselves, so it never reaches our server.
  let page = base;
  const address = () => page + (game.namedTitle ? '#name=' + encodeURIComponent(player) : '');
  function showTitle() {
    document.getElementById('studio-title').textContent = frame.title = titleOf(game);
    lib.querySelector(`[data-title="${game.id}"]`).textContent = titleOf(game);
  }
  showTitle();
  frame.src = address();
  if (game.namedTitle) {
    const who = document.getElementById('player-form'), box = document.getElementById('player-name');
    who.hidden = false;
    box.value = player;
    who.addEventListener('submit', (e) => {
      e.preventDefault();
      player = box.value = box.value.replace(/[^\p{L}\p{M} '’-]/gu, '').trim(); // letters, spaces, hyphens and apostrophes
      rememberPlayer(player);
      showTitle();
      frame.contentWindow.location.replace(new URL(address(), location.href)); // only the # changes, so the game carries on
    });
  }
  // Puzzle games are taller than they are wide, so a game can ask for its own frame shape.
  if (game.aspect) { frame.style.aspectRatio = game.aspect; frame.style.maxHeight = '88vh'; }
  if (game.minHeight) frame.style.minHeight = game.minHeight + 'px'; // room for buttons on narrow phones

  // Full screen: "3 / 5" means 3 wide and 5 tall. Games without a shape of their own are 16 wide and 10 tall.
  const [across, down] = (game.aspect || '16 / 10').split('/').map(Number);
  setUpFullScreen({ box: frame.parentElement, target: frame, button: document.getElementById('game-full'), ratio: across / down, stretch: Boolean(game.aspect), focus: () => frame.focus() });

  // Inspect: show the real source code, with comments highlighted
  const src = await (await fetch(`/games/${game.id}/game.js`)).text();
  const lines = src.split('\n');
  const isNote = (l) => /^\s*\/\//.test(l);
  // changes: a Map of line number -> what the player's remix does to that line
  function showSource(changes) {
    document.getElementById('source').innerHTML = lines.map((l, i) => changes.has(i)
      ? `<mark>${esc(l)}   // your remix: ${esc(changes.get(i))}</mark>`
      : isNote(l) ? `<span class="c">${esc(l)}</span>` : esc(l)).join('\n');
  }
  showSource(new Map());
  document.getElementById('explain').innerHTML = game.explain
    .map(([h, t]) => `<li><b>${h}</b><br>${t}</li>`).join('');

  // Remix: sliders write to the URL the game reads its settings from
  const form = document.getElementById('remix-form');
  form.innerHTML = game.params.map((p) => p.type === 'color'
    ? `<div class="field"><label for="p-${p.key}">${p.label}</label><input id="p-${p.key}" name="${p.key}" type="color" value="${p.value}"><span class="hint">${p.hint}</span></div>`
    : p.type === 'select'
    ? `<div class="field"><label for="p-${p.key}">${p.label}</label><select id="p-${p.key}" name="${p.key}">${p.options.map(([v, t]) => `<option value="${v}"${v === p.value ? ' selected' : ''}>${t}</option>`).join('')}</select><span class="hint">${p.hint}</span></div>`
    : `<div class="field"><div class="range-row"><label for="p-${p.key}">${p.label}</label><output id="o-${p.key}">${p.value}</output></div>
       <input id="p-${p.key}" name="${p.key}" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}"><span class="hint">${p.hint}</span></div>`
  ).join('') + `<div class="btn-row"><button class="btn btn-lilac" type="submit">Try my remix</button><button class="btn btn-ghost" type="reset">Reset</button></div>`;
  // Show the exact line of game.js that each changed setting is read on, as the sliders move.
  const codeBox = document.getElementById('remix-code');
  function showChanges() {
    const now = new FormData(form), changes = new Map();
    const parts = game.params.filter((p) => String(now.get(p.key)).toLowerCase() !== String(p.value).toLowerCase()).map((p) => {
      const at = lines.findIndex((l) => !isNote(l) && l.includes(`'${p.key}'`));
      if (at < 0) return '';
      changes.set(at, now.get(p.key));
      return `<span class="c">// Line ${at + 1} · ${esc(p.label)}: was ${esc(String(p.value))}, now ${esc(now.get(p.key))}</span>\n${esc(lines[at].trim())}`;
    }).filter(Boolean);
    codeBox.innerHTML = parts.join('\n\n') || '<span class="c">// Nothing changed yet. Move a slider and its line of code appears here.</span>';
    showSource(changes);
  }
  showChanges();
  form.addEventListener('input', (e) => { const o = document.getElementById('o-' + e.target.name); if (o) o.textContent = e.target.value; showChanges(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    page = base + '?' + new URLSearchParams(new FormData(form)).toString();
    frame.src = address();
    frame.focus();
    document.getElementById('remix-note').hidden = false;
  });
  form.addEventListener('reset', () => setTimeout(() => {
    game.params.forEach((p) => { const o = document.getElementById('o-' + p.key); if (o) o.textContent = p.value; });
    showChanges();
    page = base;
    frame.src = address();
  }));

  studio.scrollIntoView({ block: 'start' });
})();
