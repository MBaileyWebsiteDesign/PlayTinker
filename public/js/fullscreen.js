// Full screen for games, on the Play page and in the Studio.
// Computers and Android phones have real full screen. iPhones only allow it for videos, so there
// the game fills the browser window instead. Both have an exit button, as phones have no Esc key.
(function () {
  // box:     the element to show full screen
  // target:  the part inside it to size, so the game keeps its shape and taps land in the right place
  // ratio:   the game's width divided by its height
  // stretch: true for games that can use extra height, such as puzzles on a tall phone
  // restore: called when full screen ends
  const ROOM = 56;                                         // space kept for the exit button, in pixels
  window.setUpFullScreen = function ({ box, button, target, ratio, stretch = false, restore = () => {}, focus = () => {} }) {
    const wide = () => ratio > 1;
    const native = box.requestFullscreen || box.webkitRequestFullscreen;
    let on = false, scroll = 0, before = '';

    const exit = document.createElement('button');
    exit.type = 'button'; exit.className = 'fs-exit'; exit.hidden = true;
    exit.setAttribute('aria-label', 'Exit full screen'); exit.title = 'Exit full screen'; exit.textContent = '✕';
    const turn = document.createElement('p');
    turn.className = 'fs-turn'; turn.hidden = true;
    box.append(exit, turn);

    function layout() {
      if (!on) return;
      const W = box.clientWidth, H = box.clientHeight;
      const upright = !wide() && W > H && H < 500;         // a tall game on a phone held sideways
      turn.hidden = !((wide() && H > W) || upright);
      turn.classList.toggle('at-side', upright);
      turn.textContent = `Turn your phone ${upright ? 'upright' : 'sideways'} for a bigger game`;
      const size = (tall) => { const w = Math.min(W, tall * ratio); return { w, h: stretch ? tall : w / ratio }; };
      let s = size(H), top = 0;
      // No gap beside or above the game? Then make one, so the exit button never covers the score
      if ((W - s.w) / 2 < ROOM && (H - s.h) / 2 < ROOM) { s = size(H - ROOM); top = Math.min(ROOM, H - s.h); }
      box.style.paddingTop = top + 'px';
      target.style.cssText = `width:${Math.floor(s.w)}px;height:${Math.floor(s.h)}px`;
    }
    function start() {
      if (on) return;
      on = true; scroll = window.scrollY; before = target.style.cssText;
      box.classList.add('is-full'); exit.hidden = false;
      layout();
      focus();
    }
    function stop() {
      if (!on) return;
      on = false;
      box.classList.remove('is-full'); document.documentElement.classList.remove('fs-fill');
      exit.hidden = turn.hidden = true;
      try { screen.orientation.unlock(); } catch (e) { /* not every browser can */ }
      box.style.paddingTop = ''; target.style.cssText = before;
      restore();
      window.scrollTo(0, scroll);
      button.focus({ preventScroll: true });
    }
    const current = () => document.fullscreenElement || document.webkitFullscreenElement;
    const fill = () => { document.documentElement.classList.add('fs-fill'); start(); };

    button.addEventListener('click', async () => {
      if (!native) { fill(); return; }
      try {
        await native.call(box);
        start();
        if (wide() && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      } catch (e) { fill(); }                              // refused, for example inside another app
    });
    exit.addEventListener('click', () => {
      if (current()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else stop();
    });
    for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, () => { if (current() === box) start(); else if (!current()) stop(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && on && !current()) stop(); });
    addEventListener('resize', layout);
  };
})();
