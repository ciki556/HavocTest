/* Design 1 scene: draws one frame of the break on the fx canvas.
   Before the burst: the screen, the obsidian spreading out of the punch, the dented cells with
   molten light in the gaps, glowing cracks that pulse. After it: the cells as 3D shards (a face
   from the atlas, lit thickness edges, a glint, motion-blur ghosts), sorted far to near.
   Projection: a shard at depth z is drawn at scale F / (F - z) about the impact point. */
import { clamp, ease, progress, lerp } from '../../stage/lib.js';

const F = 820;                       // focal length (px): z = F would sit on the lens
const Z_MAX = F * 0.86;              // a shard never comes closer than this
const DENT = 58;                     // px the punch pushes the middle in
const LIGHT = Object.freeze({ x: -0.5, y: -0.72, z: 0.48 });
const LXY = Object.freeze({ x: -0.57, y: -0.82 });
const HALF = (() => { const z = LIGHT.z + 1; const l = Math.hypot(LIGHT.x, LIGHT.y, z); return { x: LIGHT.x / l, y: LIGHT.y / l, z: z / l }; })();
const CRACK_GROW = 0.14;             // each crack opens over this part of the spread
const GHOST_PX = 5;                  // a shard that moved more than this since the last frame leaves a ghost
const DENT_MS = 70;                  // the punch pushes the middle in over this long (outBack)
const SHIVER_MS = 120;               // the cells shiver this long before the burst
const SWEEP_MS = 300;                // the glint runs across the glass this long after the hit-stop
const SWEEP_W = 280;                 // px (in x + y) the glint band is wide
const RING_MS = 300;                 // the shock rings (punch and burst) grow out over this long
const BLOOM_COOL = 150;              // anim ms: the glow behind the burst fades this fast
const FLASH_HOT_MS = 34;             // the first two frames of the punch flash are white hot
const SHARD_FADE_AT = 40;            // ms after the card starts that the shards begin to fade
const SHARD_FADE_MS = 300;           // and they are gone this long after, so the card reads clean

function tracePts(g, pts) {
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i].x, pts[i].y);
  g.closePath();
}

/* a crack drawn from its start up to fraction f of its length */
function partial(g, e, f) {
  let left = e.len * f;
  g.moveTo(e.pts[0].x, e.pts[0].y);
  for (let i = 1; i < e.pts.length && left > 0; i += 1) {
    const a = e.pts[i - 1]; const b = e.pts[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const k = Math.min(1, left / Math.max(d, 1e-6));
    g.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
    left -= d;
  }
}

export function createScene(o) {
  let g = o.g;
  const { bag, dpr, web, shot, atlas, dots, look, T, vw, vh, slow } = o;
  const c = web.c; const R = web.R; const rect = shot.rect;
  const lastBand = Math.max(1, web.rings - 2);
  const bands = [];
  web.edges.forEach((e) => { (bands[e.band] = bands[e.band] || []).push(e); });
  const shards = atlas.shards.map((s, i) => Object.assign({ i, prev: [0, 0, 0, 0, 0, 0], hasPrev: false, z: 0,
    buf: s.local.map(() => ({ x: 0, y: 0 })) }, s));
  const MID = [0, 0, 0, 0, 0, 0];      // the halfway ghost matrix (reused every frame)
  const radius = shards.map((s) => Math.max(...s.local.map((p) => Math.hypot(p.x, p.y))));

  /* heat of the molten light: two pulses after the punch, a swell into the burst, then it cools */
  function heat(a) {
    if (a < T.HIT) return 0;
    if (a >= T.BURST) return Math.exp(-(a - T.BURST) / 260);
    const pulse = 0.5 - 0.5 * Math.cos((a - T.HIT) / T.PULSE * Math.PI * 2);
    return 0.62 + 0.3 * pulse + 0.55 * ease.inQuad(progress(a, T.BURST - 170, 170));
  }
  const spread = (a) => (a < T.HIT ? 0 : 0.34 + 0.66 * ease.outCubic(progress(a, T.HIT, T.SPREAD)));
  const front = (a) => (a < T.HIT ? 0 : lerp(110, R, ease.outQuart(progress(a, T.HIT, T.SPREAD + 40))));

  /* where a shard is at anim time a (3D, before projection) */
  function pose(sh, a) {
    const f = sh.cell.fly; const fall = Math.exp(-sh.cell.band * 0.8);
    const charge = ease.inQuad(progress(a, 0, T.HIT));
    const dent = a < T.HIT ? 0 : ease.outBack(progress(a, T.HIT, DENT_MS));
    const p = { x: sh.cell.cx, y: sh.cell.cy, z: a < T.HIT ? 7 * fall * charge : -DENT * fall * dent,
      theta: f.tilt0 * dent, phi: Math.atan2(f.uy, f.ux) + Math.PI, rz: 0 };
    const shiver = progress(a, T.BURST - SHIVER_MS, SHIVER_MS);
    if (shiver > 0 && a < T.BURST) p.rz = Math.sin(a * 0.11 + sh.i * 1.7) * 0.018 * shiver;
    const u = Math.max(0, a - T.BURST - f.delay) / 1000;
    if (u > 0) {
      p.x += f.ux * f.speed * u;
      p.y += f.uy * f.speed * u + f.lift * u + (f.back ? 900 : 180) * u * u;
      p.z = Math.min(Z_MAX, p.z + f.vz * u * (1 + u * 1.4));
      p.theta += f.spin * u; p.phi += f.turn * u; p.rz += f.roll * u;
    }
    return p;
  }

  /* the 2x2 face matrix, the screen centre and the lit normal of a pose */
  function project(p) {
    const s = F / (F - p.z);
    const cp = Math.cos(p.phi); const sp = Math.sin(p.phi); const ct = Math.cos(p.theta); const st = Math.sin(p.theta);
    const k = ct - 1;
    const t00 = 1 + k * cp * cp; const t01 = k * cp * sp; const t11 = 1 + k * sp * sp;
    const cr = Math.cos(p.rz); const sr = Math.sin(p.rz);
    let nx = cr * st * cp - sr * st * sp; let ny = sr * st * cp + cr * st * sp; let nz = ct;
    const back = nz < 0;
    if (back) { nx = -nx; ny = -ny; nz = -nz; }
    return {
      s, back, nx, ny, nz,
      m: [s * (cr * t00 - sr * t01), s * (sr * t00 + cr * t01), s * (cr * t01 - sr * t11), s * (sr * t01 + cr * t11),
        c.x + (p.x - c.x) * s, c.y + (p.y - c.y) * s]
    };
  }

  function face(sh, m, alpha) {
    g.globalAlpha = alpha;
    g.setTransform(dpr * m[0], dpr * m[1], dpr * m[2], dpr * m[3], dpr * m[4], dpr * m[5]);
    const b = sh.box;
    g.drawImage(atlas.atlas, sh.sx, sh.sy, sh.sw, sh.sh, b.x - sh.cell.cx, b.y - sh.cell.cy, b.w, b.h);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* one shard: ghosts, lit side walls, the face, a glint, fog when it falls back */
  function drawShard(sh, p, pr, hot, alpha) {
    const m = pr.m;
    const pts = sh.buf;
    for (let i = 0; i < pts.length; i += 1) {
      const q = sh.local[i];
      pts[i].x = m[4] + m[0] * q.x + m[2] * q.y; pts[i].y = m[5] + m[1] * q.x + m[3] * q.y;
    }
    if (sh.hasPrev && !slow && pr.s < 2) {
      const pm = sh.prev;
      const moved = Math.hypot(pm[4] - m[4], pm[5] - m[5]);
      if (moved > GHOST_PX) {
        face(sh, pm, alpha * 0.22);
        for (let i = 0; i < 6; i += 1) MID[i] = (pm[i] + m[i]) / 2;
        face(sh, MID, alpha * 0.4);
      }
    }
    const th = sh.cell.fly.thick * pr.s;
    const ox = -pr.nx * th; const oy = -pr.ny * th;
    if (Math.abs(ox) + Math.abs(oy) > 0.4) {
      const rx = m[4] - c.x; const ry = m[5] - c.y; const rl = Math.hypot(rx, ry) || 1;
      for (let i = 0; i < pts.length; i += 1) {
        const A = pts[i]; const B = pts[(i + 1) % pts.length];
        let ex = B.y - A.y; let ey = A.x - B.x; const el = Math.hypot(ex, ey) || 1;
        ex /= el; ey /= el;
        if (ex * ((A.x + B.x) / 2 - m[4]) + ey * ((A.y + B.y) / 2 - m[5]) < 0) { ex = -ex; ey = -ey; }
        if (ex * ox + ey * oy <= 0) continue;
        const key = Math.max(0, ex * LXY.x + ey * LXY.y);
        const molten = Math.max(0, -(ex * rx + ey * ry) / rl) * hot;
        const cold = (1 - key) * look.coldRim * (1 - Math.min(1, molten * 2));
        const lit = key * key;
        g.fillStyle = 'rgb(' + Math.min(255, 10 + lit * 95 + molten * 250 + cold * 60 | 0) + ',' +
          Math.min(255, 9 + lit * 88 + molten * 120 + cold * 80 | 0) + ',' + Math.min(255, 12 + lit * 84 + molten * 26 + cold * 170 | 0) + ')';
        g.globalAlpha = alpha;
        g.beginPath();
        g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(B.x + ox, B.y + oy); g.lineTo(A.x + ox, A.y + oy);
        g.closePath();
        g.fill();
        if (lit > 0.25) {
          g.strokeStyle = 'rgba(255, 248, 236,' + (lit * 0.8).toFixed(3) + ')';
          g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
        }
      }
    }
    face(sh, m, alpha);
    const spec = Math.pow(Math.max(0, pr.nx * HALF.x + pr.ny * HALF.y + pr.nz * HALF.z), 30);
    if (pr.back || spec > 0.04 || p.z < -40) {
      tracePts(g, pts);
      if (pr.back) { g.globalAlpha = alpha * 0.45; g.fillStyle = '#000'; g.fill(); }
      if (p.z < -40) { g.globalAlpha = alpha * clamp(-p.z / 700, 0, 0.85); g.fillStyle = '#000'; g.fill(); }
      if (spec > 0.04) {
        g.globalCompositeOperation = 'lighter';
        const r = radius[sh.i] * pr.s; const sweep = (pr.nx - pr.ny) * r * 1.6;
        const band = g.createLinearGradient(m[4] - r + sweep, m[5] - r, m[4] + r + sweep, m[5] + r);
        band.addColorStop(0.3, 'rgba(255,255,255,0)');
        band.addColorStop(0.5, look.glint);
        band.addColorStop(0.7, 'rgba(255,255,255,0)');
        g.globalAlpha = alpha * Math.min(1, spec * 1.2);
        g.fillStyle = band;
        g.fill();
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 6; i += 1) sh.prev[i] = m[i];
    sh.hasPrev = true;
  }

  /* the cracks opened up to spread P; passes 0-1 are the molten glow, 2 the hot core */
  function strokeCracks(x, P, from, to) {
    x.globalCompositeOperation = 'lighter';
    x.lineCap = 'round'; x.lineJoin = 'round';
    const passes = [[5.5, 'rgba(' + look.molten + ', .13)'], [2.2, 'rgba(' + look.molten + ', .5)'], [0.7, 'rgba(255, 242, 220, .9)']];
    bands.forEach((list, k) => {
      if (!list) return;
      const out = clamp(k / lastBand, 0, 1);
      [true, false].forEach((ray) => {
        const w = lerp(4.6, 1.2, out) * (ray ? 1 : 0.55);
        passes.forEach(([mul, col], n) => {
          if (n < from || n > to) return;
          x.globalAlpha = n < 2 ? Math.pow(1 - out * 0.85, 1.6) : 1 - out * 0.4;
          x.beginPath();
          list.forEach((e) => {
            if (e.ray !== ray) return;
            const f = clamp((P - e.t0) / CRACK_GROW, 0, 1);
            if (f > 0) partial(x, e, f);
          });
          x.lineWidth = Math.max(n === 2 ? 0.6 : 1, w * mul * (n === 0 && k < 3 ? 1.6 : 1));
          x.strokeStyle = col;
          x.stroke();
        });
      });
    });
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
  }

  /* layers drawn once before the run (a frame then only copies them) */
  function layer(scale) {
    const cv = bag.canvas(vw, vh, scale);
    const x = cv.getContext('2d');
    x.setTransform(scale, 0, 0, scale, 0, 0);
    return { cv, x };
  }
  const glowL = layer(Math.max(0.5, dpr * 0.5));
  strokeCracks(glowL.x, 2, 0, 1);
  const coreL = layer(dpr);
  strokeCracks(coreL.x, 2, 2, 2);
  const magmaL = layer(0.25);
  {
    const m = magmaL.x; const grad = m.createRadialGradient(c.x, c.y, 0, c.x, c.y, R * 0.8);
    grad.addColorStop(0, 'rgba(255, 236, 200, .95)');
    grad.addColorStop(0.08, 'rgba(' + look.molten + ', .8)');
    grad.addColorStop(0.4, 'rgba(' + look.molten + ', .25)');
    grad.addColorStop(1, 'rgba(' + look.molten + ', 0)');
    m.fillStyle = grad;
    m.fillRect(rect.left, rect.top, rect.width, rect.height);
  }
  const dentL = layer(dpr);

  function copy(l, alpha, op) {
    if (alpha <= 0.005) return;
    g.globalAlpha = Math.min(1, alpha);
    g.globalCompositeOperation = op || 'source-over';
    g.drawImage(l.cv, 0, 0, vw, vh);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /* the glow layer shown out to the cracks' reach, the hot cores stroked live while they open */
  function drawCracks(a, fade) {
    const P = spread(a); const h = heat(a);
    if (P >= 1) { copy(glowL, h * fade, 'lighter'); copy(coreL, fade, 'lighter'); return; }
    const reach = R * Math.pow(clamp((P - 0.08) / 0.7, 0, 1), 4 / 3) + 24;
    g.save();
    g.beginPath(); g.arc(c.x, c.y, reach, 0, Math.PI * 2); g.clip();
    copy(glowL, h * fade, 'lighter');
    g.restore();
    g.globalAlpha = fade;
    strokeCracks(g, P, 2, 2);
  }

  /* the molten light under the glass (seen in the gaps) and the crushed core */
  function drawMagma(a, h) { copy(magmaL, h); }

  function bloom(x, y, r, alpha, dot) {
    if (alpha <= 0.01) return;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(dot, x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  function clipRect() { g.beginPath(); g.rect(rect.left, rect.top, rect.width, rect.height); g.clip(); }

  /* before the burst: the screen, the obsidian front, dented cells, cracks, the core */
  function webPhase(a, t) {
    const charge = ease.inCubic(progress(a, 0, T.HIT));
    const fr = front(a);
    g.save();
    clipRect();
    if (fr < R * 1.02) {
      const k = 1 - 0.03 * charge;
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * c.x * (1 - k), dpr * c.y * (1 - k));
      g.drawImage(shot.canvas, rect.left, rect.top, rect.width, rect.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (charge > 0) {
        g.fillStyle = 'rgba(0,0,0,' + (0.32 * charge).toFixed(3) + ')';
        g.fillRect(rect.left, rect.top, rect.width, rect.height);
        const v = g.createRadialGradient(c.x, c.y, 20, c.x, c.y, R);
        v.addColorStop(0, 'rgba(0,0,0,0)');
        v.addColorStop(0.35, 'rgba(0,0,0,' + (0.12 * charge).toFixed(3) + ')');
        v.addColorStop(1, 'rgba(0,0,0,' + (0.78 * charge).toFixed(3) + ')');
        g.fillStyle = v;
        g.fillRect(rect.left, rect.top, rect.width, rect.height);
      }
    }
    if (a >= T.HIT) {
      g.save();
      g.beginPath(); g.arc(c.x, c.y, fr, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#000'; g.fillRect(rect.left, rect.top, rect.width, rect.height);
      const h = heat(a);
      drawMagma(a, h);
      if (a >= T.HIT + DENT_MS && a < T.BURST - SHIVER_MS) copy(dentL, 1);
      else for (let i = 0; i < shards.length; i += 1) { const p = pose(shards[i], a); drawShard(shards[i], p, project(p), h, 1); }
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(255, 238, 210,' + (0.65 + 0.35 * h).toFixed(3) + ')';
      tracePts(g, web.core); g.fill();
      g.globalCompositeOperation = 'source-over';
      drawSweep(t);
      g.restore();
      drawCracks(a, 1);
      if (fr < R) {
        g.globalCompositeOperation = 'lighter';
        g.lineWidth = 10; g.strokeStyle = 'rgba(' + look.molten + ', .22)';
        g.beginPath(); g.arc(c.x, c.y, fr, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 2; g.strokeStyle = 'rgba(255, 236, 205, .55)'; g.stroke();
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.restore();
    if (a < T.HIT) {
      bloom(c.x, c.y, 4 + 34 * charge, charge, dots[0]);
      streak(c.x, c.y, 30 + 150 * charge, 0.8 * charge);
    } else bloom(c.x, c.y, 90 + 40 * heat(a), 0.55 * heat(a), dots[1]);
    shockRing(progress(t, T.HIT + T.STOP, RING_MS), 30, 320, 0.7);
  }

  /* a wide thin lens streak through the impact (the dot stretched flat) */
  function streak(x, y, half, alpha) {
    if (alpha <= 0.01) return;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(dots[0], x - half, y - half * 0.035, half * 2, half * 0.07);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /* a bright ring running out of the impact (w: 0..1 of its life) */
  function shockRing(w, r0, dist, alpha) {
    if (w <= 0 || w >= 1) return;
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 3 * (1 - w) + 0.5;
    g.strokeStyle = 'rgba(255, 228, 190,' + (alpha * (1 - w)).toFixed(3) + ')';
    g.beginPath(); g.arc(c.x, c.y, r0 + ease.outCubic(w) * dist, 0, Math.PI * 2); g.stroke();
    g.globalCompositeOperation = 'source-over';
  }

  /* a glossy glint that sweeps across the black glass once, right after the hit-stop */
  function drawSweep(t) {
    const w = progress(t, T.HIT + T.STOP, SWEEP_MS);
    if (w <= 0 || w >= 1) return;
    /* a strip where x + y runs from k0 to k1, filled only there (not the whole screen) */
    const top = rect.top; const bottom = rect.top + rect.height;
    const k0 = rect.left + top - SWEEP_W + ease.inOutCubic(w) * (rect.width + rect.height + SWEEP_W);
    const k1 = k0 + SWEEP_W;
    const band = g.createLinearGradient(k0 - top, top, k0 - top + SWEEP_W / 2, top + SWEEP_W / 2);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, 'rgba(255, 244, 228, .16)');
    band.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = band;
    g.beginPath();
    g.moveTo(k0 - top, top); g.lineTo(k1 - top, top); g.lineTo(k1 - bottom, bottom); g.lineTo(k0 - bottom, bottom);
    g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-over';
  }

  /* after the burst: shards fly, sorted far to near */
  function burstPhase(a) {
    const h = heat(a);
    const glow = Math.exp(-(a - T.BURST) / BLOOM_COOL);
    bloom(c.x, c.y, 160 + 220 * (1 - glow), 0.75 * glow, dots[1]);
    shockRing(progress(a, T.BURST, RING_MS), 60, Math.max(vw, vh) * 0.7, 0.55);
    const crackFade = 1 - progress(a, T.BURST, 90);
    if (crackFade > 0) { g.save(); clipRect(); drawMagma(a, h * 0.8 * crackFade); g.restore(); }
    const list = [];
    for (let i = 0; i < shards.length; i += 1) {
      const sh = shards[i]; const p = pose(sh, a); const pr = project(p);
      const alpha = (1 - clamp((pr.s - 1.9) / 1.5, 0, 1)) * (1 - progress(a, T.CARD - T.STOP + SHARD_FADE_AT, SHARD_FADE_MS));
      const r = radius[i] * pr.s;
      if (alpha <= 0.01 || pr.m[4] + r < -40 || pr.m[4] - r > vw + 40 || pr.m[5] + r < -40 || pr.m[5] - r > vh + 40) { sh.hasPrev = false; continue; }
      list.push({ sh, p, pr, alpha });
    }
    list.sort((x, y) => x.p.z - y.p.z);
    list.forEach((it) => drawShard(it.sh, it.p, it.pr, h, it.alpha));
    if (crackFade > 0) { g.save(); clipRect(); drawCracks(a, crackFade); g.restore(); }
  }

  /* t: real ms, a: anim ms (held during the hit-stop) */
  function draw(t, a) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (a < T.BURST) webPhase(a, t); else burstPhase(a);
    const flash = t < T.HIT ? 0 : (t < T.HIT + T.STOP ? (t < T.HIT + FLASH_HOT_MS ? 2 : 0.55) : 0.55 * (1 - progress(t, T.HIT + T.STOP, 140)));
    const pop = a >= T.BURST ? 0.5 * (1 - progress(a, T.BURST, 120)) : 0;
    const fl = Math.max(flash, pop);
    if (fl > 0) {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(' + look.flash + ',' + (0.24 * fl).toFixed(3) + ')';
      g.fillRect(0, 0, vw, vh);
      g.globalCompositeOperation = 'source-over';
      bloom(c.x, c.y, 70 + 70 * Math.min(1, fl), 0.85 * Math.min(1, fl), dots[0]);
      streak(c.x, c.y, vw * 0.6 * Math.min(1, fl), 0.9 * Math.min(1, fl));
    }
  }

  /* the held dent, drawn once into its layer with the same shard code */
  {
    const keep = g;
    g = dentL.x;
    const a = T.HIT + DENT_MS;
    shards.forEach((sh) => { const p = pose(sh, a); drawShard(sh, p, project(p), heat(a), 1); sh.hasPrev = false; });
    g = keep;
  }

  return { draw, heat };
}
