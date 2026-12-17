/* Design 5: the combo meter across the card. It sits on the set header line: a thin track split
   into one part per set, filled to the sets done, and "x2" over the tick column.
   The combo is the number of ticked sets on this card (x1, x2, x3 for the exercise).

   const meter = createComboMeter()
     meter.show(sets, { combo, of, animate, full })   draw it (animate: the fill grows, the label pops)
     meter.destroy()                                   every meter goes, nothing left
   A meter keeps itself in step with its card: an untick shrinks it at once, a fresh card
   (the rows are drawn again) or 0 sets done removes it. */
import { createBag } from '../../stage/lib.js';
import { part, classFor, EXPO } from './dom.js';

/* the meter takes the combo when the number flying up from the check arrives (tick-burst.js) */
const ARRIVE_MS = 390;
const FILL_MS = 220;
const LABEL_MS = 210;
const FULL_FLASH_MS = 220;

const meters = new Map();          // .wo-sets element -> meter

const doneCount = (sets) => sets.querySelectorAll('.wo-set.is-done').length;
const rowCount = (sets) => sets.querySelectorAll('.wo-set').length;

function labelHtml(combo, full) {
  return (full ? '<small>FULL</small>' : '') + 'x' + combo;
}

function build(sets) {
  const bag = createBag();
  classFor(bag, sets, 'm5-sets');
  const root = bag.node(part('div', 'm5-meter', sets));
  const track = part('span', 'm5-track', root);
  const fill = part('i', 'm5-fill', track);
  const head = part('i', 'm5-head', track);
  const label = part('b', 'm5-label', root);
  const m = { sets, bag, root, track, fill, head, label, notches: 0, shown: 0, of: 0, moving: null };
  const watch = new MutationObserver(() => follow(m));
  watch.observe(sets, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  bag.add(() => watch.disconnect());
  bag.add(() => { if (m.moving) m.moving.release(); });
  meters.set(sets, m);
  bag.add(() => meters.delete(sets));
  return m;
}

function setNotches(m, of) {
  if (m.notches === of) return;
  m.track.querySelectorAll('.m5-notch').forEach((n) => n.remove());
  for (let k = 1; k < of; k += 1) {
    const n = part('i', 'm5-notch', m.track);
    n.style.left = ((k / of) * 100).toFixed(3) + '%';
  }
  m.notches = of;
}

/* the resting look for `combo` of `of` (no movement) */
function paint(m, combo, of, full) {
  setNotches(m, of);
  m.fill.style.transform = 'scaleX(' + (combo / of).toFixed(4) + ')';
  m.label.innerHTML = labelHtml(combo, full);
  m.shown = combo;
  m.of = of;
}

/* The card changed under the meter: an untick, or the rows were drawn again. */
function follow(m) {
  const combo = doneCount(m.sets);
  if (combo === 0 || !m.sets.isConnected) { m.bag.release(); return; }
  if (combo === m.shown) return;
  const of = rowCount(m.sets);
  if (m.moving) { m.moving.release(); m.moving = null; }
  paint(m, combo, of, combo === of);
}

function animate(m, from, to, full) {
  if (m.moving) m.moving.release();
  const bag = createBag();
  m.moving = bag;
  const a = [
    bag.anim(m.fill, [{ transform: 'scaleX(' + from + ')' }, { transform: 'scaleX(' + to + ')' }],
      { duration: FILL_MS, delay: ARRIVE_MS, easing: EXPO, fill: 'backwards' }),
    bag.anim(m.head, [
      { transform: 'translateX(' + ((from - 1) * 100) + '%)', opacity: 1 },
      { transform: 'translateX(' + ((to - 1) * 100) + '%)', opacity: 1, offset: .7 },
      { transform: 'translateX(' + ((to - 1) * 100) + '%)', opacity: 0 }
    ], { duration: FILL_MS, delay: ARRIVE_MS, easing: EXPO }),
    bag.anim(m.label, [
      { transform: 'scale(1)', opacity: .35 },
      { transform: 'scale(1.45)', opacity: 1, offset: .3 },
      { transform: 'scale(1)', opacity: 1 }
    ], { duration: LABEL_MS, delay: ARRIVE_MS, easing: 'ease-out', fill: 'backwards' })
  ];
  if (full) {
    a.push(bag.anim(m.track, [
      { transform: 'scaleY(1)', filter: 'none' },
      { transform: 'scaleY(2.2)', offset: .25 },
      { transform: 'scaleY(1)' }
    ].map(({ transform, offset }) => (offset === undefined ? { transform } : { transform, offset })),
    { duration: FULL_FLASH_MS, delay: ARRIVE_MS, easing: 'ease-out' }));
  }
  return { bag, label: m.label, anims: a.filter(Boolean) };
}

export function createComboMeter() {
  return Object.freeze({
    /* Returns { bag, label, anims }: the running animations (none when nothing moves), the label
       the combo number flies into, and the bag that holds them; hand the bag to settle() once
       the moment is over. */
    show(sets, { combo, of, animate: moving = true, full = false }) {
      const still = { bag: null, label: null, anims: [] };
      if (!sets || !(of > 0)) return still;
      if (combo <= 0) { const old = meters.get(sets); if (old) old.bag.release(); return still; }
      const m = meters.get(sets) || build(sets);
      const from = m.of === of ? m.shown / of : 0;
      paint(m, combo, of, full);
      if (!moving) { if (m.moving) { m.moving.release(); m.moving = null; } return still; }
      return animate(m, from.toFixed(4), (combo / of).toFixed(4), full);
    },
    /* The moment that drew with `bag` is over. A newer tick's bag is left alone. */
    settle(sets, bag) {
      const m = meters.get(sets);
      if (m && bag && m.moving === bag) m.moving = null;
      if (bag) bag.release();
    },
    destroy() {
      Array.from(meters.values()).forEach((m) => m.bag.release());
    }
  });
}
