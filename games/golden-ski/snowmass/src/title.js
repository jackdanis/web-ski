// Title screen: the logo shows while the start loads, then Goldie and "Press Anything to Play" join it over the
// dimmed mountain. Any key, click or tap fades it out and leaves her standing at the start, as the game always began.
// Imported last in main.js, so audio.js's first-input listeners have already run when this one swallows the event.
import { state } from './state.js';

const el = document.getElementById('title');
const ART = [252, 175 + 20];   // art pixels, plus room for the prompt

function fit() {
  let px = Math.min(window.innerWidth * 0.92 / ART[0], window.innerHeight * 0.85 / ART[1]);
  if (px >= 2) px = Math.floor(px);   // whole-pixel steps when there is room
  el.style.setProperty('--px', px);
}
fit();
window.addEventListener('resize', fit);

let ready = false, done = false;
(function waitLoaded() {
  if (state.loaded) { ready = true; el.classList.remove('loading'); return; }
  requestAnimationFrame(waitLoaded);
})();

const EVENTS = ['keydown', 'keyup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'contextmenu'];
function swallow(e) {
  if (done) return;
  e.stopImmediatePropagation();
  if (e.cancelable && e.type !== 'touchstart') e.preventDefault();
  if (!ready || !(e.type === 'keydown' || e.type === 'pointerdown')) return;
  done = true;
  el.classList.add('out');
  setTimeout(() => {
    el.remove();
    for (const t of EVENTS) window.removeEventListener(t, swallow, true);
  }, 900);
}
for (const t of EVENTS) window.addEventListener(t, swallow, { capture: true, passive: false });
