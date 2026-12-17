/* Design 4, Pulse: the rest. A calm breath guide in the rest bar, then the beat quickens.

   buildRest(bar, info, { intro })   draws the parts into the painted rest bar and returns
     { bar, alive(), update(info), release() }
   Parts: a ring before "Rest" that drains with the clock (circle[data-ring]) with a soft "lung"
   inside it that grows on the in-breath and shrinks on the out-breath; a word after "Rest"
   (breathe in / breathe out for the first 2 breaths, then none; get ready); a light bloom behind the big clock that breathes too.
   The breath: 4 s in, 6 s out. From 3 s left the breath settles and the beat quickens
   (6 beats, each closer), the digits thump on 3, 2 and 1, and just before 0 the ring snaps full.
   Reduced motion: nothing moves, the ring steps once a second, the word still changes.

   The timing helpers (breathWord, beatPlan) are pure, for the tests. */
import { createBag, clamp, haptic, restFraction, wholeSecondsLeft, CSS_EASE } from '../../stage/lib.js';

export const INHALE_MS = 4000;
export const EXHALE_MS = 6000;
export const CYCLE_MS = INHALE_MS + EXHALE_MS;
export const FINAL_S = 3;
export const GUIDE_CYCLES = 2;                     // the words guide the first 2 breaths, then only the ring breathes                          // the last seconds: the beat takes over
const ARM_EARLY_S = 0.3;                           // start the hand-over a little before 3 s left
/* the seconds left at which a beat lands: each gap shorter (0.75, 0.65, 0.55, 0.45, 0.35 s) */
export const BEATS_AT = Object.freeze([3, 2.25, 1.6, 1.05, 0.6, 0.25]);
export const SNAP_AT = 0.12;                        // the ring snaps full
const RING_R = 10;
const RING_C = 2 * Math.PI * RING_R;
const SINE = 'cubic-bezier(.45, 0, .55, 1)';
const DRAW_IN_MS = 380;
const RISE_MS = 380;
const RISE_DELAY_MS = 90;
const SETTLE_MS = 320;
const SNAP_MS = 150;
const THUMP_MS = 220;
const FINAL_BUZZ_MS = 8;
const SVG_NS = 'http://www.w3.org/2000/svg';

const WORDS = Object.freeze({ in: 'breathe in', out: 'breathe out', ready: 'get ready' });

/* 'in' or 'out' for the seconds since the rest started. */
export function breathWord(elapsedS) {
  const ms = Math.max(0, Number(elapsedS) || 0) * 1000;
  return ms % CYCLE_MS < INHALE_MS ? 'in' : 'out';
}

/* The word to show for the seconds since the rest started: 'in' / 'out' for the first breaths,
   then '' (no word: after 20 sets a word flipping every few seconds gets tiring). */
export function cueWord(elapsedS) {
  const s = Math.max(0, Number(elapsedS) || 0);
  return s * 1000 < GUIDE_CYCLES * CYCLE_MS ? breathWord(s) : '';
}

/* The beats still to come with `leftS` seconds left: [{ k, ms }] (ms from now), plus the snap. */
export function beatPlan(leftS) {
  const left = Number(leftS) || 0;
  const beats = BEATS_AT.map((at, k) => ({ k, ms: Math.round((left - at) * 1000) })).filter((b) => b.ms >= 0);
  const snap = left >= SNAP_AT ? Math.round((left - SNAP_AT) * 1000) : -1;
  return { beats, snap };
}

const offsetFor = (left, total) => (RING_C * (1 - restFraction(left, total))).toFixed(2);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  if (text) n.textContent = text;
  return n;
}

function ringSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'p4-ring');
  svg.setAttribute('viewBox', '0 0 26 26');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const circle = (cls) => {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('class', cls);
    c.setAttribute('cx', '13'); c.setAttribute('cy', '13'); c.setAttribute('r', String(RING_R));
    svg.appendChild(c);
    return c;
  };
  circle('p4-track');
  const sweep = circle('p4-sweep');
  sweep.setAttribute('data-ring', '');
  sweep.setAttribute('transform', 'rotate(-90 13 13)');
  sweep.setAttribute('stroke-dasharray', RING_C.toFixed(2));
  return { svg, sweep };
}

/* The nodes, put into the bar. Everything goes with the bag. */
function makeParts(bag, bar) {
  const label = bar.querySelector('.rest-label');
  const clock = bar.querySelector('.wo-clock');
  const txt = clock && clock.closest('.wo-bar-txt');
  if (!label || !clock || !txt) return null;
  const orb = bag.node(el('span', 'p4-orb'));
  const lung = el('span', 'p4-lung');
  const beat = el('span', 'p4-beat');
  const { svg, sweep } = ringSvg();
  orb.append(lung, beat, svg);
  label.insertBefore(orb, label.firstChild);
  label.classList.add('p4-label');
  const cue = bag.node(el('span', 'p4-cue'));
  const words = {};
  Object.keys(WORDS).forEach((k) => { words[k] = el('span', '', '· ' + WORDS[k]); cue.appendChild(words[k]); });
  label.appendChild(cue);
  txt.classList.add('p4-txt');
  const bloom = bag.node(el('span', 'p4-bloom'));
  txt.insertBefore(bloom, txt.firstChild);
  const glow = bag.node(el('span', 'p4-barbeat'));
  bar.insertBefore(glow, bar.firstChild);
  bag.add(() => { label.classList.remove('p4-label'); txt.classList.remove('p4-txt'); });
  return { orb, lung, beat, sweep, words, bloom, clock, glow };
}

function breathe(bag, parts, elapsedMs) {
  const opts = { duration: CYCLE_MS, iterations: Infinity, easing: 'linear' };
  const lung = bag.anim(parts.lung, [
    { transform: 'scale(.42)', opacity: 0.32, easing: SINE },
    { transform: 'scale(1)', opacity: 0.6, offset: INHALE_MS / CYCLE_MS, easing: SINE },
    { transform: 'scale(.42)', opacity: 0.32 }
  ], opts);
  const bloom = bag.anim(parts.bloom, [
    { transform: 'scale(.84)', opacity: 0.16, easing: SINE },
    { transform: 'scale(1.06)', opacity: 0.7, offset: INHALE_MS / CYCLE_MS, easing: SINE },
    { transform: 'scale(.84)', opacity: 0.16 }
  ], opts);
  [lung, bloom].forEach((a) => { if (a) a.currentTime = elapsedMs % CYCLE_MS; });
}

function drain(bag, sweep, left, total, drawIn) {
  const now = offsetFor(left, total);
  const ms = Math.max(1, left * 1000);
  const frames = drawIn
    ? [{ strokeDashoffset: RING_C.toFixed(2), easing: CSS_EASE.expo },
      { strokeDashoffset: now, offset: DRAW_IN_MS / (DRAW_IN_MS + ms), easing: 'linear' },
      { strokeDashoffset: RING_C.toFixed(2) }]
    : [{ strokeDashoffset: now }, { strokeDashoffset: RING_C.toFixed(2) }];
  return bag.anim(sweep, frames, { duration: drawIn ? DRAW_IN_MS + ms : ms, fill: 'forwards' });
}

/* One beat of the quickening run: k = 0..5, each a little stronger and shorter. */
function beatOnce(bag, parts, k) {
  const dur = 260 - k * 16;
  const lift = 1.12 + k * 0.02;
  bag.anim(parts.beat, [
    { transform: 'scale(.5)', opacity: 0 },
    { transform: 'scale(' + (1.02 + k * 0.03).toFixed(2) + ')', opacity: 0.92, offset: 0.25 },
    { transform: 'scale(.7)', opacity: 0 }
  ], { duration: dur, easing: 'ease-out', fill: 'none' });
  bag.anim(parts.orb, [
    { transform: 'none' }, { transform: 'scale(' + lift.toFixed(2) + ')', offset: 0.22 }, { transform: 'none' }
  ], { duration: dur, easing: 'ease-out', fill: 'none' });
  bag.anim(parts.bloom, [
    { transform: 'scale(.9)', opacity: 0.22 },
    { transform: 'scale(1.08)', opacity: 0.55 + k * 0.06, offset: 0.2 },
    { transform: 'scale(.9)', opacity: 0.22 }
  ], { duration: dur + 60, easing: 'ease-out', fill: 'none' });
  bag.anim(parts.glow, [{ opacity: 0 }, { opacity: Math.min(1, 0.6 + k * 0.08), offset: 0.2 }, { opacity: 0 }],
    { duration: dur + 80, easing: 'ease-out', fill: 'none' });
}

export function buildRest(bar, info, { intro = false } = {}) {
  const bag = createBag();
  const parts = bar ? makeParts(bag, bar) : null;
  const total = info.total;
  const reduced = Boolean(info.reduced);
  let word = '';
  let shown = wholeSecondsLeft(info.left);
  let final = false;

  const setWord = (w) => {
    if (!parts || w === word) return;
    word = w;
    Object.keys(parts.words).forEach((k) => { parts.words[k].style.opacity = k === w ? '1' : '0'; });
  };

  /* hand over from the breath to the beat */
  function armFinal(left) {
    final = true;
    setWord('ready');
    if (reduced) return;
    [parts.lung, parts.bloom].forEach((n) => {
      const cs = getComputedStyle(n);
      const from = { transform: cs.transform === 'none' ? 'none' : cs.transform, opacity: cs.opacity };
      n.getAnimations().forEach((a) => a.cancel());
      bag.anim(n, [from, { transform: n === parts.lung ? 'scale(.5)' : 'scale(.9)', opacity: n === parts.lung ? 0.38 : 0.22 }],
        { duration: SETTLE_MS, easing: SINE, fill: 'forwards' });
    });
    const plan = beatPlan(left);
    plan.beats.forEach((b) => bag.timeout(() => beatOnce(bag, parts, b.k), b.ms));
    if (plan.snap >= 0) {
      bag.timeout(() => {
        parts.sweep.getAnimations().forEach((a) => a.cancel());
        bag.anim(parts.sweep, [{ strokeDashoffset: RING_C.toFixed(2) }, { strokeDashoffset: '0' }],
          { duration: SNAP_MS, easing: CSS_EASE.expo, fill: 'forwards' });
      }, plan.snap);
    }
  }

  function update(next) {
    if (!parts) return;
    const left = clamp(Number(next.left) || 0, 0, Infinity);
    const now = wholeSecondsLeft(left);
    if (!final && left <= FINAL_S + ARM_EARLY_S) armFinal(left);
    if (!final) setWord(cueWord(total - left));
    if (now !== shown) {
      shown = now;
      if (reduced) parts.sweep.style.strokeDashoffset = offsetFor(now, total);
      if (final && now >= 1 && now <= FINAL_S && !reduced) {
        bag.anim(parts.clock, [{ transform: 'none' }, { transform: 'scale(1.05)', offset: 0.3 }, { transform: 'none' }],
          { duration: THUMP_MS, easing: 'ease-out', fill: 'none' });
        haptic(FINAL_BUZZ_MS);
      }
    }
  }

  if (parts) {
    const left = info.left;
    if (reduced) {
      parts.sweep.style.strokeDashoffset = offsetFor(shown, total);
    } else {
      drain(bag, parts.sweep, left, total, intro);
      breathe(bag, parts, (total - left) * 1000);
      if (intro) {
        bag.anim(bar, [{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
          { duration: RISE_MS, delay: RISE_DELAY_MS, easing: CSS_EASE.expo, fill: 'backwards' });
      }
    }
    update(info);
  }

  return Object.freeze({
    bar,
    alive: () => Boolean(parts && parts.orb.isConnected),
    update,
    release: () => bag.release()
  });
}
