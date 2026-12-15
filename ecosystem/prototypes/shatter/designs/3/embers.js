/* Design 3, Forge burst: the embers. Sparks that ride a curl-noise draft upward and cool
   from white to amber to dark red as they rise.
   The sim steps at a fixed rate, so the same seed gives the same embers at any frame rate.
   createEmbers(rnd, opts) -> { emit(...), advance(tMs), draw(ctx), count }
   Only the sprites need the DOM (made once per run by makeSprites in forge-paint.js). */
import { range, clamp } from '../../stage/core.js';

const STEP_S = 1 / 120;
const MAX_STEPS_PER_FRAME = 24;   // a long stall catches up at most this far, then skips
const FLOW_SPEED = 220;           // px/s of the curl draft
const LIFT = 110;                 // px/s^2 upward pull on a white-hot ember
const DRAG = 2.6;                 // how fast an ember gives in to the draft (1/s)
const FIELD = 3;                  // waves in the stream function

/* A divergence-free swirl: the curl of a sum of sine waves (cheap, seeded, smooth). */
function makeField(rnd) {
  const waves = Array.from({ length: FIELD }, (_, i) => ({
    a: range(rnd, 0.6, 1) / (i + 1),
    kx: range(rnd, 0.011, 0.024) * (i + 1),
    ky: range(rnd, 0.01, 0.022) * (i + 1),
    px: rnd() * 6.2832, py: rnd() * 6.2832,
    w: range(rnd, 0.6, 1.6)
  }));
  /* velocity = (d psi / dy, -d psi / dx) with psi = sum a sin(kx x + px + wt) sin(ky y + py - wt) */
  return function flow(x, y, t, out) {
    let u = 0; let v = 0;
    for (let i = 0; i < FIELD; i += 1) {
      const w = waves[i];
      const ax = w.kx * x + w.px + w.w * t;
      const ay = w.ky * y + w.py - w.w * t;
      const sx = Math.sin(ax); const cx = Math.cos(ax);
      const sy = Math.sin(ay); const cy = Math.cos(ay);
      const k = (w.kx + w.ky) / 2;      // one scale for both, so it stays divergence-free
      u += w.a * sx * cy * w.ky / k;
      v -= w.a * cx * sy * w.kx / k;
    }
    out.u = u; out.v = v;
  };
}

export function createEmbers(rnd, { max, lean = 0, blueShare = 0 }) {
  const x = new Float32Array(max); const y = new Float32Array(max);
  const vx = new Float32Array(max); const vy = new Float32Array(max);
  const age = new Float32Array(max); const life = new Float32Array(max);
  const heat = new Float32Array(max); const size = new Float32Array(max);
  const blue = new Uint8Array(max);
  const flow = makeField(rnd);
  const f = { u: 0, v: 0 };
  const queue = [];   // emits wait here until the sim reaches their time
  let n = 0;
  let simT = 0;       // seconds
  let buckets = [];   // reused every frame: the hottest embers, by colour

  /* full: the most spent ember gives its slot to the new one (so late sparks, like the
     card's, always show) */
  function slot() {
    if (n < max) { n += 1; return n - 1; }
    let best = 0; let most = -1;
    for (let i = 0; i < n; i += 1) {
      const spent = age[i] / life[i];
      if (spent > most) { most = spent; best = i; }
    }
    return best;
  }

  function spawn(e) { put(slot(), e); }

  function put(i, e) {
    x[i] = e.x; y[i] = e.y; vx[i] = e.vx; vy[i] = e.vy;
    age[i] = 0; life[i] = e.life; heat[i] = e.heat; size[i] = e.size;
    blue[i] = e.blue ? 1 : 0;
  }

  /* queue `count` embers at time atMs, each made by make(rnd) -> { x, y, vx, vy, life, heat, size } */
  function emit(atMs, count, make) {
    for (let i = 0; i < count; i += 1) {
      const e = make(rnd);
      e.blue = blueShare > 0 && rnd() < blueShare;
      e.at = atMs / 1000;
      queue.push(e);
    }
    queue.sort((p, q) => p.at - q.at);
  }

  function step(dt) {
    while (queue.length && queue[0].at <= simT) spawn(queue.shift());
    let w = 0;
    for (let i = 0; i < n; i += 1) {
      age[i] += dt;
      if (age[i] >= life[i]) continue;
      flow(x[i], y[i], simT, f);
      const h = heat[i] * (1 - age[i] / life[i]);
      const tx = f.u * FLOW_SPEED + lean;
      const ty = f.v * FLOW_SPEED - 30;
      vx[i] += (tx - vx[i]) * DRAG * dt;
      vy[i] += ((ty - vy[i]) * DRAG - LIFT * (0.35 + h)) * dt;
      x[i] += vx[i] * dt; y[i] += vy[i] * dt;
      if (w !== i) {
        x[w] = x[i]; y[w] = y[i]; vx[w] = vx[i]; vy[w] = vy[i];
        age[w] = age[i]; life[w] = life[i]; heat[w] = heat[i]; size[w] = size[i]; blue[w] = blue[i];
      }
      w += 1;
    }
    n = w;
    simT += dt;
  }

  /* runs the sim up to tMs (it never goes back) */
  function advance(tMs) {
    const target = tMs / 1000;
    let steps = 0;
    while (simT + STEP_S <= target && steps < MAX_STEPS_PER_FRAME) { step(STEP_S); steps += 1; }
    if (simT + STEP_S <= target) simT = target;   // stalled: skip ahead, keep the look
  }

  /* draws in CSS px (the caller sets the dpr transform).
     sprites: { amber: [canvas...], blue: [canvas...], streak: [colour...] }, cool (0) to white-hot (last) */
  function draw(ctx, sprites) {
    ctx.globalCompositeOperation = 'lighter';
    const streaks = sprites.streak;
    if (buckets.length !== streaks.length) buckets = streaks.map(() => []);
    for (let k = 0; k < buckets.length; k += 1) buckets[k].length = 0;
    for (let i = 0; i < n; i += 1) {
      const t = 1 - age[i] / life[i];
      const h = clamp(heat[i] * t, 0, 1);
      const set = blue[i] ? sprites.blue : sprites.amber;
      const k = Math.min(set.length - 1, Math.floor(h * set.length));
      const s = size[i] * (0.8 + h * 1.2) * Math.min(1, age[i] * 14);
      const fade = Math.min(1, t * 3);
      ctx.globalAlpha = fade;
      ctx.drawImage(set[k], x[i] - s, y[i] - s, s * 2, s * 2);
      if (h > 0.62 && !blue[i]) buckets[Math.min(streaks.length - 1, Math.floor((h - 0.62) / 0.38 * streaks.length))].push(i);
    }
    /* the hottest ones get a streak along their path: one stroke per colour */
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    for (let k = 0; k < buckets.length; k += 1) {
      const list = buckets[k];
      if (!list.length) continue;
      ctx.beginPath();
      for (let j = 0; j < list.length; j += 1) {
        const i = list[j];
        ctx.moveTo(x[i], y[i]);
        ctx.lineTo(x[i] - vx[i] * 0.02, y[i] - vy[i] * 0.02);
      }
      ctx.strokeStyle = streaks[k];
      ctx.lineWidth = 0.9 + k * 0.35;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  return {
    emit, advance, draw,
    get count() { return n; },
    get waiting() { return queue.length; }
  };
}
