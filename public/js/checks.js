// Renders check reports from /api/prompt-check and /api/creators-check.
// Every report shows the verdict, the reasoning, the evidence and whether a person should review it.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LABEL = { pass: 'Looks good', work: 'Could improve', missing: 'Missing' };

  function render(el, r) {
    const box = r.kind === 'prompt-check' ? document.getElementById('prompt') : null;
    el.hidden = false;
    el.innerHTML = `
      <div class="score">
        <div class="ring" style="--p:${r.score}"><span>${r.score}</span></div>
        <div>
          <h3 style="margin:0">${r.result === 'ready' ? 'Ready!' : r.score >= 50 ? 'Nearly there' : 'Good start'}</h3>
          <p class="small" style="margin:0">Checked ${new Date(r.checkedAt).toLocaleString('en-GB')} · ${esc(r.checker.engine)}</p>
        </div>
      </div>
      ${r.review.recommended ? `<div class="review yes">Human review recommended: ${r.review.reasons.map(esc).join(' ')}</div>` : ''}
      ${r.understood ? `<p><b>Here's what I think you want:</b> ${esc(r.understood)}</p>` : ''}
      <ul class="crit">
        ${r.criteria.map((c) => `
          <li><span class="st ${c.status}">${LABEL[c.status]}</span>
            <div><b>${esc(c.label)}</b>${c.question ? `<span class="small">${esc(c.question)}</span>` : ''}
              <p>${esc(c.justification)}</p>
              ${c.evidence && c.evidence.length ? `<p><i>Evidence: “${esc(c.evidence[0])}”</i></p>` : ''}
              <p class="small">Confidence: ${esc(c.confidence)}</p>
            </div></li>`).join('')}
      </ul>
      ${r.questions && r.questions.length ? `<div class="ask"><h4>Questions to think about</h4><ul>${r.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}
      ${r.improvedPrompt ? `<div class="callout"><b>A good next prompt for your idea:</b>
        <p style="margin:6px 0 12px">${esc(r.improvedPrompt).replace(/\[[^\]]+\]/g, '<mark>$&</mark>')}</p>
        <button class="btn btn-dark btn-sm" type="button" data-use-prompt>Use this and fill in the gaps</button></div>` : ''}
      ${r.understood && box ? '<div class="btn-row" style="margin:0 0 14px"><button class="btn btn-orange" type="button" data-to-studio>Take my prompt to the Studio</button></div>' : ''}
      ${r.nextStep ? `<p><b>${esc(r.nextStep)}</b></p>` : ''}
      <p class="small">${esc(r.disclaimer)}</p>
      <details class="json"><summary>See the full check record (what reviewers see)</summary><pre>${esc(JSON.stringify(r, null, 2))}</pre></details>`;
    const use = el.querySelector('[data-use-prompt]');
    if (use) use.addEventListener('click', () => {
      box.value = r.improvedPrompt; box.dispatchEvent(new Event('input'));
      box.focus(); box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const gap = box.value.match(/\[[^\]]+\]/);                 // select the first gap, ready to type over
      if (gap) box.setSelectionRange(gap.index, gap.index + gap[0].length);
    });
    const go = el.querySelector('[data-to-studio]');
    if (go) go.addEventListener('click', () => {
      try { sessionStorage.setItem('vibecodeplay.idea', box.value.trim()); } catch (e) { /* the Studio just opens empty */ }
      location.href = '/studio';
    });
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.json();
  }

  const pf = document.getElementById('prompt-form');
  if (pf) {
    pf.addEventListener('submit', async (e) => {
      e.preventDefault();
      render(document.getElementById('prompt-report'), await post('/api/prompt-check', { prompt: pf.prompt.value }));
    });
    document.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => {
      pf.prompt.value = b.dataset.example; pf.prompt.dispatchEvent(new Event('input')); pf.requestSubmit();
    }));
  }

  const cf = document.getElementById('cc-form');
  if (cf) {
    cf.addEventListener('submit', async (e) => {
      e.preventDefault();
      render(document.getElementById('cc-report'), await post('/api/creators-check', Object.fromEntries(new FormData(cf))));
    });
    const fill = document.getElementById('cc-example');
    if (fill) fill.addEventListener('click', () => {
      cf.intent.value = 'I wanted a game where the player is a hedgehog who has to collect apples and avoid logs. You win points for every apple and lose if you hit a log. I wanted it to feel fast and bouncy.';
      cf.ownership.value = 'Pip (the AI) helped me write the jump. It works because gravity is added to the speed every frame, and jumping sets the speed negative so the hedgehog goes up, then falls. I changed the gravity number myself.';
      cf.functionality.value = 'It works. It loads with no errors and you can play until you hit a log.';
      cf.quality.value = 'I tested it on my laptop and my mum\'s phone. On the phone the jump button did not work at first. My brother tried it too.';
      cf.improvement.value = 'After my brother said it was too easy I made the logs come faster as your score goes up, and I fixed tapping on phones.';
      cf.querySelectorAll('textarea').forEach((t) => t.dispatchEvent(new Event('input')));
    });
  }
})();
