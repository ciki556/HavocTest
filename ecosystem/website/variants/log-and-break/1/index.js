// Log and break, design 1: Set row zoom.
// One huge set row, as on the app's logging screen. The tick lands, the set is saved, the
// second set ticks, Finish workout floats +8 RP up, then the row cracks from the tick and
// splits open onto Alex Mora's back squat record. Plays once when the block is half in view;
// "Play again" replays it. Under it, three real crops of the app screens it is read off.
//
// Every number is read off a real app screen (test member Alex Mora, fake clock 29/10/2026):
//   workout-logging.webp  Barbell Bench Press, set 1 of 2, 75 kg x 7, last time 22/10: 75 x 7 . 75 x 7,
//                         "+8 RP at the end", exercise 1 of 6
//   workout.webp          Push, day 1 of 4, about 36 min, 6 exercises, +8 RP
//   profile-tall.webp     Personal records: Back Squat 100 kg x 4 on 26/10
// Rules from the code: +8 RP a workout day with sets logged (schema.sql ranked_rules
// "workout_sets": 8); the crack plays only for a personal best, a rank up or a duel won
// (js/havoc-motion.js HavocCrack kinds 'pb' | 'rank' | 'duel'). Finish button text
// "Finish workout" and the PB card words ("New personal best", kicker "<lift>, <n> reps")
// are from js/workout.js. The crack is drawn here in the app's style; no app code is loaded.
//
// Motion: one Web Animation per moving part, all the same length, so the whole run pauses,
// replays and resumes as one. Only transform and opacity animate.

export const meta = Object.freeze({
  key: 'log-and-break',
  n: 1,
  name: 'Set row zoom',
  idea: 'One huge set row from the logging screen (Bench Press 75 kg x 7, pre-filled). The tick '
    + 'lands and the set is saved, set 2 ticks, Finish workout floats +8 RP up, then the row cracks '
    + 'from the tick in the app\'s fan style and splits apart onto Alex\'s real record, Back Squat '
    + '100 kg x 4 (26/10). Three steps beside it light in time. Real crops of the three app screens '
    + 'sit underneath as proof. Plays once at half in view, pauses off-screen, Play again replays.',
});

const SVG_NS = 'http://www.w3.org/2000/svg';
const TOTAL_MS = 6400;
const START_RATIO = 0.45;          // play once this much of the block is in view
const RESIZE_WAIT_MS = 160;
const EASE_OUT = 'cubic-bezier(.16, 1, .3, 1)';
const EASE_IN = 'cubic-bezier(.55, 0, .9, .4)';
const EASE_IO = 'cubic-bezier(.65, 0, .35, 1)';

// The timeline, in ms from the start.
const T = Object.freeze({
  tick1: 420, saved1: 600, next: 1450, tick2: 2050, saved2: 2230,
  later: 2950, finish: 3450, float: 3500,
  impact: 4500, shake: 4560, split: 5000, fly: 5060, flyEnd: 5800,
  record: 5000, value: 5180, title: 5360, stamp: 5480,
});

const COPY = Object.freeze({
  kicker: 'Logging',
  title: 'Tick it.',
  titleHot: 'Break it.',
  lede: 'Every set is filled in from last time. Tick it and it is saved. Beat your best and the screen cracks.',
  steps: [
    { n: '01', name: 'Tick', line: 'Weight and reps come from last time. Tick the set and it is saved. Swap an exercise any time.' },
    { n: '02', name: 'Finish', line: 'Finish workout adds your RP: +8 for a workout day.' },
    { n: '03', name: 'Break', line: 'Beat your best set and the screen cracks. It only cracks for three things: a new personal best, a rank up, a duel won.' },
  ],
  sr: 'Animation of the app\'s logging screen. Barbell Bench Press, 75 kilograms for 7 reps, filled in '
    + 'from last time. Set 1 is ticked and saved, then set 2. Finish workout adds 8 RP. Then the screen '
    + 'cracks onto a new personal best: Back Squat, 100 kilograms for 4 reps, on 26/10.',
});

// Real crops of the app screens (source pixels).
const PROOF = Object.freeze([
  { src: 'assets/screens/workout.webp', w: 1170, crop: [24, 790, 1110, 470],
    alt: 'The Push workout screen: Thursday 29/10, about 36 min, 6 exercises, +8 RP.',
    cap: 'Push, day 1 of 4. About 36 min, 6 exercises, +8 RP.' },
  { src: 'assets/screens/workout-logging.webp', w: 1170, crop: [60, 1180, 1050, 650],
    alt: 'Logging Barbell Bench Press: 2 sets of 75 kg for 7 reps, filled in from last time, 22/10.',
    cap: 'Set 1 of 2, filled in from 22/10: 75 kg × 7.' },
  { src: 'assets/screens/profile-tall.webp', w: 780, crop: [40, 1654, 700, 404],
    alt: 'Personal records on the profile: Back Squat 100 kg for 4 reps on 26/10, and three more lifts.',
    cap: 'Personal records. Back Squat 100 kg × 4, 26/10.' },
]);

/* ---------- small DOM helpers ---------- */
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function svg(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, String(v)));
  return node;
}
function checkIcon(cls) {
  const s = svg('svg', { viewBox: '0 0 24 24', class: cls, 'aria-hidden': 'true' });
  s.append(svg('path', { d: 'M5 12.5 9.8 17 19 7.5', fill: 'none', 'stroke-width': '2.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return s;
}
function boltIcon() {
  const s = svg('svg', { viewBox: '0 0 24 24', class: 'lb1-bolt', 'aria-hidden': 'true' });
  s.append(svg('path', { d: 'M13.5 2 4.5 13.5h6L9.5 22l9-11.5h-6z' }));
  return s;
}
function swapIcon() {
  const s = svg('svg', { viewBox: '0 0 24 24', class: 'lb1-swap-ic', 'aria-hidden': 'true' });
  s.append(svg('path', { d: 'M4 8h14m-4-4 4 4-4 4M20 16H6m4-4-4 4 4 4', fill: 'none', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return s;
}

/* ---------- the set row (live: animated; done: the still copy the crack breaks) ---------- */
function buildRow(done) {
  const row = el('div', done ? 'lb1-row is-done' : 'lb1-row');
  const bar = el('span', 'lb1-bar');
  const set = el('span', 'lb1-set');
  set.append(el('span', 'lb1-n lb1-n1', '1'), el('span', 'lb1-n lb1-n2', '2'));
  const w = el('span', 'lb1-cell lb1-w');
  w.append(el('b', null, '75'), el('i', null, 'kg'));
  const r = el('span', 'lb1-cell lb1-r');
  r.append(el('b', null, '7'), el('i', null, 'reps'));
  const tick = el('span', 'lb1-tick');
  const fill = el('span', 'lb1-tick-fill');
  fill.append(checkIcon('lb1-check lb1-check-on'));
  tick.append(checkIcon('lb1-check lb1-check-off'), fill);
  row.append(bar, set, w, r, tick);
  return row;
}

function buildRecord(base) {
  const rec = el('div', 'lb1-record');
  const stamp = el('img', 'lb1-stamp');
  stamp.src = `${base}/assets/havoc-logo.png`;
  stamp.alt = '';
  stamp.width = 40; stamp.height = 40;
  const words = el('div', 'lb1-rec-words');
  words.append(el('p', 'lb1-rec-kicker', 'Back Squat, 4 reps'), el('p', 'lb1-rec-title', 'New personal best'));
  const value = el('p', 'lb1-rec-value');
  value.append(document.createTextNode('100'), el('span', 'lb1-rec-unit', 'kg'));
  const date = el('p', 'lb1-rec-date', '26/10');
  rec.append(value, words, date, stamp);
  return rec;
}

/* ---------- the crack: a fan from the tick, bent once per crack (the app's style) ---------- */
function crackPlan(ix, iy) {
  const c = (v) => Math.max(0, Math.min(100, v));
  const I = [ix, iy];
  const k1 = [c(ix - 15), c(iy - 24)]; const e1 = [c(ix - 37), 0];
  const k2 = [c(ix - 31), c(iy - 7)];  const e2 = [0, c(iy - 31)];
  const k3 = [c(ix - 21), c(iy + 15)]; const e3 = [c(ix - 58), 100];
  const k4 = [c(ix + 4), c(iy + 22)];  const e4 = [100, c(iy + 42)];
  const pieces = [
    [I, k1, e1, [0, 0], e2, k2],
    [I, k2, e2, [0, 100], e3, k3],
    [I, k3, e3, [100, 100], e4, k4],
    [I, k4, e4, [100, 0], e1, k1],
  ];
  const mains = [[I, k1, e1], [I, k2, e2], [I, k3, e3], [I, k4, e4]];
  const back = [[I, [c(ix + 5), c(iy - 20)], [c(ix + 9), c(iy - 38)]]];   // a short crack going back
  const chips = [[k2, [c(k2[0] - 6), c(k2[1] + 14)]], [k3, [c(k3[0] + 7), c(k3[1] + 16)]]];
  return { pieces, lines: mains.concat(back, chips) };
}
const pts = (list) => list.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
const poly = (list) => `polygon(${list.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(', ')})`;

/* ---------- one animation per part, all TOTAL_MS long ---------- */
// points: [[ms, {opacity?, transform?}, easing-to-next?], ...]
function track(node, points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const full = [
    ...(first[0] > 0 ? [[0, first[1]]] : []),
    ...sorted,
    ...(last[0] < TOTAL_MS ? [[TOTAL_MS, last[1]]] : []),
  ];
  const frames = full.map(([ms, props, easing]) => ({ ...props, offset: ms / TOTAL_MS, easing: easing || 'linear' }));
  return node.animate(frames, { duration: TOTAL_MS, fill: 'both' });
}
const hold = (ms) => ms - 1;   // a step: the value before, then the change at ms

/* ---------- build ---------- */
function buildBlock(base) {
  const root = el('div', 'v-log-and-break-1');

  const head = el('header', 'lb1-head');
  const title = el('h2', 'lb1-title');
  title.append(document.createTextNode(`${COPY.title} `), el('span', null, COPY.titleHot));
  head.append(el('p', 'lb1-kicker', COPY.kicker), title, el('p', 'lb1-lede', COPY.lede));

  const stage = el('div', 'lb1-stage');
  const sr = el('p', 'lb1-sr', COPY.sr);
  const visual = el('div', 'lb1-visual');
  visual.setAttribute('aria-hidden', 'true');

  const exhead = el('div', 'lb1-exhead');
  const exWords = el('div', 'lb1-ex');
  exWords.append(
    el('p', 'lb1-ex-kicker', 'Exercise 1 of 6, pectorals'),
    el('p', 'lb1-ex-name', 'Barbell Bench Press'),
    el('p', 'lb1-ex-last', 'Last time, 22/10: 75 × 7 · 75 × 7'),
  );
  const pill = el('span', 'lb1-pill');
  pill.append(boltIcon(), el('span', null, '+8 RP at the end'));
  const swap = el('span', 'lb1-swap');
  swap.append(swapIcon(), el('span', null, 'Swap'));
  const tools = el('div', 'lb1-tools');
  tools.append(pill, swap);
  exhead.append(exWords, tools);

  const box = el('div', 'lb1-box');
  const record = buildRecord(base);
  const live = buildRow(false);
  const pieces = el('div', 'lb1-pieces');
  const pieceNodes = [0, 1, 2, 3].map(() => {
    const p = el('div', 'lb1-piece');
    p.append(buildRow(true));
    pieces.append(p);
    return p;
  });
  const cracks = svg('svg', { class: 'lb1-cracks', viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
  const flash = el('i', 'lb1-flash');
  box.append(record, live, pieces, cracks, flash);

  const foot = el('div', 'lb1-foot');
  const status = el('p', 'lb1-status');
  const msgs = ['Set 1 saved', 'Set 2 saved', '5 exercises later'].map((t) => {
    const s = el('span', 'lb1-msg');
    if (t !== '5 exercises later') s.append(checkIcon('lb1-msg-ic'));
    s.append(document.createTextNode(t));
    status.append(s);
    return s;
  });
  const finishWrap = el('span', 'lb1-finish-wrap');
  const finish = el('span', 'lb1-finish', 'Finish workout');
  const float = el('span', 'lb1-float', '+8 RP');
  finishWrap.append(finish, float);
  foot.append(status, finishWrap);

  visual.append(exhead, box, foot);
  stage.append(sr, visual);

  const side = el('div', 'lb1-side');
  const steps = el('ol', 'lb1-steps');
  const stepNodes = COPY.steps.map((s) => {
    const li = el('li', 'lb1-step');
    const num = el('span', 'lb1-step-n', s.n);
    num.setAttribute('aria-hidden', 'true');
    const words = el('div', 'lb1-step-words');
    words.append(el('p', 'lb1-step-name', s.name), el('p', 'lb1-step-line', s.line));
    li.append(num, words);
    steps.append(li);
    return li;
  });
  const replay = el('button', 'lb1-replay', 'Play again');
  replay.type = 'button';
  side.append(steps, replay);

  const grid = el('div', 'lb1-grid');
  grid.append(stage, side);

  const proof = el('div', 'lb1-proof');
  proof.append(el('p', 'lb1-proof-label', 'Read off the app, test member Alex Mora'));
  const figs = el('div', 'lb1-figs');
  PROOF.forEach((p) => {
    const [x, y, w, h] = p.crop;
    const fig = el('figure', 'lb1-fig');
    const crop = el('div', 'lb1-crop');
    crop.style.aspectRatio = `${w} / ${h}`;
    const img = el('img');
    img.src = `${base}/${p.src}`;
    img.alt = p.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.width = `${(p.w / w) * 100}%`;
    img.style.left = `${(-x / w) * 100}%`;
    img.style.top = `${(-y / h) * 100}%`;
    crop.append(img);
    fig.append(crop, el('figcaption', null, p.cap));
    figs.append(fig);
  });
  proof.append(figs);

  root.append(head, grid, proof);
  return { root, visual, box, live, record, pieceNodes, cracks, flash, msgs, finish, float, pill, stepNodes, replay };
}

/* ---------- the run ---------- */
function drawCracks(parts) {
  const rect = parts.live.getBoundingClientRect();
  const tick = parts.live.querySelector('.lb1-tick').getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const ix = ((tick.left + tick.width / 2 - rect.left) / rect.width) * 100;
  const iy = ((tick.top + tick.height / 2 - rect.top) / rect.height) * 100;
  const plan = crackPlan(ix, iy);
  parts.cracks.replaceChildren();
  plan.lines.forEach((line, i) => {
    const attrs = { points: pts(line), 'vector-effect': 'non-scaling-stroke' };
    parts.cracks.append(svg('polyline', { ...attrs, class: 'lb1-crack-glow' }));
    parts.cracks.append(svg('polyline', { ...attrs, class: i < 4 ? 'lb1-crack-core' : 'lb1-crack-core is-thin' }));
  });
  parts.cracks.style.transformOrigin = `${ix}% ${iy}%`;
  parts.flash.style.left = `${ix}%`;
  parts.flash.style.top = `${iy}%`;
  plan.pieces.forEach((list, i) => {
    const node = parts.pieceNodes[i];
    node.style.clipPath = poly(list);
    node.style.webkitClipPath = poly(list);
    const cx = list.reduce((s, p) => s + p[0], 0) / list.length;
    const cy = list.reduce((s, p) => s + p[1], 0) / list.length;
    node.style.transformOrigin = `${cx}% ${cy}%`;
  });
  return { ix, iy, w: rect.width, h: rect.height, pieces: plan.pieces };
}

function pieceFlight(list, geo, i) {
  const cx = list.reduce((s, p) => s + p[0], 0) / list.length;
  const cy = list.reduce((s, p) => s + p[1], 0) / list.length;
  const dx = ((cx - geo.ix) / 100) * geo.w;
  const dy = ((cy - geo.iy) / 100) * geo.h;
  const len = Math.hypot(dx, dy) || 1;
  const push = Math.max(48, geo.h * 0.55);
  const tx = (dx / len) * push;
  const ty = (dy / len) * push + geo.h * 0.18;                 // a little fall
  const rot = (dx < 0 ? -1 : 1) * (5 + i * 2);
  return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${rot}deg) scale(1.12)`;
}

function buildTimeline(parts, geo) {
  const q = (sel) => parts.live.querySelector(sel);
  const anims = [];
  const add = (node, points) => anims.push(track(node, points));

  // Tick 1, then tick 2: the ring presses, the amber fill pops in.
  const tick = q('.lb1-tick');
  add(tick, [
    [0, { transform: 'scale(1)' }], [T.tick1, { transform: 'scale(1)' }, EASE_OUT], [T.tick1 + 90, { transform: 'scale(.86)' }, EASE_OUT], [T.tick1 + 360, { transform: 'scale(1)' }],
    [T.tick2, { transform: 'scale(1)' }, EASE_OUT], [T.tick2 + 90, { transform: 'scale(.86)' }, EASE_OUT], [T.tick2 + 360, { transform: 'scale(1)' }],
  ]);
  add(q('.lb1-tick-fill'), [
    [0, { opacity: 0, transform: 'scale(.5)' }], [T.tick1 + 60, { opacity: 0, transform: 'scale(.5)' }, EASE_OUT],
    [T.tick1 + 320, { opacity: 1, transform: 'scale(1)' }], [T.next, { opacity: 1, transform: 'scale(1)' }, EASE_IO],
    [T.next + 220, { opacity: 0, transform: 'scale(.8)' }], [T.tick2 + 60, { opacity: 0, transform: 'scale(.5)' }, EASE_OUT],
    [T.tick2 + 320, { opacity: 1, transform: 'scale(1)' }],
  ]);
  add(q('.lb1-bar'), [
    [0, { transform: 'scaleY(0)' }], [T.tick1 + 80, { transform: 'scaleY(0)' }, EASE_OUT], [T.tick1 + 520, { transform: 'scaleY(1)' }],
  ]);
  // Set 1 becomes set 2.
  add(q('.lb1-n1'), [
    [0, { opacity: 1, transform: 'translateY(0)' }], [T.next, { opacity: 1, transform: 'translateY(0)' }, EASE_IO], [T.next + 380, { opacity: 0, transform: 'translateY(-70%)' }],
  ]);
  add(q('.lb1-n2'), [
    [0, { opacity: 0, transform: 'translateY(70%)' }], [T.next + 80, { opacity: 0, transform: 'translateY(70%)' }, EASE_OUT], [T.next + 520, { opacity: 1, transform: 'translateY(0)' }],
  ]);
  parts.live.querySelectorAll('.lb1-cell b').forEach((b) => add(b, [
    [0, { transform: 'translateY(0)', opacity: 1 }], [T.next, { transform: 'translateY(0)', opacity: 1 }, EASE_IO],
    [T.next + 200, { transform: 'translateY(-8%)', opacity: 0.35 }, EASE_OUT], [T.next + 520, { transform: 'translateY(0)', opacity: 1 }],
  ]));

  // The status line under the row.
  const [m1, m2, m3] = parts.msgs;
  const inOut = (node, inAt, outAt) => add(node, [
    [0, { opacity: 0, transform: 'translateY(8px)' }], [inAt, { opacity: 0, transform: 'translateY(8px)' }, EASE_OUT],
    [inAt + 320, { opacity: 1, transform: 'translateY(0)' }], [outAt, { opacity: 1, transform: 'translateY(0)' }, EASE_IN],
    [outAt + 200, { opacity: 0, transform: 'translateY(-8px)' }],
  ]);
  inOut(m1, T.saved1, T.next);
  inOut(m2, T.saved2, T.later);
  inOut(m3, T.later + 120, T.impact - 200);

  // Finish workout presses, +8 RP floats up, the pill answers.
  add(parts.finish, [
    [0, { transform: 'scale(1)' }], [T.finish, { transform: 'scale(1)' }, EASE_OUT], [T.finish + 100, { transform: 'scale(.94)' }, EASE_OUT], [T.finish + 420, { transform: 'scale(1)' }],
  ]);
  add(parts.float, [
    [0, { opacity: 0, transform: 'translateY(10px) scale(.8)' }], [T.float, { opacity: 0, transform: 'translateY(10px) scale(.8)' }, EASE_OUT],
    [T.float + 260, { opacity: 1, transform: 'translateY(-34px) scale(1.08)' }, EASE_OUT],
    [T.float + 900, { opacity: 1, transform: 'translateY(-74px) scale(1)' }, EASE_IN],
    [T.float + 1150, { opacity: 0, transform: 'translateY(-92px) scale(1)' }],
  ]);
  add(parts.pill, [
    [0, { transform: 'scale(1)' }], [T.float + 700, { transform: 'scale(1)' }, EASE_OUT], [T.float + 820, { transform: 'scale(1.08)' }, EASE_OUT], [T.float + 1100, { transform: 'scale(1)' }],
  ]);

  // The crack: flash, cracks race out from the tick, a small shake.
  add(parts.flash, [
    [0, { opacity: 0, transform: 'translate(-50%, -50%) scale(.2)' }], [T.impact, { opacity: 0, transform: 'translate(-50%, -50%) scale(.2)' }, EASE_OUT],
    [T.impact + 60, { opacity: 1, transform: 'translate(-50%, -50%) scale(.7)' }, EASE_OUT],
    [T.impact + 420, { opacity: 0, transform: 'translate(-50%, -50%) scale(1.6)' }],
  ]);
  add(parts.cracks, [
    [0, { opacity: 0, transform: 'scale(.12)' }], [T.impact + 20, { opacity: 0, transform: 'scale(.12)' }, EASE_OUT],
    [T.impact + 60, { opacity: 1, transform: 'scale(.3)' }, EASE_OUT],
    [T.impact + 400, { opacity: 1, transform: 'scale(1)' }], [T.split, { opacity: 1, transform: 'scale(1)' }],
    [T.split + 120, { opacity: 0, transform: 'scale(1)' }],
  ]);
  add(parts.box, [
    [0, { transform: 'translate(0, 0)' }], [T.shake, { transform: 'translate(0, 0)' }],
    [T.shake + 50, { transform: 'translate(-5px, 2px)' }], [T.shake + 110, { transform: 'translate(4px, -2px)' }],
    [T.shake + 170, { transform: 'translate(-2px, 1px)' }], [T.shake + 260, { transform: 'translate(0, 0)' }],
  ]);
  // The split: the live row hides, the four still copies fly apart.
  add(parts.live, [[0, { opacity: 1 }], [hold(T.split), { opacity: 1 }], [T.split, { opacity: 0 }]]);
  parts.pieceNodes.forEach((node, i) => {
    const away = pieceFlight(geo.pieces[i], geo, i);
    add(node, [
      [0, { opacity: 0, transform: 'translate(0px, 0px) rotate(0deg) scale(1)' }],
      [hold(T.split), { opacity: 0, transform: 'translate(0px, 0px) rotate(0deg) scale(1)' }],
      [T.split, { opacity: 1, transform: 'translate(0px, 0px) rotate(0deg) scale(1)' }],
      [T.fly + i * 25, { opacity: 1, transform: 'translate(0px, 0px) rotate(0deg) scale(1)' }, EASE_IN],
      [T.flyEnd - 320, { opacity: 0.85, transform: away }, 'linear'],
      [T.flyEnd, { opacity: 0, transform: away }],
    ]);
  });

  // The record under the row.
  const r = (sel) => parts.record.querySelector(sel);
  add(parts.record, [
    [0, { opacity: 0, transform: 'scale(.96)' }], [T.record, { opacity: 0, transform: 'scale(.96)' }, EASE_OUT], [T.record + 500, { opacity: 1, transform: 'scale(1)' }],
  ]);
  add(r('.lb1-rec-value'), [
    [0, { opacity: 0, transform: 'scale(1.3)' }], [T.value, { opacity: 0, transform: 'scale(1.3)' }, EASE_OUT], [T.value + 260, { opacity: 1, transform: 'scale(1)' }],
  ]);
  [r('.lb1-rec-words'), r('.lb1-rec-date')].forEach((node) => add(node, [
    [0, { opacity: 0, transform: 'translateY(10px)' }], [T.title, { opacity: 0, transform: 'translateY(10px)' }, EASE_OUT], [T.title + 360, { opacity: 1, transform: 'translateY(0)' }],
  ]));
  add(r('.lb1-stamp'), [
    [0, { opacity: 0, transform: 'scale(1.6) rotate(-8deg)' }], [T.stamp, { opacity: 0, transform: 'scale(1.6) rotate(-8deg)' }, EASE_OUT], [T.stamp + 240, { opacity: 0.9, transform: 'scale(1) rotate(-8deg)' }],
  ]);

  // The three steps light in time.
  const lit = [[T.tick1, T.later], [T.later, T.impact], [T.impact, TOTAL_MS]];
  parts.stepNodes.forEach((node, i) => {
    const [on, off] = lit[i];
    const points = [[0, { opacity: 0.38 }], [on, { opacity: 0.38 }, EASE_OUT], [on + 300, { opacity: 1 }]];
    if (off < TOTAL_MS) points.push([off, { opacity: 1 }, EASE_OUT], [off + 300, { opacity: 0.6 }]);
    add(node, points);
  });
  return anims;
}

export function mount(section, ctx = {}) {
  const base = ctx.base || '../../..';
  const reducedMotion = Boolean(ctx.reducedMotion);
  const parts = buildBlock(base);
  section.append(parts.root);

  const canAnimate = !reducedMotion && typeof parts.root.animate === 'function';
  if (!canAnimate) {
    parts.root.classList.add('is-still');
    parts.replay.hidden = true;
    return { destroy() { parts.root.remove(); } };
  }

  let anims = [];
  let started = false;
  let inView = false;
  let resizeTimer = 0;

  const setPlaying = (on) => anims.forEach((a) => (on ? a.play() : a.pause()));
  const finished = () => anims.length > 0 && anims[0].currentTime >= TOTAL_MS;

  function rebuild(at) {
    anims.forEach((a) => a.cancel());
    anims = [];
    const geo = drawCracks(parts);
    if (!geo) return;
    anims = buildTimeline(parts, geo);
    anims.forEach((a) => { a.pause(); a.currentTime = at; });
    if (started && inView && at < TOTAL_MS) setPlaying(true);
  }

  function start() {
    started = true;
    rebuild(0);
    setPlaying(true);
  }

  rebuild(0);

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        inView = e.isIntersecting;
        if (!inView) { setPlaying(false); return; }
        if (!started && e.intersectionRatio >= START_RATIO) { start(); return; }
        if (started && !finished()) setPlaying(true);
      });
    }, { threshold: [0, START_RATIO] })
    : null;
  if (io) io.observe(parts.visual);
  else start();

  const onReplay = () => { inView = true; start(); };
  parts.replay.addEventListener('click', onReplay);

  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const at = anims.length ? Math.min(TOTAL_MS, anims[0].currentTime || 0) : 0;
      rebuild(started ? at : 0);
    }, RESIZE_WAIT_MS);
  };
  window.addEventListener('resize', onResize);

  return {
    destroy() {
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      parts.replay.removeEventListener('click', onReplay);
      if (io) io.disconnect();
      anims.forEach((a) => a.cancel());
      parts.root.remove();
    },
  };
}
