/* Design 6, Forge combo: the tick. Design 1's hammer strike with design 5's combo forged into it,
   about 600 ms (the last set of a card too):
     0 ms     the check drops in (it speeds up into the hit)
     80 ms    the hit: the button goes white-hot, one sharp ring (two on a full combo), a fan of
              sparks flies up (more the higher the combo), the row is knocked 2 px, heat runs
              along the row
     80 ms    the combo number is stamped beside the check like hot metal: it lands white-hot and
              cools to its heat colour (x1 orange, x2 gold, x3 near white)
     240 ms   the number flies up the tick column into the meter's label
     370 ms   the heated bar on the header line takes it: the label is stamped, the fill grows
     full     FULL COMBO under the number, a ring of sparks round the check, a heat sweep over
              the card, the meter flexes
   Nothing here takes taps; every part goes when the moment is over. */
import { CSS_EASE, haptic, isSlowDevice } from '../../stage/lib.js';
import { LOOKS, playBurst } from './sparks.js';
import { openBag, part, after } from './bags.js';
import { comboFor, sparkCount, inkCss, glowCss } from './combo.js';
import { ARRIVE_MS } from './meter.js';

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
const STAMP_X = -48;        // the number sits left of the check, so the check stays seen
const STAMP_Y = -4;
const STAMP_FONT = Object.freeze({ 1: 30, 2: 36, 3: 42, 4: 46 });   // px, as in forge-combo.css
const LABEL_FONT = 20;
const LABEL_NUM_HALF = 11;  // half the width of "x3" in the label
const COOL_MS = 260;        // the white-hot layer on the number cools off
const TAG_MS = 300;
const FULL_RING_MS = 70;    // the ring of sparks follows the hit
const SWEEP_MS = 460;
const SWEEP_DELAY_MS = 110;
const BUZZ = 12;
const BUZZ_FULL = Object.freeze([14, 40, 22]);

const running = new WeakMap();   // row -> bag of the tick still playing on it (Replay, quick re-tick)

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
  if (icon) {
    bag.anim(icon, [
      { transform: 'scale(1.8)', opacity: 0, easing: EASE_IN },
      { transform: 'scale(.86)', opacity: 1, offset: 0.3, easing: CSS_EASE.spring },
      { transform: 'none', opacity: 1 }
    ], { duration: 280 });
  }
  bag.anim(tick, [
    { transform: 'none', easing: EASE_IN },
    { transform: 'scale(.86)', offset: 0.24, easing: CSS_EASE.springSoft },
    { transform: 'none' }
  ], { duration: 340 });
}

/* the white-hot disc with the check stamped in it, and the shock ring(s), over the button */
function strikeLight(bag, over, tick, r, c) {
  const strike = part(bag, over, 'f6-strike');
  place(strike, r);
  const glow = part(bag, strike, 'f6-glow');
  const icon = tick.querySelector('svg');
  if (icon) glow.appendChild(icon.cloneNode(true));
  bag.anim(glow, [
    { transform: 'scale(.86)', opacity: 0, offset: 0 },
    { transform: 'scale(.86)', opacity: 1, offset: 0.15, easing: CSS_EASE.springSoft },
    { transform: 'none', opacity: 1, offset: 0.3, easing: 'ease-out' },
    { transform: 'none', opacity: 0 }
  ], { duration: 540 });
  for (let k = 0; k < c.rings; k += 1) {
    const ring = part(bag, strike, 'f6-ring');
    bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.95 - k * 0.25 }, { transform: 'scale(' + (1.95 + k * 0.65) + ')', opacity: 0 }],
      { duration: 340 + k * 140, delay: HIT_MS + k * 70, easing: CSS_EASE.expo });
  }
}

/* heat runs from the tick along the row: a white layer that goes fast, an amber one that stays */
function heatRow(bag, over, c) {
  const run = { transform: 'scaleX(.12)' };
  const peak = 0.7 + 0.3 * c.heat;
  const layer = (cls, dur) => bag.anim(part(bag, over, cls), [
    Object.assign({ opacity: peak * 0.8 }, run),
    { transform: 'none', opacity: peak, offset: 0.3 },
    { transform: 'none', opacity: 0 }
  ], { duration: dur, delay: HIT_MS, easing: 'ease-out' });
  layer('f6-heat', 520);
  layer('f6-heat is-hot', 300);
  layer('f6-seam', 480);
}

/* The combo number, stamped like hot metal. `to`: the meter label from the anchor ({ x, y } px),
   or null (no meter). The number is its heat colour; a white-hot copy on top cools off it. */
function stampNumber(bag, anchor, c, to) {
  const stamp = part(bag, anchor, 'f6-stamp is-' + c.size);
  stamp.style.color = inkCss(c);
  stamp.style.textShadow = glowCss(c);
  stamp.textContent = c.label;
  const hot = part(bag, stamp, 'f6-stamp-hot');
  hot.textContent = c.label;
  if (c.tag) part(bag, stamp, 'f6-stamp-tag').textContent = c.tag;
  const at = (x, y, s) => 'translate(-50%, -50%) translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px) scale(' + s + ')';
  const end = to || { x: STAMP_X, y: STAMP_Y - 30 };
  const endScale = to ? (LABEL_FONT / STAMP_FONT[c.size]).toFixed(3) : 0.9;
  const hitAt = HIT_MS / ARRIVE_MS;
  bag.anim(stamp, [
    { transform: at(STAMP_X, STAMP_Y, 1.7), opacity: 0, easing: EASE_IN },
    { transform: at(STAMP_X, STAMP_Y, 0.92), opacity: 1, offset: hitAt, easing: CSS_EASE.springSoft },
    { transform: at(STAMP_X, STAMP_Y, 1), opacity: 1, offset: 0.62, easing: 'cubic-bezier(.6, 0, .9, .5)' },
    { transform: at(end.x, end.y, endScale), opacity: 0.25 }
  ], { duration: ARRIVE_MS });
  bag.anim(hot, [{ opacity: 1 }, { opacity: 0 }], { duration: COOL_MS, delay: HIT_MS, easing: 'ease-in', fill: 'backwards' });
  const tag = stamp.querySelector('.f6-stamp-tag');
  if (tag) bag.anim(tag, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: TAG_MS, delay: HIT_MS - 20 });
}

/* a full combo: a band of heat sweeps over the whole card */
function sweepCard(bag, sets) {
  if (!sets) return;
  const clip = part(bag, sets, 'f6-clip');
  const band = part(bag, clip, 'f6-sweep');
  bag.anim(band, [
    { transform: 'translateX(-100%) skewX(-12deg)', opacity: 0 },
    { transform: 'translateX(40%) skewX(-12deg)', opacity: 1, offset: 0.3 },
    { transform: 'translateX(240%) skewX(-12deg)', opacity: 0 }
  ], { duration: SWEEP_MS, delay: SWEEP_DELAY_MS, easing: 'cubic-bezier(.3, .1, .3, 1)', fill: 'backwards' });
}

/* the point the number flies from: the check's middle, on a layer over the screen (above the rest
   veil, under the bar), so it stays bright when a rest starts */
function anchorAt(bag, host, centre) {
  const layer = part(bag, host, 'f6-layer');
  layer.style.zIndex = String(OVER_Z);
  const anchor = part(bag, layer, 'f6-anchor');
  anchor.style.transform = 'translate(' + centre.x.toFixed(1) + 'px, ' + centre.y.toFixed(1) + 'px)';
  return anchor;
}

/* From the check's middle to the label's number (its right end), in px. */
function offsetTo(tick, label) {
  const t = tick.getBoundingClientRect();
  const l = label.getBoundingClientRect();
  return { x: l.right - LABEL_NUM_HALF - (t.left + t.width / 2), y: l.top + l.height / 2 - (t.top + t.height / 2) };
}

function sparkLooks(c) {
  const slow = isSlowDevice();
  const fan = Object.assign({}, LOOKS.fan, { count: sparkCount(c, slow), speed: [240, 440 + 120 * c.heat], delayMs: HIT_MS, z: OVER_Z + 1 });
  if (!c.full) return [fan];
  const ring = Object.assign({}, LOOKS.ring, { count: LOOKS.ring.count * (slow ? 0.6 : 0.8), r0: 16, rimX: 1, speed: [260, 440], delayMs: HIT_MS + FULL_RING_MS, z: OVER_Z + 1 });
  return [fan, ring];
}

/* Plays the tick on `row` and redraws the combo meter. Returns { done, heat }: done resolves after
   TICK_MS; heat is the combo's heat (the rest's ingot lands as hot). Reduced motion: the meter is
   redrawn at once, nothing moves, done resolves at once. */
export function playTick(row, ctx, meter) {
  const sets = row && row.closest('.wo-sets');
  const of = Number(ctx.of) || (sets ? sets.querySelectorAll('.wo-set').length : 1);
  const c = comboFor(sets ? sets.querySelectorAll('.wo-set.is-done').length : 1, of);
  if (!row || ctx.reduced) {
    meter.show(sets, c, { animate: false });
    return { done: Promise.resolve(), heat: c.heat };
  }
  haptic(c.full ? BUZZ_FULL.slice() : BUZZ);
  const old = running.get(row);
  if (old) old.release();
  const bag = openBag();
  running.set(row, bag);
  bag.add(() => { if (running.get(row) === bag) running.delete(row); });
  const drawn = meter.show(sets, c, { animate: true });     // writes first, then the layout reads
  bag.add(() => meter.settle(sets, drawn.bag));
  const tick = ctx.tick || row.querySelector('.wo-tick');
  const host = row.closest('.wo') || row.parentElement;
  const over = part(bag, host, 'f6-over');
  over.style.zIndex = String(OVER_Z);
  place(over, rectIn(host, row));
  bag.anim(row, KNOCK, { duration: KNOCK_MS });
  bag.anim(over, KNOCK, { duration: KNOCK_MS });
  heatRow(bag, over, c);
  if (tick) {
    const r = rectIn(host, tick);
    const centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    strikeButton(bag, tick);
    strikeLight(bag, over, tick, rectIn(row, tick), c);
    sparkLooks(c).forEach((look, k) => playBurst(bag, host, centre, look, (ctx.seed >>> 0) + k * 7919));
    stampNumber(bag, anchorAt(bag, host, centre), c, drawn.label ? offsetTo(tick, drawn.label) : null);
  }
  if (c.full) sweepCard(bag, sets);
  return { done: after(bag, TICK_MS).then(() => bag.release()), heat: c.heat };
}
