/* Design 2 light: everything drawn on the one canvas in front (the bolt, the flash, the fault
   racing out, the sparks, the shockwave and the crackles at the edges). Canvas 2D only, additive
   ('lighter') strokes in a few passes instead of shadowBlur, so it stays cheap on a phone. */
import { rng, range, clamp, progress, ease } from '../../stage/lib.js';
import { jitter, createSparkSim, arcPath, shakeAt } from './geometry.js';

const BLUE = '110, 139, 255';
const BLUE_HOT = '196, 210, 255';
const AMBER = '255, 181, 71';
const AMBER_HOT = '255, 230, 184';
const WHITE = '255, 252, 244';
const FLICKER_MS = 42;        // the bolt is re-stroked (re-jittered) this often
const ARC_MS = 64;            // the edge crackles change this often
const STREAK_S = 0.026;       // a spark's tail is where it was this long ago (s)
const SPRITE_PX = 128;
const HOT_GLOWS = 48;         // the hottest sparks also get a soft glow (at most this many)
const RING_HALO_MAX = 46;      // px: the ring's soft pass never gets wider than this (fill cost)
const LEADER_STEPS = 7;       // the leader comes down in this many jumps, not smoothly
const FLASH = Object.freeze({ peak: 0.62, decay: 34, restroke: 0.14, tint: '232, 238, 255' });
const SPARK_HALO = Object.freeze({ width: 3.2, alpha: 0.16 });   // the soft pass under each spark band

/* the bolt's passes: width (px), colour, alpha */
const BOLT_PASSES = Object.freeze([
  [22, BLUE, 0.07], [9, BLUE, 0.22], [3.6, BLUE_HOT, 0.75], [1.4, WHITE, 1]
]);
const FAULT_PASSES = Object.freeze([[16, AMBER, 0.18], [6, AMBER_HOT, 0.55], [2, WHITE, 1]]);
/* spark colours by heat, hottest first: [above this heat, colour, width] */
const SPARK_HEAT = Object.freeze([[0.72, WHITE, 2], [0.48, AMBER_HOT, 1.7], [0.24, AMBER, 1.4], [0, '255, 112, 40', 1.1]]);

function sprite(bag, inner, outer) {
  const c = document.createElement('canvas');
  c.width = SPRITE_PX; c.height = SPRITE_PX;
  bag.add(() => { c.width = 0; c.height = 0; });
  const g = c.getContext('2d');
  const h = SPRITE_PX / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, 'rgba(' + inner + ', 1)');
  grad.addColorStop(0.18, 'rgba(' + inner + ', .7)');
  grad.addColorStop(0.45, 'rgba(' + outer + ', .22)');
  grad.addColorStop(1, 'rgba(' + outer + ', 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  return c;
}

function line(ctx, pts, count) {
  const n = Math.min(pts.length, count == null ? pts.length : count);
  if (n < 2) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < n; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
}

function passes(ctx, list, scale, alpha, draw) {
  list.forEach(([w, rgb, a]) => {
    ctx.beginPath();
    draw();
    ctx.lineWidth = w * scale;
    ctx.strokeStyle = 'rgba(' + rgb + ', ' + clamp(a * alpha, 0, 1).toFixed(3) + ')';
    ctx.stroke();
  });
}

/* scene: { ctx, dpr, vw, vh, rect, impact, kind, seed, T, bolts, fault, sparks, shake } */
export function createRenderer(bag, scene) {
  const { ctx, dpr, vw, vh, rect, impact, kind, seed, T, bolts, fault, sparks, shake } = scene;
  const glowBlue = sprite(bag, BLUE_HOT, BLUE);
  const glowAmber = sprite(bag, AMBER_HOT, AMBER);
  const floor = vh - 3;
  const sim = createSparkSim(sparks, floor);
  const jittered = new Map();   // the bolt's re-strokes, one per flicker bucket, made once
  const ringCount = kind === 'rank' ? 2 : 1;
  const maxR = Math.hypot(Math.max(impact.x, vw - impact.x), Math.max(impact.y, vh - impact.y)) * 1.05;
  const faultUp = fault.pts.slice(0, fault.mid + 1).reverse();
  const faultDown = fault.pts.slice(fault.mid);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const glow = (img, x, y, size, alpha) => {
    if (alpha <= 0.005 || size <= 1) return;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    ctx.globalAlpha = 1;
  };

  /* how bright the bolt is: a dim leader, the return stroke, then two seeded re-strokes */
  const restrokes = [T.strike + range(rng(seed ^ 0x51), 110, 150), T.strike + range(rng(seed ^ 0x52), 210, 260)];
  function boltLevel(t) {
    if (t < T.strike) return 0.22 + 0.12 * Math.sin(t * 0.09);
    if (t < T.split) return 1;
    const tail = 1 - progress(t, T.split, T.boltOut - T.split);
    const pulse = restrokes.reduce((m, r) => Math.max(m, 1 - Math.abs(t - r) / 34), 0);
    return clamp(tail * (0.35 + 0.65 * Math.max(0, pulse)), 0, 1);
  }

  /* the leader feels its way down in jumps (a stepped leader), quick at the end */
  function leaderAt(bolt, t) {
    if (t >= T.strike) return 1;
    const p = ease.inQuad(progress(t, bolt.start, T.strike - bolt.start));
    return Math.floor(p * LEADER_STEPS) / LEADER_STEPS;
  }

  function restroke(bolt, bi, bucket) {
    const key = bi * 100000 + bucket;
    if (!jittered.has(key)) {
      if (jittered.size > 8) jittered.clear();
      jittered.set(key, jitter(bolt.main, seed ^ (bucket * 2654435761) ^ bi, 2.2));
    }
    return jittered.get(key);
  }

  function drawBolt(bolt, t, level, bi) {
    const lead = leaderAt(bolt, t);
    if (lead <= 0 || level <= 0) return;
    const bucket = Math.floor(t / FLICKER_MS);
    const main = t < T.strike ? bolt.main : restroke(bolt, bi, bucket);
    const shown = Math.ceil(main.length * lead);
    passes(ctx, BOLT_PASSES, 1, level, () => line(ctx, main, shown));
    bolt.branches.forEach((b, i) => {
      const grow = clamp((lead - b.at) / 0.25, 0, 1);
      if (grow <= 0) return;
      const alive = t < T.strike || rng(seed ^ (bucket * 97 + i))() > 0.25;
      if (!alive) return;
      passes(ctx, BOLT_PASSES, b.w, level * 0.8, () => line(ctx, b.pts, Math.ceil(b.pts.length * grow)));
    });
    const tip = main[Math.max(0, shown - 1)];
    glow(glowBlue, tip.x, tip.y, t < T.strike ? 70 : 170, t < T.strike ? 0.5 : level);
  }

  function drawFault(t) {
    const grow = ease.outCubic(progress(t, T.strike, T.split - T.strike));
    const fade = 1 - progress(t, T.split + 30, 150);
    if (grow <= 0 || fade <= 0) return;
    const count = (list) => Math.ceil(list.length * grow);
    passes(ctx, FAULT_PASSES, 1, fade, () => { line(ctx, faultUp, count(faultUp)); line(ctx, faultDown, count(faultDown)); });
  }

  function streak(i) {
    ctx.moveTo(sim.x[i], sim.y[i]);
    ctx.lineTo(sim.x[i] - sim.vx[i] * STREAK_S, sim.y[i] - sim.vy[i] * STREAK_S);
  }

  /* one path per heat band, stroked twice: a soft wide halo, then the hot core */
  function drawSparks(t) {
    if (!sim.advance(t - T.split)) return;
    const { heat } = sim;
    SPARK_HEAT.forEach(([above, rgb, w], band) => {
      const next = band === 0 ? 2 : SPARK_HEAT[band - 1][0];
      ctx.beginPath();
      let any = false;
      for (let i = 0; i < sim.n; i += 1) {
        if (heat[i] <= above || heat[i] > next || sparks[i].blue) continue;
        any = true;
        streak(i);
      }
      if (!any) return;
      ctx.lineWidth = w * SPARK_HALO.width;
      ctx.strokeStyle = 'rgba(' + rgb + ', ' + SPARK_HALO.alpha + ')';
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = 'rgba(' + rgb + ', .95)';
      ctx.stroke();
    });
    ctx.beginPath();
    let blue = false;
    for (let i = 0; i < sim.n; i += 1) if (heat[i] > 0 && sparks[i].blue) { blue = true; streak(i); }
    if (blue) {
      ctx.lineWidth = 1.6 * SPARK_HALO.width;
      ctx.strokeStyle = 'rgba(' + BLUE + ', ' + (SPARK_HALO.alpha * 1.4).toFixed(3) + ')';
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(' + BLUE_HOT + ', .95)';
      ctx.stroke();
    }
    let glows = 0;
    for (let i = 0; i < sim.n && glows < HOT_GLOWS; i += 1) {
      if (heat[i] < 0.55) continue;
      glows += 1;
      glow(sparks[i].blue ? glowBlue : glowAmber, sim.x[i], sim.y[i], 10 + 22 * heat[i], 0.5 * heat[i]);
    }
  }

  function drawRing(t, start) {
    const p = progress(t, start, T.ringDur);
    if (p <= 0 || p >= 1) return;
    const r = ease.outCubic(p) * maxR;
    const fade = Math.pow(1 - p, 1.4);
    [[Math.min(r * 0.09 + 8, RING_HALO_MAX), AMBER, 0.16], [Math.min(r * 0.03 + 3, 14), AMBER_HOT, 0.45], [2, WHITE, 0.85]].forEach(([w, rgb, a]) => {
      ctx.beginPath();
      ctx.arc(impact.x, impact.y, r, 0, Math.PI * 2);
      ctx.lineWidth = w * (1 - p * 0.6);
      ctx.strokeStyle = 'rgba(' + rgb + ', ' + (a * fade).toFixed(3) + ')';
      ctx.stroke();
    });
  }

  /* little blue arcs hopping along the screen's edges, fewer and dimmer as they die */
  function drawArcs(t) {
    const p = progress(t, T.arcs, T.end - T.arcs);
    if (p <= 0 || p >= 1) return;
    const bucket = Math.floor(t / ARC_MS);
    const r = rng(seed ^ (bucket * 40503 + 7));
    const n = Math.round(lerpCount(p));
    const edges = [rect.left + 2, rect.left + rect.width - 2];
    for (let i = 0; i < n; i += 1) {
      const side = r() < 0.5 ? 0 : 1;
      const horizontal = r() < 0.3;
      const len = range(r, 40, 120);
      let a; let b;
      if (horizontal) {
        const y = r() < 0.5 ? Math.max(2, rect.top + 2) : Math.min(vh - 2, rect.top + rect.height - 2);
        const x = range(r, rect.left, rect.left + rect.width - len);
        a = { x, y }; b = { x: x + len, y };
      } else {
        const y = range(r, rect.top + 20, rect.top + rect.height - len - 20);
        a = { x: edges[side], y }; b = { x: edges[side] + (side ? -1 : 1) * range(r, 0, 18), y: y + len };
      }
      const pts = arcPath(r, a, b);
      const level = (1 - p) * range(r, 0.45, 1);
      passes(ctx, BOLT_PASSES, 0.55, level, () => line(ctx, pts));
      glow(glowBlue, a.x, a.y, 46, level * 0.6);
    }
  }
  const lerpCount = (p) => (p < 0.2 ? 4 : 4 - 3.5 * (p - 0.2) / 0.8);

  /* a few sparks of blue static around the impact while the bolt is coming (the wind-up) */
  function drawCharge(t) {
    if (t >= T.strike) return;
    const p = t / T.strike;
    const r = rng(seed ^ (Math.floor(t / FLICKER_MS) * 7919 + 3));
    glow(glowBlue, impact.x, impact.y, 40 + 120 * p, 0.25 + 0.5 * p);
    for (let i = 0; i < 3; i += 1) {
      const ang = r() * Math.PI * 2; const len = range(r, 12, 34) * (0.5 + p);
      const a = { x: impact.x + Math.cos(ang) * 8, y: impact.y + Math.sin(ang) * 8 };
      const b = { x: impact.x + Math.cos(ang) * len, y: impact.y + Math.sin(ang) * len };
      passes(ctx, BOLT_PASSES, 0.4, 0.4 + 0.6 * p, () => line(ctx, arcPath(r, a, b)));
    }
  }

  /* draws frame t (ms from the start); false once everything is out */
  return function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (t >= T.end) return false;
    const k = shakeAt(shake, progress(t, T.split, T.shakeDur));
    ctx.setTransform(dpr * k.s, 0, 0, dpr * k.s, dpr * (k.x + impact.x * (1 - k.s)), dpr * (k.y + impact.y * (1 - k.s)));
    ctx.globalCompositeOperation = 'lighter';
    /* the strike: one hard white frame that dies in a few frames (not a long wash), then a
       faint blink on each re-stroke; a white bloom at the impact carries the heat */
    const flash = t >= T.strike ? Math.exp(-(t - T.strike) / FLASH.decay) * FLASH.peak
      + restrokes.reduce((m, r) => Math.max(m, FLASH.restroke * (1 - Math.abs(t - r) / 40)), 0) : 0;
    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(' + FLASH.tint + ', ' + flash.toFixed(3) + ')';
      ctx.fillRect(-40, -40, vw + 80, vh + 80);
    }
    drawCharge(t);
    const level = boltLevel(t);
    bolts.forEach((b, i) => drawBolt(b, t, level, i));
    drawFault(t);
    if (t >= T.strike) glow(glowAmber, impact.x, impact.y, 260 * (1 - progress(t, T.split, 500)) + 60, 1 - progress(t, T.split + 200, 400));
    if (t >= T.split) drawSparks(t);
    for (let i = 0; i < ringCount; i += 1) drawRing(t, T.ring + i * 170);
    drawArcs(t);
    ctx.globalCompositeOperation = 'source-over';
    return true;
  };
}
