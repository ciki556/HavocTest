/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/crack-geometry.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* crack-geometry.js: the crack pattern for crack.js, worked out once per run (pure maths, no DOM).
   Loaded before crack.js. window.HAVOC_CRACK_GEO.plan(w, h, o, seed, T, opts) returns
     { R, hole, shards, cracks, dust }   all in viewport px
   The style comes from the logo's shattered H: the break is one-sided, a fan of long tapering
   wedges bent by one sharp kink, a couple of short cracks going backwards, slanted chips.
   The shards are the wedges between the main cracks plus one big piece behind the fan (the short
   back cracks are drawn but do not split it), and they keep a jagged hole round the impact, so
   their thin tips never overlap. */
(function () {
  'use strict';

  var FAN_MIN_DEG = 120;      // the main cracks spread over a fan this wide ...
  var FAN_MAX_DEG = 150;      // ... to this wide, pointing away from the nearest screen edge
  var BACK_RAYS = 2;          // short cracks going backwards
  var KINK_MIN_DEG = 15;      // the one sharp bend in each crack
  var KINK_MAX_DEG = 25;
  var HOLE_MIN = 40;          // the jagged hole round the impact (radius, px)
  var HOLE_MAX = 60;
  var SPLIT_OVER_DEG = 30;    // a fan wedge wider than this may get a cross crack far out ...
  var MAX_CROSS = 3;          // ... at most this many
  var MAIN_W0 = 7;            // a main crack is a gap this wide at the impact, tapering to a point

  function rng(seed) {   // mulberry32: the same seed draws the same cracks
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function rad(deg) { return deg * Math.PI / 180; }
  function at(x, y, deg, d) { return { x: x + Math.cos(rad(deg)) * d, y: y + Math.sin(rad(deg)) * d }; }
  function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  function angleOf(o, p) { return Math.atan2(p.y - o.y, p.x - o.x) * 180 / Math.PI; }
  /* when an ease-out-cubic run reaches fraction f of its length */
  function timeAt(f) { return 1 - Math.cbrt(1 - clamp(f, 0, 1)); }

  /* A polyline with its running length, so it can be drawn up to any length and split. */
  function path(points) {
    var cum = [0];
    for (var i = 1; i < points.length; i += 1) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
    return { pts: points, cum: cum, total: cum[cum.length - 1] };
  }
  function pointAt(p, d) {
    for (var i = 1; i < p.pts.length; i += 1) {
      if (p.cum[i] >= d) {
        var f = (d - p.cum[i - 1]) / Math.max(1e-6, p.cum[i] - p.cum[i - 1]);
        var a = p.pts[i - 1];
        var b = p.pts[i];
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, i: i, dir: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
      }
    }
    var last = p.pts[p.pts.length - 1];
    return { x: last.x, y: last.y, i: p.pts.length, dir: 0 };
  }
  /* The points of p from the start up to length d, and from d to the end. */
  function head(p, d) {
    var c = pointAt(p, d);
    return p.pts.slice(0, c.i).concat([{ x: c.x, y: c.y }]);
  }
  function tail(p, d) {
    var c = pointAt(p, d);
    return [{ x: c.x, y: c.y }].concat(p.pts.slice(c.i));
  }

  /* One crack: a short kick out of the impact, a long run, one sharp kink, out past the edge. */
  function ray(o, deg, R, rnd) {
    var k1 = (rnd() - 0.5) * 8;
    var kink = (rnd() < 0.5 ? -1 : 1) * (KINK_MIN_DEG + rnd() * (KINK_MAX_DEG - KINK_MIN_DEG));
    var d1 = 70 + rnd() * 40;
    var d2 = R * (0.24 + rnd() * 0.2);
    var p1 = at(o.x, o.y, deg + k1, d1);
    var p2 = at(p1.x, p1.y, deg + k1 * 0.3, d2 - d1);
    var p3 = at(p2.x, p2.y, deg + kink, R - d2);
    return path([{ x: o.x, y: o.y }, p1, p2, p3]);
  }

  /* points along a circle round o, strictly between two angles */
  function arc(o, R, fromDeg, toDeg) {
    var pts = [];
    var span = toDeg - fromDeg;
    var steps = Math.max(1, Math.ceil(span / 15));
    for (var s = 1; s < steps; s += 1) pts.push(at(o.x, o.y, fromDeg + span * s / steps, R));
    return pts;
  }

  /* The fan points away from the nearest screen edge, so the break has room to run. */
  function fanDirection(w, h, o, rnd) {
    var edges = [{ d: o.x, deg: 0 }, { d: w - o.x, deg: 180 }, { d: o.y, deg: 90 }, { d: h - o.y, deg: 270 }];
    var near = edges.reduce(function (m, e) { return e.d < m.d ? e : m; });
    return near.deg + (rnd() - 0.5) * 40;
  }

  /* The angles of every crack, sorted round the impact, each tagged main or back. */
  function rayAngles(dir, rnd) {
    var mains = 4 + (rnd() < 0.5 ? 1 : 0);
    var fan = FAN_MIN_DEG + rnd() * (FAN_MAX_DEG - FAN_MIN_DEG);
    var step = fan / (mains - 1);
    var list = [];
    for (var i = 0; i < mains; i += 1) {
      var jitter = (i === 0 || i === mains - 1) ? 0 : (rnd() - 0.5) * step * 0.35;
      list.push({ deg: dir - fan / 2 + i * step + jitter, main: true });
    }
    var back = dir + 180;
    for (var b = 0; b < BACK_RAYS; b += 1) {
      var side = b === 0 ? -1 : 1;
      list.push({ deg: back + side * (28 + rnd() * 18), main: false });
    }
    var base = list[0].deg;
    return list
      .map(function (r) { return { deg: base + ((((r.deg - base) % 360) + 360) % 360), main: r.main }; })
      .sort(function (x, y) { return x.deg - y.deg; });
  }

  /* the jagged edge of the hole, going back from angle b to angle a (b > a) */
  function holeEdge(o, aDeg, bDeg, r, rnd) {
    var pts = [];
    var steps = Math.max(2, Math.ceil((bDeg - aDeg) / 16));
    for (var k = steps - 1; k >= 1; k -= 1) pts.push(at(o.x, o.y, aDeg + (bDeg - aDeg) * k / steps, r * (0.84 + rnd() * 0.26)));
    return pts;
  }

  /* The full plan: the hole, shard polygons, the cracks to draw (with start times) and the dust.
     opts.maxShards caps the shard count (fewer copies of the screen on slow phones). */
  function plan(w, h, o, seed, T, opts) {
    var rnd = rng(seed);
    var maxShards = (opts && opts.maxShards) || 9;
    var R = Math.hypot(Math.max(o.x, w - o.x), Math.max(o.y, h - o.y)) + 80;
    var r = HOLE_MIN + rnd() * (HOLE_MAX - HOLE_MIN);
    var dir = fanDirection(w, h, o, rnd);
    var angles = rayAngles(dir, rnd);

    var rays = angles.map(function (a) {
      var p = ray(o, a.deg, R, rnd);
      var rim = r * (0.85 + rnd() * 0.3);
      return { p: p, main: a.main, rim: rim, rimPt: pointAt(p, rim) };
    });

    /* the cracks drawn on the screen: main ones long (two stop short of the edge), back ones short */
    var stopShort = {};
    var mainIdx = rays.map(function (x, i) { return x.main ? i : -1; }).filter(function (i) { return i >= 0; });
    var shortA = mainIdx[1 + Math.floor(rnd() * (mainIdx.length - 2))];
    stopShort[shortA] = true;
    stopShort[mainIdx[rnd() < 0.5 ? 0 : mainIdx.length - 1]] = true;
    var cracks = rays.map(function (x, idx) {
      var drawn = path(tail(x.p, x.rim));
      var len;
      if (!x.main) len = 50 + rnd() * 60;
      else if (stopShort[idx]) len = drawn.total * (0.32 + rnd() * 0.22);
      else len = drawn.total;
      return { p: drawn, len: Math.min(len, drawn.total), w0: x.main ? MAIN_W0 - rnd() * 1.5 : 3.2, w1: 0,
        start: T.impact + 20 + Math.round(rnd() * 60), dur: x.main ? 380 : 220, main: x.main, rim: x.rim };
    });

    /* wedges between neighbouring main cracks (the last one is the big piece behind the fan),
       unwrapped so each goes the same way round */
    var bounds = rays.map(function (x, i) { return i; }).filter(function (i) { return rays[i].main; });
    var wedges = bounds.map(function (idx, k) {
      var x = rays[idx];
      var y = rays[bounds[(k + 1) % bounds.length]];
      var a0 = angleOf(o, x.p.pts[x.p.pts.length - 1]);
      var a1 = angleOf(o, y.p.pts[y.p.pts.length - 1]);
      while (a1 <= a0) a1 += 360;
      var h0 = angleOf(o, x.rimPt);
      var h1 = angleOf(o, y.rimPt);
      while (h1 <= h0) h1 += 360;
      return { a: x, b: y, a0: a0, a1: a1, h0: h0, h1: h1, span: a1 - a0, ia: idx, ib: bounds[(k + 1) % bounds.length] };
    });
    var order = wedges.map(function (wd, idx) { return idx; }).sort(function (x, y) { return wedges[y].span - wedges[x].span; });
    var splitSet = {};
    var extra = Math.min(MAX_CROSS, Math.max(0, maxShards - wedges.length));
    order.forEach(function (idx) {
      var span = wedges[idx].span;
      if (extra > 0 && span > SPLIT_OVER_DEG && span < 120) { splitSet[idx] = true; extra -= 1; }
    });

    var hole = [];
    var shards = [];
    wedges.forEach(function (wd, idx) {
      var outer = arc(o, R, wd.a0, wd.a1);
      var rimEdge = holeEdge(o, wd.h0, wd.h1, r, rnd);
      hole = hole.concat([{ x: wd.a.rimPt.x, y: wd.a.rimPt.y }], rimEdge.slice().reverse());
      var bRev = tail(wd.b.p, wd.b.rim).reverse();
      if (!splitSet[idx]) {
        shards.push(tail(wd.a.p, wd.a.rim).concat(outer, bRev, rimEdge));
        return;
      }
      /* a cross crack from crack a to crack b, with a sharp bend in the middle */
      var reach = Math.min(R * 0.7, Math.max(150, Math.hypot(w, h) * (0.3 + rnd() * 0.18)));
      var da = reach;
      var db = reach * (0.8 + rnd() * 0.4);
      var A = pointAt(wd.a.p, da);
      var B = pointAt(wd.b.p, db);
      var mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      var bend = at(mid.x, mid.y, angleOf(o, mid), (rnd() < 0.5 ? -1 : 1) * (12 + rnd() * 22));
      var aIn = tail(path(head(wd.a.p, da)), wd.a.rim);
      var bIn = tail(path(head(wd.b.p, db)), wd.b.rim).reverse();
      shards.push(aIn.concat([bend], bIn, rimEdge));
      shards.push(tail(wd.a.p, da).concat(outer, tail(wd.b.p, db).reverse(), [bend]));
      /* drawn only where both cracks are long ones; otherwise the seam shows when the screen splits */
      var parent = cracks[wd.ia];
      var sibling = cracks[wd.ib];
      if (!parent.main || !sibling.main || da - wd.a.rim > parent.len || db - wd.b.rim > sibling.len) return;
      var reachAt = parent.start + timeAt((da - wd.a.rim) / parent.len) * parent.dur;
      var cross = path([{ x: A.x, y: A.y }, bend, { x: B.x, y: B.y }]);
      cracks.push({ p: cross, len: cross.total, w0: 3, w1: 0, start: Math.round(reachAt + 40), dur: 200, main: false });
    });

    /* branches peel off the long cracks at 20 to 34 degrees, like the slivers in the logo */
    rays.forEach(function (x, idx) {
      var parent = cracks[idx];
      if (!x.main || parent.len < 140) return;
      var count = rnd() < 0.6 ? 1 : 0;
      for (var b = 0; b < count; b += 1) {
        var s = 40 + rnd() * Math.min(parent.len * 0.6, 240);
        var c = pointAt(parent.p, s);
        var side = (b % 2 === 0 ? 1 : -1) * (rnd() < 0.5 ? 1 : -1);
        var bdir = c.dir + side * (20 + rnd() * 14);
        var blen = 40 + rnd() * 90;
        var m = at(c.x, c.y, bdir, blen * 0.55);
        var e = at(m.x, m.y, bdir + side * (KINK_MIN_DEG + rnd() * 8), blen * 0.45);
        var bp = path([{ x: c.x, y: c.y }, m, e]);
        cracks.push({ p: bp, len: bp.total, w0: 2.6, w1: 0,
          start: Math.round(parent.start + timeAt(s / parent.len) * parent.dur), dur: 150 + Math.round(rnd() * 60), main: false });
      }
    });

    return { R: R, r: r, dir: dir, hole: hole, shards: shards, cracks: cracks, dust: dust(o, dir, rnd, T) };
  }

  /* Dust and slivers: a few chips at the impact, a burst when the shards go, mostly along the fan. */
  function dust(o, dir, rnd, T) {
    var list = [];
    function add(count, t0, vMin, vMax, sliverShare, spread) {
      for (var i = 0; i < count; i += 1) {
        var a = rad(dir + (rnd() - 0.5) * spread);
        var v = vMin + rnd() * (vMax - vMin);
        var sliver = rnd() < sliverShare;
        list.push({
          t0: t0 + rnd() * 60, life: 420 + rnd() * 520,
          x: o.x + (rnd() - 0.5) * 18, y: o.y + (rnd() - 0.5) * 18,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          size: sliver ? 7 + rnd() * 12 : 1.2 + rnd() * 2.6,
          sliver: sliver, rot: a + (rnd() - 0.5) * 0.6, spin: (rnd() - 0.5) * 6,
          hot: rnd() < 0.45
        });
      }
    }
    add(10, T.impact, 0.25, 0.7, 0.6, 140);    // chips at the impact (px per ms), along the fan
    add(60, T.burst, 0.5, 1.6, 0.25, 300);     // the burst
    return list;
  }

  window.HAVOC_CRACK_GEO = Object.freeze({ plan: plan, path: path, head: head, pointAt: pointAt, rng: rng, clamp: clamp, dist: dist });
})();
