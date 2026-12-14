// Final call 2: "Belt stop".
// A second conveyor, running the other way (to the right), rolls in when the block comes into
// view and slows to a stop with one HAVOC right under the lamp. That word lights amber, then the
// headline and the Download button rise under it. Drag the belt (or tap it) and it runs on and
// stops again on the next HAVOC. Only transform and opacity move. The loop runs only while the
// belt is moving and on screen. Reduced motion: the belt is already stopped, nothing moves.

import { CONFIG } from '../../../js/config.js';
import { liveLinks, pickLink } from '../../../js/ui.js';

export const meta = {
  key: 'final-call',
  n: 2,
  name: 'Belt stop',
  idea: 'A reversed second conveyor rolls in and brakes to a stop with HAVOC under the lamp; the word lights, then the headline and Download rise under it. Drag or tap the belt and it stops on the next HAVOC.',
};

const ROOT = 'v-final-call-2';
const WORD = 'HAVOC';
const NOT_OUT = 'Not out yet. Store release is coming.';
const NOTE_MS = 3000;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CREDITS_HREF = '/html/credits';
const CREDITS = Object.freeze([
  ['Exercise names and steps', 'exercises-dataset by Hasan Emir Yıldırım, MIT licence.'],
  ['Exercise start and end photos', 'free-exercise-db, public domain (The Unlicense).'],
  ['Recipes', 'Adapted from UniTools World Recipes, CC BY-SA 4.0.'],
  ['Food photos', 'Wikimedia Commons, each under its own licence.'],
  ['Nutrition numbers', 'USDA FoodData Central and the Anses Ciqual table.'],
]);

const ENTER_RATIO = 0.35;       // share of the belt on screen before it rolls in
const RUN_MS = 2300;            // roll-in time, from full speed to stopped
const RUN_UNITS = 3.5;          // how many HAVOC lengths the belt travels while braking
const OVERSHOOT = 1.15;         // back-ease strength: the small jolt when the belt stops
const MAX_LEAN_DEG = 9;         // words lean back with speed
const LEAN_PER_PX_S = 0.004;    // degrees of lean per px/s of belt speed
const TAP_MOVE_PX = 6;          // less movement than this is a tap, not a drag
const FLING_S = 0.32;           // how far a fling carries, in seconds of release speed
const SNAP_MIN_MS = 520;
const SNAP_MAX_MS = 1500;
const SNAP_MS_PER_PX = 0.55;
const VELOCITY_WINDOW_MS = 90;

const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const backOut = (p, s) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

// ---- Download (same rules and look as js/ui.js, built here so ids never clash) ----------

function arrowIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M10 3v10m0 0-4.2-4.2M10 13l4.2-4.2M4 16.5h12');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function buildDownload(row, sub, note, subId) {
  const live = liveLinks(CONFIG.links);
  if (live.length === 0) {
    const button = el('button', 'dl');
    button.type = 'button';
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-describedby', subId);
    button.append(arrowIcon(), document.createTextNode('Download'), el('span', 'soon', 'Soon'));
    let timer = 0;
    button.addEventListener('click', () => {
      note.textContent = NOT_OUT;
      note.classList.add('is-on');
      clearTimeout(timer);
      timer = setTimeout(() => { note.classList.remove('is-on'); note.textContent = ''; }, NOTE_MS);
    });
    row.replaceChildren(button);
    sub.textContent = 'Coming to the App Store and Google Play.';
    return () => clearTimeout(timer);
  }
  const link = (href, label) => {
    const a = el('a', 'dl is-live');
    a.href = href;
    a.rel = 'noopener';
    a.append(arrowIcon(), document.createTextNode(label));
    return a;
  };
  const best = pickLink(live, navigator.userAgent);
  row.replaceChildren(...(live.length === 1
    ? [link(best.href, 'Download')]
    : live.map((store) => link(store.href, store.label))));
  sub.textContent = live.length === 1 ? 'Opens ' + live[0].label + '.' : 'Pick where you get your apps.';
  return () => {};
}

// ---- Contact: the site's own placeholder panel, or a copy of it in the preview ----------

function contactDialog(root) {
  const existing = document.getElementById('contact');
  if (existing && typeof existing.showModal === 'function') return { dialog: existing, own: false };
  const dialog = el('dialog', 'contact fc2-contact-panel');
  dialog.setAttribute('aria-label', 'Contact');
  const inner = el('div', 'contact-in');
  const close = el('button', 'contact-close', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  inner.append(el('p', 'placeholder-tag', 'Placeholder'), el('h2', null, 'Contact'), el('p', null, 'Contact is not set up yet.'), close);
  dialog.append(inner);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  root.append(dialog);
  return { dialog, own: true };
}

// ---- Footer -----------------------------------------------------------------------------

function buildFooter() {
  const foot = el('footer', 'fc2-foot');
  const nav = el('nav', 'fc2-legal');
  nav.setAttribute('aria-label', 'Legal');
  const legal = CONFIG.legal || {};
  [['Privacy', legal.privacy], ['Terms', legal.terms]]
    .filter(([, href]) => typeof href === 'string' && href.length > 0)
    .forEach(([label, href]) => {
      const a = el('a', 'fc2-link', label);
      a.href = href;
      nav.append(a);
    });

  const credits = el('details', 'fc2-credits');
  const summary = el('summary', 'fc2-link', 'Credits');
  const box = el('div', 'fc2-credits-box');
  const list = el('dl', 'fc2-credits-list');
  CREDITS.forEach(([term, desc]) => list.append(el('dt', null, term), el('dd', null, desc)));
  const all = el('a', 'fc2-credits-all', 'All credits and licences');
  all.href = CREDITS_HREF;
  box.append(list, all);
  credits.append(summary, box);
  nav.append(credits);

  foot.append(nav, el('p', 'fc2-copy-line', '© 2026 HAVOC'));
  return foot;
}

// ---- The belt ---------------------------------------------------------------------------

function unitNode() {
  const unit = el('span', 'fc2-unit');
  const word = el('span', 'fc2-word');
  word.append(el('span', 'fc2-w-line', WORD), el('span', 'fc2-w-fill', WORD));
  const chev = el('span', 'fc2-chevs');
  chev.append(el('i'), el('i'), el('i'));
  unit.append(word, chev);
  return unit;
}

function createBelt(belt, track, { reducedMotion, onStop, onMove }) {
  let units = [];
  let unitW = 1;
  let wordMid = 0.5;    // centre of the word inside its unit, in px
  let width = 1;
  let x = 0;            // belt position in px; grows as the belt runs right
  let lean = 0;
  let lit = -1;
  let frame = 0;
  let motion = null;    // { from, to, start, ms, s }
  let drag = null;
  let visible = false;

  const restX = (k = 0) => width / 2 - wordMid + k * unitW;
  const nearestRest = (value) => restX(Math.round((value - restX()) / unitW));

  function render() {
    const offset = mod(x, unitW) - unitW;
    track.style.transform = `translate3d(${offset.toFixed(2)}px,0,0)`;
    const skew = `skewX(${(-lean).toFixed(2)}deg)`;
    for (const u of units) u.firstChild.style.transform = skew;
  }

  function setLit(on) {
    if (lit >= 0 && units[lit]) units[lit].classList.remove('is-lit');
    lit = -1;
    if (!on) return;
    const offset = mod(x, unitW) - unitW;
    const index = Math.round((width / 2 - wordMid - offset) / unitW);
    if (units[index]) { units[index].classList.add('is-lit'); lit = index; }
  }

  function measure() {
    width = belt.clientWidth || 1;
    const probe = units[0] || track.appendChild(unitNode());
    const box = probe.getBoundingClientRect();
    const word = probe.firstChild.getBoundingClientRect();
    unitW = box.width || 1;
    wordMid = word.left - box.left + word.width / 2;
    const count = Math.ceil(width / unitW) + 3;
    if (units.length !== count) {
      units = Array.from({ length: count }, unitNode);
      track.replaceChildren(...units);
      lit = -1;
    }
  }

  function tick(now) {
    frame = 0;
    if (!motion) return;
    const p = clamp((now - motion.start) / motion.ms, 0, 1);
    const prev = x;
    x = motion.from + (motion.to - motion.from) * backOut(p, motion.s);
    const dt = Math.max(1, now - (motion.last || now - 16)) / 1000;
    motion.last = now;
    lean = clamp(((x - prev) / dt) * LEAN_PER_PX_S, -MAX_LEAN_DEG, MAX_LEAN_DEG);
    render();
    if (p < 1 && visible) { frame = requestAnimationFrame(tick); return; }
    finish();
  }

  function finish() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (motion) x = motion.to;
    motion = null;
    lean = 0;
    render();
    setLit(true);
    onStop();
  }

  function runTo(to, ms, s) {
    setLit(false);
    onMove();
    motion = { from: x, to, start: performance.now(), ms, s };
    if (!frame) frame = requestAnimationFrame(tick);
  }

  // first roll-in: from far left, braking hard, a small jolt at the end
  function rollIn() {
    x = restX(-RUN_UNITS);
    render();
    runTo(restX(), RUN_MS, OVERSHOOT);
  }

  function snapFrom(velocity) {
    const target = nearestRest(x + velocity * FLING_S);
    const dist = Math.abs(target - x);
    runTo(target, clamp(SNAP_MIN_MS + dist * SNAP_MS_PER_PX, SNAP_MIN_MS, SNAP_MAX_MS), 0.9);
  }

  // ---- pointer: drag the belt, or tap to run it on by one HAVOC ----
  function onDown(event) {
    if (reducedMotion || event.button > 0) return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    motion = null;
    drag = { id: event.pointerId, startX: event.clientX, lastX: event.clientX, base: x, moved: false, samples: [[performance.now(), x]] };
    belt.setPointerCapture(event.pointerId);
  }
  function onMoveEvt(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < TAP_MOVE_PX) return;
    if (!drag.moved) { drag.moved = true; setLit(false); onMove(); belt.classList.add('is-dragging'); }
    x = drag.base + dx;
    const now = performance.now();
    drag.samples = [...drag.samples, [now, x]].filter(([t]) => now - t <= VELOCITY_WINDOW_MS);
    lean = 0;
    render();
  }
  function onUp(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, samples } = drag;
    drag = null;
    belt.classList.remove('is-dragging');
    if (!moved) { runTo(nearestRest(x) + unitW, 900, 1.3); return; }
    const [t0, x0] = samples[0];
    const [t1, x1] = samples[samples.length - 1];
    const velocity = t1 > t0 ? ((x1 - x0) / (t1 - t0)) * 1000 : 0;
    snapFrom(velocity);
  }
  function onCancel(event) {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    belt.classList.remove('is-dragging');
    snapFrom(0);
  }

  belt.addEventListener('pointerdown', onDown);
  belt.addEventListener('pointermove', onMoveEvt);
  belt.addEventListener('pointerup', onUp);
  belt.addEventListener('pointercancel', onCancel);

  measure();
  x = reducedMotion ? restX() : restX(-RUN_UNITS);   // wait where the roll-in starts
  render();

  return {
    rollIn,
    stopNow() { x = restX(); finish(); },
    setVisible(v) {
      visible = v;
      if (!v && motion) finish();          // never animate off screen; land where it was going
    },
    resize() {
      if (motion) finish();
      const wasLit = lit >= 0;
      const k = (x - restX()) / unitW;   // keep the belt where it was, in HAVOC lengths
      setLit(false);
      measure();
      x = restX(wasLit ? Math.round(k) : k);
      render();
      if (wasLit) setLit(true);
    },
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      belt.removeEventListener('pointerdown', onDown);
      belt.removeEventListener('pointermove', onMoveEvt);
      belt.removeEventListener('pointerup', onUp);
      belt.removeEventListener('pointercancel', onCancel);
    },
  };
}

// ---- mount ------------------------------------------------------------------------------

export function mount(section, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const base = typeof ctx.base === 'string' ? ctx.base : '../../..';
  const uid = 'fc2-' + Math.random().toString(36).slice(2, 8);

  const root = el('div', ROOT + (reducedMotion ? ' is-still is-stopped' : ' is-armed'));
  section.setAttribute('aria-labelledby', uid + '-title');

  const lamp = el('div', 'fc2-lamp');
  lamp.setAttribute('aria-hidden', 'true');
  lamp.append(el('i', 'fc2-cone'), el('i', 'fc2-head'));

  const logo = el('img', 'fc2-logo');
  logo.src = base + '/assets/havoc-logo.png';
  logo.alt = 'HAVOC';
  logo.width = 512;
  logo.height = 512;
  logo.decoding = 'async';
  logo.loading = 'lazy';
  const logoWrap = el('div', 'fc2-logo-wrap');
  logoWrap.append(logo);

  const belt = el('div', 'fc2-belt');
  belt.setAttribute('aria-hidden', 'true');
  const track = el('div', 'fc2-track');
  belt.append(el('i', 'fc2-rail fc2-rail-t'), track, el('i', 'fc2-rail fc2-rail-b'),
    el('i', 'fc2-mark fc2-mark-t'), el('i', 'fc2-mark fc2-mark-b'));

  const copy = el('div', 'fc2-copy');
  const title = el('h2', 'fc2-title');
  title.id = uid + '-title';
  title.append(el('span', 'fc2-t1', 'Level up'), el('span', 'fc2-t2', 'for real.'));
  const row = el('div', 'fc2-dl');
  const sub = el('p', 'fc2-sub');
  sub.id = uid + '-sub';
  const note = el('p', 'fc2-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  const contactBtn = el('button', 'link fc2-contact', 'Contact');
  contactBtn.type = 'button';
  contactBtn.setAttribute('aria-haspopup', 'dialog');
  const actions = el('div', 'fc2-actions');
  actions.append(row, contactBtn);
  copy.append(title, actions, sub, note);

  root.append(lamp, logoWrap, belt, copy, buildFooter());
  section.replaceChildren(root);

  const stopDownload = buildDownload(row, sub, note, sub.id);
  const { dialog, own } = contactDialog(root);
  const openContact = () => dialog.showModal();
  contactBtn.addEventListener('click', openContact);

  const beltCtl = createBelt(belt, track, {
    reducedMotion,
    onStop() { root.classList.add('is-stopped'); root.classList.remove('is-running'); },
    onMove() { root.classList.add('is-running'); },
  });
  if (reducedMotion) beltCtl.stopNow();

  // one observer: roll in once, then only pause or resume
  let rolled = reducedMotion;
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const on = entry.isIntersecting;
      root.classList.toggle('is-off', !on);
      beltCtl.setVisible(on);
      if (on && !rolled && entry.intersectionRatio >= ENTER_RATIO) { rolled = true; beltCtl.rollIn(); }
    }
  }, { threshold: [0, ENTER_RATIO] });
  io.observe(belt);

  let resizeFrame = 0;
  const onResize = () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => beltCtl.resize());
  };
  window.addEventListener('resize', onResize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => beltCtl.resize()).catch(() => {});

  return {
    destroy() {
      io.disconnect();
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(resizeFrame);
      beltCtl.destroy();
      stopDownload();
      contactBtn.removeEventListener('click', openContact);
      if (own && dialog.open) dialog.close();
      section.replaceChildren();
      section.removeAttribute('aria-labelledby');
    },
  };
}
