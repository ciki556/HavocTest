/* Design 2: Lightning split.
   A blue bolt feels its way down from the top (the leader), then strikes the live part (the
   return stroke, a flash and a short freeze). One long jagged fault races out from the strike
   and the screen splits in two along it: the halves are blown apart and swing back into the
   dark, lit amber on their broken edges, while white-hot sparks spray out, fall and bounce.
   An amber core blooms in the gap, a shockwave ring goes out, and the card rises out of the
   core. Blue crackles keep hopping along the edges for a moment.

   Built from Canvas 2D and DOM moved with transform and opacity only (no WebGL, so there is
   nothing to fall back from). Timeline in ms: 0-230 the stepped leader (the screen dims to
   half), 230 strike (one hard white frame), 230-300 freeze (the fault races out), 300 split and
   shake, 300-990 the halves fly and fade, 820 the shockwave, 860 the card rises out of the core,
   990 the card's pool of light (after the halves, which also give their pixels back then),
   1050-1960 the crackles, 2080 settled. */
import { createRun, snapshot, range, capDpr, isSlowDevice, clamp } from '../../stage/lib.js';
import { faultPath, halves, bbox, boltPath, makeSparks, shakeKeys } from './geometry.js';
import { createRenderer } from './fx.js';

export const meta = Object.freeze({
  n: 2,
  name: 'Lightning split',
  idea: 'A blue bolt strikes the moment, the screen splits in two along one long fault, sparks spray, and the card rises out of the amber light in the gap.'
});

const T = Object.freeze({
  strike: 230, split: 300, shakeDur: 340, boltOut: 640, flyDur: 1150,
  ring: 820, ringDur: 620, card: 860, halvesGone: 990, arcs: 1050, end: 1960, settle: 2080
});
const SPARKS = Object.freeze({ phone: 230, big: 300, slow: 140 });
const DIM = 0.5;                // how dark the wind-up makes the screen (0 to 1)
const SHADE_FROM = 0.5;         // the halves come in as dim as the wound-up screen, so the split has no jump
const BIG_AREA = 700000;        // above this many CSS px, the front canvas draws at 1x
const RISE = 'cubic-bezier(.16, 1, .3, 1)';
const BURST = 'cubic-bezier(.1, .9, .22, 1)';
const SLAM = 'cubic-bezier(.55, 0, .9, .4)';

function el(tag, css) {
  const n = document.createElement(tag);
  n.setAttribute('aria-hidden', 'true');
  n.style.cssText = css;
  return n;
}

const poly = (pts, box) => 'polygon(' + pts.map((p) => (p.x - box.x).toFixed(1) + 'px ' + (p.y - box.y).toFixed(1) + 'px').join(', ') + ')';

/* one half: its own canvas with the screen cut along the fault and the broken edge lit amber */
function buildHalf(run, shot, shape, fault, side) {
  const box = bbox(shape);
  const wrap = el('div', 'position:absolute;left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.w + 'px;height:' + box.h
    + 'px;opacity:0;will-change:transform,opacity;backface-visibility:hidden;transform-origin:' + (side < 0 ? '0% ' : '100% ')
    + (run.impact.y - box.y).toFixed(0) + 'px');
  const c = run.bag.canvas(box.w, box.h, shot.dpr);
  const g = c.getContext('2d');
  g.setTransform(shot.dpr, 0, 0, shot.dpr, -box.x * shot.dpr, -box.y * shot.dpr);
  g.beginPath();
  shape.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.save();
  g.clip();
  g.drawImage(shot.canvas, run.rect.left, run.rect.top, run.rect.width, run.rect.height);
  g.restore();
  g.globalCompositeOperation = 'source-atop';
  g.lineJoin = 'round';
  [[18, 'rgba(255, 181, 71, .32)'], [7, 'rgba(255, 214, 150, .75)'], [2.2, 'rgba(255, 250, 238, 1)']].forEach(([w, color]) => {
    g.beginPath();
    fault.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.lineWidth = w;
    g.strokeStyle = color;
    g.stroke();
  });
  const dir = side < 0 ? 'to right' : 'to left';
  const shade = el('div', 'position:absolute;inset:0;opacity:0;clip-path:' + poly(shape, box)
    + ';background:linear-gradient(' + dir + ', rgba(0,0,0,.92), rgba(0,0,0,.55) 62%, rgba(255,181,71,.22))');
  wrap.append(c, shade);
  return { wrap, shade, box, canvas: c };
}

/* where each half ends up: blown out to its side, swung back into the dark, twisted */
function flight(run, side, rnd) {
  const out = run.rect.width * range(rnd, 0.14, 0.26) + 20;
  const drop = range(rnd, -40, 80);
  const swing = range(rnd, 46, 66);
  const twist = range(rnd, 5, 15) * (rnd() < 0.78 ? side : -side);
  const kick = 'translate3d(' + (side * out * 0.16).toFixed(1) + 'px, ' + (-drop * 0.1).toFixed(1) + 'px, 0) rotateY(' + (-side * swing * 0.18).toFixed(1) + 'deg) rotateZ(' + (twist * 0.2).toFixed(1) + 'deg)';
  const end = 'translate3d(' + (side * out).toFixed(1) + 'px, ' + drop.toFixed(1) + 'px, -220px) rotateY(' + (-side * swing).toFixed(1) + 'deg) rotateZ(' + twist.toFixed(1) + 'deg) scale(.92)';
  return { kick, end };
}

function animateHalves(run, parts, rnd) {
  const a = (n, f, o) => run.bag.anim(n, f, o);
  const total = T.split + T.flyDur;
  parts.forEach(({ wrap, shade }, i) => {
    const side = i === 0 ? -1 : 1;
    const f = flight(run, side, rnd);
    /* hidden until the split: the fault has raced out on the canvas by then, so its glow hands
       over to the halves' baked edges without a jump */
    a(wrap, [{ opacity: 0 }, { opacity: 0, offset: T.split / total - 0.001 }, { opacity: 1, offset: T.split / total },
      { opacity: 1, offset: (T.split + 330) / total }, { opacity: 0, offset: (T.halvesGone - 10) / total }, { opacity: 0 }], { duration: total });
    a(wrap, [{ transform: 'none', easing: 'cubic-bezier(.3, 0, .6, 1)' }, { transform: f.kick, offset: 0.07, easing: BURST }, { transform: f.end }],
      { duration: T.flyDur, delay: T.split });
    a(shade, [{ opacity: SHADE_FROM }, { opacity: 1 }], { duration: 520, delay: T.split, easing: 'ease-out' });
  });
}

/* the light behind the halves: two beams down the gap (impact to each end of the fault) and the amber core */
const BEAM_GRADIENT = 'linear-gradient(to right, rgba(255,181,71,0), rgba(255,181,71,.5) 38%, rgba(255,236,200,.95) 50%, rgba(255,181,71,.5) 62%, rgba(255,181,71,0))';
const BEAM_MASK = '-webkit-mask-image:linear-gradient(to bottom, transparent, #000 60px);mask-image:linear-gradient(to bottom, transparent, #000 60px)';
const BEAM_EXTRA = 140;   // each beam runs on past the end of the fault, off the screen

function beam(run, from, to) {
  const dx = to.x - from.x; const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) + BEAM_EXTRA;
  const rot = 'rotate(' + (Math.atan2(-dx, dy) * 180 / Math.PI).toFixed(2) + 'deg)';
  const n = el('div', 'position:absolute;left:' + (from.x - 60).toFixed(1) + 'px;top:' + from.y.toFixed(1) + 'px;width:120px;height:' + len.toFixed(0)
    + 'px;opacity:0;transform-origin:50% 0;will-change:transform,opacity;background:' + BEAM_GRADIENT + ';' + BEAM_MASK);
  /* a hot thin seam that opens with the gap, then cools away (not a wide smear) */
  run.bag.anim(n, [{ opacity: 0, transform: rot + ' scaleX(.03)' }, { opacity: 1, transform: rot + ' scaleX(.28)', offset: 0.1 },
    { opacity: 0.7, transform: rot + ' scaleX(.8)', offset: 0.45 }, { opacity: 0, transform: rot + ' scaleX(1.25)' }],
  { duration: 780, delay: T.split - 10, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  return n;
}

function buildLight(run, fault) {
  const { impact, rect } = run;
  const size = Math.max(rect.width, 360) * 1.15;
  const core = el('div', 'position:absolute;left:' + (impact.x - size / 2) + 'px;top:' + (impact.y - size / 2) + 'px;width:' + size + 'px;height:' + size
    + 'px;border-radius:50%;opacity:0;will-change:transform,opacity;background:radial-gradient(closest-side, #fff 0%, rgba(255,236,200,.95) 9%, rgba(255,181,71,.7) 24%, rgba(255,181,71,.2) 52%, rgba(255,181,71,0) 72%)');
  run.bag.anim(core, [{ opacity: 0, transform: 'scale(.04)' }, { opacity: 1, transform: 'scale(.5)', offset: 0.3, easing: 'ease-in-out' },
    { opacity: 0.95, transform: 'scale(.42)', offset: 0.5 }, { opacity: 0.6, transform: 'scale(.9)', offset: 0.72 }, { opacity: 0, transform: 'scale(1.15)' }],
  { duration: 1500, delay: T.split + 20, easing: 'cubic-bezier(.2, .8, .3, 1)' });
  return [beam(run, impact, fault[0]), beam(run, impact, fault[fault.length - 1]), core];
}

/* the card rises out of the core: it starts small at the impact and grows to its place */
function cardRise(run) {
  const c = run.card;
  const a = (n, f, o) => run.bag.anim(n, f, o);
  const r = c.card.getBoundingClientRect();
  const dx = run.impact.x - (r.left + r.width / 2);
  const dy = run.impact.y - (r.top + r.height / 2);
  const at = T.card;
  /* the card's pool of light comes in only once the halves are gone: the two overlapping
     (a big gradient layer over two 3D layers) cost frames; the core already carries the light */
  a(run.pool, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.08)', offset: 0.5 }, { opacity: 0.8, transform: 'none' }],
    { duration: 760, delay: T.halvesGone, easing: RISE });
  a(c.card, [{ opacity: 0, transform: 'translate3d(' + (dx * 0.8).toFixed(1) + 'px,' + (dy * 0.8).toFixed(1) + 'px,0) scale(.32)' },
    { opacity: 1, transform: 'translate3d(0,-10px,0) scale(1.04)', offset: 0.62 }, { opacity: 1, transform: 'none' }], { duration: 620, delay: at, easing: RISE });
  a(c.kicker, [{ opacity: 0, transform: 'translate3d(0,12px,0)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: at + 160, easing: RISE });
  a(c.title, [{ opacity: 0, transform: 'translate3d(0,18px,0)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: at + 90, easing: RISE });
  const vr = c.value.getBoundingClientRect();
  const big = clamp((run.vw - 16) / Math.max(1, vr.width), 1, 1.22);
  a(c.value, [{ opacity: 0, transform: 'scale(' + big.toFixed(3) + ')' }, { opacity: 1, transform: 'scale(.97)', offset: 0.55 }, { opacity: 1, transform: 'none' }],
    { duration: 300, delay: at + 170, easing: SLAM });
  a(c.stamp, [{ opacity: 0, transform: 'scale(1.7) rotate(-16deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 220, delay: at + 330, easing: SLAM });
  a(c.line, [{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: at + 400, easing: RISE });
  a(c.actions, [{ opacity: 0, transform: 'translate3d(0,18px,0)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: at + 480, easing: RISE });
}

function makeBolts(run, rnd) {
  const { impact, rect, vw } = run;
  const startX = clamp(impact.x + range(rnd, -0.45, 0.45) * rect.width, 10, vw - 10);
  const list = [Object.assign({ start: 0 }, boltPath(rnd, { x: startX, y: -24 }, impact, 4 + Math.floor(rnd() * 3)))];
  if (run.kind === 'rank') {
    const otherX = clamp(impact.x + (startX < impact.x ? 1 : -1) * range(rnd, 0.3, 0.55) * rect.width, 10, vw - 10);
    list.push(Object.assign({ start: 70 }, boltPath(rnd, { x: otherX, y: -24 }, impact, 3)));
  }
  return list;
}

export async function play(target, opts = {}) {
  const run = createRun(target, opts, meta);
  if (run.reduced) return run.still();
  const shot = await snapshot(run.target, { dpr: run.dpr });
  run.bag.add(() => { shot.canvas.width = 0; shot.canvas.height = 0; });
  const rnd = run.rnd;
  const fault = faultPath(rnd, run.rect, run.impact);
  const scenePos = fault.origin;
  const cut = halves(fault.pts, run.rect);
  const parts = [buildHalf(run, shot, cut.left, fault.pts, -1), buildHalf(run, shot, cut.right, fault.pts, 1)];
  shot.canvas.width = 0; shot.canvas.height = 0;

  const scene = el('div', 'position:absolute;inset:0;perspective:900px;perspective-origin:' + scenePos.x.toFixed(0) + 'px ' + scenePos.y.toFixed(0)
    + 'px;transform-origin:' + scenePos.x.toFixed(0) + 'px ' + scenePos.y.toFixed(0) + 'px');
  scene.append(...buildLight(Object.assign({}, run, { impact: scenePos }), fault.pts), ...parts.map((p) => p.wrap));
  run.fx.appendChild(scene);
  const big = run.vw * run.vh > BIG_AREA;
  const fxDpr = big ? 1 : capDpr(run.dpr);
  const canvas = run.bag.canvas(run.vw, run.vh, fxDpr);
  run.top.appendChild(canvas);

  const count = isSlowDevice() ? SPARKS.slow : (big ? SPARKS.big : SPARKS.phone);
  const shake = shakeKeys(rnd, 9, run.kind === 'rank' ? 12 : 10);
  const draw = createRenderer(run.bag, {
    ctx: canvas.getContext('2d'), dpr: fxDpr, vw: run.vw, vh: run.vh, rect: run.rect, impact: scenePos,
    kind: run.kind, seed: run.seed, T, fault, shake,
    bolts: makeBolts(Object.assign({}, run, { impact: scenePos }), rnd),
    sparks: makeSparks(rnd, fault.pts, scenePos, count, run.kind === 'duel' ? 0.22 : 0.06)
  });

  run.begin();
  const a = (n, f, o) => run.bag.anim(n, f, o);
  /* the wind-up dims the screen to half early (so the faint leader reads) and holds it through the
     freeze; at the split it goes black in the same frame the halves (dimmed as much) take over */
  a(run.bg, [{ opacity: 0, easing: 'ease-out' }, { opacity: DIM, offset: 0.45 }, { opacity: DIM, offset: 0.995 }, { opacity: 1 }],
    { duration: T.split });
  /* the shake holds its last (still) frame until settled: when it let go of the scene mid-run,
     the 3D halves inside were re-composited every frame (measured: about 8 frames of 33 ms) */
  a(scene, shake.map((k) => ({ offset: k.p, transform: 'translate3d(' + k.x.toFixed(1) + 'px,' + k.y.toFixed(1) + 'px,0) scale(' + k.s.toFixed(3) + ')' })),
    { duration: T.shakeDur, delay: T.split });
  animateHalves(run, parts, rnd);
  /* once the halves are out, give their pixels back early (a phone wants the memory) */
  run.bag.timeout(() => parts.forEach((p) => { p.canvas.width = 0; p.canvas.height = 0; }), T.halvesGone + 20);
  cardRise(run);
  const start = performance.now();
  run.bag.loop(() => draw(performance.now() - start));
  run.bag.timeout(() => run.settle(), T.settle);
  return run.done;
}
