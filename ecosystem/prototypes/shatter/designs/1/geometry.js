/* Design 1 geometry: the spiderweb break, worked out once per run (pure maths, no DOM).

   buildWeb({ rect, impact, seed, slow }) -> { c, R, core, rings, cells, edges }
     c       the impact (viewport px)
     core    the crushed hole round the impact (a polygon)
     cells   the shards: { pts, cx, cy, band, area, fly }   (pts clipped to rect, viewport px)
     edges   the cracks to draw: { pts, band, t0, len, ray } (t0 = 0..1, when it cracks)
   Radial cracks run out from the impact, concentric ones link them, and outer bands branch so the
   shards stay a fair size. A few inner walls are left out, so the cells look Voronoi-ish.
   Same seed + impact + rect = the same web; a new seed gives a new web. */
import { rng, range, clamp } from '../../stage/lib.js';

const TAU = Math.PI * 2;
const CORE_MIN = 11;          // the crushed hole (px radius)
const CORE_MAX = 18;
const RING1_MIN = 34;         // the first concentric crack
const RING1_MAX = 52;
const GROW_MIN = 1.55;        // each ring is this much wider than the one inside it
const GROW_MAX = 1.9;
const MAX_ARC = 150;          // an outer cell wider than this (px along the ring) may branch
const MERGE_P = 0.22;         // an inner wall is left out this often
const SAG = 0.06;             // ring cracks bow in between rays (spiderweb sag)

/* polygon area (signed) and centroid */
function areaOf(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]; const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}
function centroid(pts) {
  let x = 0; let y = 0; let a = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]; const q = pts[(i + 1) % pts.length];
    const f = p.x * q.y - q.x * p.y;
    a += f; x += (p.x + q.x) * f; y += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-6) return { x: pts[0].x, y: pts[0].y };
  return { x: x / (3 * a), y: y / (3 * a) };
}

/* Sutherland-Hodgman: the polygon cut to the box */
export function clipToRect(pts, r) {
  const sides = [
    (p) => p.x >= r.left, (p) => p.x <= r.left + r.width,
    (p) => p.y >= r.top, (p) => p.y <= r.top + r.height
  ];
  const cut = [
    (a, b) => ({ x: r.left, y: a.y + (b.y - a.y) * (r.left - a.x) / (b.x - a.x) }),
    (a, b) => ({ x: r.left + r.width, y: a.y + (b.y - a.y) * (r.left + r.width - a.x) / (b.x - a.x) }),
    (a, b) => ({ x: a.x + (b.x - a.x) * (r.top - a.y) / (b.y - a.y), y: r.top }),
    (a, b) => ({ x: a.x + (b.x - a.x) * (r.top + r.height - a.y) / (b.y - a.y), y: r.top + r.height })
  ];
  let out = pts;
  for (let s = 0; s < 4 && out.length; s += 1) {
    const input = out; out = [];
    for (let i = 0; i < input.length; i += 1) {
      const a = input[(i + input.length - 1) % input.length]; const b = input[i];
      const inA = sides[s](a); const inB = sides[s](b);
      if (inB) { if (!inA) out.push(cut[s](a, b)); out.push(b); } else if (inA) out.push(cut[s](a, b));
    }
  }
  return out;
}

/* angle ids per band: band k+1 keeps every id of band k and may add branches */
function angleBands(rnd, radii, slow) {
  let nextId = 0;
  const ang = [];
  const rays = Math.round(slow ? range(rnd, 8, 10) : range(rnd, 10, 14));
  const off = rnd() * TAU; const step = TAU / rays;
  let ids = [];
  for (let i = 0; i < rays; i += 1) { ang[nextId] = off + i * step + (rnd() - 0.5) * step * 0.5; ids.push(nextId); nextId += 1; }
  const bands = [ids];
  for (let k = 1; k < radii.length - 1; k += 1) {
    const grown = [];
    ids.forEach((id, j) => {
      grown.push(id);
      const a = ang[id]; let b = ang[ids[(j + 1) % ids.length]];
      if (b <= a) b += TAU;
      if ((b - a) * radii[k] > MAX_ARC && rnd() < 0.8) {
        ang[nextId] = a + (b - a) * range(rnd, 0.35, 0.65);
        grown.push(nextId); nextId += 1;
      }
    });
    ids = grown; bands.push(ids);
  }
  return { ang, bands };
}

/* the walls (radial cracks) of each band: inner bands leave a few out */
function bandWalls(rnd, bands) {
  return bands.map((ids, k) => {
    if (k === 0 || k > 2) return ids.slice();
    const keep = ids.filter(() => rnd() >= MERGE_P);
    return keep.length >= 3 ? keep : ids.slice();
  });
}

/* ids of `list` going round from a to b (both included) */
function between(list, a, b) {
  const out = []; let i = list.indexOf(a);
  for (let n = 0; n <= list.length; n += 1) { out.push(list[i]); if (list[i] === b && n > 0) break; i = (i + 1) % list.length; }
  return out;
}

export function buildWeb({ rect, impact, seed, slow = false }) {
  const rnd = rng(seed);
  const c = { x: impact.x, y: impact.y };
  const corners = [[rect.left, rect.top], [rect.left + rect.width, rect.top], [rect.left, rect.top + rect.height], [rect.left + rect.width, rect.top + rect.height]];
  const R = Math.max(...corners.map(([x, y]) => Math.hypot(x - c.x, y - c.y))) + 30;
  const radii = [range(rnd, CORE_MIN, CORE_MAX)];
  let r = range(rnd, RING1_MIN, RING1_MAX);
  const grow = range(rnd, GROW_MIN, GROW_MAX);
  while (r < R) { radii.push(r); r *= grow * range(rnd, 0.92, 1.08); }
  radii.push(Math.max(r, R * 1.25));            // the last ring is past every corner
  const { ang, bands } = angleBands(rnd, radii, slow);
  const walls = bandWalls(rnd, bands);
  const ringIds = radii.map((_, k) => bands[Math.min(k, bands.length - 1)]);

  /* every ring vertex, jittered (shared by the bands on both sides) */
  const V = radii.map((rad, k) => {
    const m = new Map();
    const last = k === radii.length - 1;
    ringIds[k].forEach((id) => {
      const rr = last ? rad : rad * range(rnd, 0.86, 1.14);
      const a = ang[id] + (rnd() - 0.5) * 0.12;
      m.set(id, { x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr });
    });
    return m;
  });
  /* the sag point between two neighbours on a ring */
  const mid = radii.map((rad, k) => {
    const m = new Map(); const ids = ringIds[k];
    ids.forEach((id, j) => {
      const p = V[k].get(id); const q = V[k].get(ids[(j + 1) % ids.length]);
      const mx = (p.x + q.x) / 2; const my = (p.y + q.y) / 2;
      const pull = k === radii.length - 1 ? 0 : SAG * range(rnd, 0.3, 1.4);
      m.set(id, { x: mx + (c.x - mx) * pull + (rnd() - 0.5) * 4, y: my + (c.y - my) * pull + (rnd() - 0.5) * 4 });
    });
    return m;
  });
  const ringPath = (k, from, to) => {
    const ids = between(ringIds[k], from, to); const pts = [];
    ids.forEach((id, n) => { pts.push(V[k].get(id)); if (n < ids.length - 1) pts.push(mid[k].get(id)); });
    return pts;
  };

  const ringCount = radii.length;
  const core = ringPath(0, ringIds[0][0], ringIds[0][0]).slice(0, -1);
  const cells = [];
  const edges = [];
  for (let k = 0; k < ringCount - 1; k += 1) {
    const w = walls[k];
    w.forEach((a, j) => {
      const b = w[(j + 1) % w.length];
      const inner = ringPath(k, a, b);
      const outer = ringPath(k + 1, a, b).reverse();
      const pts = clipToRect(inner.concat(outer), rect);
      const area = pts.length >= 3 ? Math.abs(areaOf(pts)) : 0;
      if (area < 6) return;
      const p = centroid(pts);
      cells.push({ pts, cx: p.x, cy: p.y, band: k, area, fly: flight(rnd, k, ringCount, c, p) });
      const pa = V[k].get(a); const pb = V[k + 1].get(a);
      edges.push(edge([pa, pb], k, radii[k] / R, true, rnd));
    });
    ringIds[k].forEach((id, j) => {
      const nb = ringIds[k][(j + 1) % ringIds[k].length];
      edges.push(edge([V[k].get(id), mid[k].get(id), V[k].get(nb)], k, radii[k] / R, k > 0 ? false : true, rnd));
    });
  }
  return Object.freeze({ c, R, radii, core, cells, edges: edges.filter((e) => e.len > 1), rings: ringCount });
}

/* when a crack opens (0..1 of the spread): rays shoot out first, rings link them a moment later */
function edge(pts, band, f, ray, rnd) {
  let len = 0;
  for (let i = 1; i < pts.length; i += 1) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const t0 = clamp(Math.pow(f, 0.75) * 0.7 + (ray ? 0 : 0.08 + rnd() * 0.14), 0, 0.84);
  return { pts, band, t0, len, ray };
}

/* how a shard flies when it bursts: most come at the camera, some outer ones fall back */
function flight(rnd, band, rings, c, p) {
  const dx = p.x - c.x; const dy = p.y - c.y; const d = Math.hypot(dx, dy) || 1;
  const outer = band / Math.max(1, rings - 2);
  const back = outer > 0.55 && rnd() < 0.35;
  return Object.freeze({
    ux: dx / d, uy: dy / d,
    delay: band * 24 + rnd() * 36,                     // ms after the burst
    speed: range(rnd, 220, 520) * (1.15 - outer * 0.45),
    vz: back ? -range(rnd, 260, 620) : range(rnd, 900, 2100) * (1.2 - outer * 0.5),
    back,
    tilt0: range(rnd, 0.12, 0.3) * (1 - outer),        // the punch-dent tilt (rad)
    spin: (rnd() < 0.5 ? -1 : 1) * range(rnd, 3.5, 11),
    turn: (rnd() - 0.5) * 3,
    roll: (rnd() - 0.5) * 7,
    lift: range(rnd, -60, 30),
    thick: range(rnd, 5, 10)
  });
}
