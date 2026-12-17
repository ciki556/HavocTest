/* Design 5: the tick itself (about 600 ms; the last set of a card about 650 ms).
     0 ms    the check takes a hit: it punches in and out, a light flash fades off it
     0 ms    sparks fly out of the check (7, seeded angles; 12 and a wave on the last set)
     0 ms    a charge wash runs across the row, under its numbers
     0 ms    the combo number pops beside the check (x1, x2, x3, bigger each set), never over it
     240 ms  the number flies up the tick column into the meter's label and is taken in
     400 ms  the meter on the header line takes it: the label pops, the fill grows, a glint
     last    "FULL COMBO" under the number, a light sweep over the whole card, the meter flexes
   Nothing here takes taps; every part goes when the moment is over. */
import { createBag, rng, range, settled, haptic, isSlowDevice } from '../../stage/lib.js';
import { part, classFor, EXPO, POP, popSize } from './dom.js';

const PUNCH_MS = 260;
const FLASH_MS = 240;
const SPARK_MS = 300;
const SPARKS = 7;
const SPARKS_BIG = 12;
const SPARKS_SLOW = 5;
const SPARKS_BIG_SLOW = 8;
const WASH_MS = 380;
const POP_MS = 400;                  // pop in, hold, zip into the label (arrives with combo-meter.js ARRIVE_MS)
const POP_X = -46;                   // the number sits left of the check, so the check stays seen
const POP_Y = -6;
const POP_FONT = Object.freeze({ 1: 30, 2: 36, 3: 42, 4: 46 });   // px, as in style.js
const LABEL_FONT = 20;
const LABEL_NUM_HALF = 11;          // half the width of "x3" in the label
const TAG_MS = 300;
const WAVE_MS = 460;
const SWEEP_MS = 500;
const SWEEP_DELAY_MS = 90;
const BUZZ = 12;
const BUZZ_FULL = Object.freeze([14, 40, 24]);

function sparks(bag, anchor, rnd, big) {
  const slow = isSlowDevice();
  const count = big ? (slow ? SPARKS_BIG_SLOW : SPARKS_BIG) : (slow ? SPARKS_SLOW : SPARKS);
  const turn = range(rnd, 0, 360);
  const list = [];
  for (let k = 0; k < count; k += 1) {
    const a = turn + (360 / count) * k + range(rnd, -14, 14);
    const r0 = 22;
    const r1 = (big ? 46 : 36) + range(rnd, -4, 8);
    const s = part('span', 'm5-spark' + (big ? ' is-big' : ''), anchor);
    list.push(bag.anim(s, [
      { transform: 'rotate(' + a + 'deg) translateY(-' + r0 + 'px) scaleY(1)', opacity: 1 },
      { transform: 'rotate(' + a + 'deg) translateY(-' + r1 + 'px) scaleY(.15)', opacity: 0 }
    ], { duration: SPARK_MS + (big ? 80 : 0) + range(rnd, -30, 30), easing: EXPO }));
  }
  return list;
}

/* `to`: where the meter's label sits, from the anchor ({ x, y } px), or null (no meter). */
function popNumber(bag, anchor, combo, full, to) {
  const size = popSize(combo);
  const pop = part('span', 'm5-pop is-' + size, anchor);
  pop.innerHTML = 'x' + combo + (full ? '<small>FULL COMBO</small>' : '');
  const at = (x, y, s) => 'translate(-50%, -50%) translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px) scale(' + s + ')';
  const end = to || { x: POP_X, y: POP_Y - 30 };
  const endScale = to ? (LABEL_FONT / POP_FONT[size]).toFixed(3) : .9;
  const list = [bag.anim(pop, [
    { transform: at(POP_X, POP_Y + 10, .4), opacity: 0, easing: POP },
    { transform: at(POP_X, POP_Y, 1.16), opacity: 1, offset: .3 },
    { transform: at(POP_X, POP_Y - 2, 1), opacity: 1, offset: .52, easing: 'cubic-bezier(.6, 0, .9, .5)' },
    { transform: at(end.x, end.y, endScale), opacity: .2 }
  ], { duration: POP_MS })];
  const tag = full && pop.querySelector('small');
  if (tag) list.push(bag.anim(tag, [{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }], { duration: TAG_MS }));
  return list;
}

function hitCheck(bag, tick, anchor, full) {
  classFor(bag, tick, 'm5-host');
  const flash = bag.node(part('span', 'm5-flash', tick));
  const list = [
    bag.anim(tick, [
      { transform: 'scale(.78)' },
      { transform: 'scale(' + (full ? 1.2 : 1.14) + ')', offset: .42 },
      { transform: 'scale(1)' }
    ], { duration: PUNCH_MS, easing: 'ease-out' }),
    bag.anim(flash, [{ opacity: .95 }, { opacity: 0 }], { duration: FLASH_MS, easing: 'ease-out' })
  ];
  if (full) {
    const wave = part('span', 'm5-wave', anchor);
    list.push(bag.anim(wave, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(2.8)', opacity: 0 }],
      { duration: WAVE_MS, delay: 20, easing: EXPO }));
  }
  return list;
}

function washRow(bag, row) {
  const wash = bag.node(part('span', 'm5-wash', row, row.firstChild));
  return bag.anim(wash, [
    { transform: 'translateX(-30%)', opacity: 0 },
    { transform: 'translateX(-8%)', opacity: 1, offset: .3 },
    { transform: 'translateX(0)', opacity: 0 }
  ], { duration: WASH_MS, easing: 'ease-out' });
}

function sweepCard(bag, sets) {
  if (!sets) return null;
  const clip = bag.node(part('span', 'm5-clip', sets));
  const band = part('span', 'm5-sweep', clip);
  return bag.anim(band, [
    { transform: 'translateX(-100%) skewX(-12deg)', opacity: 0 },
    { transform: 'translateX(40%) skewX(-12deg)', opacity: 1, offset: .3 },
    { transform: 'translateX(240%) skewX(-12deg)', opacity: 0 }
  ], { duration: SWEEP_MS, delay: SWEEP_DELAY_MS, easing: 'cubic-bezier(.3, .1, .3, 1)' });
}

/* The point the sparks and the number fly from: the check's middle, on a layer of its own over
   the screen (above the rest's dimming veil, under the bar), so the pop stays bright when a rest
   starts. One layout read. Without the app root, a point inside the row (the tick column is
   48 px, 6 px in from the row's right). */
function anchorFor(bag, row, tick) {
  const app = row.closest('.wo');
  if (!app || !tick) return bag.node(part('span', 'm5-anchor', row));
  const a = app.getBoundingClientRect();
  const t = tick.getBoundingClientRect();
  const layer = bag.node(part('span', 'm5-layer', app));
  const anchor = part('span', 'm5-anchor is-free', layer);
  anchor.style.transform = 'translate(' + (t.left - a.left + t.width / 2).toFixed(1) + 'px, ' + (t.top - a.top + t.height / 2).toFixed(1) + 'px)';
  return anchor;
}

/* From the check's middle to the label's number (its right end), in px. */
function offsetTo(tick, label) {
  const t = tick.getBoundingClientRect();
  const l = label.getBoundingClientRect();
  return { x: l.right - LABEL_NUM_HALF - (t.left + t.width / 2), y: l.top + l.height / 2 - (t.top + t.height / 2) };
}

/* Plays the tick on `row`. `meter` is the combo meter. Returns a promise that resolves once
   every part has gone. Reduced motion: the meter is redrawn at once and nothing moves. */
export function playTick(row, ctx, meter, bag) {
  const tick = ctx.tick || row.querySelector('.wo-tick');
  const sets = row.closest('.wo-sets');
  const of = Number(ctx.of) || (sets ? sets.querySelectorAll('.wo-set').length : 1);
  const combo = sets ? sets.querySelectorAll('.wo-set.is-done').length : 1;
  const full = combo >= of;
  if (ctx.reduced) {
    meter.show(sets, { combo, of, animate: false, full });
    return Promise.resolve();
  }
  haptic(full ? BUZZ_FULL.slice() : BUZZ);
  const rnd = rng(ctx.seed);
  const drawn = meter.show(sets, { combo, of, animate: true, full });   // writes first, then one layout read
  const anchor = anchorFor(bag, row, tick);
  const to = drawn.label && tick ? offsetTo(tick, drawn.label) : null;
  classFor(bag, row, 'm5-row');
  const anims = [
    ...hitCheck(bag, tick, anchor, full),
    ...sparks(bag, anchor, rnd, full),
    washRow(bag, row),
    ...popNumber(bag, anchor, combo, full, to),
    full ? sweepCard(bag, sets) : null,
    ...drawn.anims
  ];
  return settled(anims).then(() => meter.settle(sets, drawn.bag));
}
