/* The core helpers (no DOM at load). Designs import them through lib.js. */

/* ---------- the look and the limits ---------- */
export const COLORS = Object.freeze({
  black: '#000000',
  you: '#FFB547',
  youRgb: '255, 181, 71',
  youHot: '#FFE6B8',
  them: '#6E8BFF',
  themRgb: '110, 139, 255',
  text: '#F3F1EC',
  muted: '#B4B6BC'
});
export const MAX_DPR = 2;          // canvases never draw more than 2 pixels per CSS pixel
export const BUDGET_MS = 2500;     // a whole run, impact to settled card, stays under this
export const LOGO_URL = new URL('../assets/havoc-logo.png', import.meta.url).href;

export function capDpr(ratio) {
  const r = Number(ratio) || (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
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

/* The CSS cubic-bezier(x1, y1, x2, y2) as a function, so a canvas part can match a WAAPI part. */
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

/* ---------- what the result card says ---------- */
export const WORDS = Object.freeze({
  pb: Object.freeze({ kicker: 'New personal best', title: 'Bench press', value: '75 kg x 8', line: 'Up from 75 kg x 7', share: 'New personal best on HAVOC: bench press, 75 kg x 8.' }),
  rank: Object.freeze({ kicker: 'Rank up', title: 'Gold', value: '900 RP', line: 'Silver to Gold', share: 'I just ranked up to Gold on HAVOC.' }),
  duel: Object.freeze({ kicker: 'Duel won', title: 'vs Sam', value: '384 v 311', line: 'You beat your own average by more.', share: 'I won my HAVOC duel this week, 384 v 311.' })
});
export const KINDS = Object.freeze(Object.keys(WORDS));

/* The page's words win; the defaults fill what it left out. Returns a new object. */
export function words(kind, o = {}) {
  const base = WORDS[kind] || WORDS.pb;
  const pickText = (key) => (o[key] != null ? String(o[key]) : base[key]);
  return Object.freeze({
    kind: WORDS[kind] ? kind : 'pb',
    kicker: pickText('kicker'),
    title: pickText('title'),
    value: pickText('value'),
    line: pickText('line'),
    share: o.shareText ? String(o.shareText) : base.share
  });
}

/* ---------- cleanup ---------- */
let liveBagCount = 0;
/* How many bags are not released yet. After Done it must be 0. */
export function liveBags() { return liveBagCount; }

/* A bag keeps everything a run makes, and release() undoes all of it, newest first.
   Every part of a design that needs undoing goes through a bag. */
export function createBag() {
  const undo = [];
  const anims = [];
  let released = false;
  liveBagCount += 1;
  const keep = (fn) => { if (released) fn(); else undo.push(fn); };
  const bag = {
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
    /* Web Animations, transform and opacity only; fill both by default */
    anim(el, frames, opts) {
      if (!el || typeof el.animate !== 'function') return null;
      const a = el.animate(frames, Object.assign({ fill: 'both', easing: 'linear' }, opts));
      anims.push(a);
      keep(() => { try { a.cancel(); } catch (e) { /* already gone */ } });
      return a;
    },
    anims() { return anims.slice(); },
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
        try { fn(); } catch (e) { console.warn('[shatter] a cleanup step failed', e); }
      }
      anims.length = 0;
    }
  };
  return bag;
}

/* ---------- small things ---------- */
/* Copies the text. Resolves true when it is on the clipboard. */
export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {
    console.warn('[shatter] clipboard copy failed, trying the old way', e);
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch (e) {
    console.warn('[shatter] copy failed', e);
    return false;
  }
}

const cssLoads = new Map();
/* Adds a stylesheet once (an absolute URL or one made with new URL(path, import.meta.url)).
   Resolves when it has loaded, so a design can measure its own layout. */
export function useCss(href) {
  const url = new URL(href, document.baseURI).href;
  if (!cssLoads.has(url)) {
    cssLoads.set(url, new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url;
      link.onload = () => resolve(true);
      link.onerror = () => { console.warn('[shatter] stylesheet did not load', url); resolve(false); };
      document.head.appendChild(link);
    }));
  }
  return cssLoads.get(url);
}

export function isSlowDevice() {
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  return cores <= 4 || memory <= 3;
}

let webglAnswer = null;
/* Can this browser draw with WebGL? Asked once; the test context is given back at once. */
export function supportsWebGL() {
  if (webglAnswer !== null) return webglAnswer;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    webglAnswer = Boolean(gl);
    const lose = gl && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    c.width = 0; c.height = 0;
  } catch (e) {
    webglAnswer = false;
  }
  return webglAnswer;
}

export function prefersReducedMotion() {
  try { return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}
