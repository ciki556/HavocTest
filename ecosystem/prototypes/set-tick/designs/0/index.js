/* Design 0: the app's set-tick today, run through the stage's contract (see SOURCE.md).
   set-tick.js is the unchanged copy; this file only maps the contract onto its one call. */
import './hm-shim.js';
import './set-tick.js';
import { haptic, isReduced, restFraction, wholeSecondsLeft } from '../../stage/lib.js';

export const meta = Object.freeze({
  n: 0,
  name: 'Now',
  idea: 'The app today: the check pops and fills, a ring ripples out, the row settles, the rest bar rises and the ring before Rest drains.'
});

const CSS_URL = new URL('./set-tick.css', import.meta.url).href;
const RING_C = 2 * Math.PI * 9;     // the ring in set-tick.js: r = 9
const END_BUZZ_MS = 200;            // js/workout.js buzzes this long when a rest runs out
const SWEEP = '.m-set-tick-sweep';

let cssLink = null;
let stepped = null;                 // { sweep, total } once the ring was re-synced in reduced motion

function useCss() {
  if (cssLink && cssLink.isConnected) return;
  cssLink = document.createElement('link');
  cssLink.rel = 'stylesheet';
  cssLink.href = CSS_URL;
  document.head.appendChild(cssLink);
}

const offsetFor = (left, total) => (RING_C * (1 - restFraction(left, total))).toFixed(2);

/* +15 s or a slow-mo switch: the copied file's drain was set for the old numbers. A fresh copy
   of the sweep circle drops the old animation (and the old one-second stepper, which stops once
   its circle is gone); the new one drains from the new numbers. */
function resync(bar, { total, left }) {
  const old = bar && bar.querySelector(SWEEP);
  if (!old) return;
  const sweep = old.cloneNode(false);
  sweep.removeAttribute('style');
  old.replaceWith(sweep);
  sweep.style.strokeDashoffset = offsetFor(left, total);
  if (isReduced()) { stepped = { sweep, total, shown: wholeSecondsLeft(left) }; return; }
  stepped = null;
  sweep.animate(
    [{ strokeDashoffset: offsetFor(left, total) }, { strokeDashoffset: RING_C.toFixed(2) }],
    { duration: Math.max(1, left * 1000), easing: 'linear', fill: 'forwards' }
  );
}

export default {
  tick(row, ctx = {}) {
    useCss();
    const rest = ctx.bar && ctx.rest ? { bar: ctx.bar, left: ctx.rest.left, total: ctx.rest.total, hold: (ctx.rest.hold || 0) * 1000 } : {};
    return window.HM.play('set-tick', row, rest);
  },
  restStart() {
    stepped = null;   // the app's call in tick() already raised the bar and started its ring
  },
  restTick(bar, info = {}) {
    if (info.jump) { resync(bar, info); return; }
    if (!stepped || !stepped.sweep.isConnected) return;
    const shown = wholeSecondsLeft(info.left);
    if (shown === stepped.shown) return;
    stepped.shown = shown;
    stepped.sweep.style.strokeDashoffset = offsetFor(shown, info.total);
  },
  restEnd(bar, info = {}) {
    stepped = null;
    if (info.reason === 'done') haptic(END_BUZZ_MS);
    return Promise.resolve();
  },
  destroy() {
    stepped = null;
    if (cssLink) cssLink.remove();
    cssLink = null;
  }
};
