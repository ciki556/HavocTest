/* The run: the overlay, the result card, tap to skip, Share, Done. Every design uses it.

   const run = createRun(target, opts, meta)    builds everything, shows nothing yet
     ... prepare (await snapshot(target), build layers into run.fx / run.top) ...
   run.begin()                                   puts the overlay on screen (same task: then animate)
   run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 500 })
   cardIn(run, 1200)                             the default card entrance, from 1200 ms
   run.bag.timeout(() => run.settle(), 2100)     the design says when it is settled
   return run.done                               resolves with the overlay root once settled

   Reduced motion: return run.still() (the card fades in, nothing breaks).
   run.bg is black at rest: animate it from 0, or the screen is hidden from the first frame.
   settle() releases run.bag (every animation, timer, loop, listener and canvas made through it),
   empties run.fx and run.top, and leaves the card in its plain CSS resting state.
   Done or Escape closes (fade out, then removed); opts.onClose() is called then. */
import { words, createBag, copyText, clamp, hashSeed, rng, capDpr, LOGO_URL, BUDGET_MS } from './core.js';

const P = 'sh';
const SVG_NS = 'http://www.w3.org/2000/svg';
const SHARE_PATH = 'M12 2.6 7.3 7.3l1.4 1.4L11 6.4V15h2V6.4l2.3 2.3 1.4-1.4zM5 11h3v2H6v7h12v-7h-2v-2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z';
const FADE_MS = 240;           // reduced motion: the card fades in; and the overlay fades out on close
const SKIP_OUT_MS = 140;       // a tap mid-run: the break fades out ...
const SKIP_IN_MS = 160;        // ... and the card parts not yet shown fade in
const SAFETY_MS = BUDGET_MS + 1000;   // a design that never settles is settled for it (and warned)
const SLAM = 'cubic-bezier(.55, 0, .9, .4)';
const RISE = 'cubic-bezier(.16, 1, .3, 1)';
const SLAM_EDGE = 8;           // a slam starts bigger but always keeps this far (px) inside the screen

let current = null;
let uid = 0;

/* The run on screen now, or null. */
export function currentRun() { return current; }

function node(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function deco(tag, cls) {
  const n = node(tag, cls);
  n.setAttribute('aria-hidden', 'true');
  return n;
}

function shareIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', SHARE_PATH);
  svg.appendChild(p);
  return svg;
}

/* the score's "v" stays a small lower-case v, so "384 v 311" never reads as a letter */
function fillValue(el, text) {
  const parts = text.split(' v ');
  if (parts.length !== 2) { el.textContent = text; return; }
  el.append(parts[0] + ' ', node('span', P + '-vs', 'v'), ' ' + parts[1]);
}

function buildCard(info, id, logo, kind) {
  const card = node('div', P + '-card');
  card.dataset.kind = kind;
  const stamp = node('img', P + '-stamp');
  stamp.src = logo;
  stamp.width = 56;
  stamp.height = 56;
  stamp.alt = 'HAVOC';
  stamp.decoding = 'async';
  const kicker = node('p', P + '-kicker', info.kicker);
  const title = node('h2', P + '-title', info.title);
  title.id = id;
  const value = node('p', P + '-value');
  fillValue(value, info.value);
  value.style.setProperty('--len', String(Math.max(4, info.value.length)));
  const line = node('p', P + '-line', info.line);
  const actions = node('div', P + '-actions');
  const share = node('button', P + '-btn is-primary');
  share.type = 'button';
  share.setAttribute('data-shatter-share', '');
  share.append(shareIcon(), 'Share');
  const done = node('button', P + '-btn', 'Done');
  done.type = 'button';
  done.setAttribute('data-shatter-done', '');
  const status = node('p', P + '-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  actions.append(share, done, status);
  [kicker, value, line].forEach((n) => { if (!n.textContent) n.hidden = true; });
  card.append(stamp, kicker, title, value, line);
  return Object.freeze({ card, stamp, kicker, title, value, line, actions, share, done, status });
}

function impactOf(i, rect, vw, vh) {
  if (i && i.nodeType === 1) {
    const r = i.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  if (i && Number.isFinite(i.x) && Number.isFinite(i.y)) return { x: clamp(i.x, 0, vw), y: clamp(i.y, 0, vh) };
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function seedOf(o, kind, impact) {
  if (typeof o.seed === 'number' && Number.isFinite(o.seed)) return o.seed >>> 0;
  return hashSeed(kind + ':' + Math.round(impact.x) + ':' + Math.round(impact.y));
}

/* scale from `from` (held inside the screen width) to 1, solid by 30 % of the way */
function slamFrames(run, el, from) {
  const width = el.getBoundingClientRect().width;
  const fit = width > 0 ? (run.vw - 2 * SLAM_EDGE) / width : from;
  const s0 = Math.max(1, Math.min(from, fit));
  const s1 = 1 + (s0 - 1) * 0.7;
  return [{ opacity: 0, transform: 'scale(' + s0.toFixed(3) + ')' },
    { opacity: 1, transform: 'scale(' + s1.toFixed(3) + ')', offset: 0.3 }, { opacity: 1, transform: 'scale(1)' }];
}

/* The default card entrance (the current crack's slam), starting `at` ms after begin().
   Returns the time (ms) when its last part is at rest. Designs may write their own instead. */
export function cardIn(run, at = 0) {
  const c = run.card;
  const a = (el, frames, o) => run.bag.anim(el, frames, o);
  a(run.pool, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.35 }, { opacity: 0.8, transform: 'scale(1)' }],
    { duration: 900, delay: at, easing: 'ease-out' });
  a(c.title, slamFrames(run, c.title, 1.2), { duration: 230, delay: at, easing: SLAM });
  a(c.kicker, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: at + 120, easing: RISE });
  a(c.value, slamFrames(run, c.value, 1.3), { duration: 180, delay: at + 70, easing: SLAM });
  a(c.card, [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 6px, 0)', offset: 0.25 },
    { transform: 'translate3d(0, -2px, 0)', offset: 0.6 }, { transform: 'translate3d(0, 0, 0)' }], { duration: 260, delay: at + 250, fill: 'none' });
  a(c.stamp, [{ opacity: 0, transform: 'scale(1.8) rotate(-10deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 190, delay: at + 260, easing: SLAM });
  a(c.line, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: at + 320, easing: RISE });
  a(c.actions, [{ opacity: 0, transform: 'translate3d(0, 18px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: at + 400, easing: RISE });
  return at + 880;
}

function readLook(el) {
  const cs = getComputedStyle(el);
  return { opacity: cs.opacity, transform: cs.transform === 'none' ? 'none' : cs.transform };
}

/* meta: the design's meta ({ n, name }); opts: the play() opts */
export function createRun(target, opts = {}, meta = {}) {
  if (current) current.close(true);
  uid += 1;
  const o = opts || {};
  const el = target && target.nodeType === 1 ? target : document.body;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const r = el.getBoundingClientRect();
  const rect = Object.freeze({ left: r.left, top: r.top, width: r.width, height: r.height });
  const info = words(o.kind, o);
  const impact = Object.freeze(impactOf(o.impact, rect, vw, vh));
  const seed = seedOf(o, info.kind, impact);
  const reduced = o.reduced != null ? Boolean(o.reduced) : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const id = P + '-title-' + uid;

  const root = node('div', P + '-root');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', id);
  root.setAttribute('tabindex', '-1');
  root.setAttribute('data-shatter-root', String(meta.n != null ? meta.n : ''));
  root.dataset.kind = info.kind;
  const bg = deco('span', P + '-bg');
  const fx = deco('div', P + '-fx');
  const pool = deco('span', P + '-pool');
  const stage = node('div', P + '-stage');
  const top = deco('div', P + '-top');
  const card = buildCard(info, id, o.logo || LOGO_URL, info.kind);
  stage.appendChild(card.card);
  root.append(bg, fx, pool, stage, top, card.actions);

  const bag = createBag();      // the design's: released when settled
  const shell = createBag();    // the run's own: released when closed
  const state = { begun: false, settled: false, closed: false, skipping: false, swallow: false, onSkip: null };
  let resolveDone = null;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  const lastFocus = document.activeElement;

  const run = {
    n: meta.n, kind: info.kind, info, opts: o, rect, vw, vh, impact, seed,
    rnd: rng(seed), dpr: capDpr(), reduced, target: el,
    root, bg, fx, pool, top, card, bag, done,
    get begun() { return state.begun; },
    get settled() { return state.settled; },
    get closed() { return state.closed; },
    begin, still, settle, skip, close,
    /* the design's own skip (it must call run.settle() itself, soon) */
    onSkip(fn) { state.onSkip = typeof fn === 'function' ? fn : null; },
    cardIn(at) { return cardIn(run, at); }
  };

  function placePool() {
    const v = card.value.hidden ? card.title : card.value;
    const pr = v.getBoundingClientRect();
    if (pr.height > 0) pool.style.top = (pr.top + pr.height / 2) + 'px';
  }

  function wire() {
    shell.on(root, 'pointerdown', () => {
      if (!state.settled) { state.swallow = true; skip(); }
    });
    shell.on(root, 'click', (e) => {
      if (state.swallow) { state.swallow = false; e.stopPropagation(); e.preventDefault(); return; }
      if (e.target.closest('[data-shatter-done]')) close(false);
      else if (e.target.closest('[data-shatter-share]')) share();
    }, true);
    shell.on(document, 'keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(false); return; }
      if (e.key !== 'Tab') return;
      const at = document.activeElement;
      if (e.shiftKey && (at === card.share || at === root)) { e.preventDefault(); card.done.focus(); }
      else if (!e.shiftKey && at === card.done) { e.preventDefault(); card.share.focus(); }
    }, true);
  }

  async function share() {
    const ok = await copyText(info.share);
    card.status.textContent = ok ? 'Copied. Paste it anywhere.' : info.share;
  }

  function begin() {
    if (state.begun || state.closed) return;
    state.begun = true;
    current = run;
    document.body.appendChild(root);
    placePool();
    try { root.focus({ preventScroll: true }); } catch (e) { root.focus(); }
    wire();
    shell.timeout(() => {
      if (state.settled) return;
      console.warn('[shatter] design ' + meta.n + ' did not settle in ' + SAFETY_MS + ' ms; settled for it');
      settle();
    }, SAFETY_MS);
  }

  /* reduced motion (or nothing to break): the card fades in */
  function still() {
    begin();
    root.classList.add('is-still');
    const fade = bag.anim(root, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS });
    const end = () => settle();
    if (fade && fade.finished) fade.finished.then(end, end);
    else bag.timeout(end, FADE_MS);
    return done;
  }

  function settle() {
    if (state.settled) return;
    state.settled = true;
    bag.release();
    fx.replaceChildren();
    top.replaceChildren();
    root.classList.add('is-done');
    resolveDone(root);
  }

  /* a tap mid-run: the break fades out, the card parts not yet shown fade in, then it settles */
  function skip() {
    if (!state.begun || state.settled || state.skipping) return;
    state.skipping = true;
    if (state.onSkip) {
      try { state.onSkip(run); return; } catch (e) { console.warn('[shatter] design skip failed; using the default', e); }
    }
    const parts = [bg, pool, card.card, card.stamp, card.kicker, card.title, card.value, card.line, card.actions]
      .filter((n) => !n.hidden);
    const from = parts.map(readLook);
    bag.anims().forEach((a) => {
      const t = a.effect && a.effect.target;
      if (parts.indexOf(t) >= 0) { try { a.cancel(); } catch (e) { /* already gone */ } }
    });
    const fades = parts.map((n, i) => bag.anim(n, [from[i], readLook(n)], { duration: SKIP_IN_MS, easing: RISE }));
    [fx, top].forEach((n) => fades.push(bag.anim(n, [{ opacity: getComputedStyle(n).opacity }, { opacity: 0 }], { duration: SKIP_OUT_MS })));
    const end = () => settle();
    const waits = fades.filter(Boolean).map((a) => a.finished);
    if (waits.length) Promise.all(waits).then(end, end);
    bag.timeout(end, Math.max(SKIP_OUT_MS, SKIP_IN_MS) + 200);
  }

  function close(instant) {
    if (state.closed) return;
    state.closed = true;
    settle();
    shell.release();
    if (current === run) current = null;
    const gone = () => {
      root.remove();
      if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    };
    if (instant || !root.isConnected) gone();
    else {
      root.style.pointerEvents = 'none';
      const out = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'linear', fill: 'both' });
      out.finished.then(gone, gone);
    }
    if (!instant && typeof o.onClose === 'function') {
      try { o.onClose(); } catch (e) { console.warn('[shatter] onClose failed', e); }
    }
  }

  return run;
}
