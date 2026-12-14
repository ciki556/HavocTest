// Log and break, design 3: Glass pane.
// The whole block starts under a dark pane (no blur) that shows the logging screen: bench
// press, set 1 of 2, 75 kg x 7 from last time. When the block is 60% in view the tick lands on
// set 1, the pane cracks outward from that set row in the app's crack style (one-sided fan of
// tapering wedges, one kink each, two short back cracks, a jagged hole), and the shards slide
// away. Under it: the workout day, the facts, and the record card for Alex's back squat
// (100 kg x 4, 26/10, read off the profile).
//
// Sources: assets/screens/workout-logging.webp, workout.webp, profile-tall.webp (notes.json).
// Crack look matched by eye to js/motion/crack-geometry.js and css/havoc-motion.css (.m-crack-*);
// card words from js/workout.js personalBestCrack(): kicker "<exercise>, <n> reps",
// title "New personal best", value "<w> kg". No app code is loaded.

export const meta = Object.freeze({
  key: 'log-and-break',
  n: 3,
  name: 'Glass pane',
  idea: 'The whole block sits under a dark pane showing the logging screen (bench press, set 1 of 2, '
    + '75 kg x 7 from last time). At 60% in view the tick lands on set 1 and the pane cracks outward '
    + 'from that set row in the app\'s crack style; the shards slide away and uncover the workout day '
    + '(Push, day 1 of 4, 6 exercises, about 36 min, +8 RP), four plain facts and the record card for '
    + 'the back squat, 100 kg x 4. Plays once; a button plays it again. Reduced motion: no pane.',
});

const KEY = 'log-and-break-3';
const P = 'lb3';
const SVG_NS = 'http://www.w3.org/2000/svg';

/* The timeline, in ms from the moment the block is 60% in view. */
const T = Object.freeze({
  tick: 0, impact: 560, cracks: 380, split: 1120, slide: 1050,
  reveal: 1240, done: 2400,
});
const TRIGGER_SHARE = 0.6;          // of the block, or of the window when the block is taller
const SEED = 0x5e7a11;              // the same seed draws the same cracks
const MAX_SHARDS = 8;
const PHONE_SHARDS = 6;             // fewer pane copies on a narrow screen
const NARROW_PX = 700;
const CHUNK_MIN_PX = 56;            // a crack is drawn in pieces this long (or longer) ...
const CHUNKS_MAX = 8;               // ... at most this many per crack
const DUST = 18;
const EASE_OUT = 'cubic-bezier(.16, 1, .3, 1)';
const EASE_SLIDE = 'cubic-bezier(.5, 0, .75, .25)';
const SLAM = 'cubic-bezier(.2, .9, .25, 1.15)';

/* What the block says. Every number is read off a real app screen. */
const FACTS = [
  ['Pre-filled', 'from last time. Bench press: 75 kg × 7.'],
  ['Tick', 'a set and it is saved.'],
  ['Swap', 'an exercise for another one.'],
  ['Finish', 'the day and it adds +8 RP.'],
];

/* ---------- small helpers ---------- */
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
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rad = (deg) => deg * Math.PI / 180;
const at = (p, deg, d) => ({ x: p.x + Math.cos(rad(deg)) * d, y: p.y + Math.sin(rad(deg)) * d });
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const angleOf = (o, p) => Math.atan2(p.y - o.y, p.x - o.x) * 180 / Math.PI;
const timeAt = (f) => 1 - Math.cbrt(1 - Math.max(0, Math.min(1, f))); // ease-out-cubic inverse
const pts = (list) => list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

/* ---------- crack geometry (pure maths) ---------- */
function line(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i += 1) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  return { pts: points, cum, total: cum[cum.length - 1] };
}
function pointAt(l, d) {
  for (let i = 1; i < l.pts.length; i += 1) {
    if (l.cum[i] >= d) {
      const f = (d - l.cum[i - 1]) / Math.max(1e-6, l.cum[i] - l.cum[i - 1]);
      const a = l.pts[i - 1];
      const b = l.pts[i];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, i };
    }
  }
  const last = l.pts[l.pts.length - 1];
  return { x: last.x, y: last.y, i: l.pts.length };
}
function headOf(l, d) { const c = pointAt(l, d); return l.pts.slice(0, c.i).concat([{ x: c.x, y: c.y }]); }
function tailOf(l, d) { const c = pointAt(l, d); return [{ x: c.x, y: c.y }].concat(l.pts.slice(c.i)); }

/* One crack: a short kick out of the impact, a long run, one sharp kink of 15 to 25 degrees. */
function ray(o, deg, R, rnd) {
  const k1 = (rnd() - 0.5) * 8;
  const kink = (rnd() < 0.5 ? -1 : 1) * (15 + rnd() * 10);
  const d1 = 60 + rnd() * 40;
  const d2 = R * (0.24 + rnd() * 0.2);
  const p1 = at(o, deg + k1, d1);
  const p2 = at(p1, deg + k1 * 0.3, d2 - d1);
  const p3 = at(p2, deg + kink, R - d2);
  return line([o, p1, p2, p3]);
}

/* The fan points away from the nearest edge, so the break has room to run. */
function fanDirection(w, h, o, rnd) {
  const edges = [{ d: o.x, deg: 0 }, { d: w - o.x, deg: 180 }, { d: o.y, deg: 90 }, { d: h - o.y, deg: 270 }];
  const near = edges.reduce((m, e) => (e.d < m.d ? e : m));
  return near.deg + (rnd() - 0.5) * 30;
}

function arc(o, R, from, to) {
  const out = [];
  const steps = Math.max(1, Math.ceil((to - from) / 15));
  for (let s = 1; s < steps; s += 1) out.push(at(o, from + (to - from) * s / steps, R));
  return out;
}

function holeEdge(o, a, b, r, rnd) {
  const out = [];
  const steps = Math.max(2, Math.ceil((b - a) / 16));
  for (let k = steps - 1; k >= 1; k -= 1) out.push(at(o, a + (b - a) * k / steps, r * (0.84 + rnd() * 0.26)));
  return out;
}

/* The plan: shard polygons (with the hole cut out), the cracks to draw, all in block px. */
function plan(w, h, o, maxShards) {
  const rnd = rng(SEED);
  const R = Math.hypot(Math.max(o.x, w - o.x), Math.max(o.y, h - o.y)) + 80;
  const r = 34 + rnd() * 14;
  const dir = fanDirection(w, h, o, rnd);
  const mains = maxShards >= 7 ? 5 : 4;
  const fan = 130 + rnd() * 20;
  const step = fan / (mains - 1);
  const angles = [];
  for (let i = 0; i < mains; i += 1) {
    const jitter = (i === 0 || i === mains - 1) ? 0 : (rnd() - 0.5) * step * 0.35;
    angles.push({ deg: dir - fan / 2 + i * step + jitter, main: true });
  }
  angles.push({ deg: dir + 180 - (28 + rnd() * 18), main: false });
  angles.push({ deg: dir + 180 + (28 + rnd() * 18), main: false });
  const base = angles[0].deg;
  angles.forEach((a) => { a.deg = base + ((((a.deg - base) % 360) + 360) % 360); });
  angles.sort((a, b) => a.deg - b.deg);

  const rays = angles.map((a) => {
    const l = ray(o, a.deg, R, rnd);
    const rim = r * (0.85 + rnd() * 0.3);
    return { l, main: a.main, rim, rimPt: pointAt(l, rim) };
  });

  const cracks = rays.map((x) => {
    const drawn = line(tailOf(x.l, x.rim));
    const len = x.main ? drawn.total * (rnd() < 0.3 ? 0.4 + rnd() * 0.2 : 1) : 46 + rnd() * 50;
    return { l: drawn, len: Math.min(len, drawn.total), w0: x.main ? 6.5 - rnd() * 1.5 : 3, start: 20 + Math.round(rnd() * 60), dur: x.main ? T.cracks : 220 };
  });

  const bounds = rays.map((x, i) => i).filter((i) => rays[i].main);
  const wedges = bounds.map((ia, k) => {
    const ib = bounds[(k + 1) % bounds.length];
    const a = rays[ia];
    const b = rays[ib];
    let a0 = angleOf(o, a.l.pts[a.l.pts.length - 1]);
    let a1 = angleOf(o, b.l.pts[b.l.pts.length - 1]);
    while (a1 <= a0) a1 += 360;
    const h0 = angleOf(o, a.rimPt);
    let h1 = angleOf(o, b.rimPt);
    while (h1 <= h0) h1 += 360;
    return { a, b, ia, ib, a0, a1, h0, h1, span: a1 - a0 };
  });

  /* the widest fan wedges get a bent cross crack far out, so there are more, smaller shards */
  let extra = Math.max(0, maxShards - wedges.length);
  const split = new Set();
  wedges.map((wd, i) => i).sort((x, y) => wedges[y].span - wedges[x].span).forEach((i) => {
    if (extra > 0 && wedges[i].span > 28 && wedges[i].span < 120) { split.add(i); extra -= 1; }
  });

  const shards = [];
  let hole = [];
  wedges.forEach((wd, i) => {
    const outer = arc(o, R, wd.a0, wd.a1);
    const rimEdge = holeEdge(o, wd.h0, wd.h1, r, rnd);
    hole = hole.concat([{ x: wd.a.rimPt.x, y: wd.a.rimPt.y }], rimEdge.slice().reverse());
    if (!split.has(i)) {
      shards.push(tailOf(wd.a.l, wd.a.rim).concat(outer, tailOf(wd.b.l, wd.b.rim).reverse(), rimEdge));
      return;
    }
    const reach = Math.min(R * 0.62, Math.max(140, Math.hypot(w, h) * (0.24 + rnd() * 0.14)));
    const da = reach;
    const db = reach * (0.8 + rnd() * 0.4);
    const A = pointAt(wd.a.l, da);
    const B = pointAt(wd.b.l, db);
    const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const bend = at(mid, angleOf(o, mid), (rnd() < 0.5 ? -1 : 1) * (12 + rnd() * 20));
    shards.push(tailOf(line(headOf(wd.a.l, da)), wd.a.rim).concat([bend], tailOf(line(headOf(wd.b.l, db)), wd.b.rim).reverse(), rimEdge));
    shards.push(tailOf(wd.a.l, da).concat(outer, tailOf(wd.b.l, db).reverse(), [bend]));
    const parent = cracks[wd.ia];
    const reachAt = parent.start + timeAt((da - wd.a.rim) / Math.max(1, parent.len)) * parent.dur;
    const cross = line([{ x: A.x, y: A.y }, bend, { x: B.x, y: B.y }]);
    cracks.push({ l: cross, len: cross.total, w0: 2.6, start: Math.round(reachAt + 30), dur: 200 });
  });

  return { o, R, r, dir, hole, shards, cracks };
}

/* A crack cut into tapered pieces, so it can grow by turning pieces on (opacity only). */
function crackPieces(c) {
  const count = Math.max(1, Math.min(CHUNKS_MAX, Math.ceil(c.len / CHUNK_MIN_PX)));
  const size = c.len / count;
  const widthAt = (d) => c.w0 * (1 - d / c.len) + 0.3;
  const pieces = [];
  for (let k = 0; k < count; k += 1) {
    const d0 = k * size;
    const d1 = Math.min(c.len, (k + 1) * size + 1.5); // a little overlap, so no seam shows
    const run = [pointAt(c.l, d0)];
    c.l.cum.forEach((cd, i) => { if (cd > d0 && cd < d1) run.push(c.l.pts[i]); });
    run.push(pointAt(c.l, d1));
    let along = d0;
    const left = [];
    const right = [];
    run.forEach((p, i) => {
      if (i > 0) along += dist(run[i - 1], p);
      const q = run[Math.min(run.length - 1, i + 1)];
      const pr = run[Math.max(0, i - 1)];
      const a = Math.atan2(q.y - pr.y, q.x - pr.x);
      const half = widthAt(Math.min(along, c.len)) / 2;
      left.push({ x: p.x - Math.sin(a) * half, y: p.y + Math.cos(a) * half });
      right.push({ x: p.x + Math.sin(a) * half, y: p.y - Math.cos(a) * half });
    });
    pieces.push({ points: left.concat(right.reverse()), at: c.start + timeAt(d0 / c.len) * c.dur });
  }
  return pieces;
}

/* ---------- the DOM ---------- */
function crop(cls, src, alt, box, caption) {
  // box: {x, y, w, h} of the source picture, in its own px; the picture is box.full px wide
  const fig = el('figure', `${P}-fig ${cls}`);
  const frame = el('div', `${P}-crop`);
  frame.style.aspectRatio = `${box.w} / ${box.h}`;
  const img = el('img');
  img.src = src;
  img.alt = alt;
  img.decoding = 'async';
  img.width = box.full;                                // real size, so the box is right before it loads
  img.height = Math.round(box.full * box.ratio);
  img.style.width = `${(box.full / box.w) * 100}%`;
  img.style.marginLeft = `${(-box.x / box.w) * 100}%`;
  img.style.marginTop = `${(-box.y / box.w) * 100}%`; // margins in % follow the width
  frame.append(img);
  fig.append(frame);
  if (caption) fig.append(el('figcaption', null, caption));
  return fig;
}

const BOX = Object.freeze({
  logging: { full: 1170, ratio: 2532 / 1170, x: 0, y: 1160, w: 1170, h: 1372 },  // set table and the Tick bar
  day: { full: 1170, ratio: 2532 / 1170, x: 0, y: 790, w: 1170, h: 760 },        // Push, 36 min, 6 exercises, +8 RP, week
  record: { full: 780, ratio: 5564 / 780, x: 30, y: 1646, w: 352, h: 226 },     // Personal records: Back Squat 100 kg x 4
});
/* where set 1's tick button sits in the logging crop (share of width and height), and where the
   break starts: on the same row, between the weight and the reps, so the tick stays in sight */
const TICK_AT = Object.freeze({ x: 0.870, y: 0.274, size: 0.118 });
const IMPACT_AT = Object.freeze({ x: 0.585, y: 0.274 });

function buildUnder(base) {
  const under = el('div', `${P}-under`);

  const copy = el('div', `${P}-copy`);
  const kicker = el('p', `${P}-kicker`);
  kicker.append(el('span', `${P}-num`, '01'), document.createTextNode('Workouts'));
  const h2 = el('h2', `${P}-title`);
  h2.append(document.createTextNode('Log it. '), el('span', null, 'Break it.'));
  const desc = el('p', `${P}-desc`, 'Push, day 1 of 4. Every set is filled in before you start, so you just lift and tick.');
  const facts = el('ul', `${P}-facts`);
  FACTS.forEach(([b, rest]) => {
    const li = el('li');
    li.append(el('b', null, b), document.createTextNode(` ${rest}`));
    facts.append(li);
  });
  const again = el('button', `${P}-again`, 'Break it again');
  again.type = 'button';
  copy.append(kicker, h2, desc, facts, again);

  const proof = el('div', `${P}-proof`);
  const card = el('div', `${P}-card`);
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', 'New personal best card: Back Squat, 4 reps, 100 kg');
  const stamp = el('img', `${P}-stamp`);
  stamp.src = `${base}/assets/havoc-logo.png`;
  stamp.alt = '';
  stamp.width = 48;
  stamp.height = 48;
  const cKicker = el('p', `${P}-c-kicker`, 'Back Squat, 4 reps');
  const cTitle = el('p', `${P}-c-title`, 'New personal best');
  const cValue = el('p', `${P}-c-value`, '100 kg');
  const cLine = el('p', `${P}-c-line`, 'Test member Alex Mora’s back squat record, set on 26/10.');
  card.append(stamp, cKicker, cTitle, cValue, cLine);

  const day = crop(`${P}-day`, `${base}/assets/screens/workout.webp`,
    'Workout screen: Push, Thursday 29/10, about 36 min, 6 exercises, +8 RP, day 1 of 4 this week.', BOX.day,
    'The workout screen');
  const record = crop(`${P}-record`, `${base}/assets/screens/profile-tall.webp`,
    'Profile, personal records: Back Squat 100 kg × 4, 26/10.', BOX.record,
    'The record, on the profile');
  const kinds = el('p', `${P}-kinds`, 'The screen only breaks for three things: a new personal best, a rank up, a duel won.');
  proof.append(card, day, record, kinds);

  under.append(copy, proof);
  return {
    under, again,
    reveal: [card, stamp, cKicker, cTitle, cValue, cLine, record, kinds],
    rise: [kicker, h2, desc, facts, day],
    parts: { stamp, cKicker, cTitle, cValue, cLine, record, kinds, card },
  };
}

function buildGlass(base) {
  const glass = el('div', `${P}-glass`);
  const face = el('div', `${P}-face`);
  const words = el('div', `${P}-face-words`);
  words.append(
    el('p', `${P}-face-kicker`, 'Barbell Bench Press · set 1 of 2'),
    el('p', `${P}-face-value`, '75 kg × 7'),
    el('p', `${P}-face-line`, 'Last time’s numbers, already in. Tick it.'),
  );
  const shot = crop(`${P}-log`, `${base}/assets/screens/workout-logging.webp`, '', BOX.logging).firstChild;
  shot.classList.add(`${P}-log`);
  const tick = el('span', `${P}-tick`);
  tick.style.left = `${TICK_AT.x * 100}%`;
  tick.style.top = `${TICK_AT.y * 100}%`;
  tick.style.width = `${TICK_AT.size * 100}%`;
  const check = svg('svg', { viewBox: '0 0 24 24' });
  check.append(svg('path', { d: 'M6 12.5l4 4 8-9', fill: 'none', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  tick.append(check);
  const saved = el('span', `${P}-saved`, 'Saved');
  saved.style.left = `${TICK_AT.x * 100}%`;
  saved.style.top = `${(TICK_AT.y - TICK_AT.size * 0.62) * 100}%`;
  const impact = el('span', `${P}-impact`);
  impact.style.left = `${IMPACT_AT.x * 100}%`;
  impact.style.top = `${IMPACT_AT.y * 100}%`;
  shot.append(tick, saved, impact);
  face.append(words, shot);
  glass.append(face);
  return { glass, tick, saved, impact };
}

/* ---------- mount ---------- */
export function mount(section, ctx = {}) {
  const base = ctx.base || '../../..';
  const still = /[?&]still=1\b/.test(location.search);
  const reducedMotion = Boolean(ctx.reducedMotion) || still;
  const root = el('div', `v-${KEY}`);
  const u = buildUnder(base);
  root.append(u.under);
  section.append(root);

  if (reducedMotion || typeof root.animate !== 'function') {
    root.classList.add('is-done');
    u.again.hidden = true;
    return { destroy() { root.remove(); } };
  }

  const pane = el('div', `${P}-pane`);
  pane.setAttribute('aria-hidden', 'true');
  const g = buildGlass(base);
  pane.append(g.glass);
  root.append(pane);
  root.classList.add('is-armed');

  let anims = [];
  let fx = [];
  let running = false;
  let visible = false;

  const anim = (node, frames, opts) => {
    const a = node.animate(frames, { fill: 'both', ...opts });
    anims.push(a);
    if (!visible) a.pause();
    return a;
  };

  function clearRun() {
    anims.forEach((a) => a.cancel());
    anims = [];
    fx.forEach((n) => n.remove());
    fx = [];
  }

  function shardNode(poly, W, H, origin) {
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    const bx = Math.max(0, Math.floor(Math.min(...xs)));
    const by = Math.max(0, Math.floor(Math.min(...ys)));
    const bw = Math.min(W, Math.ceil(Math.max(...xs))) - bx;
    const bh = Math.min(H, Math.ceil(Math.max(...ys))) - by;
    if (bw < 2 || bh < 2) return null;
    const local = poly.map((p) => ({ x: p.x - bx, y: p.y - by }));
    const wrap = el('div', `${P}-shard`);
    wrap.style.cssText = `left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px;`
      + `clip-path:polygon(${local.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(',')})`;
    const copy = g.glass.cloneNode(true);
    copy.classList.add('is-copy');
    copy.style.cssText = `left:${-bx}px;top:${-by}px;width:${W}px;height:${H}px`;
    const edge = svg('svg', { class: `${P}-edge`, width: bw, height: bh, viewBox: `0 0 ${bw} ${bh}` });
    edge.append(svg('polygon', { points: pts(local) }));
    wrap.append(copy, edge);
    const cx = xs.reduce((s, v) => s + v, 0) / xs.length;
    const cy = ys.reduce((s, v) => s + v, 0) / ys.length;
    return { wrap, edge, cx, cy, area: bw * bh, origin };
  }

  function run() {
    clearRun();
    running = true;
    root.classList.add('is-armed');
    root.classList.remove('is-done');
    pane.hidden = false;
    const box = root.getBoundingClientRect();
    const tb = g.impact.getBoundingClientRect();
    const W = Math.round(box.width);
    const H = Math.round(box.height);
    const o = { x: tb.left + tb.width / 2 - box.left, y: tb.top + tb.height / 2 - box.top };
    const narrow = W < NARROW_PX;
    const p = plan(W, H, o, narrow ? PHONE_SHARDS : MAX_SHARDS);
    g.glass.style.cssText = '';

    // 1. the tick lands on set 1 and the row says Saved
    anim(g.tick, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.55)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }],
      { duration: 260, delay: T.tick + 120, easing: SLAM });
    anim(g.saved, [{ opacity: 0, transform: 'translate3d(-50%,-70%,0)' }, { opacity: 1, transform: 'translate3d(-50%,-100%,0)' }],
      { duration: 240, delay: T.tick + 260, easing: EASE_OUT });

    // 2. impact: the pane becomes its shards (same picture, with a hole) and the cracks run out
    const layer = el('div', `${P}-fx`);
    const shards = p.shards.map((poly) => shardNode(poly, W, H, o)).filter(Boolean);
    shards.forEach((s) => layer.append(s.wrap));
    const lines = svg('svg', { class: `${P}-lines`, width: W, height: H, viewBox: `0 0 ${W} ${H}` });
    const holeEdge = svg('polygon', { class: `${P}-hole`, points: pts(p.hole) });
    lines.append(holeEdge);
    const pieces = p.cracks.flatMap((c) => crackPieces(c));
    const pieceNodes = pieces.map((pc) => {
      const n = svg('polygon', { points: pts(pc.points) });
      lines.append(n);
      return { n, at: pc.at };
    });
    layer.append(lines);
    const dust = el('div', `${P}-dust`);
    dust.style.left = `${o.x}px`;
    dust.style.top = `${o.y}px`;
    layer.append(dust);
    pane.append(layer);
    fx.push(layer);

    const swap = { duration: 1, delay: T.impact, easing: 'steps(1, end)' };
    anim(g.glass, [{ opacity: 1 }, { opacity: 0 }], swap);
    shards.forEach((s) => anim(s.wrap, [{ opacity: 0 }, { opacity: 1 }], swap));
    anim(holeEdge, [{ opacity: 0 }, { opacity: 1 }], swap);
    pieceNodes.forEach(({ n, at: t }) => anim(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 70, delay: T.impact + t, easing: 'linear' }));
    anim(pane, [
      { transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(-4px,3px,0)' },
      { transform: 'translate3d(3px,-2px,0)' }, { transform: 'translate3d(-1px,1px,0)' }, { transform: 'translate3d(0,0,0)' },
    ], { duration: 220, delay: T.impact, easing: 'linear', fill: 'none' });

    const rnd = rng(SEED + 7);
    for (let i = 0; i < DUST; i += 1) {
      const chip = el('i', rnd() < 0.5 ? `${P}-chip is-sliver` : `${P}-chip`);
      dust.append(chip);
      const a = p.dir + (rnd() - 0.5) * 170;
      const d = 60 + rnd() * 220;
      const spin = (rnd() - 0.5) * 400;
      const x = Math.cos(rad(a)) * d;
      const y = Math.sin(rad(a)) * d;
      anim(chip, [
        { opacity: 0, transform: `translate3d(0,0,0) rotate(${a}deg)` },
        { opacity: 1, offset: 0.08 },
        { opacity: 0, transform: `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(a + spin).toFixed(0)}deg)` },
      ], { duration: 520 + rnd() * 520, delay: T.impact + rnd() * 80, easing: EASE_OUT });
    }

    // 3. the cracks give way to the shard edges, and the shards slide away from the set row
    anim(lines, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, delay: T.split, easing: 'linear' });
    shards.forEach((s) => {
      const dx = s.cx - o.x;
      const dy = s.cy - o.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const big = s.area > (W * H) / 3;            // the big piece behind the fan moves least
      const push = (big ? 0.18 : 0.38 + rnd() * 0.2) * p.R;
      const tx = (dx / len) * push;
      const ty = (dy / len) * push;
      const spin = (rnd() - 0.5) * (big ? 4 : 14);
      const delay = T.split + (big ? 90 : rnd() * 70);
      anim(s.wrap, [
        { transform: 'translate3d(0,0,0) rotate(0deg)' },
        { transform: `translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) rotate(${spin.toFixed(1)}deg)` },
      ], { duration: T.slide, delay, easing: EASE_SLIDE, fill: 'forwards' });
      anim(s.wrap, [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }],
        { duration: T.slide, delay, easing: 'linear', composite: 'replace', fill: 'forwards' });
      anim(s.edge, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: 600, delay: T.split - 40, easing: 'linear' });
    });

    // 4. under the pane: the record card slams in, the rest rises
    revealUnder();

    const last = anim(root, [{ opacity: 1 }, { opacity: 1 }], { duration: 1, delay: T.done, fill: 'none' });
    last.finished.then(finish).catch(() => {});
  }

  function revealUnder() {
    const pt = u.parts;
    const rise = (node, delay, from = 16) => anim(node, [{ opacity: 0, transform: `translate3d(0,${from}px,0)` }, { opacity: 1, transform: 'none' }],
      { duration: 520, delay, easing: EASE_OUT });
    anim(pt.card, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: T.reveal, easing: 'linear' });
    rise(pt.cKicker, T.reveal + 100, 10);
    anim(pt.cTitle, [{ opacity: 0, transform: 'scale(1.2)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, delay: T.reveal, easing: SLAM });
    anim(pt.cValue, [{ opacity: 0, transform: 'scale(1.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, delay: T.reveal + 80, easing: SLAM });
    anim(pt.stamp, [{ opacity: 0, transform: 'rotate(-4deg) scale(1.6)' }, { opacity: 1, transform: 'rotate(-4deg) scale(1)' }], { duration: 220, delay: T.reveal + 260, easing: SLAM });
    rise(pt.cLine, T.reveal + 320);
    rise(pt.record, T.reveal + 420, 24);
    rise(pt.kinds, T.reveal + 520);
  }

  function finish() {
    running = false;
    clearRun();
    pane.hidden = true;
    root.classList.remove('is-armed');
    root.classList.add('is-done');
    u.again.disabled = false;
  }

  u.again.addEventListener('click', () => {
    if (running) return;
    u.again.disabled = true;
    run();
  });

  // start once at 60% in view; pause while off screen
  let started = false;
  const thresholds = Array.from({ length: 21 }, (_, i) => i / 20);
  const io = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    visible = e.isIntersecting;
    anims.forEach((a) => (visible ? a.play() : a.pause()));
    if (started || !visible) return;
    const view = e.rootBounds ? e.rootBounds.height : window.innerHeight;
    if (e.intersectionRatio >= TRIGGER_SHARE || e.intersectionRect.height >= view * TRIGGER_SHARE) {
      started = true;
      u.again.disabled = true;
      run();
    }
  }, { threshold: thresholds });
  io.observe(root);

  return {
    destroy() {
      io.disconnect();
      clearRun();
      root.remove();
    },
  };
}

// Standalone preview (preview.html): mounts itself into the marked slot. No inline script (CSP).
const previewSlot = document.querySelector(`[data-variant-preview="${KEY}"]`);
if (previewSlot) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mount(previewSlot, { reducedMotion, base: '../../..' });
}
