/* Design 5: one canvas frame at time t (ms). Canvas 2D only, so it runs the same without WebGL.
     0 .. 760     the pieces spiral into the hole, stretch, shrink and heat up; dust falls in
     760 .. 820   the light collapses to one point
     820 .. 850   stillness: one bright point, nothing moves (the hit-stop)
     850 .. 960   the charge: a thin ring closes on the point and it swells
     960 ..       the blast: a two-frame flash, rings split into amber and blue, pieces fly out at you
   createRenderer(env) -> frame(t), with frame.keepClear(box): the card's box (viewport px); after
   the blast the pieces and sparks fade where they would cross it, so the words read clean.
   No allocations per frame: the streak batches and the spiral maths reuse their own storage.
   env: { ctx, dpr, vw, vh, rect, impact, look, pal, rnd, pieces, slow } */
import { clamp, range, progress, ease } from '../../stage/lib.js';
import { T, RGB, makeDust, makeSparks, makeFragments } from './look.js';

const TAU = Math.PI * 2;
const PINCH_PX = 12;           // before a piece goes, the screen bows this far toward the hole
const HORIZON_PX = 22;         // the black hole's widest edge
const RING_GAP_MS = 75;
const FLASH_MS = 34;           // the flash: one bright frame, one faint one, then gone (no grey frames)
const FLASH_PEAK = 0.75;
const CHARGE_R = 64;           // the closing ring starts this far out
const PROJ_MAX = 2.1;          // a piece flying at you grows at most this much
const CLEAR_FROM = 110;        // ms after the blast the card's box starts to clear ...
const CLEAR_MS = 220;          // ... and is fully clear after this
const CLEAR_PAD = 1.15;
const COUNTS = Object.freeze({ dust: 150, sparks: 160, fragments: 140 });
const SLOW_SHARE = 0.6;
const DUST_TAIL = 3;
const HEAT_MIN = 0.12;          // below this a piece's glow pass is not worth its fill cost

const rgba = (c, a) => 'rgba(' + RGB[c] + ', ' + a.toFixed(3) + ')';

/* one piece of the atlas, at (x, y): turned `rot`, scaled `sc`, stretched `k` along `dir` */
function drawPiece(ctx, dpr, src, sd, s, m) {
  const c = Math.cos(m.dir); const sn = Math.sin(m.dir);
  const q = 1 / m.k;   // thinner as it gets longer: the area (and so the fill cost) stays the same
  const a11 = m.k * c * c + q * sn * sn; const a12 = (m.k - q) * c * sn; const a22 = m.k * sn * sn + q * c * c;
  const cr = Math.cos(m.rot) * m.sc; const sr = Math.sin(m.rot) * m.sc;
  const ma = a11 * cr + a12 * sr; const mc = -a11 * sr + a12 * cr;
  const mb = a12 * cr + a22 * sr; const md = -a12 * sr + a22 * cr;
  const hw = s.bw / 2; const hh = s.bh / 2;
  ctx.setTransform(ma * dpr, mb * dpr, mc * dpr, md * dpr, (m.x - ma * hw - mc * hh) * dpr, (m.y - mb * hw - md * hh) * dpr);
  ctx.drawImage(src, s.sx * sd, s.sy * sd, s.bw * sd, s.bh * sd, 0, 0, s.bw, s.bh);
}

/* streaks are drawn in batches: one path per colour, width and brightness. The buckets and their
   styles are made once; each frame only refills the number lists (their storage is kept). */
const COLOUR_KEYS = Object.freeze(['amber', 'blue', 'hot', 'white']);
const LEVELS = 4;
function createBatches() {
  const buckets = [];
  COLOUR_KEYS.forEach((c) => {
    for (let w = 0; w < 2; w += 1) {
      for (let lvl = 1; lvl <= LEVELS; lvl += 1) buckets.push({ style: rgba(c, lvl / LEVELS), width: w ? 1.3 : 2.6, list: [], n: 0 });
    }
  });
  const index = Object.freeze({ amber: 0, blue: 1, hot: 2, white: 3 });
  return {
    add(c, w, a, x0, y0, x1, y1) {
      const lvl = clamp(Math.round(a * LEVELS), 0, LEVELS);
      if (!lvl) return;
      const b = buckets[(index[c] * 2 + w) * LEVELS + lvl - 1];
      const l = b.list; let n = b.n;
      l[n] = x0; l[n + 1] = y0; l[n + 2] = x1; l[n + 3] = y1;
      b.n = n + 4;
    },
    flush(ctx, dpr) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      for (let k = 0; k < buckets.length; k += 1) {
        const b = buckets[k];
        if (!b.n) continue;
        ctx.strokeStyle = b.style;
        ctx.lineWidth = b.width;
        ctx.beginPath();
        const l = b.list;
        for (let i = 0; i < b.n; i += 4) { ctx.moveTo(l[i], l[i + 1]); ctx.lineTo(l[i + 2], l[i + 3]); }
        ctx.stroke();
        b.n = 0;
      }
    }
  };
}

function glow(ctx, x, y, r, a) {
  if (r <= 0 || a <= 0.005) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba('white', a));
  g.addColorStop(0.16, rgba('hot', a * 0.85));
  g.addColorStop(0.45, rgba('amber', a * 0.32));
  g.addColorStop(1, rgba('amber', 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

export function createRenderer(env) {
  const { ctx, dpr, vw, vh, rect, impact, look, pal, rnd, pieces } = env;
  const ix = impact.x; const iy = impact.y;
  const shards = pieces ? pieces.shards : [];
  const reach = Math.max(Math.hypot(ix, iy), Math.hypot(vw - ix, iy), Math.hypot(ix, vh - iy), Math.hypot(vw - ix, vh - iy));
  const share = env.slow ? SLOW_SHARE : 1;
  const maxR = shards.reduce((m, s) => Math.max(m, s.r0), 0) || reach * 0.8;
  const timing = shards.map((s) => {
    const start = T.PULL_START + s.d * T.PULL_SPREAD + range(rnd, 0, 40);
    const arrive = Math.max(start + 170, T.ARRIVE_MIN + s.d * (T.IN_END - T.ARRIVE_MIN) - range(rnd, 0, 30));
    return Object.freeze({ start, arrive });
  });
  const dust = makeDust(rnd, look, pal, maxR, Math.round(COUNTS.dust * share));
  const sparks = makeSparks(rnd, look, pal, reach, Math.round(COUNTS.sparks * share));
  const frags = makeFragments(rnd, look, shards.length, reach, Math.round(COUNTS.fragments * share));
  const batches = createBatches();
  const m = { x: 0, y: 0, rot: 0, sc: 1, k: 1, dir: 0 };
  const clear = { on: false, x: 0, y: 0, rx: 1, ry: 1, k: 0 };
  const sp = { x: 0, y: 0 };   // one point on a dust grain's spiral

  /* how much of a thing at (x, y) is left once the card's box clears: 1 outside, down to 0 deep inside */
  function keep(x, y) {
    if (!clear.k) return 1;
    const dx = (x - clear.x) / clear.rx; const dy = (y - clear.y) / clear.ry;
    const d = Math.sqrt(dx * dx + dy * dy);
    return 1 - clear.k * (1 - clamp((d - 0.5) / 0.5, 0, 1));
  }

  function piece(s, alpha, heat) {
    if (m.sc * Math.max(s.bw, s.bh) < 0.6 || alpha <= 0.01) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    drawPiece(ctx, dpr, pieces.atlas, pieces.adpr, s, m);
    if (heat > HEAT_MIN) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * heat;
      drawPiece(ctx, dpr, pieces.hot, pieces.hdpr, s, m);
    }
  }

  function spiral(p, v) {
    const e = v * v;
    const r = p.r0 * (1 - e); const th = p.a0 + look.spin * look.twist * 1.3 * e;
    sp.x = ix + Math.cos(th) * r; sp.y = iy + Math.sin(th) * r;
  }

  function implode(t) {
    for (let i = 0; i < shards.length; i += 1) {
      const s = shards[i]; const tm = timing[i];
      if (t >= tm.arrive) continue;
      const pre = clamp(t / tm.start, 0, 1);
      const r1 = s.r0 - PINCH_PX * pre * pre * (1 - s.d * 0.7);
      const e = Math.pow(progress(t, tm.start, tm.arrive - tm.start), 2.4);
      const th = s.th0 + look.spin * look.twist * e * (1.25 - 0.5 * s.d);
      const r = Math.max(0, r1 * (1 - e));
      m.x = ix + Math.cos(th) * r; m.y = iy + Math.sin(th) * r;
      m.rot = th - s.th0;
      m.sc = Math.pow(1 - e, 0.55);
      m.k = 1 + (look.stretch - 1) * Math.sin(Math.PI * Math.min(1, e * 1.1));
      m.dir = th + Math.PI + look.spin * 0.55;
      piece(s, 1 - progress(e, 0.8, 0.2), Math.pow(e, 1.6));
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < dust.length; i += 1) {
      const p = dust[i];
      const q = progress(t, p.t0, p.dur);
      if (q <= 0 || q >= 1) continue;
      /* a short curved tail: three pieces of the spiral behind the grain */
      spiral(p, q);
      for (let k = 0; k < DUST_TAIL; k += 1) {
        const hx = sp.x; const hy = sp.y;
        spiral(p, Math.max(0, q - (k + 1) * 0.03));
        batches.add(p.c, p.w, (0.35 + q * 0.65) * (1 - k / DUST_TAIL), sp.x, sp.y, hx, hy);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    batches.flush(ctx, dpr);
  }

  /* the hole: light around a black edge, then one point */
  function hole(t) {
    const mass = ease.inQuad(progress(t, 160, T.IN_END - 160));
    const shrink = ease.inCubic(progress(t, T.IN_END, T.COLLAPSE));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    const wake = ease.outQuad(progress(t, 0, 160));
    glow(ctx, ix, iy, (24 + 150 * mass) * (1 - shrink) + 16 * shrink, (0.25 + 0.75 * mass) * wake);
    const horizon = (5 * ease.outQuad(progress(t, 60, 200)) + HORIZON_PX * mass) * (1 - shrink);
    if (horizon > 0.5) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.arc(ix, iy, horizon, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba('hot', 0.55 + 0.45 * mass);
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(ix, iy, horizon + 1, 0, TAU); ctx.stroke();
    }
    if (t >= T.IN_END) {
      const charge = progress(t, T.BANG - T.CHARGE, T.CHARGE);
      const swell = charge * charge;
      glow(ctx, ix, iy, 10 + 26 * swell, 0.35 + 0.5 * swell);
      ctx.fillStyle = rgba('white', 1);
      ctx.beginPath(); ctx.arc(ix, iy, 2.6 + 1.8 * swell, 0, TAU); ctx.fill();
      const gx = Math.cos(look.glint); const gy = Math.sin(look.glint);
      const g1 = 34 + 40 * swell; const g2 = 16 + 18 * swell;
      ctx.strokeStyle = rgba('hot', 0.5 * shrink + 0.4 * swell);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ix - gx * g1, iy - gy * g1); ctx.lineTo(ix + gx * g1, iy + gy * g1);
      ctx.moveTo(ix + gy * g2, iy - gx * g2); ctx.lineTo(ix - gy * g2, iy + gx * g2);
      ctx.stroke();
      if (charge > 0 && charge < 1) {
        /* the ring closes faster and faster, the way the pieces fell in */
        const cr = CHARGE_R * (1 - ease.inCubic(charge)) + 3;
        ctx.strokeStyle = rgba('hot', 0.15 + 0.6 * charge);
        ctx.lineWidth = 1 + 1.5 * charge;
        ctx.beginPath(); ctx.arc(ix, iy, cr, 0, TAU); ctx.stroke();
      }
    }
  }

  function rings(u) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < look.rings; j += 1) {
      const q = progress(u, j * RING_GAP_MS, 620 + j * 130);
      if (q <= 0 || q >= 1) continue;
      const R = reach * 1.08 * Math.pow(0.9, j) * ease.outCubic(q);
      const lw = (16 - j * 4) * Math.pow(1 - q, 1.3) + 1.2;
      const off = 2 + 9 * Math.pow(1 - q, 0.8);
      const a = Math.pow(1 - q, 1.5);
      const outside = (look.swap !== (j % 2 === 1)) ? 'blue' : 'amber';
      const inside = outside === 'blue' ? 'amber' : 'blue';
      const arc = (r, w, style) => {
        ctx.strokeStyle = style; ctx.lineWidth = w;
        ctx.beginPath(); ctx.arc(ix, iy, Math.max(0.1, r), 0, TAU); ctx.stroke();
      };
      arc(R - off * 2.2, lw * 2.4, rgba('hot', a * 0.06));
      arc(R + off, lw * 0.7, rgba(outside, a * 0.9));
      arc(R - off, lw * 0.7, rgba(inside, a * 0.9));
      arc(R, lw * 0.35, rgba('white', a));
    }
  }

  function blast(t) {
    const u = t - T.BANG;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    const fall = 1 - progress(u, 0, FLASH_MS);
    const flash = FLASH_PEAK * fall * fall;
    if (flash > 0.02) { ctx.fillStyle = rgba('hot', flash); ctx.fillRect(0, 0, vw, vh); }
    const bq = progress(u, 0, 260);
    if (bq < 1) glow(ctx, ix, iy, 40 + reach * 0.45 * ease.outExpo(bq), Math.pow(1 - bq, 2.2));
    clear.k = clear.on ? ease.outQuad(progress(u, CLEAR_FROM, CLEAR_MS)) : 0;
    for (let i = 0; i < frags.length; i += 1) {
      const f = frags[i];
      const tau = progress(t, f.t0, f.life);
      if (tau <= 0 || tau >= 1) continue;
      const g = 1 - Math.pow(1 - tau, 2.6);
      const proj = Math.min(PROJ_MAX, 1 / (1 - f.vz * g * 0.85));
      const d = f.dist * g * Math.sqrt(proj);
      const ca = Math.cos(f.a); const sa = Math.sin(f.a);
      m.x = ix + ca * d; m.y = iy + sa * d + look.sag * tau * tau;
      m.rot = f.spin * tau;
      m.sc = f.sc * (0.12 + 0.88 * Math.min(1, tau * 5)) * proj;
      m.k = 1 + 2.4 * Math.pow(1 - tau, 3);
      m.dir = f.a;
      const alpha = (1 - progress(tau, 0.4, 0.6)) * keep(m.x, m.y);
      /* amber-hot as it leaves, cooling to the screen's own colours within the first third */
      piece(shards[f.i], alpha, Math.pow(1 - tau, 3.2));
      const len = (8 + 90 * Math.pow(1 - tau, 2)) * proj;
      batches.add(f.c, proj > 1.6 ? 0 : 1, alpha * 0.8, m.x - ca * len, m.y - sa * len, m.x, m.y);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < sparks.length; i += 1) {
      const p = sparks[i];
      const tau = progress(t, p.t0, p.life);
      if (tau <= 0 || tau >= 1) continue;
      const r = p.R * (1 - Math.pow(1 - tau, 3));
      const len = p.R * 3 * Math.pow(1 - tau, 2) * 0.05 + (p.ember ? 1.2 : 2);
      const ca = Math.cos(p.a); const sa = Math.sin(p.a);
      const sag = p.ember ? -18 * tau : look.sag * 0.5 * tau * tau;
      const twinkle = p.ember ? 0.6 + 0.4 * Math.sin(tau * 40 + p.a * 7) : 1;
      const ex = ix + ca * r; const ey = iy + sa * r + sag;
      batches.add(p.c, p.w, (1 - progress(tau, 0.6, 0.4)) * twinkle * keep(ex, ey),
        ix + ca * Math.max(0, r - len), iy + sa * Math.max(0, r - len) + sag, ex, ey);
    }
    ctx.globalCompositeOperation = 'lighter';
    batches.flush(ctx, dpr);
    rings(u);
  }

  function frame(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, vw, vh);
    if (t < T.BANG) {
      ctx.fillStyle = '#000';
      ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
      if (t < T.IN_END) implode(t);
      hole(t);
    } else if (t < T.END) {
      blast(t);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  frame.keepClear = (box) => {
    if (!box || !(box.width > 0)) return;
    clear.on = true;
    clear.x = box.left + box.width / 2; clear.y = box.top + box.height / 2;
    clear.rx = (box.width / 2) * CLEAR_PAD; clear.ry = (box.height / 2) * CLEAR_PAD;
  };
  return frame;
}
