/* Design 1, Forge strike: the end of the rest. The bar is already the next set with Tick.
   'done' (time to lift), about 780 ms:
     0 ms     the bar flashes white-hot from the Tick button and cools back to dark
     40 ms    a ring of sparks flies out from Tick, with one shock ring
     40 ms    Tick is struck: it dips and springs back
     60 ms    LIFT stamps in above Tick and rises away
   'skip': a short amber fade on the new bar, nothing else. Reduced motion: no movement, the buzz only. */
import { CSS_EASE, haptic, isSlowDevice } from '../../stage/lib.js';
import { LOOKS, playBurst } from './sparks.js';
import { openBag, part, addClass, centreIn, after } from './bags.js';

export const END_MS = 780;
const SKIP_MS = 260;
const SPARK_DELAY_MS = 40;
const SPARK_Z = 4;
const END_BUZZ = Object.freeze([60, 50, 140]);   // about the app's 200 ms, as a strike and a ring

function liftWord(bag, bar, at) {
  const word = part(bag, bar, 'fs-lift');
  word.textContent = 'Lift';
  word.style.left = at.x.toFixed(1) + 'px';
  return bag.anim(word, [
    { transform: 'translate(-50%, 10px) scale(1.5)', opacity: 0, easing: 'cubic-bezier(.4, 0, .9, .6)' },
    { transform: 'translate(-50%, 0) scale(.96)', opacity: 1, offset: 0.12, easing: CSS_EASE.spring },
    { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.55, easing: 'ease-in' },
    { transform: 'translate(-50%, -14px) scale(1)', opacity: 0 }
  ], { duration: END_MS - 60, delay: 60 });
}

function playDone(bar) {
  const bag = openBag();
  const tick = bar.querySelector('[data-tick]') || bar.querySelector('.wo-bar-btn');
  const at = tick ? centreIn(bar, tick) : { x: bar.clientWidth / 2, y: bar.clientHeight / 2, w: bar.clientWidth };
  addClass(bag, bar, 'fs-end');
  const flash = part(bag, bar, 'fs-flash');
  flash.style.setProperty('--fx', ((at.x / Math.max(1, at.w)) * 100).toFixed(1) + '%');
  bag.anim(flash, [{ opacity: 1 }, { opacity: 1, offset: 0.16 }, { opacity: 0 }], { duration: 600, easing: 'ease-out' });
  if (tick) {
    addClass(bag, tick, 'fs-tick');
    const ring = part(bag, tick, 'fs-ring is-wide', tick.firstChild);
    bag.anim(tick, [
      { transform: 'none' },
      { transform: 'scale(.9)', offset: 0.16, easing: CSS_EASE.springSoft },
      { transform: 'none' }
    ], { duration: 420, delay: SPARK_DELAY_MS });
    bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.25, 1.7)', opacity: 0 }], { duration: 420, delay: SPARK_DELAY_MS, easing: CSS_EASE.expo });
  }
  const look = Object.assign({}, LOOKS.ring, { count: LOOKS.ring.count * (isSlowDevice() ? 0.6 : 1), delayMs: SPARK_DELAY_MS, z: SPARK_Z });
  playBurst(bag, bar, at, look, Math.round(at.x * 131 + at.y));
  liftWord(bag, bar, at);
  return after(bag, END_MS).then(() => bag.release());
}

function playSkip(bar) {
  const bag = openBag();
  const flash = part(bag, bar, 'fs-flash is-soft');
  bag.anim(flash, [{ opacity: 0.55 }, { opacity: 0 }], { duration: SKIP_MS, easing: 'ease-out' });
  return after(bag, SKIP_MS).then(() => bag.release());
}

export function playEnd(bar, info) {
  if (info.reason === 'done') haptic(END_BUZZ.slice());
  if (!bar || info.reduced) return Promise.resolve();
  if (info.reason === 'done') return playDone(bar);
  if (info.reason === 'skip') return playSkip(bar);
  return Promise.resolve();
}
