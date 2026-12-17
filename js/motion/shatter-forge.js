/* HAVOC shatter, Forge burst: the duel moments. Registers 'forge' on window.HAVOC_SHATTER.
   Ported from ecosystem/prototypes/shatter/designs/3 (index.js, embers.js, forge-card.js) as a
   classic script. Needs js/motion/shatter-core.js and js/motion/shatter-forge-paint.js first.

   HAVOC_SHATTER.play('forge', target, opts)
     opts.kind 'duel' (won, tone 'win'):       the heat is blue: white-hot, --them blue, deep navy
                                                as the embers cool; the card lands white-blue and cools blue.
     opts.kind 'duel-lost' (tone 'loss'):      the lava as designed: white, --you amber, dark red; the card
                                                lands white-hot and cools through red. The core's words for
                                                a loss are calm ("Good duel", no Share).
     opts.tone overrides the look ('win' | 'loss'); the rest of opts is the core's (shatter-core.js).
   Lava cracks run out from the hit under a heat haze, a hit-stop, then it bursts in slow motion:
   molten pieces and embers ride a curl-noise draft upward and cool. Settled at 2150 ms.
   Reduced motion or HM off: the card fades in, nothing breaks. Every canvas, timer, frame loop
   and animation goes through run.bag, so all of it is released when the run settles. */
(function () {
  'use strict';

  var S = window.HAVOC_SHATTER;
  if (!S || S.get('forge')) return;
  var lib = S.lib;

  var NAME = 'forge';
  var BUDGET_MS = 2500;
  /* the timeline, ms after begin (the tuned prototype's) */
  var T = Object.freeze({
    heat: 60, heatDur: 600,          // the surface heats
    crack: 130, crackDur: 510,       // the cracks run out (the last arm lands 20 ms before the hit)
    hit: 660, hold: 70,              // the hit, and the hit-stop
    burstDur: 1150,                  // the pieces fly and cool
    card: 1140,                      // the card is forged in
    fxOut: 1930, fxOutDur: 210,      // the break fades
    settle: 2150
  });
  var BURST = T.hit + T.hold;
  var SHAKE_MS = 380;
  var SHAKE_PX = 11;
  var CRAWL = 0.24;                // the share of the run that is a steady crawl; the rest is the rush
  var RUSH_POW = 2.6;
  var POP_MS = 34;                 // the full-screen flash: two frames, then only the core glow
  var RING_MS = 300;
  var CARD_CLEAR = 0.6;            // the pieces dim this much as the card lands, so it reads
  var EMBERS_PHONE = 820;
  var EMBERS_DESK = 1200;
  var SLOW_SHARE = 0.6;            // a slow device draws this share of the embers
  var PHONE_MAX_W = 700;
  var TAU = Math.PI * 2;

  /* ---------- the embers (a fixed-step sim: the same seed gives the same embers at any frame rate) ---------- */
  var STEP_S = 1 / 120;
  var MAX_STEPS_PER_FRAME = 24;   // a long stall catches up at most this far, then skips
  var FLOW_SPEED = 220;           // px/s of the curl draft
  var LIFT = 110;                 // px/s^2 upward pull on a white-hot ember
  var DRAG = 2.6;                 // how fast an ember gives in to the draft (1/s)
  var FIELD = 3;                  // waves in the stream function
  var STREAK_FROM = 0.62;         // embers hotter than this get a streak

  /* a divergence-free swirl: the curl of a sum of sine waves (cheap, seeded, smooth) */
  function makeField(rnd) {
    var waves = [];
    for (var i = 0; i < FIELD; i += 1) {
      waves.push({ a: lib.range(rnd, 0.6, 1) / (i + 1), kx: lib.range(rnd, 0.011, 0.024) * (i + 1),
        ky: lib.range(rnd, 0.01, 0.022) * (i + 1), px: rnd() * TAU, py: rnd() * TAU, w: lib.range(rnd, 0.6, 1.6) });
    }
    return function flow(x, y, t, out) {
      var u = 0; var v = 0;
      for (var k = 0; k < FIELD; k += 1) {
        var w = waves[k];
        var ax = w.kx * x + w.px + w.w * t;
        var ay = w.ky * y + w.py - w.w * t;
        var m = (w.kx + w.ky) / 2;      // one scale for both, so it stays divergence-free
        u += w.a * Math.sin(ax) * Math.cos(ay) * w.ky / m;
        v -= w.a * Math.cos(ax) * Math.sin(ay) * w.kx / m;
      }
      out.u = u; out.v = v;
    };
  }

  function createEmbers(rnd, max, lean) {
    var x = new Float32Array(max); var y = new Float32Array(max);
    var vx = new Float32Array(max); var vy = new Float32Array(max);
    var age = new Float32Array(max); var life = new Float32Array(max);
    var heat = new Float32Array(max); var size = new Float32Array(max);
    var flow = makeField(rnd);
    var f = { u: 0, v: 0 };
    var queue = [];   // emits wait here until the sim reaches their time
    var n = 0;
    var simT = 0;     // seconds
    var buckets = []; // reused every frame: the hottest embers, by colour

    /* full: the most spent ember gives its slot to the new one (so late sparks, like the card's, show) */
    function slot() {
      if (n < max) { n += 1; return n - 1; }
      var best = 0; var most = -1;
      for (var i = 0; i < n; i += 1) {
        var spent = age[i] / life[i];
        if (spent > most) { most = spent; best = i; }
      }
      return best;
    }
    function spawn(e) {
      var i = slot();
      x[i] = e.x; y[i] = e.y; vx[i] = e.vx; vy[i] = e.vy;
      age[i] = 0; life[i] = e.life; heat[i] = e.heat; size[i] = e.size;
    }
    /* queue `count` embers at atMs, each made by make(rnd) -> { x, y, vx, vy, life, heat, size } */
    function emit(atMs, count, make) {
      for (var i = 0; i < count; i += 1) {
        var e = make(rnd);
        queue.push({ at: atMs / 1000, x: e.x, y: e.y, vx: e.vx, vy: e.vy, life: e.life, heat: e.heat, size: e.size });
      }
      queue.sort(function (p, q) { return p.at - q.at; });
    }
    function step(dt) {
      while (queue.length && queue[0].at <= simT) spawn(queue.shift());
      var w = 0;
      for (var i = 0; i < n; i += 1) {
        age[i] += dt;
        if (age[i] >= life[i]) continue;
        flow(x[i], y[i], simT, f);
        var h = heat[i] * (1 - age[i] / life[i]);
        vx[i] += (f.u * FLOW_SPEED + lean - vx[i]) * DRAG * dt;
        vy[i] += ((f.v * FLOW_SPEED - 30 - vy[i]) * DRAG - LIFT * (0.35 + h)) * dt;
        x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        if (w !== i) {
          x[w] = x[i]; y[w] = y[i]; vx[w] = vx[i]; vy[w] = vy[i];
          age[w] = age[i]; life[w] = life[i]; heat[w] = heat[i]; size[w] = size[i];
        }
        w += 1;
      }
      n = w;
      simT += dt;
    }
    /* runs the sim up to tMs (it never goes back) */
    function advance(tMs) {
      var target = tMs / 1000;
      var steps = 0;
      while (simT + STEP_S <= target && steps < MAX_STEPS_PER_FRAME) { step(STEP_S); steps += 1; }
      if (simT + STEP_S <= target) simT = target;   // stalled: skip ahead, keep the look
    }
    function strokeBuckets(ctx, streaks) {
      ctx.globalAlpha = 1;
      ctx.lineCap = 'round';
      for (var k = 0; k < buckets.length; k += 1) {
        var list = buckets[k];
        if (!list.length) continue;
        ctx.beginPath();
        for (var j = 0; j < list.length; j += 1) {
          var i = list[j];
          ctx.moveTo(x[i], y[i]);
          ctx.lineTo(x[i] - vx[i] * 0.02, y[i] - vy[i] * 0.02);
        }
        ctx.strokeStyle = streaks[k];
        ctx.lineWidth = 0.9 + k * 0.35;
        ctx.stroke();
      }
    }
    /* draws in CSS px; sprites.embers cool (0) to white-hot (last), sprites.streak one colour per bucket */
    function draw(ctx, sprites) {
      var set = sprites.embers; var streaks = sprites.streak;
      ctx.globalCompositeOperation = 'lighter';
      if (buckets.length !== streaks.length) buckets = streaks.map(function () { return []; });
      for (var b = 0; b < buckets.length; b += 1) buckets[b].length = 0;
      for (var i = 0; i < n; i += 1) {
        var t = 1 - age[i] / life[i];
        var h = lib.clamp(heat[i] * t, 0, 1);
        var k = Math.min(set.length - 1, Math.floor(h * set.length));
        var s = size[i] * (0.8 + h * 1.2) * Math.min(1, age[i] * 14);
        ctx.globalAlpha = Math.min(1, t * 3);
        ctx.drawImage(set[k], x[i] - s, y[i] - s, s * 2, s * 2);
        if (h > STREAK_FROM) buckets[Math.min(streaks.length - 1, Math.floor((h - STREAK_FROM) / (1 - STREAK_FROM) * streaks.length))].push(i);
      }
      strokeBuckets(ctx, streaks);
      ctx.globalCompositeOperation = 'source-over';
    }
    return { emit: emit, advance: advance, draw: draw };
  }

  /* ---------- the timeline ---------- */
  /* how far the cracks have run: a steady crawl, then a rush that lands just before the hit */
  function reachAt(cracks, t) {
    var p = lib.progress(Math.min(t, T.hit), T.crack, T.crackDur);
    return cracks.maxD * (CRAWL * p + (1 - CRAWL) * Math.pow(p, RUSH_POW));
  }
  /* the front of every arm at time t (for the sparks it throws) */
  function tipsAt(cracks, t) {
    var r = reachAt(cracks, t);
    return cracks.segs.filter(function (g) { return g.d0 < r && g.d1 >= r; });
  }

  /* sparks off the running fronts */
  function queueFronts(fx) {
    var range = lib.range;
    function at(when) {
      var tips = tipsAt(fx.cracks, when);
      if (!tips.length) return;
      fx.embers.emit(when, Math.min(4, tips.length), function (r) {
        var g = tips[Math.floor(r() * tips.length)];
        var a = Math.atan2(g.y2 - g.y1, g.x2 - g.x1) + range(r, -0.8, 0.8);
        var v = range(r, 60, 220);
        return { x: g.x2, y: g.y2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: range(r, 0.35, 0.8), heat: range(r, 0.75, 1), size: range(r, 1.2, 2.4) };
      });
    }
    for (var when = T.crack + 40; when < T.hit; when += 20) at(when);
  }

  /* the burst: from the cracks and from the heart of the hit */
  function queueBurst(run, fx) {
    var range = lib.range;
    var imp = run.impact;
    var segs = fx.cracks.segs;
    fx.embers.emit(BURST, Math.round(fx.max * 0.4), function (r) {
      var fromHeart = r() < 0.38;
      var g = segs[Math.floor(r() * segs.length)];
      var k = r();
      var x = fromHeart ? imp.x + range(r, -26, 26) : g.x1 + (g.x2 - g.x1) * k;
      var y = fromHeart ? imp.y + range(r, -26, 26) : g.y1 + (g.y2 - g.y1) * k;
      var a = fromHeart ? r() * TAU : Math.atan2(y - imp.y, x - imp.x) + range(r, -0.6, 0.6);
      var v = fromHeart ? range(r, 260, 820) : range(r, 90, 420);
      var drop = r() < 0.12;
      return { x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: range(r, 0.8, 1.6), heat: range(r, 0.82, 1), size: drop ? range(r, 5, 9) : range(r, 1.6, 4.4) };
    });
  }

  /* the pieces shed embers as they fly */
  function queueShed(fx) {
    var range = lib.range;
    var P = window.HAVOC_FORGE_PAINT;
    fx.pieces.forEach(function (p) {
      var count = 4 + Math.round(p.near * 8);
      for (var i = 0; i < count; i += 1) {
        var u = (i + 0.5) / count * p.life * 0.7;
        var q = P.piecePose(p, u, fx.lean);
        fx.embers.emit(BURST + u * T.burstDur, 1, function (r) {
          return { x: q.x + range(r, -p.bw, p.bw) * 0.3, y: q.y + range(r, -p.bh, p.bh) * 0.3,
            vx: range(r, -60, 60), vy: range(r, -120, -20), life: range(r, 0.5, 1.1), heat: q.heat * range(r, 0.7, 1), size: range(r, 1, 2.6) };
        });
      }
    });
  }

  /* the anvil: sparks off the card as it lands, then a last slow drift of cooling embers from below */
  function queueAnvil(run, fx) {
    var range = lib.range;
    var av = fx.anvil;
    fx.embers.emit(T.card + 20, 80, function (r) {
      var side = r() < 0.5 ? -1 : 1;
      var v = range(r, 160, 560);
      var a = side < 0 ? Math.PI + range(r, -0.2, 0.7) : -range(r, -0.2, 0.7);   // out and up
      return { x: av.x + (side < 0 ? 0 : av.w) + range(r, -6, 6), y: av.y + av.h * range(r, 0.3, 0.9),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - range(r, 60, 260), life: range(r, 0.35, 0.8), heat: 1, size: range(r, 1, 2.4) };
    });
    fx.embers.emit(T.card + 200, 40, function (r) {
      return { x: run.rect.left + r() * run.rect.width, y: run.vh + 10, vx: 0, vy: range(r, -220, -120),
        life: range(r, 0.6, 1), heat: range(r, 0.4, 0.75), size: range(r, 1.2, 3) };
    });
  }

  function shakeFrames(rnd) {
    var frames = [{ transform: 'translate3d(0, 0, 0) scale(1.035)' }];
    var steps = 9;
    for (var i = 1; i < steps; i += 1) {
      var k = Math.pow(1 - i / steps, 2) * SHAKE_PX;
      var a = rnd() * TAU;
      frames.push({ transform: 'translate3d(' + (Math.cos(a) * k).toFixed(1) + 'px,' + (Math.sin(a) * k).toFixed(1) + 'px,0) scale(' + (1 + 0.035 * (1 - i / steps)).toFixed(4) + ')' });
    }
    frames.push({ transform: 'translate3d(0, 0, 0) scale(1)' });
    return frames;
  }

  /* everything the break needs, made before the overlay shows */
  function prepare(run, snap) {
    var P = window.HAVOC_FORGE_PAINT;
    var bag = run.bag;
    var dpr = run.dpr;
    var pal = P.palette(run);
    var box = snap ? snap.rect : run.rect;
    var geo = lib.rng(run.seed);
    var pieces = P.buildPieces(geo, run.impact, box, P.pieceCount(geo, run.vw));
    var cracks = P.buildCracks(geo, run.impact, box, pieces);
    var core = { x: run.impact.x, y: run.impact.y, r: cracks.reach * 0.75 };
    var tiles = pieces.map(function (p) { return P.bakePiece(bag, snap, p, dpr, core, pal); });
    var max = Math.round((run.vw < PHONE_MAX_W ? EMBERS_PHONE : EMBERS_DESK) * (run.slow ? SLOW_SHARE : 1));
    var lean = lib.range(geo, -45, 45);
    var canvas = bag.canvas(run.vw, run.vh, dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2D canvas');
    return { snap: snap, pal: pal, cracks: cracks, pieces: pieces, tiles: tiles, max: max, lean: lean, canvas: canvas, ctx: ctx,
      embers: createEmbers(lib.rng(run.seed ^ 0x9E3779B9), max, lean * 0.6),
      sprites: P.makeSprites(bag, pal), phase: geo() * TAU, paths: P.crackCache(cracks),
      glowCap: Math.max(run.rect.width, run.rect.height) * 0.6, anvil: null };
  }

  /* before the burst: the screen heats, the cracks run, the hit-stop */
  function paintHeat(run, fx, t) {
    var P = window.HAVOC_FORGE_PAINT;
    var ctx = fx.ctx; var imp = run.impact;
    var tc = Math.min(t, T.hit);
    var heat = lib.ease.inQuad(lib.progress(tc, T.heat, T.heatDur));
    var reach = reachAt(fx.cracks, tc);
    var scale = 1 - 0.01 * lib.ease.outCubic(lib.progress(tc, 0, 280)) + 0.026 * lib.ease.inQuad(lib.progress(tc, 470, 190));
    var flare = lib.progress(t, T.hit - 40, 40);
    /* the hit-stop: the screen drops dark so the white-hot lines carry the frame */
    var stop = t >= T.hit ? 1 : 0;
    if (fx.snap) P.drawScreen(ctx, fx.snap, imp, { heat: heat + 0.55 * stop, haze: 4.2 * heat, scale: scale, t: tc, phase: fx.phase }, fx.pal);
    ctx.save();
    ctx.translate(imp.x, imp.y); ctx.scale(scale, scale); ctx.translate(-imp.x, -imp.y);
    P.drawHotSpots(ctx, fx.cracks, fx.sprites, { reach: reach + 60, heat: Math.max(heat, 0.25 * lib.progress(t, 0, 160)), flare: flare, alpha: 1 });
    P.drawCracks(ctx, fx.cracks, fx.sprites, { reach: reach, heat: heat, flare: flare, alpha: 1, t: tc, path: fx.paths }, fx.pal);
    ctx.restore();
  }

  /* the burst: the core glow, the pieces, the cracks burning out, the shock wave */
  function paintBurst(run, fx, t) {
    var P = window.HAVOC_FORGE_PAINT;
    var ctx = fx.ctx; var imp = run.impact;
    var u = (t - BURST) / T.burstDur;
    var core = 1 - lib.ease.outQuad(lib.progress(t, BURST, 800));
    ctx.globalCompositeOperation = 'lighter';
    P.glow(ctx, fx.sprites.red, imp.x, imp.y, Math.min(fx.glowCap, 380 * (0.6 + 0.6 * u)), 0.85 * core);
    P.glow(ctx, fx.sprites.gold, imp.x, imp.y, 150 * (0.7 + u), 0.8 * core * core);
    ctx.globalCompositeOperation = 'source-over';
    var clear = 1 - CARD_CLEAR * lib.ease.outQuad(lib.progress(t, T.card - 60, 320));
    P.drawPieces(ctx, fx.pieces, fx.tiles, Math.min(u, 1), fx.lean, run.dpr, clear);
    P.drawCracks(ctx, fx.cracks, fx.sprites, { reach: fx.cracks.maxD, heat: 1, flare: 1, alpha: 1 - lib.progress(t, BURST, 80), t: t, path: fx.paths }, fx.pal);
    drawRing(ctx, run, fx.pal, lib.progress(t, BURST, RING_MS));
  }

  /* the anvil flash where the card lands */
  function paintAnvil(fx, t) {
    var P = window.HAVOC_FORGE_PAINT;
    var anvil = t < T.card ? 0 : 1 - lib.ease.outCubic(lib.progress(t, T.card, 420));
    if (anvil <= 0 || !fx.anvil) return;
    var av = fx.anvil; var ctx = fx.ctx;
    ctx.globalCompositeOperation = 'lighter';
    P.glow(ctx, fx.sprites.gold, av.x + av.w / 2, av.y + av.h / 2, av.w * 0.9, 0.9 * anvil);
    P.glow(ctx, fx.sprites.white, av.x + av.w / 2, av.y + av.h / 2, av.w * 0.55, 0.7 * anvil * anvil);
    ctx.globalCompositeOperation = 'source-over';
  }

  /* the white flash of the hit: a two-frame pop over the screen, a core that holds through the
     hit-stop, then gone fast */
  function paintFlash(run, fx, t) {
    var flash = t < T.hit ? 0 : 1 - lib.ease.outQuad(lib.progress(t, BURST, 170));
    if (flash <= 0) return;
    var ctx = fx.ctx; var imp = run.impact;
    ctx.globalCompositeOperation = 'lighter';
    /* tight while frozen, so the lines stay sharp; it blooms open on the release */
    var bloom = t < BURST ? 110 + 50 * lib.progress(t, T.hit, T.hold) : 160 + 280 * lib.ease.outCubic(lib.progress(t, BURST, 170));
    window.HAVOC_FORGE_PAINT.glow(ctx, fx.sprites.white, imp.x, imp.y, bloom, flash);
    var pop = 1 - lib.progress(t, T.hit, POP_MS);
    if (pop > 0) {
      ctx.globalAlpha = 0.3 * pop;
      ctx.fillStyle = fx.pal.pop;
      ctx.fillRect(0, 0, run.vw, run.vh);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* one frame at t ms */
  function paint(run, fx, t) {
    var ctx = fx.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
    ctx.setTransform(run.dpr, 0, 0, run.dpr, 0, 0);
    if (t < BURST) paintHeat(run, fx, t);
    else paintBurst(run, fx, t);
    paintAnvil(fx, t);
    fx.embers.advance(t);
    fx.embers.draw(ctx, fx.sprites);
    paintFlash(run, fx, t);
  }

  /* the shock wave: a hot soft band with a thin bright lip, quick, out from the hit */
  function drawRing(ctx, run, pal, k) {
    if (k <= 0 || k >= 1) return;
    var imp = run.impact; var box = run.rect;
    var r = 24 + lib.ease.outCubic(k) * Math.max(box.width, box.height) * 0.62;
    var fade = Math.pow(1 - k, 1.6);
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.width, box.height);
    ctx.clip();   // the wave runs through the screen that broke, not the empty sides on a desktop
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.arc(imp.x, imp.y, r, 0, TAU);
    [[0.32, 10 + 40 * (1 - k)], [0.55, 3 + 8 * (1 - k)], [0.8, 1.2]].forEach(function (band, i) {
      ctx.strokeStyle = pal.ring[i];
      ctx.globalAlpha = band[0] * fade;
      ctx.lineWidth = band[1];
      ctx.stroke();
    });
    ctx.restore();
  }

  /* ---------- the card: forged in, white-hot, cooling through red (loss) or blue (win) ---------- */
  var SLAM = 'cubic-bezier(.55, 0, .9, .4)';
  var RISE = 'cubic-bezier(.16, 1, .3, 1)';
  var COOL = 'cubic-bezier(.4, 0, .6, 1)';
  var SLAM_FROM = 1.16;
  var SLAM_MS = 150;
  var EDGE = 8;

  function hotCopy(run, rect, cls) {
    var wrap = run.card.card.cloneNode(true);
    wrap.removeAttribute('data-kind');
    Array.prototype.forEach.call(wrap.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
    wrap.setAttribute('aria-hidden', 'true');
    wrap.className = 'sh-card f3-hot ' + cls;
    wrap.style.left = rect.left + 'px';
    wrap.style.top = rect.top + 'px';
    wrap.style.width = rect.width + 'px';
    run.top.appendChild(wrap);
    return wrap;
  }

  /* the slam starts bigger, but never wider than the screen */
  function slamScale(run, rect) {
    var fit = rect.width > 0 ? (run.vw - 2 * EDGE) / rect.width : SLAM_FROM;
    return Math.max(1, Math.min(SLAM_FROM, fit));
  }

  function up(px) { return [{ opacity: 0, transform: 'translate3d(0, ' + px + 'px, 0)' }, { opacity: 1, transform: 'none' }]; }

  function forgeCard(run, at, win) {
    var c = run.card;
    function a(el, frames, o) { return run.bag.anim(el, frames, o); }
    var rect = c.card.getBoundingClientRect();
    var white = hotCopy(run, rect, win ? 'f3-white is-blue' : 'f3-white');
    var cool = hotCopy(run, rect, win ? 'f3-blue' : 'f3-red');
    var s0 = slamScale(run, rect);
    var slam = [{ transform: 'scale(' + s0.toFixed(3) + ')' }, { transform: 'scale(1)' }];
    /* everything lands together, then the thump after the hit */
    [c.card, white, cool].forEach(function (el) {
      a(el, slam, { duration: SLAM_MS, delay: at, easing: SLAM });
      a(el, [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 7px, 0)', offset: 0.22 },
        { transform: 'translate3d(0, -2px, 0)', offset: 0.6 }, { transform: 'translate3d(0, 0, 0)' }],
      { duration: 300, delay: at + SLAM_MS, fill: 'none', composite: 'add' });
    });
    /* white-hot first, red-hot (or blue-hot) through the middle, the real card last; the easing
       sits on each step, so "on" is on at once and the cooling is slow */
    a(white, [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.4, easing: COOL }, { opacity: 0 }], { duration: 560, delay: at });
    a(cool, [{ opacity: 0, easing: COOL }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.5, easing: COOL }, { opacity: 0 }], { duration: 760, delay: at + 120 });
    [c.title, c.value, c.stamp].forEach(function (el) {
      if (!el.hidden) a(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: at + 400, easing: COOL });
    });
    a(c.stamp, [{ transform: 'scale(1.35) rotate(-10deg)' }, { transform: 'scale(1) rotate(-4deg)' }], { duration: 220, delay: at + 40, easing: SLAM });
    a(run.pool, [{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1.18)', offset: 0.3 },
      { opacity: 0.8, transform: 'scale(1)' }], { duration: 820, delay: at + 30, easing: 'ease-out' });
    a(c.kicker, up(10), { duration: 320, delay: at + 420, easing: RISE });
    a(c.line, up(10), { duration: 380, delay: at + 520, easing: RISE });
    a(c.actions, up(18), { duration: 400, delay: at + 560, easing: RISE });
  }

  /* the rect of the value (or the title) for the sparks of the hit, in viewport px */
  function anvilRect(run) {
    var el = run.card.value.hidden ? run.card.title : run.card.value;
    var r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  /* ---------- play ---------- */
  function start(run, fx) {
    var bag = run.bag;
    run.fx.appendChild(fx.canvas);
    paint(run, fx, 0);
    run.begin();
    fx.anvil = anvilRect(run);
    queueFronts(fx);
    queueBurst(run, fx);
    queueShed(fx);
    queueAnvil(run, fx);
    bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    bag.anim(fx.canvas, shakeFrames(lib.rng(run.seed ^ 0x51ED)), { duration: SHAKE_MS, delay: BURST, fill: 'none', easing: 'linear' });
    bag.anim(fx.canvas, [{ opacity: 1 }, { opacity: 0 }], { duration: T.fxOutDur, delay: T.fxOut, easing: 'ease-in' });
    forgeCard(run, T.card, fx.pal.win);
    var t0 = performance.now();
    bag.loop(function () {
      var t = performance.now() - t0;
      paint(run, fx, lib.clamp(t, 0, T.settle));
      return t < T.settle;
    });
    bag.timeout(run.settle, T.settle);
    return run.done;
  }

  function play(target, opts) {
    var o = opts || {};
    var meta = { name: NAME, budget: BUDGET_MS };
    return lib.useCss(S.CSS).then(function () {
      var run = lib.createRun(target, o, meta);
      if (run.reduced) return run.still();
      if (!window.HAVOC_FORGE_PAINT) throw new Error('shatter-forge-paint.js is not loaded');
      return lib.snapshot(run.target, { bag: run.bag, dpr: run.dpr }).catch(function (e) {
        if (window.console) console.warn('[forge] snapshot failed; breaking a dark screen', e);
        return null;
      }).then(function (snap) {
        if (run.closed) return run.done;
        return start(run, prepare(run, snap));
      });
    });
  }

  S.register(NAME, { play: play, budget: BUDGET_MS, centered: false });
})();
