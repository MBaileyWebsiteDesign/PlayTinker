// Creator sign-in page.
import { $ } from './studio/util.js';

$('#signin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  $('#signin-msg').textContent = '';
  try {
    const res = await fetch('/api/account/sign-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('#si-name').value, code: $('#si-code').value }) });
    const r = await res.json();
    if (res.ok) { location.href = '/studio'; return; }
    $('#signin-msg').textContent = r.error;
  } catch (err) {
    $('#signin-msg').textContent = 'Couldn\'t connect. Check your internet and try again.';
  }
  btn.disabled = false;
});
