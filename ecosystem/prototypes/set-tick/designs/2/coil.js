/* Design 2 "Charge": the rest coil, before "Rest" in the rest bar.
   It starts empty and fills clockwise as the rest passes (you recharge). Now and then a tiny
   crackle jumps off the filling end; in the last 3 seconds the crackles come faster and a soft
   halo hums. The clock and the drain line are left alone: they stay calm and readable.
   Reduced motion: no crackles, no halo, the coil steps once a second.

   const coil = createCoil(bar, info)   builds it inside .rest-label (null if the bar has none)
   coil.sync(info)      every restTick; info.jump or a repainted bar re-syncs the fill
   coil.isIn(bar)       false once the bar was repainted (the stage rebuilt it)
   coil.release()       removes everything it made */
import { createBag, rng, range, wholeSecondsLeft, isReduced } from '../../stage/lib.js';
import { COIL_R, COIL_C, chargeOf, chargeOffset, crackleD } from './geo.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOLT_GLYPH = 'M13.5 2 4 13.5h6.5L9 22l11-12.5h-6.5z';
const HUM_FROM_S = 3;            // the last seconds: faster crackles and the halo
const CRACKLE_MS = 170;
const CRACKLE_GAP = Object.freeze([1100, 1900]);
const CRACKLE_GAP_HUM = Object.freeze([280, 440]);
const FIRST_CRACKLE_MS = 700;
const HUM_MS = 760;
const FULL_AT_S = 0.35;

function svg(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k]));
  return n;
}

function build(label) {
  const root = svg('svg', { class: 'c2-coil', viewBox: '-14 -14 28 28', 'aria-hidden': 'true', focusable: 'false' });
  const halo = svg('circle', { class: 'c2-coil-halo', r: String(COIL_R + 3.5) });
  const track = svg('circle', { class: 'c2-coil-track', r: String(COIL_R) });
  const fill = svg('circle', { class: 'c2-coil-fill', r: String(COIL_R), transform: 'rotate(-90)', 'data-ring': '' });
  fill.style.strokeDasharray = COIL_C.toFixed(2);
  const bolt = svg('path', { class: 'c2-coil-bolt', d: BOLT_GLYPH, transform: 'scale(.44) translate(-12 -12)' });
  const crackle = svg('path', { class: 'c2-coil-crackle', d: 'M0 0' });
  root.append(halo, track, fill, bolt, crackle);
  label.prepend(root);
  label.classList.add('c2-label');
  return { root, halo, fill, crackle, label };
}

export function createCoil(bar, info, seed) {
  const label = bar && bar.querySelector('.rest-label');
  if (!label) return null;
  const bag = createBag();
  const parts = build(label);
  bag.add(() => { parts.root.remove(); parts.label.classList.remove('c2-label'); });
  const rnd = rng(seed);
  let last = { left: info.left, total: info.total, at: performance.now() };
  let crackleAnim = null;
  let humAnim = null;
  let shown = -1;
  let full = false;
  let crackling = false;
  bag.add(() => { [crackleAnim, humAnim].forEach((a) => { if (a) a.cancel(); }); });

  const leftNow = () => Math.max(0, last.left - (performance.now() - last.at) / 1000);

  function setFull(on) {
    if (on === full) return;
    full = on;
    parts.root.classList.toggle('is-full', on);
  }

  function step(left, total) {
    const whole = wholeSecondsLeft(left);
    if (whole === shown) return;
    shown = whole;
    parts.fill.style.strokeDashoffset = chargeOffset(whole, total).toFixed(2);
  }

  /* The fill moves on each rest tick (4 times a second), not in a frame loop: a dash offset is
     painted on the main thread, and a 90 s rest at 60 fps would repaint it 5,400 times for a
     change under a pixel a second. 4 steps a second reads as smooth at this size. */
  function charge(left, total) {
    parts.fill.style.strokeDashoffset = chargeOffset(left, total).toFixed(2);
  }

  function hum(on) {
    if (Boolean(humAnim) === on) return;
    if (!on) { humAnim.cancel(); humAnim = null; return; }
    humAnim = parts.halo.animate(
      [{ opacity: 0, transform: 'scale(.86)' }, { opacity: 0.85, transform: 'scale(1.1)', offset: 0.45 }, { opacity: 0, transform: 'scale(.86)' }],
      { duration: HUM_MS, iterations: Infinity, easing: 'ease-in-out' }
    );
  }

  function crackle() {
    if (isReduced() || full) return;
    const angle = chargeOf(leftNow(), last.total) * Math.PI * 2;
    parts.crackle.setAttribute('d', crackleD(angle, rnd));
    if (crackleAnim) crackleAnim.cancel();
    crackleAnim = parts.crackle.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0.25, offset: 0.45 }, { opacity: 0.9, offset: 0.6 }, { opacity: 0 }],
      { duration: CRACKLE_MS, easing: 'linear' }
    );
  }

  function scheduleCrackle(delay) {
    bag.timeout(() => {
      crackle();
      const gap = leftNow() <= HUM_FROM_S ? CRACKLE_GAP_HUM : CRACKLE_GAP;
      if (!bag.released) scheduleCrackle(range(rnd, gap[0], gap[1]));
    }, delay);
  }

  function apply(jump) {
    const reduced = isReduced();
    const left = leftNow();
    setFull(left <= FULL_AT_S);
    if (reduced) {
      hum(false);
      if (jump) shown = -1;
      step(left, last.total);
      return;
    }
    shown = -1;
    charge(left, last.total);
    if (!crackling) { crackling = true; scheduleCrackle(FIRST_CRACKLE_MS); }
    hum(left <= HUM_FROM_S && left > FULL_AT_S);
  }

  apply(true);

  return Object.freeze({
    sync(next) {
      last = { left: next.left, total: next.total, at: performance.now() };
      apply(Boolean(next.jump));
    },
    isIn(b) { return Boolean(b && b.contains(parts.root)); },
    release() { bag.release(); }
  });
}
