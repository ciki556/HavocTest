/* The orange look (2026-12): from zz-havoc/orange-mocks/motion/shatter-floodlight.js.
   Copied as it is; only colour literals changed, amber/cream -> orange/peach:
     :297-298 rgba(255, 236, 205 -> rgba(255, 219, 205; :312 rgba(255, 226, 170 -> rgba(255, 198, 170;
     :356 rgba(255, 230, 190 -> rgba(255, 208, 190; :381 '255, 242, 220' -> '255, 230, 220'
     (line numbers are Floodlight II's) */
/* HAVOC shatter, Floodlight glass: the geometry, the Canvas 2D path and play(). Registers
   HAVOC_SHATTER 'floodlight' ({ play, budget 2500 }). One of the two personal-best looks: the
   chooser js/motion/shatter-glass.js ('glass') loads it, after js/motion/shatter-floodlight-gl.js
   when the browser has WebGL (window.HAVOC_FLOODLIGHT_GL). Without that file, without WebGL, with
   a tainted snapshot or with opts.gl === false, the same break is drawn in 2D.
   Ported from ecosystem/prototypes/shatter/designs/4 (geometry.js + flat.js + index.js); timings
   and the pb look unchanged, colours from CSS variables (--you, --them, --beam-* in
   css/havoc-shatter.css). Classic script: needs shatter-core.js first. */
(function () {
  'use strict';

  var S = window.HAVOC_SHATTER;
  if (!S) { if (window.console) console.warn('[shatter floodlight] shatter-core.js must load first'); return; }
  if (S.get('floodlight')) return;
  const { createRun, cardIn, snapshot, useCss, supportsWebGL, isSlowDevice, progress, ease, lerp, rng, range, cssVar, toRgb } = S.lib;

  /* ======== from designs/4/geometry.js ======== */

  /* Design 4 geometry: the tempered pane breaks into triangles around the impact.
     Rays leave the impact at seeded angles, rings cross them at seeded radii, each cell is cut into
     triangles (small near the hit, large at the edges). Every shard gets its own flight: a wave
     delay from the hit, a push out and toward you, a spin axis and speed. Same seed + impact =
     the same break; another seed = other rays, rings, cuts and flights.
     All positions are viewport px. No DOM here. */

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
  function buildShards({ seed, impact, rect, kind = 'pb', level = 'full' }) {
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
  function buildDust({ seed, impact, level = 'full' }) {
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
  function rayPattern(seed) {
    const rnd = rng((seed ^ 0xC2B2AE35) >>> 0);
    return Object.freeze({ phase: [rnd() * TAU, rnd() * TAU, rnd() * TAU], turn: range(rnd, -0.25, 0.25) });
  }

  /* JS copy of the shader's flight, for the 2D fallback. pt: seconds since this shard let go. */
  const GRAVITY = 2400;   // px/s2: strong, so the glass is out of the card's way when it lands
  function shardAt(s, t) {
    const pt = Math.max(0, t - s.f.delay);
    return {
      x: s.cx + s.f.vx * pt, y: s.cy + s.f.vy * pt + 0.5 * GRAVITY * pt * pt,
      z: s.f.vz * pt, angle: s.f.spin * pt
    };
  }

  /* Rodrigues rotation of v about the unit axis a by angle t */
  function rotate(v, a, t) {
    const c = Math.cos(t); const s = Math.sin(t);
    const d = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) * (1 - c);
    return [
      v[0] * c + (a[1] * v[2] - a[2] * v[1]) * s + a[0] * d,
      v[1] * c + (a[2] * v[0] - a[0] * v[2]) * s + a[1] * d,
      v[2] * c + (a[0] * v[1] - a[1] * v[0]) * s + a[2] * d
    ];
  }

  /* ======== from designs/4/flat.js ======== */

  /* Design 4, the no-WebGL path: the same break drawn with Canvas 2D. Fewer, larger shards
     (the 'lite' geometry); each one is the screen picture mapped onto its turning corners, a
     rim stroke in amber or blue by which light it faces, and a glint when it faces the lamp.
     Same timeline, same seed, same flights as the WebGL path (geometry.js shardAt). */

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

  function createFlat({ canvas, shot, shards, dust, pattern, vw, vh, dpr, look, rect }) {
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
      g.addColorStop(0, 'rgba(255, 219, 205,' + Math.min(1, hot).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255, 219, 205, 0)');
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
        ctx.strokeStyle = 'rgba(255, 198, 170,' + (alpha * f.crack).toFixed(3) + ')';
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
        ctx.fillStyle = 'rgba(255, 208, 190,' + Math.min(0.85, spec).toFixed(3) + ')';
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
        const tint = d.tint === 0 ? '255, 230, 220' : (d.tint === 1 ? look.keyRgb : look.fillRgb);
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

  /* ======== from designs/4/index.js ======== */

  /* Design 4: Floodlight glass. The screen is a pane of tempered glass under a stadium floodlight.
     A glint runs over it, the pane bows in at the hit, cracks race out, a short freeze (hit-stop),
     then it bursts into triangles that spin in real 3D, each catching amber and blue rim light.
     A short burst of light comes through the hole and glass dust flies; shards near you go soft
     (depth of field). Then the floodlight clunks on: glass and dust that cross its beam light up,
     the rest falls out of frame, and the card lands in the beam (glass behind it goes clear).
     WebGL draws it (gl.js); without WebGL, Canvas 2D draws the same break (flat.js).
     opts.gl === false forces the 2D path. */

  const meta = Object.freeze({ name: 'floodlight', budget: 2500, centered: false });

  /* the timeline, ms from begin() */
  const T = Object.freeze({
    sheen: 0,          // a glint runs over the pane
    dent: 30,          // the pane bows in
    impact: 130,       // the hit: flash, cracks race out, shake
    crackRun: 80,      // how long the cracks take to reach the edges
    release: 220,      // after the hit-stop the glass lets go
    bg: 220,           // the rest of the page goes black over this long
    cone: 430,         // the floodlight clunks on while the glass is still in the air
    coneMs: 420,       // the flicker's length
    card: 640,         // the card lands in the beam
    clearMs: 180,      // glass behind the card goes clear over this long, so the words read
    glOut: 860,        // the break fades ...
    glOutMs: 280,      // ... over this long
    settleMin: 1540
  });
  /* the floodlight's flicker (opacity keyframes): the CSS lamp and the light on the glass share it */
  const FLICK = Object.freeze([[0, 0], [0.12, 0.9], [0.24, 0.15], [0.4, 1], [0.55, 0.72], [1, 1]]);
  const NO_BOX = Object.freeze([0, 0, 0, 0]);
  const MAX_PIXELS = 3.3e6;     // a canvas never draws more than this many pixels
  const THICK_PX = 3.5;           // tempered glass, seen edge on
  const DENT_PX = 14;
  const SHAKE_PX = 9;
  const BEAM_SLOPE = 0.404;       // tan(22 deg): the CSS cone's half angle (.fl4-cone)
  const BEAM_APEX = -0.06;       // the cone's apex, as a share of the screen height above the top
  const FILL_VAR = ['--beam-fill-rgb', '86, 104, 159'];   // the blue rim light on the glass (WebGL)

  /* the personal-best look (the prototype's pb look); colours from the CSS variables at play time */
  function looks(run) {
    const c = run.colors;
    const focal = Math.max(run.vw, run.vh) * 1.15;
    const fillGl = toRgb(cssVar(FILL_VAR[0], FILL_VAR[1])) || FILL_VAR[1];
    return Object.freeze({ keyRgb: c.youRgb, fillRgb: c.themRgb, keyGl: c.youRgb, fillGl, focal, rays: 0.9, split: 0 });
  }

  function wantsGl(run, shot) {
    return run.opts.gl !== false && !shot.tainted && Boolean(window.HAVOC_FLOODLIGHT_GL) && supportsWebGL();
  }

  /* the flicker's level at p (0..1 through it), the same curve the CSS lamp runs */
  function flickAt(p) {
    for (let i = 1; i < FLICK.length; i += 1) {
      const [p1, v1] = FLICK[i];
      if (p <= p1) {
        const [p0, v0] = FLICK[i - 1];
        return lerp(v0, v1, (p - p0) / (p1 - p0));
      }
    }
    return 1;
  }

  /* every uniform of frame t (ms from begin) */
  function frameAt(t, run, look, pattern, reach, box = NO_BOX) {
    const crackP = progress(t, T.impact, T.crackRun);
    const after = t - T.release;
    const flash = t < T.impact ? 0 : 1.7 * Math.exp(-(t - T.impact) / 60);
    /* light through the hole: a short burst, gone before the card lands */
    const rays = after <= 0 ? 0
      : look.rays * ease.outCubic(progress(after, 0, 70)) * (1 - ease.outQuad(progress(after, 50, 420)));
    return {
      time: after / 1000,
      impact: run.impact,
      sheen: lerp(-0.35, 1.7, ease.inOutCubic(progress(t, T.sheen, T.impact + 20))),
      dent: t < T.release ? DENT_PX * ease.inCubic(progress(t, T.dent, T.impact - T.dent)) : 0,
      thick: t < T.impact ? 0 : THICK_PX,
      crack: t < T.impact ? 0 : lerp(1, 0.14, ease.outQuad(progress(after, 0, 200))),
      crackR: reach * ease.outQuart(crackP) + 1,
      flash,
      core: after <= 0 ? 0 : 1.4 * Math.exp(-after / 170),
      rays,
      reach: 160 + 420 * ease.outCubic(progress(after, 0, 360)),
      turn: pattern.turn * (t / 1000),
      dim: lerp(1, 0.74, progress(after, 0, 420)),
      beam: flickAt(progress(t, T.cone, T.coneMs)) * (t >= T.cone ? 1 : 0),
      clear: box,
      clearK: ease.outQuad(progress(t, T.card, T.clearMs)),
      beamApex: run.vh * BEAM_APEX,
      beamSlope: BEAM_SLOPE,
      split: look.split
    };
  }

  /* the push-in before the hit, then the shake: on the whole break layer */
  function shakeFrames(run) {
    const r = run.rnd;
    const frames = [
      { transform: 'scale(1)', offset: 0 },
      { transform: 'scale(0.984)', offset: T.impact / 600, easing: 'cubic-bezier(.2, 0, .2, 1)' }
    ];
    const steps = 7;
    for (let i = 1; i <= steps; i += 1) {
      const a = SHAKE_PX * Math.pow(1 - i / (steps + 1), 1.6);
      const ang = r() * Math.PI * 2;
      frames.push({
        transform: 'translate3d(' + (Math.cos(ang) * a).toFixed(1) + 'px,' + (Math.sin(ang) * a).toFixed(1) + 'px,0) scale(' + (1 + 0.012 * (1 - i / steps)).toFixed(4) + ')',
        offset: (T.impact + i * 32) / 600
      });
    }
    frames.push({ transform: 'none', offset: 1 });
    return frames;
  }

  function floodlight(run) {
    const make = (cls) => {
      const n = document.createElement('span');
      n.className = cls;
      n.setAttribute('aria-hidden', 'true');
      return n;
    };
    const parts = { cone: make('fl4-cone'), lamp: make('fl4-lamp'), streak: make('fl4-streak'), floor: make('fl4-floor') };
    run.root.insertBefore(parts.floor, run.pool);
    run.root.insertBefore(parts.cone, run.pool);
    run.root.insertBefore(parts.lamp, run.pool.nextSibling);
    run.root.insertBefore(parts.streak, parts.lamp.nextSibling);
    return parts;
  }

  /* the floodlight clunks on: a flicker, then full */
  function lightOn(run, parts) {
    const a = (el, frames, o) => run.bag.anim(el, frames, o);
    const flick = FLICK.map(([offset, opacity]) => ({ opacity, offset }));
    a(parts.lamp, flick, { duration: T.coneMs, delay: T.cone });
    a(parts.streak, [{ opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'scaleX(1.15)', offset: 0.4 }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 520, delay: T.cone + 40, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    a(parts.cone, flick.map((f) => Object.assign({}, f, { transform: 'scaleY(' + (0.92 + 0.08 * f.opacity).toFixed(3) + ')' })), { duration: T.coneMs, delay: T.cone });
    a(parts.floor, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 520, delay: T.card + 60, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  }

  /* the card and its buttons at rest (measured before their entrance starts), as [x0, y0, x1, y1] px */
  function cardBox(run) {
    const rects = [run.card.card, run.card.actions].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
    if (!rects.length) return NO_BOX;
    return Object.freeze([
      Math.min(...rects.map((r) => r.left)), Math.min(...rects.map((r) => r.top)),
      Math.max(...rects.map((r) => r.right)), Math.max(...rects.map((r) => r.bottom))
    ]);
  }

  function canvasSize(run) {
    const px = run.vw * run.vh;
    return Math.min(run.dpr, Math.sqrt(MAX_PIXELS / px));
  }

  async function prepare(run) {
    const dpr = canvasSize(run);
    const shot = await snapshot(run.target, { dpr: Math.min(2, run.dpr), bag: run.bag });
    const canvas = run.bag.canvas(run.vw, run.vh, dpr);
    const look = looks(run);
    const pattern = rayPattern(run.seed);
    const base = { seed: run.seed, impact: run.impact, rect: shot.rect, kind: 'pb' };
    const common = { bag: run.bag, canvas, shot: shot.canvas, pattern, vw: run.vw, vh: run.vh, dpr, look, rect: shot.rect };
    let painter = null;
    let level = 'full';
    if (wantsGl(run, shot)) {
      try {
        const shards = buildShards(Object.assign({ level: 'full' }, base));
        painter = window.HAVOC_FLOODLIGHT_GL.createGl(Object.assign({ shards, gravity: GRAVITY, dust: buildDust({ seed: run.seed, impact: run.impact, level: isSlowDevice() ? 'lite' : 'full' }) }, common));
      } catch (e) {
        console.warn('[shatter floodlight] WebGL did not start; drawing in 2D', e);
        painter = null;
      }
    }
    if (!painter) {
      level = 'lite';
      const ctxCanvas = run.bag.canvas(run.vw, run.vh, dpr);   // a canvas that had a webgl try cannot give 2D
      canvas.remove();
      painter = createFlat(Object.assign({}, common, {
        canvas: ctxCanvas,
        shards: buildShards(Object.assign({ level: 'lite' }, base)),
        dust: buildDust({ seed: run.seed, impact: run.impact, level: 'lite' })
      }));
      return { painter, canvas: ctxCanvas, look, pattern, rect: shot.rect, level };
    }
    return { painter, canvas, look, pattern, rect: shot.rect, level };
  }

  async function play(target, opts = {}) {
    const run = createRun(target, opts, meta);
    if (run.reduced) return run.still();
    await useCss(S.CSS);
    let scene;
    try {
      scene = await prepare(run);
    } catch (e) {
      console.warn('[shatter floodlight] the break could not be built; showing the card', e);
      return run.still();
    }
    const { painter, canvas, look, pattern, rect } = scene;
    const reach = Math.hypot(rect.width, rect.height);
    const back = document.createElement('span');
    back.className = 'fl4-back';
    back.style.cssText = 'left:' + rect.left + 'px;top:' + rect.top + 'px;width:' + rect.width + 'px;height:' + rect.height + 'px';
    run.fx.append(back, canvas);
    const parts = floodlight(run);
    run.root.dataset.renderer = scene.level === 'full' ? 'webgl' : '2d';
    const first = frameAt(0, run, look, pattern, reach);
    if (painter.warm) painter.warm(first); else painter.draw(first);   // shaders and texture warm before the first frame

    run.begin();
    const box = cardBox(run);
    const fxOrigin = (run.impact.x).toFixed(1) + 'px ' + (run.impact.y).toFixed(1) + 'px';
    run.fx.style.transformOrigin = fxOrigin;
    run.bag.add(() => { run.fx.style.transformOrigin = ''; });
    run.bag.anim(run.fx, shakeFrames(run), { duration: 600 });
    run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: T.bg, delay: T.release, easing: 'ease-out' });
    run.bag.anim(canvas, [{ opacity: 1 }, { opacity: 0 }], { duration: T.glOutMs, delay: T.glOut, easing: 'ease-in' });
    lightOn(run, parts);
    const end = cardIn(run, T.card);
    const last = T.glOut + T.glOutMs;
    run.bag.loop((t) => {
      if (!painter.draw(frameAt(t, run, look, pattern, reach, box))) return false;
      return t < last;
    });
    run.bag.timeout(() => run.settle(), Math.max(end, T.settleMin) + 40);
    return run.done;
  }

  S.register('floodlight', { play, budget: meta.budget, centered: meta.centered });
})();
