/* Design 5 geometry: the screen cut into a vortex of pieces around the impact, and the pieces
   drawn once into a sprite sheet (the atlas) so each frame is only drawImage calls.

   cutVortex(w, h, ix, iy, rnd, look) -> { shards, far }
     Rings around the impact (ix, iy in target px). Each ring is cut into sectors whose edges lean
     the same way (look.skew), so the cells already look like a spiral. The ring circles wobble
     (look.wobble*). Cells off the target are dropped. Every shard:
       { pts (polygon, target px), bx, by, bw, bh (box, clamped to the target), cx, cy (its
         middle), r0, th0 (polar position from the impact), d (r0 / far, 0 inside .. 1 outside) }
   buildAtlas(bag, shot, shards, dpr, hotRgb) -> { atlas, adpr, hot, hdpr, shards }
     Packs the shard boxes into one canvas (the shards it returns are new copies with their place
     in it, sx and sy), and a half-size "hot" copy
     tinted with hotRgb for the glow passes. Both canvases are made with the bag, so they go
     (0 x 0) when it is released. */
import { range } from '../../stage/lib.js';

const TAU = Math.PI * 2;
const ARC_STEP = 12;          // px between the points that draw a curved edge
const INFLATE = 0.75;         // px each piece grows so neighbours overlap (no hairline seams)
const MAX_SHARDS = 300;       // more pieces than this: the cells get bigger
const MIN_CELL = 42;
const CELLS_PER_AREA = 240;   // one cell per this many px of sqrt(area) (about 230 pieces on a phone)
const ATLAS_PAD = 2;
const ATLAS_MAX_PX = 4096;    // the biggest canvas side iOS is happy with
const ATLAS_MAX_AREA = 9e6;   // device px; above this the atlas is drawn at a lower density

export function cellSize(w, h, slow) {
  const base = Math.max(MIN_CELL, Math.sqrt((w * h) / CELLS_PER_AREA));
  return slow ? base * 1.3 : base;
}

const far = (ix, iy, w, h) => Math.max(Math.hypot(ix, iy), Math.hypot(w - ix, iy), Math.hypot(ix, h - iy), Math.hypot(w - ix, h - iy));

function ringRadii(maxR, cell, rnd) {
  const radii = [0];
  let r = Math.max(12, cell * 0.38);
  while (radii[radii.length - 1] < maxR) {
    radii.push(r);
    r += cell * (0.42 + 0.58 * Math.min(1, r / 240)) * range(rnd, 0.85, 1.15);
  }
  return radii;
}

/* the points of an arc of radius rf(a) from angle a0 to a1 */
function arcPoints(out, ix, iy, rf, a0, a1) {
  const rMid = rf((a0 + a1) / 2);
  const steps = Math.max(1, Math.ceil((Math.abs(a1 - a0) * rMid) / ARC_STEP));
  for (let i = 0; i <= steps; i += 1) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const r = rf(a);
    out.push(ix + Math.cos(a) * r, iy + Math.sin(a) * r);
  }
}

function makeShard(pts, w, h, ix, iy, maxR) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
  }
  const bx = Math.max(0, Math.floor(x0 - 1));
  const by = Math.max(0, Math.floor(y0 - 1));
  const bw = Math.min(w, Math.ceil(x1 + 1)) - bx;
  const bh = Math.min(h, Math.ceil(y1 + 1)) - by;
  if (bw < 2 || bh < 2) return null;
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  const r0 = Math.hypot(cx - ix, cy - iy);
  return { pts, bx, by, bw, bh, cx, cy, r0, th0: Math.atan2(cy - iy, cx - ix), d: Math.min(1, r0 / maxR) };
}

function cutOnce(w, h, ix, iy, rnd, look, cell) {
  const maxR = far(ix, iy, w, h) + 2;
  const radii = ringRadii(maxR, cell, rnd);
  const phase = radii.map(() => rnd() * TAU);
  const ringR = (k) => (a) => (k === 0 ? 0 : radii[k] * (1 + look.wobbleAmp * Math.sin(look.wobbleF * a + phase[k])));
  const shards = [];
  for (let k = 0; k < radii.length - 1; k += 1) {
    const ra = radii[k]; const rb = radii[k + 1]; const rm = (ra + rb) / 2;
    const n = k === 0 ? 5 + Math.floor(rnd() * 3) : Math.max(6, Math.round((TAU * rm) / cell));
    const step = TAU / n;
    const start = rnd() * TAU;
    const lean = look.skew * ((rb - ra) / Math.max(rm, 1));
    const edges = [];
    for (let j = 0; j < n; j += 1) edges.push(start + j * step + range(rnd, -0.28, 0.28) * step);
    edges.push(edges[0] + TAU);
    const inner = ringR(k); const outer = ringR(k + 1);
    for (let j = 0; j < n; j += 1) {
      const pts = [];
      if (k === 0) pts.push(ix, iy);
      else arcPoints(pts, ix, iy, inner, edges[j], edges[j + 1]);
      arcPoints(pts, ix, iy, outer, edges[j + 1] + lean, edges[j] + lean);
      const s = makeShard(pts, w, h, ix, iy, maxR);
      if (s) shards.push(s);
    }
  }
  return { shards, far: maxR };
}

export function cutVortex(w, h, ix, iy, rnd, look) {
  let cell = look.cell;
  let cut = cutOnce(w, h, ix, iy, rnd, look, cell);
  for (let tries = 0; cut.shards.length > MAX_SHARDS && tries < 3; tries += 1) {
    cell *= Math.sqrt(cut.shards.length / MAX_SHARDS) * 1.05;
    cut = cutOnce(w, h, ix, iy, rnd, look, cell);
  }
  /* outside first, so the pieces nearer the hole are drawn on top */
  const shards = cut.shards.slice().sort((a, b) => b.d - a.d);
  return { shards, far: cut.far };
}

/* shelf packing: rows of boxes, tallest first */
function pack(shards) {
  const area = shards.reduce((sum, s) => sum + (s.bw + ATLAS_PAD) * (s.bh + ATLAS_PAD), 0);
  const widest = shards.reduce((m, s) => Math.max(m, s.bw), 0);
  const width = Math.ceil(Math.max(64, widest, Math.sqrt(area) * 1.12));
  const order = shards.slice().sort((a, b) => b.bh - a.bh);
  const slots = new Map();
  let x = 0; let y = 0; let rowH = 0;
  order.forEach((s) => {
    if (x + s.bw > width) { x = 0; y += rowH + ATLAS_PAD; rowH = 0; }
    slots.set(s, { sx: x, sy: y });
    x += s.bw + ATLAS_PAD;
    rowH = Math.max(rowH, s.bh);
  });
  /* one spare px each way: a source box never reaches past the canvas (older Safari then draws nothing) */
  return { width: width + 1, height: Math.max(1, y + rowH) + 1, slots };
}

function tracePiece(ctx, s) {
  const p = s.pts;
  ctx.beginPath();
  for (let i = 0; i < p.length; i += 2) {
    const dx = p[i] - s.cx; const dy = p[i + 1] - s.cy;
    const len = Math.hypot(dx, dy) || 1;
    const x = p[i] + (dx / len) * INFLATE; const y = p[i + 1] + (dy / len) * INFLATE;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function buildAtlas(bag, shot, cut, dpr, hotRgb) {
  const size = pack(cut);
  const shards = cut.map((s) => Object.freeze(Object.assign({}, s, size.slots.get(s))));
  const adpr = Math.max(0.5, Math.min(dpr, ATLAS_MAX_PX / size.width, ATLAS_MAX_PX / size.height,
    Math.sqrt(ATLAS_MAX_AREA / (size.width * size.height))));
  const atlas = bag.canvas(size.width, size.height, adpr);
  const ctx = atlas.getContext('2d');
  const sd = shot.dpr;
  shards.forEach((s) => {
    ctx.save();
    ctx.setTransform(adpr, 0, 0, adpr, (s.sx - s.bx) * adpr, (s.sy - s.by) * adpr);
    tracePiece(ctx, s);
    ctx.clip();
    ctx.drawImage(shot.canvas, s.bx * sd, s.by * sd, s.bw * sd, s.bh * sd, s.bx, s.by, s.bw, s.bh);
    ctx.restore();
  });
  /* the hot copy: the same pieces at half density, washed with the light colour */
  const hdpr = Math.max(0.5, adpr / 2);
  const hot = bag.canvas(size.width, size.height, hdpr);
  const hctx = hot.getContext('2d');
  hctx.drawImage(atlas, 0, 0, hot.width, hot.height);
  hctx.globalCompositeOperation = 'source-atop';
  hctx.fillStyle = 'rgba(' + hotRgb + ', .82)';
  hctx.fillRect(0, 0, hot.width, hot.height);
  return { atlas, adpr, hot, hdpr, shards };
}
