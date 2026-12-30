// The admin portal: costs, users and settings.
import { $, esc, timeAgo } from './studio/util.js';

let users = [];

async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch('/api/admin' + path, { method, ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }) });
  } catch (e) { throw new Error('Couldn\'t connect. Check your internet and try again.'); }
  const r = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/sign-in') { showLogin(true); throw new Error('Please sign in again.'); }
  if (!res.ok) throw new Error(r.error || 'Something went wrong. Please try again.');
  return r;
}

/* ---- money and dates ---- */
const usd = (n) => (n > 0 && n < 0.0005 ? 'under $0.001' : '$' + n.toFixed(n >= 1 || n === 0 ? 2 : 3));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const niceDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const STATUS = {
  ok: 'Worked', 'too-long': 'Cut off: too long', unreadable: 'Answer couldn\'t be read', 'no-answer': 'No answer in time',
  'error-401': 'Key not accepted', 'error-403': 'Key not allowed', 'error-400': 'Refused by Claude: check credit balance and model', 'error-404': 'Model not found', 'error-429': 'Claude rate limit reached', 'error-529': 'Claude was busy',
};
const table = (heads, rows) => `<div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${heads[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/* ---- signing in ---- */
function showLogin(ready) {
  $('#ad-main').hidden = true;
  $('#ad-login').hidden = false;
  $('#ad-setup').hidden = ready;
  $('#ad-form').hidden = !ready;
}
$('#ad-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#ad-login-msg').textContent = '';
  try {
    await api('/sign-in', 'POST', { password: $('#ad-pass').value });
    $('#ad-pass').value = '';
    await open();
  } catch (err) { $('#ad-login-msg').textContent = err.message; }
});
$('#ad-out').addEventListener('click', async () => { await api('/sign-out', 'POST').catch(() => {}); location.reload(); });
$('#ad-refresh').addEventListener('click', () => open().catch(showProblem));

async function open() {
  const [o, u] = await Promise.all([api('/overview'), api('/users')]);
  users = u.users;
  renderAlerts(o); renderCosts(o); renderSettings(o.settings); renderUsers();
  $('#ad-login').hidden = true;
  $('#ad-main').hidden = false;
}
const showProblem = (err) => { $('#ad-alerts').innerHTML = `<p class="ad-alert">⚠ ${esc(err.message)}</p>`; };

/* ---- costs ---- */
function renderAlerts(o) {
  const a = [];
  if (!o.ai.keySet) a.push('Pip isn\'t connected to Claude, so everyone is in practice mode. Add a secret called <code>ANTHROPIC_API_KEY</code> to this app on Fly.io to connect it.');
  else if (!o.settings.aiOn) a.push('AI Pip is switched off in Settings.');
  else if (o.today.usd >= o.settings.dailyUsd) a.push('Today\'s spending limit has been reached. Pip is in practice mode until midnight.');
  if (o.ai.keySet && !o.ai.priceKnown) a.push(`The site doesn't know the price of <code>${esc(o.ai.model)}</code>, so costs are counted at a high guess.`);
  if (!o.persistent) a.push('No storage is connected. Users, settings and costs will be lost when the site restarts.');
  $('#ad-alerts').innerHTML = a.map((t) => `<p class="ad-alert">⚠ ${t}</p>`).join('');
}
function renderCosts(o) {
  const left = Math.max(0, o.settings.dailyUsd - o.today.usd), acc = o.accuracy;
  const pct = acc.estUsd ? Math.round((acc.costUsd / acc.estUsd) * 100) : null;
  const tiles = [
    ['Spent today', usd(o.today.usd), `${usd(left)} left of ${usd(o.settings.dailyUsd)}`],
    ['AI messages today', o.today.messages, `${o.month.messages} this month`],
    ['Spent this month', usd(o.month.usd), `Model: ${esc(o.ai.model)}`],
    ['Real cost compared with estimate', pct === null ? 'None yet' : pct + '%', acc.correcting ? 'Estimates now correct themselves' : `Estimates start correcting themselves after ${acc.needed} requests (${acc.samples} so far)`],
  ];
  $('#ad-tiles').innerHTML = tiles.map(([l, v, s]) => `<div class="card"><p class="small">${l}</p><p class="ad-num">${v}</p><p class="small">${s}</p></div>`).join('');

  const max = Math.max(...o.days.map((d) => d.usd));
  const chart = $('#ad-chart');
  $('#ad-chart-read').textContent = max ? `Highest day: ${usd(max)}. Tap or point at a bar to see that day.` : 'Nothing spent yet.';
  chart.innerHTML = o.days.map((d, i) => `<button type="button" data-i="${i}" aria-label="${niceDay(d.day)}: ${usd(d.usd)}, ${plural(d.messages, 'message')}"><span style="height:${max ? Math.max(d.usd ? 2 : 0, (d.usd / max) * 100) : 0}%"></span></button>`).join('')
    + `<i>${niceDay(o.days[0].day)}</i><i>Today</i>`;
  const read = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = o.days[b.dataset.i];
    $('#ad-chart-read').textContent = `${niceDay(d.day)}: ${usd(d.usd)} from ${plural(d.messages, 'message')}`;
  };
  chart.onpointerover = read; chart.onfocusin = read; chart.onclick = read;
  $('#ad-days').innerHTML = table(['Day', 'Messages', 'Spent'], o.days.slice().reverse().map((d) => [niceDay(d.day), d.messages, usd(d.usd)]));

  $('#ad-recent').innerHTML = o.recent.length ? table(['When', 'Who', 'Job', 'Estimate', 'Actual', 'Result'], o.recent.map((r) => [
    timeAgo(r.at), r.username ? esc(r.username) : 'Visitor or deleted', r.size[0].toUpperCase() + r.size.slice(1), usd(r.estUsd),
    usd(r.costUsd) + (r.assumed ? ' (most it could be)' : ''), esc(STATUS[r.status] || r.status.replace('error-', 'Claude error ')),
  ])) : '<p>No AI requests yet.</p>';
}

/* ---- users ---- */
function renderUsers() {
  $('#users-count').textContent = users.length || '';
  $('#user-list').innerHTML = users.length ? users.map((u) => `
    <div class="card ad-user" data-id="${u.id}">
      <div><b>${esc(u.username)}</b> <span class="tag ${u.paused ? 'warn' : ''}">${u.paused ? 'Paused' : 'Active'}</span>
        <p class="small">${plural(u.messagesToday, 'AI message')} today · ${u.messages30} in 30 days, costing ${usd(u.usd30)}<br>Last used: ${u.lastSeenAt ? timeAgo(u.lastSeenAt) : 'never'} · Permission confirmed ${new Date(u.permissionAt).toLocaleDateString('en-GB')}</p></div>
      <form class="ad-limit"><label for="lim-${u.id}">Messages per day</label><input id="lim-${u.id}" type="number" min="0" max="500" step="1" value="${u.dailyMessages ?? ''}" placeholder="Standard"><button class="btn btn-ghost btn-sm" type="submit">Set</button></form>
      <div class="btn-row">
        <button type="button" class="btn btn-ghost btn-sm" data-act="pause">${u.paused ? 'Unpause' : 'Pause'}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-act="code">New code</button>
        <button type="button" class="btn btn-ghost btn-sm" data-act="delete">Delete</button>
      </div>
      <p class="form-msg" role="status"></p>
    </div>`).join('') : '<p>No users yet. Add the first one above.</p>';
}
async function reloadUsers() { users = (await api('/users')).users; renderUsers(); }
function showCode({ username, code }) {
  const el = $('#new-code');
  el.innerHTML = `<h2 class="h-sm">Sign-in code for ${esc(username)}</h2><p class="ad-code">${esc(code)}</p><p>Write it down or copy it now. It won't be shown again. They sign in at <b>${esc(location.host)}/sign-in</b>.</p><button type="button" class="btn btn-teal btn-sm">Copy code</button>`;
  el.hidden = false;
  el.querySelector('button').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(code); e.target.textContent = 'Copied'; } catch (err) { e.target.textContent = 'Select and copy it above'; }
  });
  el.focus();
  el.scrollIntoView({ block: 'center' });
}
$('#user-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#user-msg').textContent = '';
  try {
    const r = await api('/users', 'POST', { username: $('#u-name').value, permission: $('#u-perm').checked });
    e.target.reset();
    await reloadUsers();
    showCode(r);
  } catch (err) { $('#user-msg').textContent = err.message; }
});
$('#user-list').addEventListener('submit', async (e) => {
  e.preventDefault();
  const card = e.target.closest('.ad-user'), v = e.target.querySelector('input').value;
  try {
    await api('/users/' + card.dataset.id, 'PATCH', { dailyMessages: v === '' ? null : Number(v) });
    card.querySelector('.form-msg').textContent = v === '' ? 'Back to the standard number.' : `Set to ${v} a day.`;
  } catch (err) { card.querySelector('.form-msg').textContent = err.message; }
});
$('#user-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const card = b.closest('.ad-user'), u = users.find((x) => x.id === Number(card.dataset.id)), act = b.dataset.act;
  // Two taps for anything that can't be undone
  if (act !== 'pause' && !b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = act === 'delete' ? 'Really delete?' : 'Replace old code?';
    return;
  }
  try {
    if (act === 'pause') await api('/users/' + u.id, 'PATCH', { paused: !u.paused });
    if (act === 'delete') { await api('/users/' + u.id, 'DELETE'); $('#new-code').hidden = true; }
    const code = act === 'code' ? await api(`/users/${u.id}/code`, 'POST') : null;
    await reloadUsers();
    if (code) showCode(code);
  } catch (err) { card.querySelector('.form-msg').textContent = err.message; }
});

/* ---- settings ---- */
function renderSettings(s) {
  $('#s-on').checked = s.aiOn; $('#s-access').value = s.access; $('#s-usd').value = s.dailyUsd; $('#s-msgs').value = s.dailyMessages;
}
$('#ap-settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/settings', 'PUT', { aiOn: $('#s-on').checked, access: $('#s-access').value, dailyUsd: Number($('#s-usd').value), dailyMessages: Number($('#s-msgs').value) });
    await open();
    $('#set-msg').textContent = 'Saved.';
  } catch (err) { $('#set-msg').textContent = err.message; }
});

/* ---- start ---- */
api('/session').then((s) => {
  $('#ad-min').textContent = s.minLength;
  return s.signedIn ? open() : showLogin(s.ready);
}).catch((err) => { showLogin(true); $('#ad-login-msg').textContent = err.message; });
