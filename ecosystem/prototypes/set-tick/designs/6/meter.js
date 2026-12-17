/* Design 6, Forge combo: the combo meter across the card, a heated bar. It sits on the set header
   line: a thin bar of metal split into one part per set, filled to the sets done, glowing hotter
   the higher the combo, and the combo number ("x2") over the tick column, stamped like hot metal.
   (Adapted from design 5's combo-meter.js, copied, not imported.)

   const meter = createComboMeter()
     meter.show(sets, combo, { animate })   draw it for a comboFor() result (animate: the fill grows, the label pops)
     meter.settle(sets, bag)                the moment that drew with `bag` is over
     meter.destroy()                        every meter goes, nothing left
   A meter keeps itself in step with its card: an untick shrinks it at once, a fresh card
   (the rows are drawn again) or 0 sets done removes it. */
import { createBag, CSS_EASE } from '../../stage/lib.js';
import { comboFor, inkCss, glowCss } from './combo.js';

/* the meter takes the combo when the number flying up from the check arrives (tick.js) */
export const ARRIVE_MS = 370;
const FILL_MS = 210;
const LABEL_MS = 210;
const FLEX_MS = 220;

const meters = new Map();          // .wo-sets element -> meter

const doneCount = (sets) => sets.querySelectorAll('.wo-set.is-done').length;
const rowCount = (sets) => sets.querySelectorAll('.wo-set').length;

function el(tag, cls, parent) {
  const n = document.createElement(tag);
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  parent.appendChild(n);
  return n;
}

function build(sets) {
  const bag = createBag();
  if (!sets.classList.contains('f6-sets')) {
    sets.classList.add('f6-sets');
    bag.add(() => sets.classList.remove('f6-sets'));
  }
  const root = bag.node(el('div', 'f6-meter', sets));
  const track = el('span', 'f6-track', root);
  const fill = el('i', 'f6-fill', track);
  const glow = el('i', 'f6-fill-glow', fill);
  const head = el('i', 'f6-head', track);
  const label = el('b', 'f6-label', root);
  const m = { sets, bag, root, track, fill, glow, head, label, notches: 0, shown: 0, of: 0, moving: null };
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
  m.track.querySelectorAll('.f6-notch').forEach((n) => n.remove());
  for (let k = 1; k < of; k += 1) {
    const n = el('i', 'f6-notch', m.track);
    n.style.left = ((k / of) * 100).toFixed(3) + '%';
  }
  m.notches = of;
}

/* the resting look for a combo (no movement) */
function paint(m, c) {
  setNotches(m, c.of);
  m.fill.style.transform = 'scaleX(' + (c.combo / c.of).toFixed(4) + ')';
  m.glow.style.opacity = c.heat.toFixed(3);
  m.label.innerHTML = (c.full ? '<small>FULL</small>' : '') + c.label;
  m.label.style.color = inkCss(c);
  m.label.style.textShadow = glowCss(c);
  m.shown = c.combo;
  m.of = c.of;
}

/* The card changed under the meter: an untick, or the rows were drawn again. */
function follow(m) {
  const c = comboFor(doneCount(m.sets), rowCount(m.sets));
  if (c.combo === 0 || !m.sets.isConnected) { m.bag.release(); return; }
  if (c.combo === m.shown && c.of === m.of) return;
  if (m.moving) { m.moving.release(); m.moving = null; }
  paint(m, c);
}

function animate(m, from, c) {
  if (m.moving) m.moving.release();
  const bag = createBag();
  m.moving = bag;
  const to = (c.combo / c.of).toFixed(4);
  const opts = (ms) => ({ duration: ms, delay: ARRIVE_MS, easing: CSS_EASE.expo, fill: 'backwards' });
  bag.anim(m.fill, [{ transform: 'scaleX(' + from + ')' }, { transform: 'scaleX(' + to + ')' }], opts(FILL_MS));
  bag.anim(m.head, [
    { transform: 'translateX(' + ((from - 1) * 100) + '%)', opacity: 1 },
    { transform: 'translateX(' + ((to - 1) * 100) + '%)', opacity: 1, offset: 0.7 },
    { transform: 'translateX(' + ((to - 1) * 100) + '%)', opacity: 0 }
  ], { duration: FILL_MS, delay: ARRIVE_MS, easing: CSS_EASE.expo });
  bag.anim(m.label, [
    { transform: 'scale(1.35)', opacity: 0 },
    { transform: 'scale(.94)', opacity: 1, offset: 0.3 },
    { transform: 'scale(1)', opacity: 1 }
  ], { duration: LABEL_MS, delay: ARRIVE_MS, easing: 'ease-out', fill: 'backwards' });
  if (c.full) {
    bag.anim(m.track, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(2.2)', offset: 0.25 }, { transform: 'scaleY(1)' }],
      { duration: FLEX_MS, delay: ARRIVE_MS, easing: 'ease-out' });
  }
  return { bag, label: m.label };
}

export function createComboMeter() {
  return Object.freeze({
    /* Returns { bag, label }: the bag that holds the moving parts (null when nothing moves) and the
       label the combo number flies into. */
    show(sets, c, { animate: moving = true } = {}) {
      const still = { bag: null, label: null };
      if (!sets) return still;
      if (c.combo <= 0) { const old = meters.get(sets); if (old) old.bag.release(); return still; }
      const m = meters.get(sets) || build(sets);
      const from = m.of === c.of ? m.shown / c.of : 0;
      paint(m, c);
      if (!moving) { if (m.moving) { m.moving.release(); m.moving = null; } return { bag: null, label: m.label }; }
      return animate(m, from.toFixed(4), c);
    },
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
