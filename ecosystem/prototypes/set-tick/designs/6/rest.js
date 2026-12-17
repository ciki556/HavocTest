/* Design 6, Forge combo: the rest. The amber rest bar is a glowing ingot that cools as the time
   drains: it lands white-hot, the hot glow fades evenly to the end, a copper shade comes up,
   the glow above the bar dims and a hot tip burns down the drain line. The clock text is the
   stage's and is never moved. In the last 3 seconds the ingot glows once a second.
   Design 6: the combo's heat carries into the rest: the higher the combo, the hotter the ingot
   lands (a brighter flare as it is struck), so the cooldown starts from the heat of the set.
   Reduced motion: no animation; the heat and the ring step once a second. */
import { restFraction, wholeSecondsLeft, CSS_EASE } from '../../stage/lib.js';
import { openBag, part, addClass } from './bags.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;
const COOL_HALO = 0.22;       // the glow above the bar when the ingot is cold
const BEAT_FROM_S = 3;        // the last seconds glow once a second
const BEAT_MS = 700;
const ENTRANCE_MS = 360;
const FLARE_MS = 900;
const FLARE_FLOOR = 0.5;      // the flare as the ingot lands, for a cold combo; 1 at full heat
const SHIMMER_MS = 6400;      // a soft band of light drifts over the hot metal once, then rests
const SHIMMER_PASS = 0.45;    // the share of each loop the band is moving (calm: most of it is still)

let rest = null;   // { bag, drain, enter, bar, parts, width, shown, reduced }

function ringSvg(bag, label) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'f6-clock');
  svg.setAttribute('viewBox', '0 0 22 22');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const circles = ['f6-track', 'f6-sweep'].map((cls) => {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('class', cls);
    c.setAttribute('cx', '11');
    c.setAttribute('cy', '11');
    c.setAttribute('r', String(RING_R));
    svg.appendChild(c);
    return c;
  });
  const sweep = circles[1];
  sweep.setAttribute('transform', 'rotate(-90 11 11)');
  sweep.setAttribute('stroke-dasharray', RING_C.toFixed(2));
  sweep.setAttribute('data-ring', '');
  label.insertBefore(svg, label.firstChild);
  bag.node(svg);
  return sweep;
}

function buildParts(bag, bar) {
  addClass(bag, bar, 'f6-bar');
  const ingot = part(bag, bar, 'f6-ingot', bar.firstChild);
  const layer = (cls) => part(bag, ingot, cls);
  const label = bar.querySelector('.rest-label');
  if (label) addClass(bag, label, 'f6-label');
  const hot = layer('f6-hot');
  return {
    ingot,
    hot,
    shimmer: part(bag, hot, 'f6-shimmer'),
    rim: layer('f6-rim'),
    cool: layer('f6-cool'),
    beat: layer('f6-beat'),
    flare: layer('f6-flare'),
    halo: part(bag, bar, 'f6-halo'),
    haloBeat: part(bag, bar, 'f6-halo is-beat'),
    tip: part(bag, bar, 'f6-tip'),
    sweep: label ? ringSvg(bag, label) : null
  };
}

/* the look for `frac` of the rest left (1 just struck, 0 cold), as plain styles */
function looksFor(frac, width) {
  return {
    hot: { opacity: frac.toFixed(3) },
    rim: { opacity: (frac * frac).toFixed(3) },
    cool: { opacity: (1 - frac).toFixed(3) },
    halo: { opacity: (COOL_HALO + (1 - COOL_HALO) * frac).toFixed(3) },
    tip: { transform: 'translateX(' + (frac * width).toFixed(1) + 'px)', opacity: frac > 0 ? '1' : '0' },
    sweep: { strokeDashoffset: (RING_C * (1 - frac)).toFixed(2) }
  };
}

function paintStatic(parts, frac, width) {
  const look = looksFor(frac, width);
  Object.keys(look).forEach((k) => { if (parts[k]) Object.assign(parts[k].style, look[k]); });
}

/* (re)start the drain from the numbers now: one linear animation per part to the cold look */
function sync(info) {
  if (rest.drain) rest.drain.release();
  rest.drain = openBag();
  rest.reduced = Boolean(info.reduced);
  const frac = restFraction(info.left, info.total);
  if (rest.reduced) {
    if (rest.enter) rest.enter.release();     // switched to reduced mid-entrance: stop it now
    rest.shown = wholeSecondsLeft(info.left);
    paintStatic(rest.parts, restFraction(rest.shown, info.total), rest.width);
    return;
  }
  paintStatic(rest.parts, frac, rest.width);
  const from = looksFor(frac, rest.width);
  const to = looksFor(0, rest.width);
  /* the stage's hold: the clock waits (info.hold s) after the tick, so the ingot stays hot until then */
  const opts = { duration: Math.max(1, info.left * 1000), delay: Math.max(0, Number(info.hold) || 0) * 1000, fill: 'both' };
  Object.keys(from).forEach((k) => {
    if (rest.parts[k]) rest.drain.anim(rest.parts[k], [from[k], to[k]], opts);
  });
  rest.drain.anim(rest.parts.shimmer, [
    { transform: 'translateX(-100%)', easing: 'ease-in-out' },
    { transform: 'translateX(260%)', offset: SHIMMER_PASS },
    { transform: 'translateX(260%)' }
  ], { duration: SHIMMER_MS, iterations: Infinity, fill: 'none' });
}

function entrance(parts, bar, heat) {
  const peak = FLARE_FLOOR + (1 - FLARE_FLOOR) * Math.max(0, Math.min(1, Number(heat) || 0));
  const bag = openBag();
  rest.enter = bag;
  bag.timeout(() => bag.release(), FLARE_MS);
  bag.anim(bar, [{ transform: 'translateY(18px)' }, { transform: 'none' }], { duration: ENTRANCE_MS, easing: CSS_EASE.expo, fill: 'backwards' });
  bag.anim(parts.flare, [{ opacity: peak.toFixed(3) }, { opacity: 0 }], { duration: FLARE_MS, easing: 'ease-out', fill: 'forwards' });
}

function build(bar, info, withEntrance, heat) {
  const bag = openBag();
  const parts = buildParts(bag, bar);
  rest = { bag, drain: null, enter: null, bar, parts, width: bar.getBoundingClientRect().width, shown: wholeSecondsLeft(info.left), reduced: Boolean(info.reduced) };
  sync(info);
  if (withEntrance && !rest.reduced) entrance(parts, bar, heat);
}

/* the last seconds: the ingot glows once a second, stronger each time, into the white-hot end */
function beat(shown) {
  const k = 1 - ((shown - 1) / BEAT_FROM_S) * 0.6;    // 3 s: 0.6, 2 s: 0.8, 1 s: 1
  const pulse = (peak) => [{ opacity: 0 }, { opacity: peak.toFixed(3), offset: 0.18 }, { opacity: 0 }];
  const opts = { duration: BEAT_MS, easing: 'ease-out' };
  rest.bag.anim(rest.parts.beat, pulse(k), opts);
  rest.bag.anim(rest.parts.haloBeat, pulse(k), opts);
}

/* heat: the combo's heat, 0 to 1 (combo.js) */
export function startRest(bar, info, heat = 1) {
  stopRest();
  if (!bar) return;
  build(bar, info, true, heat);
}

export function tickRest(bar, info) {
  if (!rest || !bar) return;
  if (rest.bar !== bar || !rest.parts.ingot.isConnected) {     // the bar was repainted (a stepper)
    stopRest();
    build(bar, info, false);
    return;
  }
  if (info.jump || Boolean(info.reduced) !== rest.reduced) { sync(info); return; }
  const shown = wholeSecondsLeft(info.left);
  if (shown === rest.shown) return;
  rest.shown = shown;
  if (rest.reduced) { paintStatic(rest.parts, restFraction(shown, info.total), rest.width); return; }
  if (!(info.hold > 0) && shown > 0 && shown <= BEAT_FROM_S) beat(shown);
}

/* ends the rest look: every part, class and animation goes (the bar may already be gone) */
export function stopRest() {
  if (!rest) return;
  if (rest.drain) rest.drain.release();
  if (rest.enter) rest.enter.release();
  rest.bag.release();
  rest = null;
}
