/* Design 4 geometry: the tempered pane breaks into triangles around the impact.
   Rays leave the impact at seeded angles, rings cross them at seeded radii, each cell is cut into
   triangles (small near the hit, large at the edges). Every shard gets its own flight: a wave
   delay from the hit, a push out and toward you, a spin axis and speed. Same seed + impact =
   the same break; another seed = other rays, rings, cuts and flights.
   All positions are viewport px. No DOM here. */
import { rng, range } from '../../stage/lib.js';

const TAU = Math.PI * 2;
const SPLIT_ARC = 230;        // px: a ring band whose cells get wider than this gets twice the rays
const DUST = { full: 240, lite: 70 };

/* the look of each level: how fine the break is */
const LEVELS = Object.freeze({
  full: Object.freeze({ rays: [11, 17], first: [12, 22], grow: [1.42, 1.7] }),
  lite: Object.freeze({ rays: [8, 11], first: [22, 34], grow: [1.7, 2.1] })
});

function ringRadii(rnd, level, reach) {
  const out = [range(rnd, level.first[0], level.first[1])];
  while (out[out.length - 1] < reach) {
    const prev = out[out.length - 1];
    out.push(prev * range(rnd, level.grow[0], level.grow[1]) + range(rnd, 4, 18));
  }
  out[out.length - 1] = Math.max(out[out.length - 1], reach * 1.08);
  return out;
}

function rayAngles(rnd, count) {
  const base = rnd() * TAU;
  const steps = Array.from({ length: count }, () => range(rnd, 0.55, 1.45));
  const sum = steps.reduce((a, b) => a + b, 0);
  let at = base;
  return steps.map((s) => { const a = at; at += (s / sum) * TAU; return a; });
}

/* every ring's points; a ring that gets too wide doubles its rays (new rays at seeded midpoints) */
function buildRings(rnd, impact, radii, angles) {
  const rings = [];
  let rays = angles.slice();
  radii.forEach((r, k) => {
    const arc = (TAU * r) / rays.length;
    if (k > 0 && arc > SPLIT_ARC) {
      const next = [];
      rays.forEach((a, j) => {
        const b = j + 1 < rays.length ? rays[j + 1] : rays[0] + TAU;
        next.push(a, a + (b - a) * range(rnd, 0.35, 0.65));
      });
      rays = next;
      rings.push({ split: true, pts: [] });
    } else {
      rings.push({ split: false, pts: [] });
    }
    const ring = rings[k];
    ring.pts = rays.map((a) => {
      const aj = a + range(rnd, -0.05, 0.05);
      const rr = r * range(rnd, 0.88, 1.12);
      return [impact.x + Math.cos(aj) * rr, impact.y + Math.sin(aj) * rr];
    });
  });
  return rings;
}

function cellTriangles(rnd, inner, outer, split) {
  const tris = [];
  const n = inner.length;
  for (let j = 0; j < n; j += 1) {
    const a = inner[j]; const b = inner[(j + 1) % n];
    if (split) {
      const o0 = outer[2 * j]; const o1 = outer[2 * j + 1]; const o2 = outer[(2 * j + 2) % outer.length];
      tris.push([a, o0, o1], [a, o1, b], [b, o1, o2]);
    } else {
      const c = outer[(j + 1) % n]; const d = outer[j];
      if (rnd() < 0.5) tris.push([a, d, c], [a, c, b]);
      else tris.push([a, d, b], [b, d, c]);
    }
  }
  return tris;
}

function area(t) {
  return ((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0])) / 2;
}

function touchesRect(t, r) {
  const xs = t.map((p) => p[0]); const ys = t.map((p) => p[1]);
  return Math.max(...xs) > r.left && Math.min(...xs) < r.left + r.width &&
    Math.max(...ys) > r.top && Math.min(...ys) < r.top + r.height;
}

/* the flight of one shard: px, px/s, rad/s, s */
function flight(rnd, cx, cy, impact, kind) {
  const dx = cx - impact.x; const dy = cy - impact.y;
  const d = Math.hypot(dx, dy) || 1;
  const near = Math.exp(-d / 240);
  const push = 170 + 700 * near + range(rnd, 0, 220);
  const lift = kind === 'rank' ? 1.25 : 1;
  const ax = range(rnd, -1, 1); const ay = range(rnd, -1, 1); const az = range(rnd, -0.35, 0.35);
  const al = Math.hypot(ax, ay, az) || 1;
  return Object.freeze({
    dist: d,
    delay: d * 0.00021 + range(rnd, 0, 0.03),
    vx: (dx / d) * push + range(rnd, -60, 60),
    vy: (dy / d) * push - range(rnd, 20, 230) * lift,
    vz: 1500 * near * near + range(rnd, -260, 520) - 140,
    axis: [ax / al, ay / al, az / al],
    spin: (rnd() < 0.5 ? -1 : 1) * range(rnd, 3.5, 11) * (1 + 1.4 * near)
  });
}

function makeShard(tri, rect, f) {
  const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
  const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
  const a2 = Math.abs(area(tri)) * 2;
  const side = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  /* the height from each corner to the side across: the shader's crack lines and soft edges */
  const heights = [a2 / side(tri[1], tri[2]), a2 / side(tri[2], tri[0]), a2 / side(tri[0], tri[1])];
  return Object.freeze({
    cx, cy, heights,
    pts: tri.map((p) => [p[0] - cx, p[1] - cy]),
    uvs: tri.map((p) => [(p[0] - rect.left) / rect.width, (p[1] - rect.top) / rect.height]),
    f
  });
}

/* impact: viewport px; rect: the target box; level: 'full' (WebGL) or 'lite' (2D) */
export function buildShards({ seed, impact, rect, kind = 'pb', level = 'full' }) {
  const rnd = rng((seed ^ 0x9E3779B9) >>> 0);
  const L = LEVELS[level] || LEVELS.full;
  const corners = [[rect.left, rect.top], [rect.left + rect.width, rect.top], [rect.left, rect.top + rect.height], [rect.left + rect.width, rect.top + rect.height]];
  const reach = Math.max(...corners.map((c) => Math.hypot(c[0] - impact.x, c[1] - impact.y)));
  const radii = ringRadii(rnd, L, reach);
  const rays = Math.round(range(rnd, L.rays[0], L.rays[1]));
  const rings = buildRings(rnd, impact, radii, rayAngles(rnd, rays));
  const centre = [impact.x, impact.y];
  let tris = rings[0].pts.map((p, j, all) => [centre, p, all[(j + 1) % all.length]]);
  for (let k = 1; k < rings.length; k += 1) tris = tris.concat(cellTriangles(rnd, rings[k - 1].pts, rings[k].pts, rings[k].split));
  const kept = tris
    .filter((t) => Math.abs(area(t)) > 2 && touchesRect(t, rect))
    .map((t) => (area(t) < 0 ? [t[0], t[2], t[1]] : t));           // one winding for all
  const shards = kept.map((t) => {
    const cx = (t[0][0] + t[1][0] + t[2][0]) / 3; const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
    return makeShard(t, rect, flight(rnd, cx, cy, impact, kind));
  });
  /* far shards first, the ones flying at you last: they are drawn over the rest */
  return Object.freeze(shards.slice().sort((a, b) => a.f.vz - b.f.vz));
}

/* glass dust and glints thrown out of the hit */
export function buildDust({ seed, impact, level = 'full' }) {
  const rnd = rng((seed ^ 0x85EBCA6B) >>> 0);
  const count = DUST[level] || DUST.full;
  return Object.freeze(Array.from({ length: count }, () => {
    const a = rnd() * TAU; const r = Math.pow(rnd(), 2) * 60;
    const up = range(rnd, -1, 0.4);
    const speed = range(rnd, 160, 1300) * (rnd() < 0.15 ? 1.6 : 1);
    return Object.freeze({
      x: impact.x + Math.cos(a) * r, y: impact.y + Math.sin(a) * r,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.8 + up * 300, vz: range(rnd, -400, 1400),
      size: range(rnd, 1.2, 4.2), tint: rnd() < 0.55 ? 0 : (rnd() < 0.6 ? 1 : 2),
      phase: rnd() * TAU, delay: range(rnd, 0, 0.08), life: range(rnd, 0.7, 1.5)
    });
  }));
}

/* the rays' pattern: seeded so another seed gives other beams */
export function rayPattern(seed) {
  const rnd = rng((seed ^ 0xC2B2AE35) >>> 0);
  return Object.freeze({ phase: [rnd() * TAU, rnd() * TAU, rnd() * TAU], turn: range(rnd, -0.25, 0.25) });
}

/* JS copy of the shader's flight, for the 2D fallback. pt: seconds since this shard let go. */
export const GRAVITY = 2400;   // px/s2: strong, so the glass is out of the card's way when it lands
export function shardAt(s, t) {
  const pt = Math.max(0, t - s.f.delay);
  return {
    x: s.cx + s.f.vx * pt, y: s.cy + s.f.vy * pt + 0.5 * GRAVITY * pt * pt,
    z: s.f.vz * pt, angle: s.f.spin * pt
  };
}

/* Rodrigues rotation of v about the unit axis a by angle t */
export function rotate(v, a, t) {
  const c = Math.cos(t); const s = Math.sin(t);
  const d = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) * (1 - c);
  return [
    v[0] * c + (a[1] * v[2] - a[2] * v[1]) * s + a[0] * d,
    v[1] * c + (a[2] * v[0] - a[0] * v[2]) * s + a[1] * d,
    v[2] * c + (a[0] * v[1] - a[1] * v[0]) * s + a[2] * d
  ];
}
