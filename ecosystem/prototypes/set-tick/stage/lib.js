/* Shared helpers for the set-tick designs. Designs import only this file:

     import { createBag, ease, isReduced, haptic } from '../../stage/lib.js';

   Nothing here touches the DOM when the file loads, so Node imports it for the tests.
   What is in it:
     rng, hashSeed, range, pick              seeded random numbers (mulberry32)
     clamp, lerp, progress, ease, bezier     easing for canvas and WAAPI timelines
     COLORS, MAX_DPR, capDpr                 the look and the pixel limit
     TICK_BUDGET_MS, END_BUDGET_MS           how long a tick and a rest-done moment may take
     TICK_MOTION_MS, REST_HOLD_MS, restHoldMs    the pause before the rest clock starts
     clockText, restFraction, wholeSecondsLeft   the rest numbers, the same way the app shows them
     createBag, liveBags                     cleanup: listeners, frames, timers, animations, nodes, canvases
     setReducedOverride, isReduced           the stage's Reduced motion switch or the system setting
     haptic                                  navigator.vibrate where it exists (never on iOS Safari)
     isSlowDevice                            fewer particles on small phones */

/* ---------- the look and the limits ---------- */
export const COLORS = Object.freeze({
  black: '#000000',
  you: '#FFB547',
  youRgb: '255, 181, 71',
  youInk: '#1A1206',
  youHot: '#FFE6B8',
  youSoft: '#FFE1AE',
  them: '#6E8BFF',
  themRgb: '110, 139, 255',
  text: '#F3F1EC',
  muted: '#B4B6BC',
  surface: '#16171B'
});
export const MAX_DPR = 2;            // canvases never draw more than 2 pixels per CSS pixel
export const TICK_BUDGET_MS = 700;   // a tick's promise resolves within this
export const END_BUDGET_MS = 900;    // a rest-done moment's promise resolves within this
/* The rest clock waits for the tick: it starts REST_HOLD_MS after the tick's moment (TICK_MOTION_MS)
   has finished, or REST_HOLD_MS after the tap with reduced motion. As js/workout.js. */
export const TICK_MOTION_MS = 600;
export const REST_HOLD_MS = 500;
export function restHoldMs(reduced) { return (reduced ? 0 : TICK_MOTION_MS) + REST_HOLD_MS; }

export function capDpr(ratio) {
  const fallback = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
  const r = Number(ratio) || fallback || 1;
  return Math.min(MAX_DPR, Math.max(1, r));
}

/* ---------- seeded random numbers ---------- */
/* mulberry32: the same seed always draws the same numbers, each in [0, 1) */
export function rng(seed) {
  let a = Number(seed) >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* FNV-1a: a stable 32-bit seed from any text */
export function hashSeed(text) {
  const s = String(text);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function range(rnd, min, max) { return min + (max - min) * rnd(); }
export function pick(rnd, list) { return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]; }

/* ---------- easing ---------- */
export function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
/* where t is inside a part of the timeline that starts at `start` and lasts `dur`: 0 to 1 */
export function progress(t, start, dur) { return dur > 0 ? clamp((t - start) / dur, 0, 1) : (t >= start ? 1 : 0); }

const BACK_C1 = 1.70158;
const safe = (fn) => (p) => fn(clamp(Number(p) || 0, 0, 1));

/* Every curve takes 0..1 (held inside it) and gives 0 at 0 and 1 at 1.
   All stay inside 0..1 except outBack, which overshoots a little (up to about 1.1). */
export const ease = Object.freeze({
  linear: safe((p) => p),
  inQuad: safe((p) => p * p),
  outQuad: safe((p) => 1 - (1 - p) * (1 - p)),
  inCubic: safe((p) => p * p * p),
  outCubic: safe((p) => 1 - Math.pow(1 - p, 3)),
  inOutCubic: safe((p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)),
  outQuart: safe((p) => 1 - Math.pow(1 - p, 4)),
  inExpo: safe((p) => (p <= 0 ? 0 : Math.pow(2, 10 * p - 10))),
  outExpo: safe((p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p))),
  outBack: safe((p) => 1 + (BACK_C1 + 1) * Math.pow(p - 1, 3) + BACK_C1 * Math.pow(p - 1, 2))
});

/* The same curves as CSS strings, for WAAPI parts that must match a canvas part. */
export const CSS_EASE = Object.freeze({
  expo: 'cubic-bezier(.16, 1, .3, 1)',
  spring: 'cubic-bezier(.34, 1.56, .64, 1)',
  springSoft: 'cubic-bezier(.22, 1.25, .36, 1)',
  kit: 'cubic-bezier(.2, .8, .2, 1)'
});

/* The CSS cubic-bezier(x1, y1, x2, y2) as a function. */
export function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1; const bx = 3 * (x2 - x1) - cx; const ax = 1 - cx - bx;
  const cy = 3 * y1; const by = 3 * (y2 - y1) - cy; const ay = 1 - cy - by;
  const sx = (s) => ((ax * s + bx) * s + cx) * s;
  const sy = (s) => ((ay * s + by) * s + cy) * s;
  const dx = (s) => (3 * ax * s + 2 * bx) * s + cx;
  return safe((x) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let s = x;
    for (let i = 0; i < 8; i += 1) {          // Newton first ...
      const err = sx(s) - x;
      if (Math.abs(err) < 1e-6) return sy(s);
      const d = dx(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0; let hi = 1; s = x;            // ... then halving, which always ends
    for (let i = 0; i < 30; i += 1) {
      const v = sx(s);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = s; else hi = s;
      s = (lo + hi) / 2;
    }
    return sy(s);
  });
}

/* ---------- the rest numbers ---------- */
/* Whole seconds still to show: 9.01 shows 10, 0.2 shows 1, 0 or less shows 0 (as the app). */
export function wholeSecondsLeft(leftS) {
  const n = Number(leftS);
  return Number.isFinite(n) && n > 0 ? Math.ceil(n - 1e-9) : 0;
}

/* "1:29", "0:09": minutes, then two-digit seconds. */
export function clockText(leftS) {
  const s = wholeSecondsLeft(leftS);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/* How much of the rest is left, 0 to 1 (a total of 0 or less counts as done). */
export function restFraction(leftS, totalS) {
  const total = Number(totalS);
  if (!(total > 0)) return 0;
  return clamp((Number(leftS) || 0) / total, 0, 1);
}

/* ---------- cleanup ---------- */
let liveBagCount = 0;
/* How many bags are not released yet. Once every moment has ended it must be 0. */
export function liveBags() { return liveBagCount; }

/* A bag keeps everything a moment makes, and release() undoes all of it, newest first.
   Every part of a design that needs undoing goes through a bag. */
export function createBag() {
  const undo = [];
  let released = false;
  liveBagCount += 1;
  const keep = (fn) => { if (released) fn(); else undo.push(fn); };
  return {
    get released() { return released; },
    /* any cleanup step of your own */
    add(fn) { keep(fn); return fn; },
    on(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      keep(() => target.removeEventListener(type, fn, options));
      return fn;
    },
    timeout(fn, ms) {
      const id = setTimeout(fn, ms);
      keep(() => clearTimeout(id));
      return id;
    },
    /* a frame loop: fn(t, dt) with t in ms from its first frame; return false to stop */
    loop(fn) {
      let raf = 0; let t0 = null; let last = 0; let stopped = false;
      const stop = () => { stopped = true; cancelAnimationFrame(raf); };
      const frame = (now) => {
        if (stopped) return;
        if (t0 === null) { t0 = now; last = now; }
        const goOn = fn(now - t0, now - last);
        last = now;
        if (goOn === false) { stopped = true; return; }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      keep(stop);
      return stop;
    },
    /* Web Animations (transform and opacity only for DOM); fill both by default */
    anim(el, frames, opts) {
      if (!el || typeof el.animate !== 'function') return null;
      const a = el.animate(frames, Object.assign({ fill: 'both', easing: 'linear' }, opts));
      keep(() => { try { a.cancel(); } catch (e) { /* already gone */ } });
      return a;
    },
    /* a node that goes when the bag is released */
    node(n) { keep(() => { if (n && n.parentNode) n.parentNode.removeChild(n); }); return n; },
    /* a canvas sized for the dpr (capped at 2); released by setting it to 0 x 0 (frees the memory on iOS) */
    canvas(width, height, dpr = capDpr()) {
      const c = document.createElement('canvas');
      c.setAttribute('aria-hidden', 'true');
      c.width = Math.max(1, Math.round(width * dpr));
      c.height = Math.max(1, Math.round(height * dpr));
      c.style.width = width + 'px';
      c.style.height = height + 'px';
      keep(() => { c.width = 0; c.height = 0; if (c.parentNode) c.parentNode.removeChild(c); });
      return c;
    },
    release() {
      if (released) return;
      released = true;
      liveBagCount -= 1;
      while (undo.length) {
        const fn = undo.pop();
        try { fn(); } catch (e) { console.warn('[set-tick] a cleanup step failed', e); }
      }
    }
  };
}

/* Resolves once every animation has finished or was cancelled (never rejects). */
export function settled(anims) {
  const list = (anims || []).filter(Boolean);
  return Promise.all(list.map((a) => a.finished.then(() => {}, () => {}))).then(() => {});
}

/* ---------- reduced motion ---------- */
let reducedOverride = false;
/* The stage's Reduced motion switch. true acts like the system setting. */
export function setReducedOverride(on) { reducedOverride = Boolean(on); }

/* true: no movement, instant state change, the ring steps once a second. */
export function isReduced() {
  if (reducedOverride) return true;
  try {
    return typeof window !== 'undefined' && Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {
    return false;
  }
}

/* ---------- haptics ---------- */
/* A short buzz where the browser has navigator.vibrate (Android Chrome). iOS Safari has none:
   nothing happens, no error. Returns true when the browser took the pattern. */
export function haptic(pattern, nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav || typeof nav.vibrate !== 'function') return false;
  const ok = typeof pattern === 'number' ? pattern > 0 : Array.isArray(pattern) && pattern.length > 0;
  if (!ok) return false;
  try { return Boolean(nav.vibrate(pattern)); } catch (e) { return false; }
}

export function isSlowDevice() {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  return cores <= 4 || memory <= 3;
}
