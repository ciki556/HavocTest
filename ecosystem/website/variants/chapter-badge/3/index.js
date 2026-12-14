// Chapter badge, design 3: "Spec tag".
// A real app object hangs from a thin line under the callout, like a tag on a part. When the
// callout comes in, the tag swings in once from the left and settles, then stays still.
// Hovering it gives one small nudge. Ranked shows the Gold rank badge (Alex Mora is Gold,
// 1,258 RP, 542 RP to Platinum on the Ranked screen). Profile shows the Blaze flame (32 days;
// js/streak.js: Blaze from 30 days, Inferno from 100). Other chapters show nothing.
// Desktop only: it lives inside #note, which the site hides under 1181px.

export const meta = Object.freeze({
  key: 'chapter-badge',
  n: 3,
  name: 'Spec tag',
  idea: 'Put the slot inside #note, as its last child. It hangs below the callout text from a '
    + 'thin amber line (the same line as the pointer), as a small dark spec tag with the real '
    + 'Gold badge or Blaze flame, its name and two real facts. It swings in once when the '
    + 'callout comes in, settles in about 1.5 s and then stays still. Hover nudges it once. '
    + 'Hidden under 1181px, like the note; smaller on short screens.',
});

const CLS = 'v-chapter-badge-3';
const SWING_MS = 1600;
const SWING_DELAY_MS = 120; // just after the note starts to rise
const NUDGE_MS = 900;
const NUDGE_DEG = 3.2;
const SWING_EASE = 'cubic-bezier(.37, 0, .63, 1)'; // sine-like, each half swing

// A damped pendulum: equal spacing keeps the period steady while the angle shrinks.
const SWING_FRAMES = Object.freeze([
  { offset: 0, opacity: 0, transform: 'rotate(-24deg)' },
  { offset: 0.12, opacity: 1 },
  { offset: 0.3, transform: 'rotate(10deg)' },
  { offset: 0.47, transform: 'rotate(-4.6deg)' },
  { offset: 0.63, transform: 'rotate(2.1deg)' },
  { offset: 0.78, transform: 'rotate(-.9deg)' },
  { offset: 0.9, transform: 'rotate(.35deg)' },
  { offset: 1, opacity: 1, transform: 'rotate(0deg)' },
]);

// Data only. Values read off the real screens (Alex Mora) or real rules in the app code.
const OBJECTS = Object.freeze({
  ranked: Object.freeze({
    kind: 'metal', src: 'assets/ranks/gold.png', eyebrow: 'Rank badge', name: 'Gold',
    rows: Object.freeze([['Season', '1,258 RP'], ['Next', 'Platinum']]),
  }),
  profile: Object.freeze({
    kind: 'fire', src: 'assets/flames/blaze.png', eyebrow: 'Streak flame', name: 'Blaze',
    rows: Object.freeze([['Streak', '32 days'], ['Blaze', 'from 30']]),
  }),
});

const SVG_NS = 'http://www.w3.org/2000/svg';

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// The tag outline: cut top corners, round bottom. Drawn in a 100x100 box, stretched to fit.
function outline() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'cb3-shape');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M14 .5H86L99.5 9V95.5Q99.5 99.5 95.5 99.5H4.5Q.5 99.5 .5 95.5V9Z');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  return svg;
}

function build(el, base) {
  el.classList.add(CLS);
  el.setAttribute('aria-hidden', 'true'); // the callout and the screen text already say it
  const hang = make('div', 'cb3-hang');
  const cord = make('i', 'cb3-cord');
  const tag = make('div', 'cb3-tag');
  const eyelet = make('i', 'cb3-eyelet');
  const pic = make('div', 'cb3-pic');
  const img = make('img', 'cb3-img');
  img.alt = '';
  img.width = 256;
  img.height = 256;
  img.decoding = 'async';
  pic.append(img);
  const eyebrow = make('p', 'cb3-eyebrow');
  const name = make('p', 'cb3-name');
  const rows = make('dl', 'cb3-rows');
  const who = make('p', 'cb3-who', 'Alex Mora (test)');
  tag.append(outline(), eyelet, pic, eyebrow, name, rows, who);
  hang.append(cord, tag);
  el.replaceChildren(hang);
  // warm both pictures so a swap never shows an empty frame
  const warm = Object.values(OBJECTS).map((o) => { const p = new Image(); p.src = base + '/' + o.src; return p; });
  return { hang, tag, img, eyebrow, name, rows, warm };
}

function fillRows(dl, rows) {
  dl.replaceChildren(...rows.flatMap(([term, value]) => [make('dt', '', term), make('dd', '', value)]));
}

export function mount(el, ctx = {}) {
  const base = String(ctx.base || '../../..').replace(/\/$/, '');
  const reduced = Boolean(ctx.reducedMotion);
  const parts = build(el, base);
  const note = el.closest('#note') || document.getElementById('note');
  const page = el.closest('[data-chapter]') || document.getElementById('page');
  if (reduced) el.classList.add('is-reduced');

  let shown = null;
  let onScreen = true;
  let swing = null;
  let nudge = null;

  function stopMotion() {
    if (swing) { swing.cancel(); swing = null; }
    if (nudge) { nudge.cancel(); nudge = null; }
  }

  function fill(object) {
    if (shown === object) return;
    shown = object;
    parts.img.src = base + '/' + object.src;
    parts.eyebrow.textContent = object.eyebrow;
    parts.name.textContent = object.name;
    fillRows(parts.rows, object.rows);
    el.dataset.kind = object.kind;
  }

  function swingIn() {
    // still if motion is reduced, the tab is hidden or the note is scrolled away
    if (reduced || !onScreen || document.hidden || typeof parts.hang.animate !== 'function') return;
    swing = parts.hang.animate(SWING_FRAMES, { duration: SWING_MS, delay: SWING_DELAY_MS, easing: SWING_EASE, fill: 'backwards' });
    swing.onfinish = () => { swing = null; };
  }

  // The note fades itself in and out; the tag rides along inside it. So the tag never fades
  // on its own: it only swaps (while the note is hidden) and swings in each time the note
  // comes back with a Ranked or Profile callout.
  let wasOn = false;
  function sync() {
    const on = Boolean(note && note.classList.contains('is-on'));
    if (on === wasOn) return;
    wasOn = on;
    if (!on) { stopMotion(); return; }
    const object = OBJECTS[page ? page.dataset.chapter : ''] || null;
    if (!object) { el.classList.remove('is-on'); return; }
    fill(object);
    el.classList.add('is-on');
    swingIn();
  }

  // one small push away from the pointer, then still again
  function onEnter(event) {
    if (reduced || swing || nudge || typeof parts.hang.animate !== 'function') return;
    const box = parts.tag.getBoundingClientRect();
    const side = event.clientX < box.left + box.width / 2 ? 1 : -1;
    const deg = NUDGE_DEG * side;
    nudge = parts.hang.animate([
      { transform: 'rotate(0deg)' },
      { transform: 'rotate(' + deg + 'deg)', offset: 0.28 },
      { transform: 'rotate(' + (-deg * 0.4) + 'deg)', offset: 0.62 },
      { transform: 'rotate(' + (deg * 0.12) + 'deg)', offset: 0.86 },
      { transform: 'rotate(0deg)' },
    ], { duration: NUDGE_MS, easing: SWING_EASE });
    nudge.onfinish = () => { nudge = null; };
  }

  function onVisibility() { if (document.hidden && swing) swing.finish(); }

  parts.tag.addEventListener('pointerenter', onEnter);
  const watchNote = new MutationObserver(sync);
  if (note) watchNote.observe(note, { attributes: true, attributeFilter: ['class'] });
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    if (!onScreen && swing) swing.finish(); // never leave it half-swung off screen
  });
  seen.observe(note || el);
  document.addEventListener('visibilitychange', onVisibility);
  sync();

  return {
    destroy() {
      stopMotion();
      watchNote.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      parts.tag.removeEventListener('pointerenter', onEnter);
      el.replaceChildren();
      el.classList.remove(CLS, 'is-on', 'is-reduced');
      el.removeAttribute('aria-hidden');
      delete el.dataset.kind;
    },
  };
}
