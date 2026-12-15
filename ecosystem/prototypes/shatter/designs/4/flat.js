/* Design 4, the no-WebGL path: the same break drawn with Canvas 2D. Fewer, larger shards
   (the 'lite' geometry); each one is the screen picture mapped onto its turning corners, a
   rim stroke in amber or blue by which light it faces, and a glint when it faces the lamp.
   Same timeline, same seed, same flights as the WebGL path (geometry.js shardAt). */
import { shardAt, rotate, GRAVITY } from './geometry.js';

const KEY_DIR = [-0.25, -0.85, 0.75];
const FILL_DIR = [0.7, 0.55, 0.45];
const BEAMS = 16;
/* crack bands by distance from the hit (px): [reaches, alpha, line width] */
const CRACK_BANDS = Object.freeze([[90, 0.95, 1.4], [240, 0.6, 1.1], [600, 0.32, 0.9], [Infinity, 0.16, 0.8]]);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); };

/* the affine map that takes source triangle s onto destination triangle d */
function affine(s, d) {
  const [s0, s1, s2] = s; const [d0, d1, d2] = d;
  const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
  if (Math.abs(den) < 1e-6) return null;
  const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den;
  const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
  const c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
  const e = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
  return [a, b, c, e, d0[0] - a * s0[0] - c * s0[1], d0[1] - b * s0[0] - e * s0[1]];
}

export function createFlat({ canvas, shot, shards, dust, pattern, vw, vh, dpr, look, rect }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  const F = look.focal;
  const eye = [vw / 2, vh / 2];
  const keyDir = unit(KEY_DIR); const fillDir = unit(FILL_DIR);
  const keyHalf = unit([keyDir[0], keyDir[1], keyDir[2] + 1]);   // the lamp's glint direction, made once
  const src = shards.map((s) => s.uvs.map((uv) => [uv[0] * shot.width, uv[1] * shot.height]));
  const beams = Array.from({ length: BEAMS }, (_, i) => {
    const a = (i / BEAMS) * Math.PI * 2 + Math.sin(i * 2.3 + pattern.phase[0]) * 0.18;
    return { a, w: 0.03 + 0.05 * (0.5 + 0.5 * Math.sin(i * 1.7 + pattern.phase[1])) };
  });

  const inBox = (x, y, b) => (x > b[0] - 24 && x < b[2] + 24 && y > b[1] - 24 && y < b[3] + 24 ? 1 : 0);

  /* how much of the floodlight's cone a point sits in (the same cone as the WebGL path) */
  const inBeam = (x, y, f) => {
    if (!f.beam) return 0;
    const down = y - f.beamApex;
    if (down <= 0) return 0;
    const hw = Math.max(1, down * f.beamSlope);
    const dx = Math.abs(x - vw / 2);
    const m = dx >= hw ? 0 : (dx <= hw * 0.35 ? 1 : 1 - (dx - hw * 0.35) / (hw * 0.65));
    return m * f.beam * (y > vh * 0.9 ? 0 : 1);
  };

  const project = (p) => {
    const k = F / Math.max(F - p[2], 1);
    return [eye[0] + (p[0] - eye[0]) * k, eye[1] + (p[1] - eye[1]) * k, k];
  };

  function base() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }

  function drawRays(f) {
    if (f.rays <= 0.001 && f.core <= 0.001) return;
    ctx.globalCompositeOperation = 'lighter';
    const reach = f.reach * 3;
    beams.forEach((b, i) => {
      const a = b.a + f.turn;
      const g = ctx.createRadialGradient(f.impact.x, f.impact.y, 10, f.impact.x, f.impact.y, reach);
      const tint = i % 3 === 0 ? look.fillRgb : look.keyRgb;
      g.addColorStop(0, 'rgba(' + tint + ',' + (0.55 * f.rays).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + tint + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(f.impact.x, f.impact.y);
      ctx.lineTo(f.impact.x + Math.cos(a - b.w) * reach, f.impact.y + Math.sin(a - b.w) * reach);
      ctx.lineTo(f.impact.x + Math.cos(a + b.w) * reach, f.impact.y + Math.sin(a + b.w) * reach);
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  /* the hot white point of the hit, over everything */
  function drawFlash(f) {
    const hot = Math.max(f.core, f.flash * 0.8);
    if (hot <= 0.001) return;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(f.impact.x, f.impact.y, 0, f.impact.x, f.impact.y, 140);
    g.addColorStop(0, 'rgba(255, 236, 205,' + Math.min(1, hot).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255, 236, 205, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(f.impact.x - 140, f.impact.y - 140, 280, 280);
    ctx.globalCompositeOperation = 'source-over';
  }

  /* before it lets go: the pane in one piece, with the cracks running out from the hit */
  function drawWhole(f) {
    ctx.drawImage(shot, rect.left, rect.top, rect.width, rect.height);
    if (f.crack <= 0) return;
    ctx.globalCompositeOperation = 'lighter';
    /* bright and thick near the hit, faint far out: cracks, not a wireframe */
    CRACK_BANDS.forEach(([upTo, alpha, width], i) => {
      const from = i ? CRACK_BANDS[i - 1][0] : -1;
      ctx.strokeStyle = 'rgba(255, 226, 170,' + (alpha * f.crack).toFixed(3) + ')';
      ctx.lineWidth = width;
      ctx.beginPath();
      shards.forEach((s) => {
        const d = s.f.dist;
        if (d > f.crackR || d > upTo || d <= from) return;
        const p = s.pts;
        ctx.moveTo(p[0][0] + s.cx, p[0][1] + s.cy); ctx.lineTo(p[1][0] + s.cx, p[1][1] + s.cy); ctx.lineTo(p[2][0] + s.cx, p[2][1] + s.cy); ctx.closePath();
      });
      ctx.stroke();
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawShard(s, i, f) {
    const at = shardAt(s, f.time);
    if (at.z > F * 0.78) return;
    const corners = s.pts.map((q) => {
      const r = rotate([q[0], q[1], 0], s.f.axis, at.angle);
      return project([at.x + r[0], at.y + r[1], at.z + r[2]]);
    });
    const ys = corners.map((c) => c[1]);
    if (Math.min(...ys) > vh + 40) return;
    const n = rotate([0, 0, 1], s.f.axis, at.angle);
    const front = n[2] >= 0;
    const clear = 1 - 0.88 * f.clearK * inBox(at.x, at.y, f.clear);   // glass behind the landed card goes clear
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(corners[0][0], corners[0][1]); ctx.lineTo(corners[1][0], corners[1][1]); ctx.lineTo(corners[2][0], corners[2][1]);
    ctx.closePath();
    ctx.clip();
    const m = affine(src[i], corners);
    if (m) {
      ctx.setTransform(m[0] * dpr, m[1] * dpr, m[2] * dpr, m[3] * dpr, m[4] * dpr, m[5] * dpr);
      ctx.globalAlpha = (front ? f.dim : 0.3) * clear;
      ctx.drawImage(shot, 0, 0);
      ctx.globalAlpha = 1;
      base();
    }
    const nn = front ? n : n.map((x) => -x);
    const beam = inBeam(at.x, at.y, f);
    const spec = (Math.pow(Math.max(0, dot(nn, keyHalf)), 24) + beam * 0.3) * clear;
    if (spec > 0.05) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 230, 190,' + Math.min(0.85, spec).toFixed(3) + ')';
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    const rim = 1 - Math.abs(nn[2]);
    const warm = dot(nn, keyDir) >= dot(nn, fillDir);
    const lit = Math.max(0, warm ? dot(nn, keyDir) : dot(nn, fillDir));
    ctx.strokeStyle = 'rgba(' + (warm ? look.keyRgb : look.fillRgb) + ',' + (Math.min(1, 0.12 + rim * lit * 0.8 + beam * 0.4) * clear).toFixed(3) + ')';
    ctx.lineWidth = 0.75 + rim * 1.5;
    ctx.beginPath();
    ctx.moveTo(corners[0][0], corners[0][1]); ctx.lineTo(corners[1][0], corners[1][1]); ctx.lineTo(corners[2][0], corners[2][1]);
    ctx.closePath();
    ctx.stroke();
  }

  function drawDust(f) {
    if (f.time <= 0) return;
    ctx.globalCompositeOperation = 'lighter';
    dust.forEach((d) => {
      const pt = Math.max(0, f.time - d.delay);
      const life = 1 - pt / d.life;
      if (life <= 0 || f.time < d.delay) return;
      const k = 2.4; const m = (1 - Math.exp(-k * pt)) / k;
      const p = project([d.x + d.vx * m, d.y + d.vy * m + 0.35 * GRAVITY * pt * pt, d.vz * m]);
      const tint = d.tint === 0 ? '255, 242, 220' : (d.tint === 1 ? look.keyRgb : look.fillRgb);
      const size = d.size * p[2];
      ctx.fillStyle = 'rgba(' + tint + ',' + life.toFixed(3) + ')';
      ctx.fillRect(p[0] - size / 2, p[1] - size / 2, size, size);
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  return {
    lost: false,
    draw(f) {
      base();
      ctx.clearRect(0, 0, vw, vh);
      drawRays(f);
      if (f.time <= 0) drawWhole(f);
      else shards.forEach((s, i) => drawShard(s, i, f));
      drawDust(f);
      drawFlash(f);
      return true;
    }
  };
}
