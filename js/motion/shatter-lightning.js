/* HAVOC shatter effect "lightning" (design 2, Lightning split): the rank-up moment.
   Ported from ecosystem/prototypes/shatter/designs/2 (index.js, fx.js, geometry.js) as one classic
   script. Needs js/motion/shatter-core.js first; registers itself as HAVOC_SHATTER 'lightning'.

   A bolt feels its way down from the top (a stepped leader, with two warning flickers and static
   crackling round the impact), then strikes (one hard frame and a short freeze). One long jagged
   fault races out from the strike and the screen splits in two along it: the halves are blown
   apart and swing back into the dark, lit on their broken edges, while white-hot sparks spray out,
   fall and bounce. A core of light blooms in the gap, a shockwave ring goes out, and the card rises
   out of the core. Crackles keep hopping along the screen's edges and then the card's for a while.

   Colours: the moment's own colour (opts.color, or opts.rank: the NEW rank's --rank-<key> and
   --rank-<key>-hot from css/havoc-shatter.css, read by the core) for the bolt, branches, sparks,
   fault, halves' edges, beams, ring and core. The cores stay white-hot, so a dark rank still reads.
   Without a colour: the app's --them (bolt) and --you (light), as in the prototype.

   Longer than the prototype (2.08 s): timeline in ms
     0-600 stepped leader (screen dims), warning flickers at 200 and 380, static at the impact
     600 strike (hard frame), 600-690 freeze (the fault races out), 690 split and shake
     690-1450 the halves fly and fade, 1240 the shockwave(s), 1300 the card rises out of the core
     1450 the card's pool of light, 1450-3050 lingering arcs (screen edges, then the card's edge)
     3300 settled.
   Canvas 2D and DOM moved with transform and opacity only. Every canvas, timer, frame loop and
   animation goes through run.bag, so the core releases them when it settles. */
(function () {
  'use strict';

  const S = window.HAVOC_SHATTER;
  if (!S) { if (window.console) console.warn('[shatter] lightning: load js/motion/shatter-core.js first'); return; }
  if (S.get('lightning')) return;
  const lib = S.lib;
  const { rng, range, clamp, lerp, progress, ease, capDpr, isSlowDevice, mixRgb } = lib;

  const NAME = 'lightning';
  const BUDGET = 3600;            // the core settles it for us after BUDGET + 1000 ms if we never do

  const T = Object.freeze({
    flickers: Object.freeze([200, 380]), strike: 600, split: 690, shakeDur: 370, boltOut: 1060,
    flyDur: 1300, halvesHold: 430, ring: 1240, ringDur: 700, ringGap: 190, card: 1300, halvesGone: 1450,
    coreDur: 1900, beamDur: 1000, arcs: 1450, cardArcs: 1950, end: 3050, settle: 3300
  });
  const SPARKS = Object.freeze({ phone: 230, big: 300, slow: 140 });
  const DIM = 0.5;                // how dark the wind-up makes the screen (0 to 1)
  const SHADE_FROM = 0.5;         // the halves come in as dim as the wound-up screen, so the split has no jump
  const BIG_AREA = 700000;        // above this many CSS px, the front canvas draws at 1x
  const RISE = 'cubic-bezier(.16, 1, .3, 1)';
  const BURST = 'cubic-bezier(.1, .9, .22, 1)';
  const SLAM = 'cubic-bezier(.55, 0, .9, .4)';
  const WHITE = '255, 252, 244';
  const PURE_WHITE = '255, 255, 255';
  const DARK_LUMA = 0.3;          // a rank colour darker than this is lifted toward its light tone for the glow
  const GREY_SAT = 0.12;          // a rank colour paler than this gets a faint --them halo so the bolt reads

  /* ====================================================================================
     Geometry: the fault, the bolt, the sparks, the shake. Pure and seeded.
     ==================================================================================== */
  const FAULT_STEP = [22, 54];    // px between two fault corners (min, max)
  const FAULT_EDGE = 0.12;        // the fault stays this far (share of the width) from each side
  const BOLT_DETAIL = 7;          // the bolt is split until its pieces are shorter than this (px)
  const BOLT_ROUGH = 0.2;         // how far the bolt bends, as a share of its length
  const GRAVITY = 1900;           // px per s per s, for the sparks
  const SPARK_STEP = 1 / 120;     // the sparks move in fixed steps, so frame times never change them

  const pt = (x, y) => Object.freeze({ x, y });

  /* one long jagged line, top to bottom, through the impact: { pts, mid, origin } */
  function faultPath(rnd, rect, impact) {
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
    return Object.freeze({ pts: Object.freeze(up.reverse().concat([origin], down)), mid: up.length, origin });
  }

  /* the two halves either side of the fault, as polygons in viewport px */
  function halves(fault, rect) {
    const top = fault[0].y; const bottom = fault[fault.length - 1].y;
    const left = Object.freeze([pt(rect.left - 1, top)].concat(fault, [pt(rect.left - 1, bottom)]));
    const right = Object.freeze([pt(rect.left + rect.width + 1, top)].concat(fault, [pt(rect.left + rect.width + 1, bottom)]));
    return Object.freeze({ left, right });
  }

  function bbox(points) {
    const xs = points.map((p) => p.x); const ys = points.map((p) => p.y);
    const x = Math.floor(Math.min.apply(null, xs)); const y = Math.floor(Math.min.apply(null, ys));
    return Object.freeze({ x, y, w: Math.ceil(Math.max.apply(null, xs)) - x, h: Math.ceil(Math.max.apply(null, ys)) - y });
  }

  /* midpoint displacement */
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

  /* from above the screen to the impact; each branch knows where on the main channel it starts */
  function boltPath(rnd, from, to, branchCount) {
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

  function arcPath(rnd, a, b) { return jagged(rnd, a, b, 0.28); }

  /* the same points, shaken a little: a re-stroke of the same channel */
  function jitter(points, seed, amount) {
    const r = rng(seed);
    return points.map((p, i) => (i === 0 || i === points.length - 1 ? p : pt(p.x + (r() * 2 - 1) * amount, p.y + (r() * 2 - 1) * amount)));
  }

  function makeSparks(rnd, fault, impact, count, boltShare) {
    const reach = Math.max.apply(null, [1].concat(fault.map((p) => Math.abs(p.y - impact.y))));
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
        bolt: rnd() < boltShare
      }));
    }
    return Object.freeze(out);
  }

  /* The sparks for the frame loop: typed arrays made once and stepped forward in fixed steps.
     These arrays are this sim's own scratch buffers, the one place that changes in place: it runs
     60 times a second on a phone. advance(ms) fills x, y, vx, vy and heat (heat < 0: not alive). */
  function createSparkSim(sparks, floor) {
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

  /* a few seeded kicks that die away */
  function shakeKeys(rnd, count, amp) {
    const keys = [{ p: 0, x: 0, y: 0, s: 1 }];
    for (let i = 1; i < count; i += 1) {
      const fall = Math.pow(1 - i / count, 1.6);
      keys.push({ p: i / count, x: (rnd() * 2 - 1) * amp * fall, y: (rnd() * 2 - 1) * amp * fall * 0.8, s: 1 + 0.035 * fall });
    }
    keys.push({ p: 1, x: 0, y: 0, s: 1 });
    return Object.freeze(keys.map(Object.freeze));
  }

  /* the shake at p (0 to 1), the same numbers the Web Animation moves through */
  function shakeAt(keys, p) {
    if (p <= 0 || p >= 1) return { x: 0, y: 0, s: 1 };
    let i = 1;
    while (i < keys.length - 1 && keys[i].p < p) i += 1;
    const a = keys[i - 1]; const b = keys[i];
    const f = (p - a.p) / ((b.p - a.p) || 1);
    return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), s: lerp(a.s, b.s, f) };
  }

  /* ====================================================================================
     Palette: every colour as 'r, g, b', from the CSS variables the core read.
     ==================================================================================== */
  function channels(rgb) { return String(rgb).split(',').map((v) => Number(v) || 0); }
  function luma(rgb) { const c = channels(rgb); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
  function saturation(rgb) {
    const c = channels(rgb); const max = Math.max(c[0], c[1], c[2]); const min = Math.min(c[0], c[1], c[2]);
    return max > 0 ? (max - min) / max : 0;
  }

  function paletteFor(run) {
    const c = run.colors;
    const acc = run.accent;
    if (!acc) {
      /* no colour of its own: the prototype's look (bolt in --them, light in --you) */
      const edge = c.youRgb;
      return Object.freeze({
        halo: c.themRgb, bolt: c.themRgb, boltHot: mixRgb(c.themRgb, PURE_WHITE, 0.62),
        edge, edgeHot: c.youHotRgb, deep: mixRgb(edge, '255, 40, 10', 0.55),
        flash: mixRgb(c.themRgb, PURE_WHITE, 0.82), white: WHITE, accent: false
      });
    }
    const main = acc.mainRgb;
    const hot = acc.hotRgb;
    const glow = luma(main) < DARK_LUMA ? mixRgb(main, hot, 0.55) : main;
    return Object.freeze({
      halo: saturation(main) < GREY_SAT ? mixRgb(glow, c.themRgb, 0.35) : glow,
      bolt: glow, boltHot: mixRgb(hot, PURE_WHITE, 0.35),
      edge: glow, edgeHot: mixRgb(hot, PURE_WHITE, 0.2), deep: mixRgb(glow, '0, 0, 0', 0.2),
      flash: mixRgb(hot, PURE_WHITE, 0.75), white: WHITE, accent: true
    });
  }

  const rgba = (rgb, a) => 'rgba(' + rgb + ', ' + a + ')';

  /* ====================================================================================
     The light: everything drawn on the one canvas in front. Additive ('lighter') strokes in a
     few passes instead of shadowBlur, so it stays cheap on a phone.
     ==================================================================================== */
  const FLICKER_MS = 42;          // the bolt is re-stroked (re-jittered) this often
  const ARC_MS = 72;              // the edge crackles change this often
  const STREAK_S = 0.026;         // a spark's tail is where it was this long ago (s)
  const SPRITE_PX = 128;
  const HOT_GLOWS = 48;           // the hottest sparks also get a soft glow (at most this many)
  const RING_HALO_MAX = 46;       // px: the ring's soft pass never gets wider than this (fill cost)
  const LEADER_STEPS = 9;         // the leader comes down in this many jumps, not smoothly
  const FLICKER_HALF = 34;        // ms: half the length of a warning flicker
  const FLASH = Object.freeze({ peak: 0.62, decay: 34, restroke: 0.14, warn: 0.07 });
  const SPARK_HALO = Object.freeze({ width: 3.2, alpha: 0.16 });
  const ARCS = Object.freeze({ edgeMax: 6, edgeMin: 0.8, cardMax: 2 });

  function sprite(bag, inner, outer) {
    const c = document.createElement('canvas');
    c.width = SPRITE_PX; c.height = SPRITE_PX;
    bag.add(() => { c.width = 0; c.height = 0; });
    const g = c.getContext('2d');
    const h = SPRITE_PX / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, rgba(inner, 1));
    grad.addColorStop(0.18, rgba(inner, 0.7));
    grad.addColorStop(0.45, rgba(outer, 0.22));
    grad.addColorStop(1, rgba(outer, 0));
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
    list.forEach((p) => {
      ctx.beginPath();
      draw();
      ctx.lineWidth = p[0] * scale;
      ctx.strokeStyle = rgba(p[1], clamp(p[2] * alpha, 0, 1).toFixed(3));
      ctx.stroke();
    });
  }

  /* a point on the card's border, t (0 to 1) of the way round, and the direction along it */
  function onBorder(box, t) {
    const per = 2 * (box.width + box.height);
    let d = (t % 1) * per;
    if (d < box.width) return { x: box.left + d, y: box.top, dx: 1, dy: 0 };
    d -= box.width;
    if (d < box.height) return { x: box.left + box.width, y: box.top + d, dx: 0, dy: 1 };
    d -= box.height;
    if (d < box.width) return { x: box.left + box.width - d, y: box.top + box.height, dx: -1, dy: 0 };
    d -= box.width;
    return { x: box.left, y: box.top + box.height - d, dx: 0, dy: -1 };
  }

  /* scene: { ctx, dpr, vw, vh, rect, impact, seed, bolts, fault, sparks, shake, colors, rings, cardBox } */
  function createRenderer(bag, scene) {
    const { ctx, dpr, vw, vh, rect, impact, seed, bolts, fault, sparks, shake, colors } = scene;
    const boltPasses = Object.freeze([[22, colors.halo, colors.accent ? 0.09 : 0.07], [9, colors.bolt, colors.accent ? 0.28 : 0.22],
      [3.6, colors.boltHot, 0.75], [1.4, colors.white, 1]]);
    const faultPasses = Object.freeze([[16, colors.edge, 0.18], [6, colors.edgeHot, 0.55], [2, colors.white, 1]]);
    /* spark colours by heat, hottest first: [above this heat, colour, width] */
    const sparkHeat = Object.freeze([[0.72, colors.white, 2], [0.48, colors.edgeHot, 1.7], [0.24, colors.edge, 1.4], [0, colors.deep, 1.1]]);
    const glowBolt = sprite(bag, colors.boltHot, colors.bolt);
    const glowEdge = sprite(bag, colors.edgeHot, colors.edge);
    const sim = createSparkSim(sparks, vh - 3);
    const jittered = new Map();   // the bolt's re-strokes, one per flicker bucket (a small cache)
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

    const restrokes = [T.strike + range(rng(seed ^ 0x51), 110, 150), T.strike + range(rng(seed ^ 0x52), 210, 260),
      T.strike + range(rng(seed ^ 0x53), 330, 400)];
    const pulse = (list, t, half) => list.reduce((m, r) => Math.max(m, 1 - Math.abs(t - r) / half), 0);

    /* a dim leader with two warning flickers, the return stroke, then seeded re-strokes */
    function boltLevel(t) {
      if (t < T.strike) return Math.max(0.22 + 0.12 * Math.sin(t * 0.09), 0.85 * pulse(T.flickers, t, FLICKER_HALF));
      if (t < T.split) return 1;
      const tail = 1 - progress(t, T.split, T.boltOut - T.split);
      return clamp(tail * (0.35 + 0.65 * Math.max(0, pulse(restrokes, t, 34))), 0, 1);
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
      passes(ctx, boltPasses, 1, level, () => line(ctx, main, shown));
      bolt.branches.forEach((b, i) => {
        const grow = clamp((lead - b.at) / 0.25, 0, 1);
        if (grow <= 0) return;
        if (t >= T.strike && rng(seed ^ (bucket * 97 + i))() <= 0.25) return;
        passes(ctx, boltPasses, b.w, level * 0.8, () => line(ctx, b.pts, Math.ceil(b.pts.length * grow)));
      });
      const tip = main[Math.max(0, shown - 1)];
      glow(glowBolt, tip.x, tip.y, t < T.strike ? 70 : 170, t < T.strike ? 0.5 : level);
    }

    function drawFault(t) {
      const grow = ease.outCubic(progress(t, T.strike, T.split - T.strike));
      const fade = 1 - progress(t, T.split + 30, 150);
      if (grow <= 0 || fade <= 0) return;
      const count = (list) => Math.ceil(list.length * grow);
      passes(ctx, faultPasses, 1, fade, () => { line(ctx, faultUp, count(faultUp)); line(ctx, faultDown, count(faultDown)); });
    }

    function streak(i) {
      ctx.moveTo(sim.x[i], sim.y[i]);
      ctx.lineTo(sim.x[i] - sim.vx[i] * STREAK_S, sim.y[i] - sim.vy[i] * STREAK_S);
    }

    function strokeBand(rgb, w, haloAlpha) {
      ctx.lineWidth = w * SPARK_HALO.width;
      ctx.strokeStyle = rgba(rgb, haloAlpha.toFixed(3));
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = rgba(rgb, 0.95);
      ctx.stroke();
    }

    /* one path per heat band, stroked twice: a soft wide halo, then the hot core */
    function drawSparks(t) {
      if (!sim.advance(t - T.split)) return;
      const heat = sim.heat;
      sparkHeat.forEach((band, bi) => {
        const above = band[0];
        const next = bi === 0 ? 2 : sparkHeat[bi - 1][0];
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < sim.n; i += 1) {
          if (heat[i] <= above || heat[i] > next || sparks[i].bolt) continue;
          any = true;
          streak(i);
        }
        if (any) strokeBand(band[1], band[2], SPARK_HALO.alpha);
      });
      ctx.beginPath();
      let boltSparks = false;
      for (let i = 0; i < sim.n; i += 1) if (heat[i] > 0 && sparks[i].bolt) { boltSparks = true; streak(i); }
      if (boltSparks) strokeBand(colors.boltHot, 1.6, SPARK_HALO.alpha * 1.4);
      let glows = 0;
      for (let i = 0; i < sim.n && glows < HOT_GLOWS; i += 1) {
        if (heat[i] < 0.55) continue;
        glows += 1;
        glow(sparks[i].bolt ? glowBolt : glowEdge, sim.x[i], sim.y[i], 10 + 22 * heat[i], 0.5 * heat[i]);
      }
    }

    function drawRing(t, start) {
      const p = progress(t, start, T.ringDur);
      if (p <= 0 || p >= 1) return;
      const r = ease.outCubic(p) * maxR;
      const fade = Math.pow(1 - p, 1.4);
      [[Math.min(r * 0.09 + 8, RING_HALO_MAX), colors.edge, 0.16], [Math.min(r * 0.03 + 3, 14), colors.edgeHot, 0.45], [2, colors.white, 0.85]].forEach((ring) => {
        ctx.beginPath();
        ctx.arc(impact.x, impact.y, r, 0, Math.PI * 2);
        ctx.lineWidth = ring[0] * (1 - p * 0.6);
        ctx.strokeStyle = rgba(ring[1], (ring[2] * fade).toFixed(3));
        ctx.stroke();
      });
    }

    /* arcs hopping along the screen's edges: many at first, then fewer and dimmer as they die */
    function drawEdgeArcs(t, r, p) {
      const n = Math.round(p < 0.25 ? ARCS.edgeMax : lerp(ARCS.edgeMax, ARCS.edgeMin, (p - 0.25) / 0.75));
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
        const level = Math.pow(1 - p, 1.2) * range(r, 0.45, 1);
        passes(ctx, boltPasses, 0.55, level, () => line(ctx, pts));
        glow(glowBolt, a.x, a.y, 46, level * 0.6);
      }
    }

    /* once the card has landed: a short arc or two crawling along its border */
    function drawCardArcs(t, r) {
      const box = scene.cardBox;
      const p = progress(t, T.cardArcs, T.end - T.cardArcs);
      if (!box || p <= 0 || p >= 1) return;
      const n = r() < 0.35 ? 0 : (r() < 0.6 ? 1 : ARCS.cardMax);
      for (let i = 0; i < n; i += 1) {
        const a = onBorder(box, r());
        const len = range(r, 24, 64);
        const b = { x: a.x + a.dx * len, y: a.y + a.dy * len };
        const level = (1 - p) * range(r, 0.35, 0.8);
        passes(ctx, boltPasses, 0.45, level, () => line(ctx, arcPath(r, a, b)));
        glow(glowBolt, a.x, a.y, 34, level * 0.5);
      }
    }

    function drawArcs(t) {
      const p = progress(t, T.arcs, T.end - T.arcs);
      if (p <= 0 || p >= 1) return;
      const r = rng(seed ^ (Math.floor(t / ARC_MS) * 40503 + 7));
      drawEdgeArcs(t, r, p);
      drawCardArcs(t, r);
    }

    /* static crackling round the impact while the bolt is coming, more of it as it nears */
    function drawCharge(t) {
      if (t >= T.strike) return;
      const p = t / T.strike;
      const r = rng(seed ^ (Math.floor(t / FLICKER_MS) * 7919 + 3));
      glow(glowBolt, impact.x, impact.y, 40 + 120 * p, 0.25 + 0.5 * p);
      const n = 2 + Math.floor(4 * p);
      for (let i = 0; i < n; i += 1) {
        const ang = r() * Math.PI * 2; const len = range(r, 12, 34) * (0.5 + p);
        const a = { x: impact.x + Math.cos(ang) * 8, y: impact.y + Math.sin(ang) * 8 };
        const b = { x: impact.x + Math.cos(ang) * len, y: impact.y + Math.sin(ang) * len };
        passes(ctx, boltPasses, 0.4, 0.4 + 0.6 * p, () => line(ctx, arcPath(r, a, b)));
      }
    }

    /* the strike: one hard frame that dies in a few frames, a faint blink on each warning flicker
       and re-stroke */
    function flashAt(t) {
      if (t < T.strike) return FLASH.warn * pulse(T.flickers, t, FLICKER_HALF);
      return Math.exp(-(t - T.strike) / FLASH.decay) * FLASH.peak + FLASH.restroke * pulse(restrokes, t, 40);
    }

    /* draws frame t (ms from the start); false once everything is out */
    return function draw(t) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      if (t >= T.end) return false;
      const k = shakeAt(shake, progress(t, T.split, T.shakeDur));
      ctx.setTransform(dpr * k.s, 0, 0, dpr * k.s, dpr * (k.x + impact.x * (1 - k.s)), dpr * (k.y + impact.y * (1 - k.s)));
      ctx.globalCompositeOperation = 'lighter';
      const flash = flashAt(t);
      if (flash > 0.01) {
        ctx.fillStyle = rgba(colors.flash, flash.toFixed(3));
        ctx.fillRect(-40, -40, vw + 80, vh + 80);
      }
      drawCharge(t);
      const level = boltLevel(t);
      bolts.forEach((b, i) => drawBolt(b, t, level, i));
      drawFault(t);
      if (t >= T.strike) glow(glowEdge, impact.x, impact.y, 260 * (1 - progress(t, T.split, 600)) + 60, 1 - progress(t, T.split + 240, 480));
      if (t >= T.split) drawSparks(t);
      for (let i = 0; i < scene.rings; i += 1) drawRing(t, T.ring + i * T.ringGap);
      drawArcs(t);
      ctx.globalCompositeOperation = 'source-over';
      return true;
    };
  }

  /* ====================================================================================
     The scene: the halves, the light in the gap, the card.
     ==================================================================================== */
  function el(tag, css) {
    const n = document.createElement(tag);
    n.setAttribute('aria-hidden', 'true');
    n.style.cssText = css;
    return n;
  }

  const poly = (pts, box) => 'polygon(' + pts.map((p) => (p.x - box.x).toFixed(1) + 'px ' + (p.y - box.y).toFixed(1) + 'px').join(', ') + ')';

  /* one half: its own canvas with the screen cut along the fault and the broken edge lit */
  function buildHalf(run, shot, shape, fault, side, colors) {
    const box = bbox(shape);
    const wrap = el('div', 'position:absolute;left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.w + 'px;height:' + box.h
      + 'px;opacity:0;will-change:transform,opacity;backface-visibility:hidden;transform-origin:' + (side < 0 ? '0% ' : '100% ')
      + (run.impact.y - box.y).toFixed(0) + 'px');
    const c = run.bag.canvas(box.w, box.h, shot.dpr);
    const g = c.getContext('2d');
    g.setTransform(shot.dpr, 0, 0, shot.dpr, -box.x * shot.dpr, -box.y * shot.dpr);
    g.beginPath();
    shape.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.save();
    g.clip();
    g.drawImage(shot.canvas, shot.rect.left, shot.rect.top, shot.rect.width, shot.rect.height);
    g.restore();
    g.globalCompositeOperation = 'source-atop';
    g.lineJoin = 'round';
    [[18, rgba(colors.edge, 0.32)], [7, rgba(colors.edgeHot, 0.75)], [2.2, rgba(colors.white, 1)]].forEach((pass) => {
      g.beginPath();
      fault.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.lineWidth = pass[0];
      g.strokeStyle = pass[1];
      g.stroke();
    });
    const dir = side < 0 ? 'to right' : 'to left';
    const shade = el('div', 'position:absolute;inset:0;opacity:0;clip-path:' + poly(shape, box)
      + ';background:linear-gradient(' + dir + ', rgba(0,0,0,.92), rgba(0,0,0,.55) 62%, ' + rgba(colors.edge, 0.22) + ')');
    wrap.append(c, shade);
    return { wrap, shade, canvas: c };
  }

  /* where each half ends up: blown out to its side, swung back into the dark, twisted */
  function flight(run, side, rnd) {
    const out = run.rect.width * range(rnd, 0.14, 0.26) + 20;
    const drop = range(rnd, -40, 80);
    const swing = range(rnd, 46, 66);
    const twist = range(rnd, 5, 15) * (rnd() < 0.78 ? side : -side);
    const kick = 'translate3d(' + (side * out * 0.16).toFixed(1) + 'px, ' + (-drop * 0.1).toFixed(1) + 'px, 0) rotateY(' + (-side * swing * 0.18).toFixed(1) + 'deg) rotateZ(' + (twist * 0.2).toFixed(1) + 'deg)';
    const end = 'translate3d(' + (side * out).toFixed(1) + 'px, ' + drop.toFixed(1) + 'px, -220px) rotateY(' + (-side * swing).toFixed(1) + 'deg) rotateZ(' + twist.toFixed(1) + 'deg) scale(.92)';
    return { kick, end };
  }

  function animateHalves(run, parts, rnd) {
    const a = (n, f, o) => run.bag.anim(n, f, o);
    const total = T.split + T.flyDur;
    parts.forEach((part, i) => {
      const side = i === 0 ? -1 : 1;
      const f = flight(run, side, rnd);
      /* hidden until the split: the fault has raced out on the canvas by then, so its glow hands
         over to the halves' baked edges without a jump */
      a(part.wrap, [{ opacity: 0 }, { opacity: 0, offset: T.split / total - 0.001 }, { opacity: 1, offset: T.split / total },
        { opacity: 1, offset: (T.split + T.halvesHold) / total }, { opacity: 0, offset: (T.halvesGone - 10) / total }, { opacity: 0 }], { duration: total });
      a(part.wrap, [{ transform: 'none', easing: 'cubic-bezier(.3, 0, .6, 1)' }, { transform: f.kick, offset: 0.07, easing: BURST }, { transform: f.end }],
        { duration: T.flyDur, delay: T.split });
      a(part.shade, [{ opacity: SHADE_FROM }, { opacity: 1 }], { duration: 620, delay: T.split, easing: 'ease-out' });
    });
  }

  const BEAM_MASK = '-webkit-mask-image:linear-gradient(to bottom, transparent, #000 60px);mask-image:linear-gradient(to bottom, transparent, #000 60px)';
  const BEAM_EXTRA = 140;   // each beam runs on past the end of the fault, off the screen

  function beam(run, from, to, colors) {
    const dx = to.x - from.x; const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) + BEAM_EXTRA;
    const rot = 'rotate(' + (Math.atan2(-dx, dy) * 180 / Math.PI).toFixed(2) + 'deg)';
    const gradient = 'linear-gradient(to right, ' + rgba(colors.edge, 0) + ', ' + rgba(colors.edge, 0.5) + ' 38%, ' + rgba(colors.edgeHot, 0.95)
      + ' 50%, ' + rgba(colors.edge, 0.5) + ' 62%, ' + rgba(colors.edge, 0) + ')';
    const n = el('div', 'position:absolute;left:' + (from.x - 60).toFixed(1) + 'px;top:' + from.y.toFixed(1) + 'px;width:120px;height:' + len.toFixed(0)
      + 'px;opacity:0;transform-origin:50% 0;will-change:transform,opacity;background:' + gradient + ';' + BEAM_MASK);
    /* a hot thin seam that opens with the gap, then cools away (not a wide smear) */
    run.bag.anim(n, [{ opacity: 0, transform: rot + ' scaleX(.03)' }, { opacity: 1, transform: rot + ' scaleX(.28)', offset: 0.1 },
      { opacity: 0.7, transform: rot + ' scaleX(.8)', offset: 0.45 }, { opacity: 0, transform: rot + ' scaleX(1.25)' }],
    { duration: T.beamDur, delay: T.split - 10, easing: 'cubic-bezier(.2, .7, .3, 1)' });
    return n;
  }

  /* two beams down the gap (impact to each end of the fault) and the core of light */
  function buildLight(run, impact, fault, colors) {
    const size = Math.max(run.rect.width, 360) * 1.15;
    const core = el('div', 'position:absolute;left:' + (impact.x - size / 2) + 'px;top:' + (impact.y - size / 2) + 'px;width:' + size + 'px;height:' + size
      + 'px;border-radius:50%;opacity:0;will-change:transform,opacity;background:radial-gradient(closest-side, #fff 0%, '
      + rgba(colors.edgeHot, 0.95) + ' 9%, ' + rgba(colors.edge, 0.7) + ' 24%, ' + rgba(colors.edge, 0.2) + ' 52%, ' + rgba(colors.edge, 0) + ' 72%)');
    run.bag.anim(core, [{ opacity: 0, transform: 'scale(.04)' }, { opacity: 1, transform: 'scale(.5)', offset: 0.24, easing: 'ease-in-out' },
      { opacity: 0.95, transform: 'scale(.42)', offset: 0.42 }, { opacity: 0.6, transform: 'scale(.9)', offset: 0.7 }, { opacity: 0, transform: 'scale(1.15)' }],
    { duration: T.coreDur, delay: T.split + 20, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    return [beam(run, impact, fault[0], colors), beam(run, impact, fault[fault.length - 1], colors), core];
  }

  /* the card rises out of the core: it starts small at the impact and grows to its place.
     Returns the card's resting box (for the arcs on its edge). */
  function cardRise(run, from) {
    const c = run.card;
    const a = (n, f, o) => run.bag.anim(n, f, o);
    const r = c.card.getBoundingClientRect();
    const dx = from.x - (r.left + r.width / 2);
    const dy = from.y - (r.top + r.height / 2);
    const at = T.card;
    /* the card's pool of light comes in only once the halves are gone (overlapping them costs frames) */
    a(run.pool, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.08)', offset: 0.5 }, { opacity: 0.8, transform: 'none' }],
      { duration: 760, delay: T.halvesGone, easing: RISE });
    a(c.card, [{ opacity: 0, transform: 'translate3d(' + (dx * 0.8).toFixed(1) + 'px,' + (dy * 0.8).toFixed(1) + 'px,0) scale(.32)' },
      { opacity: 1, transform: 'translate3d(0,-10px,0) scale(1.04)', offset: 0.62 }, { opacity: 1, transform: 'none' }], { duration: 620, delay: at, easing: RISE });
    a(c.kicker, [{ opacity: 0, transform: 'translate3d(0,12px,0)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: at + 160, easing: RISE });
    a(c.title, [{ opacity: 0, transform: 'translate3d(0,18px,0)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: at + 90, easing: RISE });
    const vr = c.value.getBoundingClientRect();
    const big = clamp((run.vw - 16) / Math.max(1, vr.width), 1, 1.22);
    a(c.value, [{ opacity: 0, transform: 'scale(' + big.toFixed(3) + ')' }, { opacity: 1, transform: 'scale(.97)', offset: 0.55 }, { opacity: 1, transform: 'none' }],
      { duration: 300, delay: at + 170, easing: SLAM });
    a(c.stamp, [{ opacity: 0, transform: 'scale(1.7) rotate(-16deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 220, delay: at + 330, easing: SLAM });
    a(c.line, [{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: at + 400, easing: RISE });
    a(c.actions, [{ opacity: 0, transform: 'translate3d(0,18px,0)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: at + 480, easing: RISE });
    return r.width > 0 && r.height > 0 ? Object.freeze({ left: r.left, top: r.top, width: r.width, height: r.height }) : null;
  }

  function makeBolts(run, impact, rnd, rank) {
    const startX = clamp(impact.x + range(rnd, -0.45, 0.45) * run.rect.width, 10, run.vw - 10);
    const list = [Object.assign({ start: 0 }, boltPath(rnd, { x: startX, y: -24 }, impact, 4 + Math.floor(rnd() * 3)))];
    if (rank) {
      const otherX = clamp(impact.x + (startX < impact.x ? 1 : -1) * range(rnd, 0.3, 0.55) * run.rect.width, 10, run.vw - 10);
      list.push(Object.assign({ start: 150 }, boltPath(rnd, { x: otherX, y: -24 }, impact, 3)));
    }
    return list;
  }

  /* a rank up always looks like one (two bolts, two rings, a bigger shake), also when it is given
     only a colour; any other kind plays the single-bolt version */
  function isRankLook(run) { return run.kind === 'rank' || Boolean(run.opts.rank); }

  function sparkShare(run, rank) {
    if (run.tone === 'win') return 0.22;
    return rank ? 0.12 : 0.06;
  }

  async function play(target, opts) {
    /* the card's styles and the --rank-* colours live in css/havoc-shatter.css: in before the run reads them */
    await lib.useCss(S.CSS);
    const run = lib.createRun(target, opts || {}, { name: NAME, budget: BUDGET });
    if (run.reduced) return run.still();
    const shot = await lib.snapshot(run.target, { dpr: run.dpr, bag: run.bag });
    const colors = paletteFor(run);
    const rank = isRankLook(run);
    const rnd = run.rnd;
    const fault = faultPath(rnd, run.rect, run.impact);
    const scenePos = fault.origin;
    const cut = halves(fault.pts, run.rect);
    const parts = [buildHalf(run, shot, cut.left, fault.pts, -1, colors), buildHalf(run, shot, cut.right, fault.pts, 1, colors)];
    shot.canvas.width = 0; shot.canvas.height = 0;

    const origin = scenePos.x.toFixed(0) + 'px ' + scenePos.y.toFixed(0) + 'px';
    const scene = el('div', 'position:absolute;inset:0;perspective:900px;perspective-origin:' + origin + ';transform-origin:' + origin);
    scene.append.apply(scene, buildLight(run, scenePos, fault.pts, colors).concat(parts.map((p) => p.wrap)));
    run.fx.appendChild(scene);
    const big = run.vw * run.vh > BIG_AREA;
    const fxDpr = big ? 1 : capDpr(run.dpr);
    const canvas = run.bag.canvas(run.vw, run.vh, fxDpr);
    run.top.appendChild(canvas);

    const count = run.slow ? SPARKS.slow : (big ? SPARKS.big : SPARKS.phone);
    const shake = shakeKeys(rnd, 9, rank ? 12 : 10);
    const bolts = makeBolts(run, scenePos, rnd, rank);
    const sparks = makeSparks(rnd, fault.pts, scenePos, count, sparkShare(run, rank));

    run.begin();
    const a = (n, f, o) => run.bag.anim(n, f, o);
    /* the wind-up dims the screen early (so the faint leader reads) and holds it through the
       freeze; at the split it goes black in the same frame the halves (dimmed as much) take over */
    a(run.bg, [{ opacity: 0, easing: 'ease-out' }, { opacity: DIM, offset: 0.4 }, { opacity: DIM, offset: 0.995 }, { opacity: 1 }],
      { duration: T.split });
    /* the shake holds its last (still) frame until settled, so the 3D halves are not re-composited */
    a(scene, shake.map((k) => ({ offset: k.p, transform: 'translate3d(' + k.x.toFixed(1) + 'px,' + k.y.toFixed(1) + 'px,0) scale(' + k.s.toFixed(3) + ')' })),
      { duration: T.shakeDur, delay: T.split });
    animateHalves(run, parts, rnd);
    /* once the halves are out, give their pixels back early (a phone wants the memory) */
    run.bag.timeout(() => parts.forEach((p) => { p.canvas.width = 0; p.canvas.height = 0; }), T.halvesGone + 20);
    const cardBox = cardRise(run, scenePos);
    const draw = createRenderer(run.bag, Object.freeze({
      ctx: canvas.getContext('2d'), dpr: fxDpr, vw: run.vw, vh: run.vh, rect: run.rect, impact: scenePos,
      seed: run.seed, fault, shake, colors, rings: rank ? 2 : 1, cardBox, bolts, sparks
    }));
    /* the canvas keeps the clock the Web Animations started on (not the first frame's) */
    const start = performance.now();
    run.bag.loop(() => draw(performance.now() - start));
    run.bag.timeout(() => run.settle(), T.settle);
    return run.done;
  }

  S.register(NAME, { play: play, budget: BUDGET, centered: false });
})();
