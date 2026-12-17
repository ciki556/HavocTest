/* Design 2 "Charge": electric. The tick snaps in with a small blue-white arc running along the
   row edge; the rest coil before "Rest" fills back up with tiny crackles as you recharge; when
   the rest runs out, a fully charged pulse and a short bolt across the bar to Tick.
   Parts: tick.js (the tick), coil.js (the rest coil), end.js (the end), geo.js (shapes, tested
   in geo.test.mjs), draw.js (canvas strokes), charge.css (resting looks).
   Reduced motion: the tick and the end are instant (state only), the coil steps once a second. */
import { createBag, haptic, isReduced, hashSeed } from '../../stage/lib.js';
import { playTick } from './tick.js';
import { createCoil } from './coil.js';
import { playEnd } from './end.js';

export const meta = Object.freeze({
  n: 2,
  name: 'Charge',
  idea: 'Electric: the check snaps in with a blue-white arc along the row edge, the rest ring recharges with tiny crackles, and the end is a full-charge pulse with a bolt across the bar.'
});

const CSS_URL = new URL('./charge.css', import.meta.url).href;
const TICK_BUZZ = 12;
const END_BUZZ = Object.freeze([18, 50, 28]);
const RISE_MS = 380;
const RISE_PX = 28;
const RISE_EASE = 'cubic-bezier(.16, 1, .3, 1)';

let cssLink = null;
let coil = null;
let restSeed = 1;
let rests = 0;
let rise = null;                 // the bag of the bar's rise
const live = new Set();          // every moment's bag, for destroy()

function useCss() {
  if (cssLink && cssLink.isConnected) return;
  cssLink = document.createElement('link');
  cssLink.rel = 'stylesheet';
  cssLink.href = CSS_URL;
  document.head.appendChild(cssLink);
}

function track(bag) {
  live.add(bag);
  return () => live.delete(bag);
}

function dropCoil() {
  if (coil) coil.release();
  coil = null;
  if (rise) rise.release();
  rise = null;
}

function riseBar(bar) {
  rise = createBag();
  const a = rise.anim(bar, [
    { transform: 'translateY(' + RISE_PX + 'px)' },
    { transform: 'translateY(0)' }
  ], { duration: RISE_MS, easing: RISE_EASE, fill: 'none' });
  const mine = rise;
  if (a) a.finished.then(() => { mine.release(); if (rise === mine) rise = null; }, () => {});
  else { mine.release(); rise = null; }
}

export default {
  tick(row, ctx = {}) {
    useCss();
    if (ctx.reduced || isReduced()) return Promise.resolve();
    haptic(TICK_BUZZ);
    return playTick(row, Object.assign({ index: 1, seed: 1 }, ctx), track);
  },
  restStart(bar, info = {}) {
    useCss();
    dropCoil();
    rests += 1;
    restSeed = hashSeed('rest:' + rests + ':' + info.total);
    coil = createCoil(bar, info, restSeed);
    if (!(info.reduced || isReduced()) && bar) riseBar(bar);
  },
  restTick(bar, info = {}) {
    if (!bar) return;
    if (!coil || !coil.isIn(bar)) {          // the bar was repainted (a stepper): build it again
      if (coil) coil.release();
      coil = createCoil(bar, info, restSeed);
      return;
    }
    coil.sync(info);
  },
  restEnd(bar, info = {}) {
    dropCoil();
    if (info.reason !== 'done' && info.reason !== 'skip') return Promise.resolve();
    if (info.reason === 'done') haptic(END_BUZZ.slice());
    if (info.reduced || isReduced()) return Promise.resolve();
    useCss();
    return playEnd(bar, info, hashSeed('end:' + restSeed), track);
  },
  destroy() {
    dropCoil();
    Array.from(live).forEach((bag) => bag.release());
    live.clear();
    if (cssLink) cssLink.remove();
    cssLink = null;
  }
};
