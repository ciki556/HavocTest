/* HAVOC shatter effect "implosion" (design 5): the big milestones (every 25, for example).
   Ported from ecosystem/prototypes/shatter/designs/5 (index.js, look.js, geometry.js, render.js,
   card.js) as one classic script; needs js/motion/shatter-core.js first (window.HAVOC_SHATTER).
   Registers HAVOC_SHATTER.register('implosion', { play, budget, centered: true }).

   Everything on the screen is pulled into ONE point, ALWAYS the centre of the viewport (opts.impact
   is ignored): the pieces spiral in, stretch, shrink and heat up until only one bright point is left.
   A beat of total stillness. Then the blast: a flash, amber and blue rings with a colour fringe, the
   pieces fly back out at you with streaks and sparks, and the card is born out of the point and
   bounces in. Canvas 2D only. Same seed = the same break.

   Timeline (ms from the first frame, the prototype's tuned numbers, see T):
     0 .. 760     the pieces spiral into the hole; dust falls in along the spiral arms
     760 .. 820   the light collapses to one point
     820 .. 850   stillness (the hit-stop)
     850 .. 960   the charge: a thin ring closes on the point
     960 ..       the blast; the card flies out of the point, at rest by 1840; settled at 1900
   Colours: the app's --you (amber), --you-hot and --them (blue), read when it plays; opts.color or
   opts.rank (the run's accent) replaces amber and hot. Card words come from the caller (for
   example kicker "Milestone", value "25 workouts"); kind defaults to 'milestone'.
   Styles: the .im5-ghost section of css/havoc-shatter.css.
   Just over the 800-line soft ceiling on purpose: the five prototype files are folded into one, so
   a milestone loads one extra request; the sections below (look, geometry, renderer, card, play)
   can be split into shatter-implosion-*.js files later. */
(function () {
  'use strict';

  var S = window.HAVOC_SHATTER;
  if (!S || !S.lib) { if (window.console) console.warn('[shatter implosion] shatter-core.js is not loaded'); return; }
  if (S.get('implosion')) return;
  var lib = S.lib;
  var range = lib.range; var pick = lib.pick; var clamp = lib.clamp; var progress = lib.progress; var ease = lib.ease;

  var NAME = 'implosion';
  var BUDGET = 2500;
  var TAU = Math.PI * 2;

  /* ======================= the look: timeline, colours, what a seed changes ======================= */

  var T = Object.freeze({
    PULL_START: 40,     // the pieces start to go, the ones near the hole first
    PULL_SPREAD: 260,   // the outermost start this much later
    ARRIVE_MIN: 470,    // the nearest piece reaches the hole ...
    IN_END: 760,        // ... the last one; everything is inside
    COLLAPSE: 60,       // the light shrinks to a point
    CHARGE: 110,        // the last part of the stillness: a ring closes on the point
    BANG: 960,          // after the beat of stillness, the blast
    OUT_LIFE: 760,      // the longest a flying piece lives
    END: 1880,          // the last drawn frame
    SETTLE: 1900
  });

  var WHITE = '255, 255, 255';
  var HEAT_MIX = 0.3;       // a glowing piece's tint: amber a little toward hot (amber-hot, never beige)
  var WHITE_MIX = 0.75;     // the white of the flash and the core: hot almost to white

  /* the run's colours as 'r, g, b', from the CSS variables (or the moment's own accent) */
  function colours(run) {
    var c = run.colors;
    var amber = run.accent ? run.accent.mainRgb : c.youRgb;
    var hot = run.accent ? run.accent.hotRgb : c.youHotRgb;
    return Object.freeze({
      amber: amber,
      blue: c.themRgb,
      hot: hot,
      heat: lib.mixRgb(amber, hot, HEAT_MIX),
      white: lib.mixRgb(hot, WHITE, WHITE_MIX)
    });
  }

  /* [colour, weight] lists: the dust that falls in, and the sparks that fly out */
  var PALETTES = Object.freeze({
    pb: { inbound: [['amber', 5], ['hot', 3], ['blue', 2]], outbound: [['amber', 6], ['blue', 2.5], ['hot', 1.5]] },
    rank: { inbound: [['amber', 5], ['hot', 4], ['blue', 1]], outbound: [['hot', 3.5], ['amber', 5], ['blue', 1.5]] },
    milestone: { inbound: [['amber', 5], ['hot', 4], ['blue', 1]], outbound: [['hot', 3.5], ['amber', 5], ['blue', 1.5]] },
    /* a duel: their blue falls in, your amber comes out */
    duel: { inbound: [['blue', 7], ['hot', 1.5], ['amber', 1.5]], outbound: [['amber', 6], ['blue', 2.5], ['hot', 1.5]] }
  });
  function palette(kind) { return PALETTES[kind] || PALETTES.pb; }
  var BIG_KINDS = Object.freeze({ rank: true, milestone: true });   // one more ring

  function weighted(rnd, list) {
    var total = list.reduce(function (s, x) { return s + x[1]; }, 0);
    var v = rnd() * total;
    for (var i = 0; i < list.length; i += 1) {
      v -= list[i][1];
      if (v <= 0) return list[i][0];
    }
    return list[list.length - 1][0];
  }

  function makeLook(rnd, kind, cell) {
    var spin = rnd() < 0.5 ? 1 : -1;
    var jets = rnd() < 0.4 ? 0 : 2 + Math.floor(rnd() * 3);
    return Object.freeze({
      cell: cell,
      spin: spin,
      twist: range(rnd, 1.7, 3.6),              // radians the vortex turns the pieces on the way in
      skew: spin * range(rnd, 0.25, 0.8),       // how much the cell edges lean
      wobbleF: 3 + Math.floor(rnd() * 5),
      wobbleAmp: range(rnd, 0.02, 0.08),
      arms: 2 + Math.floor(rnd() * 4),          // spiral arms of falling dust
      rings: 2 + Math.floor(rnd() * 2) + (BIG_KINDS[kind] ? 1 : 0),
      swap: rnd() < 0.5,                        // blue outside the ring instead of amber
      jets: jets,                               // 0: pieces fly out evenly; 2 to 4: in jets
      jetAt: rnd() * TAU,
      glint: rnd() * Math.PI,
      sag: range(rnd, 20, 70),                  // how much the flying pieces fall
      stretch: range(rnd, 2.2, 3.4)
    });
  }

  /* the direction a flying thing leaves in: even, or bunched into the look's jets */
  function outAngle(rnd, look) {
    if (!look.jets || rnd() < 0.3) return rnd() * TAU;
    var j = Math.floor(rnd() * look.jets);
    var spread = (rnd() + rnd() - 1) * 0.55;
    return look.jetAt + (j * TAU) / look.jets + spread;
  }

  /* dust falling in along the arms: { c, w, a0, r0, t0, dur } */
  function makeDust(rnd, look, pal, maxR, count) {
    var out = [];
    for (var i = 0; i < count; i += 1) {
      var arm = Math.floor(rnd() * look.arms);
      var t0 = range(rnd, 60, 420);
      out.push(Object.freeze({
        c: weighted(rnd, pal.inbound),
        w: rnd() < 0.3 ? 1 : 0,
        a0: (arm * TAU) / look.arms + range(rnd, -0.45, 0.45),
        r0: range(rnd, 0.3, 1.05) * maxR,
        t0: t0,
        dur: Math.min(T.IN_END - 20 - t0, range(rnd, 260, 460))
      }));
    }
    return out;
  }

  /* sparks and embers out of the blast: { c, w, a, R, t0, life, ember } */
  function makeSparks(rnd, look, pal, reach, count) {
    var out = [];
    for (var i = 0; i < count; i += 1) {
      var ember = rnd() < 0.25;
      out.push(Object.freeze({
        c: weighted(rnd, pal.outbound),
        w: ember ? 1 : (rnd() < 0.35 ? 1 : 0),
        a: outAngle(rnd, look),
        R: ember ? range(rnd, 0.15, 0.45) * reach : range(rnd, 0.45, 1.25) * reach,
        t0: T.BANG + range(rnd, 0, ember ? 120 : 40),
        life: ember ? range(rnd, 560, 760) : range(rnd, 320, 600),
        ember: ember
      }));
    }
    return out;
  }

  /* the pieces that fly back out: an index into the shards plus how it flies */
  function makeFragments(rnd, look, shardCount, reach, count) {
    var out = [];
    var n = Math.min(count, shardCount);
    for (var i = 0; i < n; i += 1) {
      var vz = range(rnd, -0.25, 0.7);        // toward you: it grows as it passes ...
      out.push({
        i: Math.floor((i * shardCount) / n),
        a: outAngle(rnd, look),
        dist: range(rnd, 0.5, 1.25) * reach * (1 + Math.max(0, vz)),   // ... so it also leaves faster
        vz: vz,
        t0: T.BANG + range(rnd, 0, 60),
        life: range(rnd, 480, T.OUT_LIFE),
        spin: range(rnd, -7, 7),
        sc: range(rnd, 0.45, 1.05),
        c: pick(rnd, ['amber', 'amber', 'blue', 'hot'])
      });
    }
    /* far ones first, so the near ones cover them */
    return Object.freeze(out.sort(function (p, q) { return p.vz - q.vz; }).map(Object.freeze));
  }

  /* ======================= geometry: the vortex cut and the atlas ======================= */

  var ARC_STEP = 12;          // px between the points that draw a curved edge
  var INFLATE = 0.75;         // px each piece grows so neighbours overlap (no hairline seams)
  var MAX_SHARDS = 300;       // more pieces than this: the cells get bigger
  var MIN_CELL = 42;
  var CELLS_PER_AREA = 240;   // one cell per this many px of sqrt(area) (about 230 pieces on a phone)
  var SLOW_CELL = 1.3;
  var ATLAS_PAD = 2;
  var ATLAS_MAX_PX = 4096;    // the biggest canvas side iOS is happy with
  var ATLAS_MAX_AREA = 9e6;   // device px; above this the atlas is drawn at a lower density

  function cellSize(w, h, slow) {
    var base = Math.max(MIN_CELL, Math.sqrt((w * h) / CELLS_PER_AREA));
    return slow ? base * SLOW_CELL : base;
  }

  function farthest(ix, iy, w, h) {
    return Math.max(Math.hypot(ix, iy), Math.hypot(w - ix, iy), Math.hypot(ix, h - iy), Math.hypot(w - ix, h - iy));
  }

  function ringRadii(maxR, cell, rnd) {
    var radii = [0];
    var r = Math.max(12, cell * 0.38);
    while (radii[radii.length - 1] < maxR) {
      radii.push(r);
      r += cell * (0.42 + 0.58 * Math.min(1, r / 240)) * range(rnd, 0.85, 1.15);
    }
    return radii;
  }

  /* the points of an arc of radius rf(a) from angle a0 to a1 */
  function arcPoints(out, ix, iy, rf, a0, a1) {
    var rMid = rf((a0 + a1) / 2);
    var steps = Math.max(1, Math.ceil((Math.abs(a1 - a0) * rMid) / ARC_STEP));
    for (var i = 0; i <= steps; i += 1) {
      var a = a0 + ((a1 - a0) * i) / steps;
      var r = rf(a);
      out.push(ix + Math.cos(a) * r, iy + Math.sin(a) * r);
    }
  }

  function makeShard(pts, w, h, ix, iy, maxR) {
    var x0 = Infinity; var y0 = Infinity; var x1 = -Infinity; var y1 = -Infinity;
    for (var i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
    }
    var bx = Math.max(0, Math.floor(x0 - 1));
    var by = Math.max(0, Math.floor(y0 - 1));
    var bw = Math.min(w, Math.ceil(x1 + 1)) - bx;
    var bh = Math.min(h, Math.ceil(y1 + 1)) - by;
    if (bw < 2 || bh < 2) return null;
    var cx = bx + bw / 2;
    var cy = by + bh / 2;
    var r0 = Math.hypot(cx - ix, cy - iy);
    return { pts: pts, bx: bx, by: by, bw: bw, bh: bh, cx: cx, cy: cy, r0: r0, th0: Math.atan2(cy - iy, cx - ix), d: Math.min(1, r0 / maxR) };
  }

  function ringShards(k, radii, ringR, ctx) {
    var out = [];
    var rnd = ctx.rnd;
    var ra = radii[k]; var rb = radii[k + 1]; var rm = (ra + rb) / 2;
    var n = k === 0 ? 5 + Math.floor(rnd() * 3) : Math.max(6, Math.round((TAU * rm) / ctx.cell));
    var step = TAU / n;
    var start = rnd() * TAU;
    var lean = ctx.look.skew * ((rb - ra) / Math.max(rm, 1));
    var edges = [];
    for (var j = 0; j < n; j += 1) edges.push(start + j * step + range(rnd, -0.28, 0.28) * step);
    edges.push(edges[0] + TAU);
    var inner = ringR(k); var outer = ringR(k + 1);
    for (var e = 0; e < n; e += 1) {
      var pts = [];
      if (k === 0) pts.push(ctx.ix, ctx.iy);
      else arcPoints(pts, ctx.ix, ctx.iy, inner, edges[e], edges[e + 1]);
      arcPoints(pts, ctx.ix, ctx.iy, outer, edges[e + 1] + lean, edges[e] + lean);
      var s = makeShard(pts, ctx.w, ctx.h, ctx.ix, ctx.iy, ctx.maxR);
      if (s) out.push(s);
    }
    return out;
  }

  function cutOnce(w, h, ix, iy, rnd, look, cell) {
    var maxR = farthest(ix, iy, w, h) + 2;
    var radii = ringRadii(maxR, cell, rnd);
    var phase = radii.map(function () { return rnd() * TAU; });
    var ringR = function (k) {
      return function (a) { return k === 0 ? 0 : radii[k] * (1 + look.wobbleAmp * Math.sin(look.wobbleF * a + phase[k])); };
    };
    var ctx = { w: w, h: h, ix: ix, iy: iy, rnd: rnd, look: look, cell: cell, maxR: maxR };
    var shards = [];
    for (var k = 0; k < radii.length - 1; k += 1) shards = shards.concat(ringShards(k, radii, ringR, ctx));
    return { shards: shards, far: maxR };
  }

  /* rings of leaning cells around (ix, iy) in target px; outside first, so the pieces nearer the
     hole are drawn on top */
  function cutVortex(w, h, ix, iy, rnd, look) {
    var cell = look.cell;
    var cut = cutOnce(w, h, ix, iy, rnd, look, cell);
    for (var tries = 0; cut.shards.length > MAX_SHARDS && tries < 3; tries += 1) {
      cell *= Math.sqrt(cut.shards.length / MAX_SHARDS) * 1.05;
      cut = cutOnce(w, h, ix, iy, rnd, look, cell);
    }
    return { shards: cut.shards.slice().sort(function (a, b) { return b.d - a.d; }), far: cut.far };
  }

  /* shelf packing: rows of boxes, tallest first */
  function pack(shards) {
    var area = shards.reduce(function (sum, s) { return sum + (s.bw + ATLAS_PAD) * (s.bh + ATLAS_PAD); }, 0);
    var widest = shards.reduce(function (m, s) { return Math.max(m, s.bw); }, 0);
    var width = Math.ceil(Math.max(64, widest, Math.sqrt(area) * 1.12));
    var order = shards.slice().sort(function (a, b) { return b.bh - a.bh; });
    var slots = new Map();
    var x = 0; var y = 0; var rowH = 0;
    order.forEach(function (s) {
      if (x + s.bw > width) { x = 0; y += rowH + ATLAS_PAD; rowH = 0; }
      slots.set(s, { sx: x, sy: y });
      x += s.bw + ATLAS_PAD;
      rowH = Math.max(rowH, s.bh);
    });
    /* one spare px each way: a source box never reaches past the canvas (older Safari then draws nothing) */
    return { width: width + 1, height: Math.max(1, y + rowH) + 1, slots: slots };
  }

  function tracePiece(ctx, s) {
    var p = s.pts;
    ctx.beginPath();
    for (var i = 0; i < p.length; i += 2) {
      var dx = p[i] - s.cx; var dy = p[i + 1] - s.cy;
      var len = Math.hypot(dx, dy) || 1;
      var x = p[i] + (dx / len) * INFLATE; var y = p[i + 1] + (dy / len) * INFLATE;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /* the pieces drawn once into one canvas (the atlas), plus a half-size copy washed with hotRgb for
     the glow passes; both are made with the bag, so they go (0 x 0) when it is released */
  function buildAtlas(bag, shot, cut, dpr, hotRgb) {
    var size = pack(cut);
    var shards = cut.map(function (s) { return Object.freeze(Object.assign({}, s, size.slots.get(s))); });
    var adpr = Math.max(0.5, Math.min(dpr, ATLAS_MAX_PX / size.width, ATLAS_MAX_PX / size.height,
      Math.sqrt(ATLAS_MAX_AREA / (size.width * size.height))));
    var atlas = bag.canvas(size.width, size.height, adpr);
    var ctx = atlas.getContext('2d');
    var sd = shot.dpr;
    shards.forEach(function (s) {
      ctx.save();
      ctx.setTransform(adpr, 0, 0, adpr, (s.sx - s.bx) * adpr, (s.sy - s.by) * adpr);
      tracePiece(ctx, s);
      ctx.clip();
      ctx.drawImage(shot.canvas, s.bx * sd, s.by * sd, s.bw * sd, s.bh * sd, s.bx, s.by, s.bw, s.bh);
      ctx.restore();
    });
    var hdpr = Math.max(0.5, adpr / 2);
    var hot = bag.canvas(size.width, size.height, hdpr);
    var hctx = hot.getContext('2d');
    hctx.drawImage(atlas, 0, 0, hot.width, hot.height);
    hctx.globalCompositeOperation = 'source-atop';
    hctx.fillStyle = 'rgba(' + hotRgb + ', .82)';
    hctx.fillRect(0, 0, hot.width, hot.height);
    return { atlas: atlas, adpr: adpr, hot: hot, hdpr: hdpr, shards: shards };
  }

  /* ======================= the renderer: one canvas frame at time t ======================= */

  var PINCH_PX = 12;           // before a piece goes, the screen bows this far toward the hole
  var HORIZON_PX = 22;         // the black hole's widest edge
  var RING_GAP_MS = 75;
  var FLASH_MS = 34;           // the flash: one bright frame, one faint one, then gone
  var FLASH_PEAK = 0.75;
  var CHARGE_R = 64;           // the closing ring starts this far out
  var PROJ_MAX = 2.1;          // a piece flying at you grows at most this much
  var CLEAR_FROM = 110;        // ms after the blast the card's box starts to clear ...
  var CLEAR_MS = 220;          // ... and is fully clear after this
  var CLEAR_PAD = 1.15;
  var COUNTS = Object.freeze({ dust: 150, sparks: 160, fragments: 140 });
  var SLOW_SHARE = 0.6;
  var DUST_TAIL = 3;
  var HEAT_MIN = 0.12;         // below this a piece's glow pass is not worth its fill cost
  var COLOUR_KEYS = Object.freeze(['amber', 'blue', 'hot', 'white']);
  var LEVELS = 4;

  function rgbaOf(rgb) { return function (c, a) { return 'rgba(' + rgb[c] + ', ' + a.toFixed(3) + ')'; }; }

  /* one piece of the atlas at (m.x, m.y): turned m.rot, scaled m.sc, stretched m.k along m.dir */
  function drawPiece(ctx, dpr, src, sd, s, m) {
    var c = Math.cos(m.dir); var sn = Math.sin(m.dir);
    var q = 1 / m.k;   // thinner as it gets longer: the area (and so the fill cost) stays the same
    var a11 = m.k * c * c + q * sn * sn; var a12 = (m.k - q) * c * sn; var a22 = m.k * sn * sn + q * c * c;
    var cr = Math.cos(m.rot) * m.sc; var sr = Math.sin(m.rot) * m.sc;
    var ma = a11 * cr + a12 * sr; var mc = -a11 * sr + a12 * cr;
    var mb = a12 * cr + a22 * sr; var md = -a12 * sr + a22 * cr;
    var hw = s.bw / 2; var hh = s.bh / 2;
    ctx.setTransform(ma * dpr, mb * dpr, mc * dpr, md * dpr, (m.x - ma * hw - mc * hh) * dpr, (m.y - mb * hw - md * hh) * dpr);
    ctx.drawImage(src, s.sx * sd, s.sy * sd, s.bw * sd, s.bh * sd, 0, 0, s.bw, s.bh);
  }

  /* streaks in batches: one path per colour, width and brightness; no allocations per frame */
  function createBatches(rgba) {
    var buckets = [];
    COLOUR_KEYS.forEach(function (c) {
      for (var w = 0; w < 2; w += 1) {
        for (var lvl = 1; lvl <= LEVELS; lvl += 1) buckets.push({ style: rgba(c, lvl / LEVELS), width: w ? 1.3 : 2.6, list: [], n: 0 });
      }
    });
    var index = { amber: 0, blue: 1, hot: 2, white: 3 };
    return {
      add: function (c, w, a, x0, y0, x1, y1) {
        var lvl = clamp(Math.round(a * LEVELS), 0, LEVELS);
        if (!lvl) return;
        var b = buckets[(index[c] * 2 + w) * LEVELS + lvl - 1];
        var l = b.list; var n = b.n;
        l[n] = x0; l[n + 1] = y0; l[n + 2] = x1; l[n + 3] = y1;
        b.n = n + 4;
      },
      flush: function (ctx, dpr) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
        for (var k = 0; k < buckets.length; k += 1) {
          var b = buckets[k];
          if (!b.n) continue;
          ctx.strokeStyle = b.style;
          ctx.lineWidth = b.width;
          ctx.beginPath();
          var l = b.list;
          for (var i = 0; i < b.n; i += 4) { ctx.moveTo(l[i], l[i + 1]); ctx.lineTo(l[i + 2], l[i + 3]); }
          ctx.stroke();
          b.n = 0;
        }
      }
    };
  }

  function glow(ctx, rgba, x, y, r, a) {
    if (r <= 0 || a <= 0.005) return;
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba('white', a));
    g.addColorStop(0.16, rgba('hot', a * 0.85));
    g.addColorStop(0.45, rgba('amber', a * 0.32));
    g.addColorStop(1, rgba('amber', 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  /* env: { ctx, dpr, vw, vh, rect, impact, look, pal, rgb, rnd, pieces, slow } -> frame(t),
     with frame.keepClear(box): after the blast, pieces and sparks fade inside the card's box */
  function createRenderer(env) {
    var ctx = env.ctx; var dpr = env.dpr; var vw = env.vw; var vh = env.vh; var rect = env.rect;
    var look = env.look; var rnd = env.rnd; var pieces = env.pieces;
    var rgba = rgbaOf(env.rgb);
    var ix = env.impact.x; var iy = env.impact.y;
    var shards = pieces ? pieces.shards : [];
    var reach = farthest(ix, iy, vw, vh);
    var share = env.slow ? SLOW_SHARE : 1;
    var maxR = shards.reduce(function (mx, s) { return Math.max(mx, s.r0); }, 0) || reach * 0.8;
    var timing = shards.map(function (s) {
      var start = T.PULL_START + s.d * T.PULL_SPREAD + range(rnd, 0, 40);
      var arrive = Math.max(start + 170, T.ARRIVE_MIN + s.d * (T.IN_END - T.ARRIVE_MIN) - range(rnd, 0, 30));
      return Object.freeze({ start: start, arrive: arrive });
    });
    var dust = makeDust(rnd, look, env.pal, maxR, Math.round(COUNTS.dust * share));
    var sparks = makeSparks(rnd, look, env.pal, reach, Math.round(COUNTS.sparks * share));
    var frags = makeFragments(rnd, look, shards.length, reach, Math.round(COUNTS.fragments * share));
    var batches = createBatches(rgba);
    var m = { x: 0, y: 0, rot: 0, sc: 1, k: 1, dir: 0 };          // reused every piece (no allocations per frame)
    var clear = { on: false, x: 0, y: 0, rx: 1, ry: 1, k: 0 };
    var sp = { x: 0, y: 0 };                                       // one point on a dust grain's spiral

    /* how much of a thing at (x, y) is left once the card's box clears: 1 outside, down to 0 inside */
    function keep(x, y) {
      if (!clear.k) return 1;
      var dx = (x - clear.x) / clear.rx; var dy = (y - clear.y) / clear.ry;
      var d = Math.sqrt(dx * dx + dy * dy);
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
      var e = v * v;
      var r = p.r0 * (1 - e); var th = p.a0 + look.spin * look.twist * 1.3 * e;
      sp.x = ix + Math.cos(th) * r; sp.y = iy + Math.sin(th) * r;
    }

    function implodePieces(t) {
      for (var i = 0; i < shards.length; i += 1) {
        var s = shards[i]; var tm = timing[i];
        if (t >= tm.arrive) continue;
        var pre = clamp(t / tm.start, 0, 1);
        var r1 = s.r0 - PINCH_PX * pre * pre * (1 - s.d * 0.7);
        var e = Math.pow(progress(t, tm.start, tm.arrive - tm.start), 2.4);
        var th = s.th0 + look.spin * look.twist * e * (1.25 - 0.5 * s.d);
        var r = Math.max(0, r1 * (1 - e));
        m.x = ix + Math.cos(th) * r; m.y = iy + Math.sin(th) * r;
        m.rot = th - s.th0;
        m.sc = Math.pow(1 - e, 0.55);
        m.k = 1 + (look.stretch - 1) * Math.sin(Math.PI * Math.min(1, e * 1.1));
        m.dir = th + Math.PI + look.spin * 0.55;
        piece(s, 1 - progress(e, 0.8, 0.2), Math.pow(e, 1.6));
      }
    }

    function implodeDust(t) {
      for (var i = 0; i < dust.length; i += 1) {
        var p = dust[i];
        var q = progress(t, p.t0, p.dur);
        if (q <= 0 || q >= 1) continue;
        /* a short curved tail: three pieces of the spiral behind the grain */
        spiral(p, q);
        for (var k = 0; k < DUST_TAIL; k += 1) {
          var hx = sp.x; var hy = sp.y;
          spiral(p, Math.max(0, q - (k + 1) * 0.03));
          batches.add(p.c, p.w, (0.35 + q * 0.65) * (1 - k / DUST_TAIL), sp.x, sp.y, hx, hy);
        }
      }
    }

    function implode(t) {
      implodePieces(t);
      ctx.globalAlpha = 1;
      implodeDust(t);
      ctx.globalCompositeOperation = 'lighter';
      batches.flush(ctx, dpr);
    }

    /* the closing point: a swelling core, the glint cross, the ring that closes on it */
    function point(t, shrink) {
      var charge = progress(t, T.BANG - T.CHARGE, T.CHARGE);
      var swell = charge * charge;
      glow(ctx, rgba, ix, iy, 10 + 26 * swell, 0.35 + 0.5 * swell);
      ctx.fillStyle = rgba('white', 1);
      ctx.beginPath(); ctx.arc(ix, iy, 2.6 + 1.8 * swell, 0, TAU); ctx.fill();
      var gx = Math.cos(look.glint); var gy = Math.sin(look.glint);
      var g1 = 34 + 40 * swell; var g2 = 16 + 18 * swell;
      ctx.strokeStyle = rgba('hot', 0.5 * shrink + 0.4 * swell);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ix - gx * g1, iy - gy * g1); ctx.lineTo(ix + gx * g1, iy + gy * g1);
      ctx.moveTo(ix + gy * g2, iy - gx * g2); ctx.lineTo(ix - gy * g2, iy + gx * g2);
      ctx.stroke();
      if (charge > 0 && charge < 1) {
        /* the ring closes faster and faster, the way the pieces fell in */
        var cr = CHARGE_R * (1 - ease.inCubic(charge)) + 3;
        ctx.strokeStyle = rgba('hot', 0.15 + 0.6 * charge);
        ctx.lineWidth = 1 + 1.5 * charge;
        ctx.beginPath(); ctx.arc(ix, iy, cr, 0, TAU); ctx.stroke();
      }
    }

    /* the hole: light around a black edge, then one point */
    function hole(t) {
      var mass = ease.inQuad(progress(t, 160, T.IN_END - 160));
      var shrink = ease.inCubic(progress(t, T.IN_END, T.COLLAPSE));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      var wake = ease.outQuad(progress(t, 0, 160));
      glow(ctx, rgba, ix, iy, (24 + 150 * mass) * (1 - shrink) + 16 * shrink, (0.25 + 0.75 * mass) * wake);
      var horizon = (5 * ease.outQuad(progress(t, 60, 200)) + HORIZON_PX * mass) * (1 - shrink);
      if (horizon > 0.5) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(ix, iy, horizon, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba('hot', 0.55 + 0.45 * mass);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(ix, iy, horizon + 1, 0, TAU); ctx.stroke();
      }
      if (t >= T.IN_END) point(t, shrink);
    }

    function arc(r, w, style) {
      ctx.strokeStyle = style; ctx.lineWidth = w;
      ctx.beginPath(); ctx.arc(ix, iy, Math.max(0.1, r), 0, TAU); ctx.stroke();
    }

    function rings(u) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (var j = 0; j < look.rings; j += 1) {
        var q = progress(u, j * RING_GAP_MS, 620 + j * 130);
        if (q <= 0 || q >= 1) continue;
        var R = reach * 1.08 * Math.pow(0.9, j) * ease.outCubic(q);
        var lw = (16 - j * 4) * Math.pow(1 - q, 1.3) + 1.2;
        var off = 2 + 9 * Math.pow(1 - q, 0.8);
        var a = Math.pow(1 - q, 1.5);
        var outside = (look.swap !== (j % 2 === 1)) ? 'blue' : 'amber';
        var inside = outside === 'blue' ? 'amber' : 'blue';
        arc(R - off * 2.2, lw * 2.4, rgba('hot', a * 0.06));
        arc(R + off, lw * 0.7, rgba(outside, a * 0.9));
        arc(R - off, lw * 0.7, rgba(inside, a * 0.9));
        arc(R, lw * 0.35, rgba('white', a));
      }
    }

    function blastPieces(t) {
      for (var i = 0; i < frags.length; i += 1) {
        var f = frags[i];
        var tau = progress(t, f.t0, f.life);
        if (tau <= 0 || tau >= 1) continue;
        var g = 1 - Math.pow(1 - tau, 2.6);
        var proj = Math.min(PROJ_MAX, 1 / (1 - f.vz * g * 0.85));
        var d = f.dist * g * Math.sqrt(proj);
        var ca = Math.cos(f.a); var sa = Math.sin(f.a);
        m.x = ix + ca * d; m.y = iy + sa * d + look.sag * tau * tau;
        m.rot = f.spin * tau;
        m.sc = f.sc * (0.12 + 0.88 * Math.min(1, tau * 5)) * proj;
        m.k = 1 + 2.4 * Math.pow(1 - tau, 3);
        m.dir = f.a;
        var alpha = (1 - progress(tau, 0.4, 0.6)) * keep(m.x, m.y);
        /* amber-hot as it leaves, cooling to the screen's own colours within the first third */
        piece(shards[f.i], alpha, Math.pow(1 - tau, 3.2));
        var len = (8 + 90 * Math.pow(1 - tau, 2)) * proj;
        batches.add(f.c, proj > 1.6 ? 0 : 1, alpha * 0.8, m.x - ca * len, m.y - sa * len, m.x, m.y);
      }
    }

    function blastSparks(t) {
      for (var i = 0; i < sparks.length; i += 1) {
        var p = sparks[i];
        var tau = progress(t, p.t0, p.life);
        if (tau <= 0 || tau >= 1) continue;
        var r = p.R * (1 - Math.pow(1 - tau, 3));
        var len = p.R * 3 * Math.pow(1 - tau, 2) * 0.05 + (p.ember ? 1.2 : 2);
        var ca = Math.cos(p.a); var sa = Math.sin(p.a);
        var sag = p.ember ? -18 * tau : look.sag * 0.5 * tau * tau;
        var twinkle = p.ember ? 0.6 + 0.4 * Math.sin(tau * 40 + p.a * 7) : 1;
        var ex = ix + ca * r; var ey = iy + sa * r + sag;
        batches.add(p.c, p.w, (1 - progress(tau, 0.6, 0.4)) * twinkle * keep(ex, ey),
          ix + ca * Math.max(0, r - len), iy + sa * Math.max(0, r - len) + sag, ex, ey);
      }
    }

    function blast(t) {
      var u = t - T.BANG;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      var fall = 1 - progress(u, 0, FLASH_MS);
      var flash = FLASH_PEAK * fall * fall;
      if (flash > 0.02) { ctx.fillStyle = rgba('hot', flash); ctx.fillRect(0, 0, vw, vh); }
      var bq = progress(u, 0, 260);
      if (bq < 1) glow(ctx, rgba, ix, iy, 40 + reach * 0.45 * ease.outExpo(bq), Math.pow(1 - bq, 2.2));
      clear.k = clear.on ? ease.outQuad(progress(u, CLEAR_FROM, CLEAR_MS)) : 0;
      if (pieces) blastPieces(t);
      ctx.globalAlpha = 1;
      blastSparks(t);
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
        if (t < T.IN_END && pieces) implode(t);
        hole(t);
      } else if (t < T.END) {
        blast(t);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    frame.keepClear = function (box) {
      if (!box || !(box.width > 0)) return;
      clear.on = true;
      clear.x = box.left + box.width / 2; clear.y = box.top + box.height / 2;
      clear.rx = (box.width / 2) * CLEAR_PAD; clear.ry = (box.height / 2) * CLEAR_PAD;
    };
    return frame;
  }

  /* ======================= the card: born out of the point ======================= */

  var C_SLAM = 'cubic-bezier(.55, 0, .9, .4)';
  var C_RISE = 'cubic-bezier(.16, 1, .3, 1)';
  var C_FLY = 'cubic-bezier(.15, .85, .3, 1)';
  var C_SWING = 'cubic-bezier(.4, 0, .6, 1)';
  var SPLIT_PX = 14;
  var SPLIT_AT = 150;      // the split starts as the value lands, never before (or it smears the words)
  var SPLIT_MS = 320;
  var CARD_FLY_MS = 600;
  var CARD_REST = 880;     // ms after the blast the last part of the card is at rest
  var VALUE_FROM = 1.3;
  var EDGE_PX = 8;

  function ghost(run, cls) {
    var c = run.card;
    var g = document.createElement('div');
    g.className = 'im5-ghost ' + cls;
    g.setAttribute('aria-hidden', 'true');
    [c.stamp, c.kicker, c.title, c.value, c.line].forEach(function (n) {
      var copy = n.cloneNode(true);
      copy.removeAttribute('id');
      g.appendChild(copy);
    });
    c.card.appendChild(g);
    run.bag.node(g);
    return g;
  }

  function tr(x, y, s) { return 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) scale(' + s + ')'; }

  /* the amber and blue copies of the words split away from the card (the blast's colour fringe) */
  function fringe(run, at, splitAngle) {
    var sx = (Math.cos(splitAngle) >= 0 ? 1 : -1) * SPLIT_PX;
    var sy = Math.sin(splitAngle) * SPLIT_PX * 0.25;
    [[ghost(run, 'is-you'), 1], [ghost(run, 'is-them'), -1]].forEach(function (pair) {
      var g = pair[0]; var side = pair[1];
      run.bag.anim(g, [{ opacity: 0, transform: tr(sx * side, sy * side, 1.04) },
        { opacity: 0.55, transform: tr(sx * side * 0.7, sy * side * 0.7, 1.03), offset: 0.18 },
        { opacity: 0, transform: tr(0, 0, 1) }],
      { duration: SPLIT_MS, delay: at + SPLIT_AT, easing: 'cubic-bezier(.2, .7, .3, 1)' });
    });
  }

  function cardBurst(run, at, splitAngle) {
    var c = run.card;
    var a = function (el, frames, o) { return run.bag.anim(el, frames, o); };
    var box = c.card.getBoundingClientRect();
    var dx = run.impact.x - (box.left + box.width / 2);
    var dy = run.impact.y - (box.top + box.height / 2);
    a(c.card, [
      { opacity: 0, transform: tr(dx, dy, 0.02), easing: C_FLY },
      { opacity: 1, transform: tr(-dx * 0.04, -dy * 0.04, 1.12), offset: 0.46, easing: C_SWING },
      { opacity: 1, transform: tr(dx * 0.012, dy * 0.012, 0.955), offset: 0.7, easing: C_SWING },
      { opacity: 1, transform: tr(0, 0, 1.015), offset: 0.86, easing: C_SWING },
      { opacity: 1, transform: tr(0, 0, 1) }
    ], { duration: CARD_FLY_MS, delay: at + 20 });
    fringe(run, at, splitAngle);
    a(run.pool, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.15)', offset: 0.35 }, { opacity: 0.8, transform: 'scale(1)' }],
      { duration: CARD_REST, delay: at, easing: 'ease-out' });
    /* the value lands from bigger, but never wider than the screen (a long value on a small phone) */
    var vw = c.value.getBoundingClientRect().width;
    var big = vw > 0 ? Math.max(1, Math.min(VALUE_FROM, (run.vw - 2 * EDGE_PX) / vw)) : VALUE_FROM;
    a(c.value, [{ opacity: 0, transform: 'scale(' + big.toFixed(3) + ')' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, delay: at + 150, easing: C_SLAM });
    a(c.kicker, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: at + 240, easing: C_RISE });
    a(c.stamp, [{ opacity: 0, transform: 'scale(2.2) rotate(-40deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 260, delay: at + 300, easing: C_SLAM });
    a(c.line, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: at + 360, easing: C_RISE });
    a(c.actions, [{ opacity: 0, transform: 'translate3d(0, 18px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 440, delay: at + 420, easing: C_RISE });
    return at + CARD_REST;
  }

  /* ======================= the camera and play() ======================= */

  var SHAKE_STEPS = 12;    // about 27 ms a step: a shake, not a wobble
  var SHAKE_PX = 12;
  var SHAKE_MS = 320;
  var LEAN_IN = 1.035;     // the camera leans in while the screen falls into the hole
  var HOLD_IN = 1.045;     // ... a little more while the ring closes (the breath before the hit)
  var PUNCH = 1.065;       // ... and is punched back at the blast
  var BG_IN_MS = 420;
  var BG_DELAY = 60;

  /* one animation on the fx layer: lean in, hold through the stillness, punch and shake at the blast */
  function camera(run) {
    var total = T.BANG + SHAKE_MS;
    var frames = [
      { transform: 'scale(1)', offset: 0, easing: 'cubic-bezier(.5, 0, .9, .5)' },
      { transform: 'scale(' + LEAN_IN + ')', offset: T.IN_END / total },
      { transform: 'scale(' + LEAN_IN + ')', offset: (T.BANG - T.CHARGE) / total, easing: 'cubic-bezier(.6, 0, 1, 1)' },
      { transform: 'scale(' + HOLD_IN + ')', offset: T.BANG / total }
    ];
    for (var i = 0; i < SHAKE_STEPS; i += 1) {
      var left = Math.pow(1 - i / SHAKE_STEPS, 2.2);
      var x = (run.rnd() * 2 - 1) * SHAKE_PX * left;
      var y = (run.rnd() * 2 - 1) * SHAKE_PX * left;
      var s = 1 + (PUNCH - 1) * left;
      frames.push({ transform: 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) scale(' + s.toFixed(3) + ')',
        offset: (T.BANG + 8 + (i * (SHAKE_MS - 8)) / SHAKE_STEPS) / total });
    }
    frames.push({ transform: 'none', offset: 1 });
    run.fx.style.transformOrigin = run.impact.x.toFixed(1) + 'px ' + run.impact.y.toFixed(1) + 'px';
    run.bag.anim(run.fx, frames, { duration: total });
  }

  /* the screen cut into pieces and drawn into the atlas; null if it could not be copied (the blast
     then runs without its pieces) */
  function cutScreen(run, look, rgb) {
    var shot = null;
    function free() { if (shot) { shot.canvas.width = 0; shot.canvas.height = 0; } }
    return lib.snapshot(run.target, { dpr: run.dpr }).then(function (s) {
      shot = s;
      var r = shot.rect;
      var cut = cutVortex(r.width, r.height, run.impact.x - r.left, run.impact.y - r.top, run.rnd, look);
      var pieces = buildAtlas(run.bag, shot, cut.shards, run.dpr, rgb.heat);
      /* the pieces in viewport px: the atlas keeps target px, so only the pivots move */
      var shards = pieces.shards.map(function (p) { return Object.freeze(Object.assign({}, p, { cx: p.cx + r.left, cy: p.cy + r.top })); });
      free();
      return Object.freeze(Object.assign({}, pieces, { shards: shards }));
    }).catch(function (e) {
      free();
      if (window.console) console.warn('[shatter implosion] could not copy the screen; the blast runs without its pieces', e);
      return null;
    });
  }

  var META = Object.freeze({ name: NAME, budget: BUDGET, centered: true });

  function start(run, pieces, look, rgb) {
    var canvas = run.bag.canvas(run.vw, run.vh, run.dpr);
    run.fx.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) return run.still();
    var frame = createRenderer({
      ctx: ctx, dpr: run.dpr, vw: run.vw, vh: run.vh, rect: run.rect, impact: run.impact,
      look: look, pal: palette(run.kind), rgb: rgb, rnd: run.rnd, pieces: pieces, slow: run.slow
    });
    frame(0);   // the first frame on screen is the screen itself, whole

    run.begin();
    frame.keepClear(run.card.card.getBoundingClientRect());   // measured before any card transform
    run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: BG_IN_MS, delay: BG_DELAY, easing: 'ease-in' });
    camera(run);
    run.bag.loop(function (t) { frame(t); return t < T.END; });
    cardBurst(run, T.BANG, look.glint);
    run.bag.timeout(run.settle, T.SETTLE);
    return run.done;
  }

  /* play(target, opts): kind defaults to 'milestone'; the impact is always the viewport centre */
  function play(target, opts) {
    var o = Object.assign({ kind: 'milestone' }, opts || {}, { impact: null });
    return lib.useCss(S.CSS).then(function () {
      var run = lib.createRun(target, o, META);
      if (run.reduced) return run.still();
      var r = run.rect;
      var look = makeLook(run.rnd, run.kind, cellSize(r.width, r.height, run.slow));
      var rgb = colours(run);
      return cutScreen(run, look, rgb).then(function (pieces) {
        if (run.closed) return run.done;
        return start(run, pieces, look, rgb);
      });
    });
  }

  S.register(NAME, { play: play, budget: BUDGET, centered: true });
})();
