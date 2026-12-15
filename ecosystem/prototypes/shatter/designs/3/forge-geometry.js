/* Design 3, Forge burst: the shapes. No DOM, so Node can test it.
   buildPieces  the molten pieces: Voronoi cells, packed tighter near the impact
   buildCracks  the lava cracks: the pieces' edges, reached from the impact outward
   Same rnd (same seed) + same impact + same box = the same shapes. */
import { clamp, range, lerp } from '../../stage/core.js';

const STEP_MIN = 7;
const STEP_MAX = 13;
const TURN = 0.5;            // the most a hit fracture turns per step (radians)
const MAX_SEGS = 900;
const MERGE_PX = 1.5;        // cell corners this close are one point
const JAG_EVERY = 13;        // a crack bends every this many px ...
const JAG_PX = 2.4;          // ... by up to this much to the side
const HOT_SPOTS = 10;

/* the box a crack or a piece may use, with an optional margin */
function inside(p, box, margin) {
  return p.x > box.left - margin && p.x < box.left + box.width + margin
    && p.y > box.top - margin && p.y < box.top + box.height + margin;
}

/* the farthest a point of the box is from p */
function reachOf(p, box) {
  const xs = [box.left, box.left + box.width];
  const ys = [box.top, box.top + box.height];
  let far = 0;
  xs.forEach((x) => ys.forEach((y) => { far = Math.max(far, Math.hypot(x - p.x, y - p.y)); }));
  return far;
}

function onBorder(v, box) {
  return Math.abs(v.x - box.left) < 1 || Math.abs(v.x - box.left - box.width) < 1
    || Math.abs(v.y - box.top) < 1 || Math.abs(v.y - box.top - box.height) < 1;
}

function containsPoint(poly, p) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) ins = !ins;
  }
  return ins;
}

/* the crack network: every cell edge once, and the impact joined to the corners of its cell */
function network(impact, box, pieces) {
  const verts = [{ x: impact.x, y: impact.y }];
  const vid = (v) => {
    for (let i = 0; i < verts.length; i += 1) if (Math.abs(verts[i].x - v.x) < MERGE_PX && Math.abs(verts[i].y - v.y) < MERGE_PX) return i;
    verts.push({ x: v.x, y: v.y });
    return verts.length - 1;
  };
  const edges = new Map();
  const link = (a, b) => { if (a !== b) edges.set(Math.min(a, b) + ':' + Math.max(a, b), [a, b]); };
  pieces.forEach((p) => {
    const ids = p.poly.map(vid);
    ids.forEach((a, i) => {
      const b = ids[(i + 1) % ids.length];
      if (!(onBorder(verts[a], box) && onBorder(verts[b], box))) link(a, b);
    });
    if (containsPoint(p.poly, impact)) ids.forEach((a) => link(0, a));
  });
  return { verts, edges: Array.from(edges.values()) };
}

/* how far each corner is from the impact, along the cracks (Dijkstra, small graph) */
function distances(verts, edges) {
  const adj = verts.map(() => []);
  edges.forEach(([a, b]) => {
    const len = Math.hypot(verts[a].x - verts[b].x, verts[a].y - verts[b].y);
    adj[a].push([b, len]); adj[b].push([a, len]);
  });
  const dist = verts.map(() => Infinity);
  const done = verts.map(() => false);
  dist[0] = 0;
  for (let k = 0; k < verts.length; k += 1) {
    let u = -1;
    for (let i = 0; i < verts.length; i += 1) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    done[u] = true;
    adj[u].forEach(([v, len]) => { if (dist[u] + len < dist[v]) dist[v] = dist[u] + len; });
  }
  return dist;
}

/* a crack from a to b in short jagged steps, growing from a (at distance d) */
function jagged(rnd, out, a, b, d) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const parts = Math.max(1, Math.ceil(len / JAG_EVERY));
  const nx = -(b.y - a.y) / (len || 1); const ny = (b.x - a.x) / (len || 1);
  let px = a.x; let py = a.y;
  for (let i = 1; i <= parts; i += 1) {
    const t = i / parts;
    const off = i === parts ? 0 : range(rnd, -JAG_PX, JAG_PX) * Math.sin(t * Math.PI);
    const x = a.x + (b.x - a.x) * t + nx * off; const y = a.y + (b.y - a.y) * t + ny * off;
    out.push({ x1: px, y1: py, x2: x, y2: y, d0: d + len * (i - 1) / parts, d1: d + len * t, w: 1 });
    px = x; py = y;
  }
}

/* small hit fractures that wander out of the impact */
function fractures(rnd, out, impact) {
  const arms = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < arms; i += 1) {
    let a = rnd() * 6.2832; let x = impact.x; let y = impact.y; let d = 0;
    const len = range(rnd, 22, 64);
    while (d < len) {
      const step = range(rnd, STEP_MIN, STEP_MAX);
      a += range(rnd, -TURN, TURN);
      const nx = x + Math.cos(a) * step; const ny = y + Math.sin(a) * step;
      out.push({ x1: x, y1: y, x2: nx, y2: ny, d0: d, d1: d + step, w: 0.5 });
      x = nx; y = ny; d += step;
    }
  }
}

/* The cracks: { segs: [{ x1, y1, x2, y2, d0, d1, w }], nodes: [{ x, y, d, r }], maxD }
   They run along the edges of the pieces (so the burst breaks exactly where it glowed).
   d0 / d1 are how far along the cracks (from the impact) a segment starts and ends, so a
   reach of R shows every segment with d0 < R. w is about 1 near the impact, thinner outward. */
export function buildCracks(rnd, impact, box, pieces) {
  const { verts, edges } = network(impact, box, pieces);
  const dist = distances(verts, edges);
  const segs = [];
  edges.forEach(([a, b]) => {
    if (!Number.isFinite(dist[a]) || !Number.isFinite(dist[b])) return;
    const [from, to] = dist[a] <= dist[b] ? [a, b] : [b, a];
    if (segs.length < MAX_SEGS) jagged(rnd, segs, verts[from], verts[to], dist[from]);
  });
  fractures(rnd, segs, impact);
  const maxD = segs.reduce((m, g) => Math.max(m, g.d1), 1);
  segs.forEach((g) => { if (g.w === 1) g.w = clamp(1.15 - (g.d0 / maxD) * 0.95, 0.25, 1.15); });
  const nodes = verts.map((v, i) => ({ x: v.x, y: v.y, d: dist[i], r: clamp(1.2 - dist[i] / maxD, 0.3, 1.2) }))
    .filter((n) => Number.isFinite(n.d) && inside(n, box, -4))
    .sort((p, q) => p.d - q.d).slice(0, HOT_SPOTS);
  return Object.freeze({ segs, nodes, maxD, reach: reachOf(impact, box) });
}

/* keeps the side of the line between p and q that is nearer p (one Voronoi step) */
function clipHalf(poly, p, q) {
  const nx = q.x - p.x; const ny = q.y - p.y;
  const mx = (p.x + q.x) / 2; const my = (p.y + q.y) / 2;
  const side = (v) => (v.x - mx) * nx + (v.y - my) * ny;
  const res = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]; const b = poly[(i + 1) % poly.length];
    const sa = side(a); const sb = side(b);
    if (sa <= 0) res.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      res.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return res;
}

function centroid(poly) {
  let a = 0; let cx = 0; let cy = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i]; const q = poly[(i + 1) % poly.length];
    const c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-6) return { x: poly[0].x, y: poly[0].y, area: 0 };
  return { x: cx / (3 * a), y: cy / (3 * a), area: Math.abs(a / 2) };
}

function seedPoints(rnd, impact, box, count) {
  const pts = [];
  const r = Math.max(box.width, box.height);
  for (let i = 0; pts.length < count && i < count * 6; i += 1) {
    const near = rnd() < 0.55;
    const p = near
      ? { x: impact.x + Math.cos(rnd() * 6.2832) * r * Math.pow(rnd(), 1.7) * 0.7,
        y: impact.y + Math.sin(rnd() * 6.2832) * r * Math.pow(rnd(), 1.7) * 0.7 }
      : { x: box.left + rnd() * box.width, y: box.top + rnd() * box.height };
    if (inside(p, box, -2)) pts.push(p);
  }
  return pts;
}

/* The pieces: [{ poly, cx, cy, bx, by, bw, bh, near, dir, speed, spin, flip, z, rise, life }]
   sorted far to near (draw in that order). near is 1 at the impact, 0 at the far edge. */
export function buildPieces(rnd, impact, box, count) {
  const pts = seedPoints(rnd, impact, box, count);
  const frame = [{ x: box.left, y: box.top }, { x: box.left + box.width, y: box.top },
    { x: box.left + box.width, y: box.top + box.height }, { x: box.left, y: box.top + box.height }];
  const reach = reachOf(impact, box);
  const pieces = [];
  pts.forEach((p, i) => {
    let poly = frame;
    for (let j = 0; j < pts.length && poly.length > 2; j += 1) if (j !== i) poly = clipHalf(poly, p, pts[j]);
    if (poly.length < 3) return;
    const c = centroid(poly);
    if (c.area < 40) return;
    const xs = poly.map((v) => v.x); const ys = poly.map((v) => v.y);
    const bx = Math.floor(Math.min(...xs)) - 2; const by = Math.floor(Math.min(...ys)) - 2;
    const dx = c.x - impact.x; const dy = c.y - impact.y;
    const dist = Math.hypot(dx, dy) || 1;
    const near = 1 - clamp(dist / reach, 0, 1);
    const out = Math.atan2(dy, dx) + range(rnd, -0.35, 0.35);
    pieces.push({
      poly, cx: c.x, cy: c.y, bx, by,
      bw: Math.ceil(Math.max(...xs)) + 2 - bx, bh: Math.ceil(Math.max(...ys)) + 2 - by,
      near, dirX: Math.cos(out), dirY: Math.sin(out),
      speed: lerp(120, 420, near * near) * range(rnd, 0.75, 1.2),
      spin: range(rnd, -1, 1) * lerp(0.5, 1.9, near),
      flip: range(rnd, 0.3, 1.35) * (rnd() < 0.5 ? -1 : 1),
      z: lerp(0.04, 0.75, near) * range(rnd, 0.6, 1.2),
      rise: range(rnd, 260, 620),
      life: range(rnd, 0.72, 1)
    });
  });
  return pieces.sort((p, q) => p.z - q.z);
}

/* How many pieces: fewer on a phone. */
export function pieceCount(rnd, vw) {
  return (vw < 700 ? 30 : 38) + Math.floor(rnd() * 10);
}
