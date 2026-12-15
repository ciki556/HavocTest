/* Design 2 geometry: the fault, the bolt, the sparks, the shake. Pure and seeded (no DOM),
   so the same seed and impact always give the same break, and Node can test it. */
import { rng, range, clamp, lerp } from '../../stage/lib.js';

const FAULT_STEP = [22, 54];      // px between two fault corners (min, max)
const FAULT_EDGE = 0.12;          // the fault stays this far (share of the width) from each side
const BOLT_DETAIL = 7;            // the bolt is split until its pieces are shorter than this (px)
const BOLT_ROUGH = 0.2;           // how far the bolt bends, as a share of its length
const GRAVITY = 1900;             // px per s per s, for the sparks
const SPARK_STEP = 1 / 120;       // the sparks move in fixed steps, so frame times never change them

/* A new, frozen point. */
const pt = (x, y) => Object.freeze({ x, y });

/* ---------- the fault: one long jagged line, top to bottom, through the impact ----------
   Returns { pts, mid, origin }: the corners top to bottom, the index of the impact corner,
   and that corner (the impact held a little inside the screen). */
export function faultPath(rnd, rect, impact) {
  const minX = rect.left + rect.width * FAULT_EDGE;
  const maxX = rect.left + rect.width * (1 - FAULT_EDGE);
  const ix = clamp(impact.x, minX, maxX);
  const iy = clamp(impact.y, rect.top + 8, rect.top + rect.height - 8);
  let lean = range(rnd, -0.24, 0.24);
  const amp = range(rnd, 8, 24);
  const kinkChance = range(rnd, 0.1, 0.3);
  const walk = (dir, endY) => {
    const out = [];
    let x = ix; let y = iy;
    while (dir < 0 ? y > endY : y < endY) {
      const step = range(rnd, FAULT_STEP[0], FAULT_STEP[1]);
      const kink = rnd() < kinkChance ? 2.4 : 1;
      y = dir < 0 ? Math.max(endY, y - step) : Math.min(endY, y + step);
      x += lean * step + (rnd() * 2 - 1) * amp * kink;
      if (x < minX || x > maxX) { x = clamp(x, minX, maxX); lean = -lean; }   // bounce off the side
      out.push(pt(x, y));
    }
    return out;
  };
  const up = walk(-1, rect.top - 2);
  const down = walk(1, rect.top + rect.height + 2);
  const origin = pt(ix, iy);
  return Object.freeze({ pts: Object.freeze([...up.reverse(), origin, ...down]), mid: up.length, origin });
}

/* The two halves either side of the fault, as polygons in viewport px. */
export function halves(fault, rect) {
  const top = fault[0].y; const bottom = fault[fault.length - 1].y;
  const left = Object.freeze([pt(rect.left - 1, top), ...fault, pt(rect.left - 1, bottom)]);
  const right = Object.freeze([pt(rect.left + rect.width + 1, top), ...fault, pt(rect.left + rect.width + 1, bottom)]);
  return Object.freeze({ left, right });
}

export function bbox(points) {
  const xs = points.map((p) => p.x); const ys = points.map((p) => p.y);
  const x = Math.floor(Math.min(...xs)); const y = Math.floor(Math.min(...ys));
  return Object.freeze({ x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y });
}

/* ---------- the bolt: midpoint displacement, with branches ---------- */
function jagged(rnd, a, b, rough) {
  let pts = [a, b];
  let offset = Math.hypot(b.x - a.x, b.y - a.y) * rough;
  while (offset > 0.5) {
    const next = [pts[0]];
    let longest = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const p = pts[i - 1]; const q = pts[i];
      const dx = q.x - p.x; const dy = q.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = (rnd() * 2 - 1) * offset;
      next.push(pt((p.x + q.x) / 2 - (dy / len) * off, (p.y + q.y) / 2 + (dx / len) * off), q);
      longest = Math.max(longest, len / 2);
    }
    pts = next;
    offset *= 0.52;
    if (longest < BOLT_DETAIL) break;
  }
  return Object.freeze(pts);
}

/* from: where it starts (above the screen); to: the impact. Each branch knows where on the
   main channel it starts (`at`, 0 to 1), so the leader can grow them in order. */
export function boltPath(rnd, from, to, branchCount = 5) {
  const main = jagged(rnd, from, to, BOLT_ROUGH);
  const branches = [];
  for (let i = 0; i < branchCount; i += 1) {
    const at = range(rnd, 0.12, 0.8);
    const idx = Math.floor(at * (main.length - 1));
    const s = main[idx];
    const ahead = main[Math.min(main.length - 1, idx + 4)];
    const dir = Math.atan2(ahead.y - s.y, ahead.x - s.x) + (rnd() < 0.5 ? -1 : 1) * range(rnd, 0.35, 0.95);
    const len = Math.hypot(to.x - s.x, to.y - s.y) * range(rnd, 0.16, 0.42);
    const end = pt(s.x + Math.cos(dir) * len, s.y + Math.sin(dir) * len);
    branches.push(Object.freeze({ at, w: range(rnd, 0.35, 0.7), pts: jagged(rnd, s, end, BOLT_ROUGH * 1.2) }));
  }
  return Object.freeze({ main, branches: Object.freeze(branches) });
}

/* A short arc between two points, bowed to one side (the crackles at the edges). */
export function arcPath(rnd, a, b) { return jagged(rnd, a, b, 0.28); }

/* The same points, shaken a little: a re-stroke of the same channel (seeded per flicker). */
export function jitter(points, seed, amount) {
  const r = rng(seed);
  return points.map((p, i) => (i === 0 || i === points.length - 1 ? p : pt(p.x + (r() * 2 - 1) * amount, p.y + (r() * 2 - 1) * amount)));
}

/* ---------- the sparks: made once, then moved in fixed steps ---------- */
export function makeSparks(rnd, fault, impact, count, blueShare) {
  const reach = Math.max(1, ...fault.map((p) => Math.abs(p.y - impact.y)));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const burst = rnd() < 0.55;
    const from = burst ? impact : fault[Math.floor(rnd() * fault.length)];
    const ang = burst ? range(rnd, -Math.PI * 0.95, -Math.PI * 0.05) + (rnd() < 0.25 ? Math.PI * range(rnd, 0.1, 0.9) : 0)
      : (rnd() < 0.5 ? Math.PI : 0) + range(rnd, -0.9, 0.5) * (rnd() < 0.5 ? 1 : -1);
    const speed = burst ? range(rnd, 280, 1250) : range(rnd, 160, 720);
    out.push(Object.freeze({
      x: from.x + range(rnd, -3, 3), y: from.y + range(rnd, -3, 3),
      vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - (burst ? 0 : range(rnd, 80, 320)),
      delay: burst ? range(rnd, 0, 40) : (Math.abs(from.y - impact.y) / reach) * 90 + range(rnd, 0, 30),
      life: range(rnd, 520, 1350), bounce: range(rnd, 0.28, 0.52), drag: range(rnd, 0.6, 1.6),
      blue: rnd() < blueShare
    }));
  }
  return Object.freeze(out);
}

/* Where every spark is `ms` after it was thrown. Returns new plain objects, fresh each call. */
export function sparksAt(sparks, ms, floor) {
  return sparks.map((s) => {
    const age = ms - s.delay;
    if (age <= 0 || age >= s.life) return null;
    let x = s.x; let y = s.y; let vx = s.vx; let vy = s.vy; let hits = 0;
    const steps = Math.floor(age / 1000 / SPARK_STEP);
    for (let i = 0; i < steps; i += 1) {
      const k = 1 - s.drag * SPARK_STEP;
      vx *= k; vy = vy * k + GRAVITY * SPARK_STEP;
      x += vx * SPARK_STEP; y += vy * SPARK_STEP;
      if (y > floor && vy > 0) { y = floor; vy = -vy * s.bounce; vx *= 0.62; hits += 1; }
    }
    return { x, y, vx, vy, heat: 1 - age / s.life, hits, blue: s.blue };
  }).filter(Boolean);
}

/* The same motion as sparksAt, for the frame loop: each spark is stepped forward only as far as
   it has not been stepped yet, into typed arrays made once (no objects per frame, no re-running
   the path from the start). The arrays are this sim's own scratch buffers and are the one place
   in this design that changes in place: it runs 60 times a second on a phone.
   advance(ms) fills x, y, vx, vy and heat (heat < 0 means not alive at `ms`). Time only goes
   forward. Because the steps are the same fixed steps, the numbers equal sparksAt's exactly. */
export function createSparkSim(sparks, floor) {
  const n = sparks.length;
  const x = new Float64Array(n); const y = new Float64Array(n);
  const vx = new Float64Array(n); const vy = new Float64Array(n);
  const heat = new Float64Array(n).fill(-1);
  const stepped = new Int32Array(n);
  sparks.forEach((s, i) => { x[i] = s.x; y[i] = s.y; vx[i] = s.vx; vy[i] = s.vy; });
  function advance(ms) {
    let alive = 0;
    for (let i = 0; i < n; i += 1) {
      const s = sparks[i];
      const age = ms - s.delay;
      if (age <= 0 || age >= s.life) { heat[i] = -1; continue; }
      const steps = Math.floor(age / 1000 / SPARK_STEP);
      const k = 1 - s.drag * SPARK_STEP;
      while (stepped[i] < steps) {
        vx[i] *= k; vy[i] = vy[i] * k + GRAVITY * SPARK_STEP;
        x[i] += vx[i] * SPARK_STEP; y[i] += vy[i] * SPARK_STEP;
        if (y[i] > floor && vy[i] > 0) { y[i] = floor; vy[i] = -vy[i] * s.bounce; vx[i] *= 0.62; }
        stepped[i] += 1;
      }
      heat[i] = 1 - age / s.life;
      alive += 1;
    }
    return alive;
  }
  return Object.freeze({ n, x, y, vx, vy, heat, advance });
}

/* ---------- the shake: a few seeded kicks that die away ---------- */
export function shakeKeys(rnd, count, amp) {
  const keys = [{ p: 0, x: 0, y: 0, s: 1 }];
  for (let i = 1; i < count; i += 1) {
    const fall = Math.pow(1 - i / count, 1.6);
    keys.push({ p: i / count, x: (rnd() * 2 - 1) * amp * fall, y: (rnd() * 2 - 1) * amp * fall * 0.8, s: 1 + 0.035 * fall });
  }
  keys.push({ p: 1, x: 0, y: 0, s: 1 });
  return Object.freeze(keys.map(Object.freeze));
}

/* the shake at `p` (0 to 1), the same numbers the Web Animation moves through */
export function shakeAt(keys, p) {
  if (p <= 0 || p >= 1) return { x: 0, y: 0, s: 1 };
  let i = 1;
  while (i < keys.length - 1 && keys[i].p < p) i += 1;
  const a = keys[i - 1]; const b = keys[i];
  const f = (p - a.p) / ((b.p - a.p) || 1);
  return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), s: lerp(a.s, b.s, f) };
}
