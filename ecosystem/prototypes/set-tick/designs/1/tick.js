/* Design 1, Forge strike: the tick. A hammer strike on hot metal, about 600 ms:
     0 ms     the check drops in (it speeds up into the hit)
     80 ms    the hit: the button is knocked down and goes white-hot, one sharp ring goes out,
              a small fan of sparks flies up, the row is knocked 2 px
     80 ms    heat runs along the row from the tick, white first, then amber, and cools away;
              the white-hot disc cools to show the plain amber .is-done button under it
     600 ms   all gone
   The light parts (heat, disc, ring, sparks) sit in one layer over the rest veil, so the strike
   glows while the screen dims. The last set throws more sparks and a second ring. The seed turns
   the fan a little every set. */
import { CSS_EASE, isSlowDevice } from '../../stage/lib.js';
import { LOOKS, playBurst } from './sparks.js';
import { openBag, part, after } from './bags.js';

export const TICK_MS = 600;
const HIT_MS = 80;
const OVER_Z = 58;          // over the rest veil (55), under the rest bar (60)
const EASE_IN = 'cubic-bezier(.55, 0, 1, .45)';
const KNOCK = Object.freeze([
  { transform: 'none', easing: EASE_IN },
  { transform: 'translateY(2px)', offset: 0.3, easing: CSS_EASE.expo },
  { transform: 'none' }
]);
const KNOCK_MS = 260;

const running = new WeakMap();   // row -> bag of the tick still playing on it (Replay, quick re-tick)

function sparkLook(ctx) {
  const few = isSlowDevice() ? 0.6 : 1;
  const count = (ctx.last ? 20 : 9 + (ctx.seed % 4)) * few;
  return Object.assign({}, LOOKS.fan, { count, delayMs: HIT_MS, z: OVER_Z + 1 });
}

const rectIn = (outer, el) => {
  const o = outer.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
};

function place(el, r) {
  el.style.left = r.x.toFixed(1) + 'px';
  el.style.top = r.y.toFixed(1) + 'px';
  el.style.width = r.w.toFixed(1) + 'px';
  el.style.height = r.h.toFixed(1) + 'px';
}

/* the real button: the check drops in and the button is knocked (seen once the disc cools) */
function strikeButton(bag, tick) {
  const icon = tick.querySelector('svg');
  bag.anim(icon, [
    { transform: 'scale(1.8)', opacity: 0, easing: EASE_IN },
    { transform: 'scale(.86)', opacity: 1, offset: 0.3, easing: CSS_EASE.spring },
    { transform: 'none', opacity: 1 }
  ], { duration: 280 });
  bag.anim(tick, [
    { transform: 'none', easing: EASE_IN },
    { transform: 'scale(.86)', offset: 0.24, easing: CSS_EASE.springSoft },
    { transform: 'none' }
  ], { duration: 340 });
}

/* the white-hot disc with the check stamped in it, and the shock ring(s), over the button */
function strikeLight(bag, over, tick, r, last) {
  const strike = part(bag, over, 'fs-strike');
  place(strike, r);
  const glow = part(bag, strike, 'fs-glow');
  const icon = tick.querySelector('svg');
  if (icon) glow.appendChild(icon.cloneNode(true));
  const ring = part(bag, strike, 'fs-ring');
  bag.anim(glow, [
    { transform: 'scale(.86)', opacity: 0, offset: 0 },
    { transform: 'scale(.86)', opacity: 1, offset: 0.15, easing: CSS_EASE.springSoft },
    { transform: 'none', opacity: 1, offset: 0.3, easing: 'ease-out' },
    { transform: 'none', opacity: 0 }
  ], { duration: 540 });
  bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.95 }, { transform: 'scale(1.95)', opacity: 0 }], { duration: 340, delay: HIT_MS, easing: CSS_EASE.expo });
  if (!last) return;
  const ring2 = part(bag, strike, 'fs-ring');
  bag.anim(ring2, [{ transform: 'scale(1)', opacity: 0.7 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 480, delay: HIT_MS + 70, easing: CSS_EASE.expo });
}

/* heat runs from the tick along the row: a white layer that goes fast, an amber one that stays */
function heatRow(bag, over) {
  const run = { transform: 'scaleX(.12)' };
  const layer = (cls, peak, dur) => bag.anim(part(bag, over, cls), [
    Object.assign({ opacity: peak * 0.8 }, run),
    { transform: 'none', opacity: peak, offset: 0.3 },
    { transform: 'none', opacity: 0 }
  ], { duration: dur, delay: HIT_MS, easing: 'ease-out' });
  layer('fs-heat', 1, 520);
  layer('fs-heat is-hot', 1, 300);
  layer('fs-seam', 1, 480);
}

/* Resolves after TICK_MS. Reduced motion: nothing moves, resolves at once. */
export function playTick(row, ctx) {
  if (!row || ctx.reduced) return Promise.resolve();
  const old = running.get(row);
  if (old) old.release();
  const bag = openBag();
  running.set(row, bag);
  bag.add(() => { if (running.get(row) === bag) running.delete(row); });
  const tick = ctx.tick || row.querySelector('.wo-tick');
  const host = row.closest('.wo') || row.parentElement;
  const over = part(bag, host, 'fs-over');
  over.style.zIndex = String(OVER_Z);
  place(over, rectIn(host, row));
  bag.anim(row, KNOCK, { duration: KNOCK_MS });
  bag.anim(over, KNOCK, { duration: KNOCK_MS });
  heatRow(bag, over);
  if (tick) {
    const r = rectIn(row, tick);
    strikeButton(bag, tick);
    strikeLight(bag, over, tick, r, ctx.last);
    const centre = rectIn(host, tick);
    playBurst(bag, host, { x: centre.x + centre.w / 2, y: centre.y + centre.h / 2 }, sparkLook(ctx), ctx.seed >>> 0);
  }
  return after(bag, TICK_MS).then(() => bag.release());
}
