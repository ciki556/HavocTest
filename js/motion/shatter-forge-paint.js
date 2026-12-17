/* HAVOC shatter, Forge burst (duel won and duel lost): the shapes, the palette and the drawing.
   Ported from ecosystem/prototypes/shatter/designs/3 (forge-geometry.js and forge-paint.js) as a
   classic script. Exposes window.HAVOC_FORGE_PAINT (frozen); js/motion/shatter-forge.js uses it.
   Needs js/motion/shatter-core.js first (window.HAVOC_SHATTER.lib). No DOM work at load.

   palette(run)  the heat ramp for the run, from the CSS variables:
                   loss (duel lost): dark red, red, orange, --you amber, --you-hot, white (the lava)
                   win  (duel won):  deep navy, --them-deep, --them blue, --them-soft, --them-pale, white
   buildPieces   the molten pieces: Voronoi cells, packed tighter near the impact
   buildCracks   the cracks: the pieces' edges, reached from the impact outward
   makeSprites   glow and ember sprites, made once per run (through the run's bag)
   bakePiece     a piece of the screen as two tiles side by side: cooled | hot
   drawScreen    the screen with the heat haze and the dimming
   drawCracks    the cracks up to a reach, four strokes: glow, body, heat, white core
   drawHotSpots  the forks and the impact heating up
   drawPieces    the pieces flying and cooling
   Everything draws in CSS px (the caller sets the dpr transform). Canvas 2D only. */
(function () {
  'use strict';

  if (window.HAVOC_FORGE_PAINT) return;

  /* ---------- the shapes ---------- */
  var STEP_MIN = 7;
  var STEP_MAX = 13;
  var TURN = 0.5;            // the most a hit fracture turns per step (radians)
  var MAX_SEGS = 900;
  var MERGE_PX = 1.5;        // cell corners this close are one point
  var JAG_EVERY = 13;        // a crack bends every this many px ...
  var JAG_PX = 2.4;          // ... by up to this much to the side
  var HOT_SPOTS = 10;
  var MIN_AREA = 40;         // a cell smaller than this (px^2) is not a piece
  var PIECES_PHONE = 30;
  var PIECES_DESK = 38;
  var PIECES_EXTRA = 10;
  var PHONE_MAX_W = 700;
  var TAU = Math.PI * 2;

  function L() { return window.HAVOC_SHATTER.lib; }

  function inside(p, box, margin) {
    return p.x > box.left - margin && p.x < box.left + box.width + margin
      && p.y > box.top - margin && p.y < box.top + box.height + margin;
  }

  /* the farthest a corner of the box is from p */
  function reachOf(p, box) {
    var far = 0;
    [box.left, box.left + box.width].forEach(function (x) {
      [box.top, box.top + box.height].forEach(function (y) { far = Math.max(far, Math.hypot(x - p.x, y - p.y)); });
    });
    return far;
  }

  function onBorder(v, box) {
    return Math.abs(v.x - box.left) < 1 || Math.abs(v.x - box.left - box.width) < 1
      || Math.abs(v.y - box.top) < 1 || Math.abs(v.y - box.top - box.height) < 1;
  }

  function containsPoint(poly, p) {
    var ins = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      var a = poly[i]; var b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) ins = !ins;
    }
    return ins;
  }

  /* the crack network: every cell edge once, and the impact joined to the corners of its cell */
  function network(impact, box, pieces) {
    var verts = [{ x: impact.x, y: impact.y }];
    function vid(v) {
      for (var i = 0; i < verts.length; i += 1) {
        if (Math.abs(verts[i].x - v.x) < MERGE_PX && Math.abs(verts[i].y - v.y) < MERGE_PX) return i;
      }
      verts.push({ x: v.x, y: v.y });
      return verts.length - 1;
    }
    var edges = new Map();
    function link(a, b) { if (a !== b) edges.set(Math.min(a, b) + ':' + Math.max(a, b), [a, b]); }
    pieces.forEach(function (p) {
      var ids = p.poly.map(vid);
      ids.forEach(function (a, i) {
        var b = ids[(i + 1) % ids.length];
        if (!(onBorder(verts[a], box) && onBorder(verts[b], box))) link(a, b);
      });
      if (containsPoint(p.poly, impact)) ids.forEach(function (a) { link(0, a); });
    });
    return { verts: verts, edges: Array.from(edges.values()) };
  }

  /* how far each corner is from the impact, along the cracks (Dijkstra, small graph) */
  function distances(verts, edges) {
    var adj = verts.map(function () { return []; });
    edges.forEach(function (e) {
      var len = Math.hypot(verts[e[0]].x - verts[e[1]].x, verts[e[0]].y - verts[e[1]].y);
      adj[e[0]].push([e[1], len]); adj[e[1]].push([e[0], len]);
    });
    var dist = verts.map(function () { return Infinity; });
    var done = verts.map(function () { return false; });
    dist[0] = 0;
    for (var k = 0; k < verts.length; k += 1) {
      var u = -1;
      for (var i = 0; i < verts.length; i += 1) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || dist[u] === Infinity) break;
      done[u] = true;
      adj[u].forEach(function (n) { if (dist[u] + n[1] < dist[n[0]]) dist[n[0]] = dist[u] + n[1]; });
    }
    return dist;
  }

  /* a crack from a to b in short jagged steps, growing from a (at distance d) */
  function jagged(rnd, out, a, b, d) {
    var range = L().range;
    var len = Math.hypot(b.x - a.x, b.y - a.y);
    var parts = Math.max(1, Math.ceil(len / JAG_EVERY));
    var nx = -(b.y - a.y) / (len || 1); var ny = (b.x - a.x) / (len || 1);
    var px = a.x; var py = a.y;
    for (var i = 1; i <= parts; i += 1) {
      var t = i / parts;
      var off = i === parts ? 0 : range(rnd, -JAG_PX, JAG_PX) * Math.sin(t * Math.PI);
      var x = a.x + (b.x - a.x) * t + nx * off; var y = a.y + (b.y - a.y) * t + ny * off;
      out.push({ x1: px, y1: py, x2: x, y2: y, d0: d + len * (i - 1) / parts, d1: d + len * t, w: 1 });
      px = x; py = y;
    }
  }

  /* small hit fractures that wander out of the impact */
  function fractures(rnd, out, impact) {
    var range = L().range;
    var arms = 4 + Math.floor(rnd() * 4);
    for (var i = 0; i < arms; i += 1) {
      var a = rnd() * TAU; var x = impact.x; var y = impact.y; var d = 0;
      var len = range(rnd, 22, 64);
      while (d < len) {
        var step = range(rnd, STEP_MIN, STEP_MAX);
        a += range(rnd, -TURN, TURN);
        var nx = x + Math.cos(a) * step; var ny = y + Math.sin(a) * step;
        out.push({ x1: x, y1: y, x2: nx, y2: ny, d0: d, d1: d + step, w: 0.5 });
        x = nx; y = ny; d += step;
      }
    }
  }

  /* -> { segs: [{ x1, y1, x2, y2, d0, d1, w }], nodes: [{ x, y, d, r }], maxD, reach }
     The cracks run along the edges of the pieces, so the burst breaks exactly where it glowed.
     d0 / d1: how far along the cracks a segment starts and ends (a reach R shows every d0 < R). */
  function buildCracks(rnd, impact, box, pieces) {
    var clamp = L().clamp;
    var net = network(impact, box, pieces);
    var verts = net.verts;
    var dist = distances(verts, net.edges);
    var segs = [];
    net.edges.forEach(function (e) {
      if (!isFinite(dist[e[0]]) || !isFinite(dist[e[1]])) return;
      var from = dist[e[0]] <= dist[e[1]] ? e[0] : e[1];
      var to = from === e[0] ? e[1] : e[0];
      if (segs.length < MAX_SEGS) jagged(rnd, segs, verts[from], verts[to], dist[from]);
    });
    fractures(rnd, segs, impact);
    var maxD = segs.reduce(function (m, g) { return Math.max(m, g.d1); }, 1);
    segs.forEach(function (g) { if (g.w === 1) g.w = clamp(1.15 - (g.d0 / maxD) * 0.95, 0.25, 1.15); });
    var nodes = verts.map(function (v, i) { return { x: v.x, y: v.y, d: dist[i], r: clamp(1.2 - dist[i] / maxD, 0.3, 1.2) }; })
      .filter(function (n) { return isFinite(n.d) && inside(n, box, -4); })
      .sort(function (p, q) { return p.d - q.d; }).slice(0, HOT_SPOTS);
    return Object.freeze({ segs: segs, nodes: nodes, maxD: maxD, reach: reachOf(impact, box) });
  }

  /* keeps the side of the line between p and q that is nearer p (one Voronoi step); a new array */
  function clipHalf(poly, p, q) {
    var nx = q.x - p.x; var ny = q.y - p.y;
    var mx = (p.x + q.x) / 2; var my = (p.y + q.y) / 2;
    function side(v) { return (v.x - mx) * nx + (v.y - my) * ny; }
    var res = [];
    for (var i = 0; i < poly.length; i += 1) {
      var a = poly[i]; var b = poly[(i + 1) % poly.length];
      var sa = side(a); var sb = side(b);
      if (sa <= 0) res.push(a);
      if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
        var t = sa / (sa - sb);
        res.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return res;
  }

  function centroid(poly) {
    var a = 0; var cx = 0; var cy = 0;
    for (var i = 0; i < poly.length; i += 1) {
      var p = poly[i]; var q = poly[(i + 1) % poly.length];
      var c = p.x * q.y - q.x * p.y;
      a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
    }
    if (Math.abs(a) < 1e-6) return { x: poly[0].x, y: poly[0].y, area: 0 };
    return { x: cx / (3 * a), y: cy / (3 * a), area: Math.abs(a / 2) };
  }

  function seedPoints(rnd, impact, box, count) {
    var pts = [];
    var r = Math.max(box.width, box.height);
    for (var i = 0; pts.length < count && i < count * 6; i += 1) {
      var near = rnd() < 0.55;
      var p = near
        ? { x: impact.x + Math.cos(rnd() * TAU) * r * Math.pow(rnd(), 1.7) * 0.7,
          y: impact.y + Math.sin(rnd() * TAU) * r * Math.pow(rnd(), 1.7) * 0.7 }
        : { x: box.left + rnd() * box.width, y: box.top + rnd() * box.height };
      if (inside(p, box, -2)) pts.push(p);
    }
    return pts;
  }

  function pieceOf(rnd, poly, impact, reach) {
    var lib = L();
    var c = centroid(poly);
    if (c.area < MIN_AREA) return null;
    var xs = poly.map(function (v) { return v.x; }); var ys = poly.map(function (v) { return v.y; });
    var bx = Math.floor(Math.min.apply(null, xs)) - 2; var by = Math.floor(Math.min.apply(null, ys)) - 2;
    var dx = c.x - impact.x; var dy = c.y - impact.y;
    var near = 1 - lib.clamp((Math.hypot(dx, dy) || 1) / reach, 0, 1);
    var out = Math.atan2(dy, dx) + lib.range(rnd, -0.35, 0.35);
    return {
      poly: poly, cx: c.x, cy: c.y, bx: bx, by: by,
      bw: Math.ceil(Math.max.apply(null, xs)) + 2 - bx, bh: Math.ceil(Math.max.apply(null, ys)) + 2 - by,
      near: near, dirX: Math.cos(out), dirY: Math.sin(out),
      speed: lib.lerp(120, 420, near * near) * lib.range(rnd, 0.75, 1.2),
      spin: lib.range(rnd, -1, 1) * lib.lerp(0.5, 1.9, near),
      flip: lib.range(rnd, 0.3, 1.35) * (rnd() < 0.5 ? -1 : 1),
      z: lib.lerp(0.04, 0.75, near) * lib.range(rnd, 0.6, 1.2),
      rise: lib.range(rnd, 260, 620),
      life: lib.range(rnd, 0.72, 1)
    };
  }

  /* the pieces, sorted far to near (draw in that order); near is 1 at the impact, 0 at the far edge */
  function buildPieces(rnd, impact, box, count) {
    var pts = seedPoints(rnd, impact, box, count);
    var frame = [{ x: box.left, y: box.top }, { x: box.left + box.width, y: box.top },
      { x: box.left + box.width, y: box.top + box.height }, { x: box.left, y: box.top + box.height }];
    var reach = reachOf(impact, box);
    var pieces = [];
    pts.forEach(function (p, i) {
      var poly = frame;
      for (var j = 0; j < pts.length && poly.length > 2; j += 1) if (j !== i) poly = clipHalf(poly, p, pts[j]);
      if (poly.length < 3) return;
      var piece = pieceOf(rnd, poly, impact, reach);
      if (piece) pieces.push(piece);
    });
    return pieces.sort(function (p, q) { return p.z - q.z; });
  }

  /* fewer pieces on a phone */
  function pieceCount(rnd, vw) {
    return (vw < PHONE_MAX_W ? PIECES_PHONE : PIECES_DESK) + Math.floor(rnd() * PIECES_EXTRA);
  }

  /* ---------- the palette (from the CSS variables, so themes can change it) ---------- */
  var BLACK = [0, 0, 0];
  var WHITE = [255, 255, 255];
  /* fallbacks only when a variable is missing (the values in css/havoc.css and css/havoc-shatter.css) */
  var FALLBACK = Object.freeze({
    '--forge-dark-rgb': [150, 20, 0], '--forge-deep-rgb': [214, 40, 6], '--forge-ember-rgb': [255, 90, 20],
    '--forge-white': [255, 251, 242], '--you': [255, 181, 71], '--you-hot': [255, 230, 184],
    '--them-deep': [47, 61, 128], '--them': [110, 139, 255], '--them-soft': [175, 192, 255],
    '--them-pale': [220, 227, 255], '--them-glint': [238, 241, 255]
  });

  function rgbVar(name) {
    var lib = L();
    var rgb = lib.toRgb(lib.cssVar(name, ''));
    if (!rgb) return FALLBACK[name].slice();
    return rgb.split(',').map(function (v) { return Number(v) || 0; });
  }
  function mix(a, b, k) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * k); }); }

  /* the cooling ramp, cold (0) to white-hot (1) */
  function lossStops() {
    var dark = rgbVar('--forge-dark-rgb');
    return [[0, mix(dark, BLACK, 0.65)], [0.15, mix(dark, BLACK, 0.2)], [0.3, rgbVar('--forge-deep-rgb')],
      [0.45, mix(rgbVar('--forge-ember-rgb'), rgbVar('--you'), 0.18)], [0.62, rgbVar('--you')],
      [0.8, rgbVar('--you-hot')], [1, rgbVar('--forge-white')]];
  }
  function winStops() {
    var deep = rgbVar('--them-deep');
    return [[0, mix(deep, BLACK, 0.6)], [0.15, mix(deep, BLACK, 0.15)], [0.3, mix(deep, rgbVar('--them'), 0.45)],
      [0.45, rgbVar('--them')], [0.62, rgbVar('--them-soft')], [0.8, rgbVar('--them-pale')],
      [1, mix(rgbVar('--them-glint'), WHITE, 0.5)]];
  }

  function rampOf(stops) {
    return function ramp(h) {
      var v = Math.min(1, Math.max(0, h));
      for (var i = 1; i < stops.length; i += 1) {
        if (v <= stops[i][0]) {
          var a = stops[i - 1]; var b = stops[i];
          return mix(a[1], b[1], (v - a[0]) / (b[0] - a[0]));
        }
      }
      return stops[stops.length - 1][1].slice();
    };
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  /* the run's palette: ramp(h) -> [r, g, b], css(h, a) -> 'rgba(...)', and the fixed strokes as strings */
  function palette(run) {
    var win = run.tone === 'win';
    var ramp = rampOf(win ? winStops() : lossStops());
    function css(h, a) { return rgba(ramp(h), a == null ? 1 : a); }
    var cold = ramp(0);
    return Object.freeze({
      win: win, ramp: ramp, css: css,
      dim: cold.map(function (v) { return Math.round(v * 0.5); }),
      plateHot: css(0.08, 0.6), plateCold: rgba(cold.map(function (v) { return Math.round(v * 0.3); }), 0.84),
      field: [css(0.66, 0.75), css(0.43, 0.38), css(0.15, 0)],
      lipHot: [css(0.4, 0.28), css(0.5, 0.62), css(0.76, 0.95), css(0.98)],
      lipCold: [css(0.2, 0.55), css(0.3, 0.8)],
      crackGlow: css(0.4), crackBody: css(0.48), crackCore: css(0.98),
      ring: [css(0.45), css(0.62), css(0.8)], pop: css(0.8),
      streak: [0.55, 0.72, 0.88, 1].map(function (h) { return css(h, 0.9); })
    });
  }

  /* ---------- the drawing ---------- */
  var SPRITE_PX = 64;
  var GLOW_PX = 128;
  var EMBER_HEATS = 8;
  var STRIP_PX = 6;
  var HAZE_FALLOFF = 240;
  var HEAT_FAR = 0.32;      // how hot the farthest piece starts (the nearest starts at 1)
  var LIT_MIN = 0.04;       // a hot layer fainter than this is not drawn (it would not show)

  function radial(bag, px, stops) {
    var c = bag.canvas(px, px, 1);
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    stops.forEach(function (s) { grad.addColorStop(s[0], s[1]); });
    g.fillStyle = grad;
    g.fillRect(0, 0, px, px);
    return c;
  }
  function emberSprite(bag, color) {
    var core = mix(color, WHITE, 0.55);
    return radial(bag, SPRITE_PX, [[0, rgba(core, 1)], [0.12, rgba(color, 0.95)], [0.35, rgba(color, 0.32)], [1, rgba(color, 0)]]);
  }
  function glowSprite(bag, color) {
    return radial(bag, GLOW_PX, [[0, rgba(color, 1)], [0.22, rgba(color, 0.5)], [0.55, rgba(color, 0.13)], [1, rgba(color, 0)]]);
  }

  /* embers: cool (0) to white-hot (last); white, gold, red: the three glows */
  function makeSprites(bag, pal) {
    var embers = [];
    for (var k = 0; k < EMBER_HEATS; k += 1) embers.push(emberSprite(bag, pal.ramp((k + 0.5) / EMBER_HEATS)));
    return Object.freeze({
      embers: embers, streak: pal.streak,
      white: glowSprite(bag, pal.ramp(0.97)),
      gold: glowSprite(bag, pal.ramp(0.55)),
      red: glowSprite(bag, pal.ramp(0.3))
    });
  }

  /* a sprite centred on x, y with radius r */
  function glow(ctx, sprite, x, y, r, alpha) {
    if (alpha <= 0.003 || r <= 0.5) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  }

  function polyPath(g, poly) {
    g.beginPath();
    g.moveTo(poly[0].x, poly[0].y);
    for (var i = 1; i < poly.length; i += 1) g.lineTo(poly[i].x, poly[i].y);
    g.closePath();
  }

  function strokes(g, list, widths) {
    list.forEach(function (color, i) { g.strokeStyle = color; g.lineWidth = widths[i]; g.stroke(); });
  }

  /* one tile of a piece at x offset ox (CSS px inside the piece canvas) */
  function bakeTile(g, snap, piece, dpr, ox, hot, core, pal) {
    g.setTransform(dpr, 0, 0, dpr, (ox - piece.bx) * dpr, -piece.by * dpr);
    g.save();
    polyPath(g, piece.poly);
    g.clip();
    if (snap) {
      var sd = snap.dpr; var r = snap.rect;
      g.drawImage(snap.canvas, (piece.bx - r.left) * sd, (piece.by - r.top) * sd, piece.bw * sd, piece.bh * sd,
        piece.bx, piece.by, piece.bw, piece.bh);
    } else {
      g.fillStyle = rgba(pal.dim, 1);
      g.fillRect(piece.bx, piece.by, piece.bw, piece.bh);
    }
    g.globalCompositeOperation = 'source-atop';
    /* hot: a dull plate whose broken edges burn; cooled: charcoal with a coloured rim */
    g.fillStyle = hot ? pal.plateHot : pal.plateCold;
    g.fillRect(piece.bx, piece.by, piece.bw, piece.bh);
    g.globalCompositeOperation = 'lighter';
    if (hot) {
      /* one heat field over every piece: white-hot at the hit, dull far out */
      var field = g.createRadialGradient(core.x, core.y, 0, core.x, core.y, core.r);
      field.addColorStop(0, pal.field[0]);
      field.addColorStop(0.3, pal.field[1]);
      field.addColorStop(1, pal.field[2]);
      g.fillStyle = field;
      g.fillRect(piece.bx, piece.by, piece.bw, piece.bh);
    }
    polyPath(g, piece.poly);
    g.lineJoin = 'round';
    /* a thin burning lip, not a thick plastic rim: the hot edge reads as molten */
    if (hot) strokes(g, pal.lipHot, [12, 5, 2.2, 1]);
    else strokes(g, pal.lipCold, [7, 2]);
    g.restore();
  }

  /* -> { canvas, w, h, px }: the cooled tile at x 0, the hot tile at x w; core { x, y, r } the heat field */
  function bakePiece(bag, snap, piece, dpr, core, pal) {
    var canvas = bag.canvas(piece.bw * 2, piece.bh, dpr);
    var g = canvas.getContext('2d');
    bakeTile(g, snap, piece, dpr, 0, false, core, pal);
    bakeTile(g, snap, piece, dpr, piece.bw, true, core, pal);
    return { canvas: canvas, w: piece.bw, h: piece.bh, px: Math.round(piece.bw * dpr) };
  }

  /* s: { heat 0..1, haze px, scale, t ms, phase } */
  function drawScreen(ctx, snap, impact, s, pal) {
    var r = snap.rect; var sd = snap.dpr;
    ctx.save();
    ctx.translate(impact.x, impact.y);
    ctx.scale(s.scale, s.scale);
    ctx.translate(-impact.x, -impact.y);
    ctx.globalAlpha = 1;
    if (s.haze < 0.15) ctx.drawImage(snap.canvas, r.left, r.top, r.width, r.height);
    else {
      for (var y = 0; y < r.height; y += STRIP_PX) {
        var h = Math.min(STRIP_PX, r.height - y);
        var near = Math.exp(-Math.abs(r.top + y - impact.y) / HAZE_FALLOFF);
        var a = s.haze * (0.3 + 0.7 * near);
        var dx = a * Math.sin(y * 0.09 + s.t * 0.012 + s.phase) + a * 0.5 * Math.sin(y * 0.033 - s.t * 0.0071);
        ctx.drawImage(snap.canvas, 0, y * sd, r.width * sd, h * sd, r.left + dx, r.top + y, r.width, h + 0.5);
      }
    }
    /* the screen dims like a forge before the pour; the cracks carry the light */
    ctx.fillStyle = rgba(pal.dim, (s.heat * 0.5).toFixed(3));
    ctx.fillRect(r.left - 8, r.top, r.width + 16, r.height);
    ctx.restore();
  }

  /* the cracks up to `reach` px along them, as one path per thickness */
  function crackPaths(cracks, reach) {
    var thick = new Path2D(); var thin = new Path2D();
    var tips = [];
    cracks.segs.forEach(function (g) {
      if (g.d0 >= reach) return;
      var t = g.d1 <= reach ? 1 : (reach - g.d0) / (g.d1 - g.d0);
      var p = g.w > 0.55 ? thick : thin;
      var x2 = g.x1 + (g.x2 - g.x1) * t; var y2 = g.y1 + (g.y2 - g.y1) * t;
      p.moveTo(g.x1, g.y1);
      p.lineTo(x2, y2);
      if (t < 1) tips.push({ x: x2, y: y2, w: g.w });
    });
    return { thick: thick, thin: thin, tips: tips };
  }

  /* the whole network as paths, built once per run (the hit-stop and the burn-out reuse it) */
  function crackCache(cracks) { return crackPaths(cracks, Infinity); }

  /* s: { reach px, heat 0..1, flare 0..1 (white at the hit), alpha, t ms, path (the cache) } */
  function drawCracks(ctx, cracks, sprites, s, pal) {
    if (s.reach <= 0 || s.alpha <= 0) return;
    var clamp = L().clamp;
    var paths = s.path && s.reach >= cracks.maxD ? s.path : crackPaths(cracks, s.reach);
    var flick = 0.86 + 0.14 * Math.sin(s.t * 0.031) * Math.sin(s.t * 0.017 + 1.3);
    var grow = 1 + s.flare * 0.7;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function pass(color, alpha, wThick, wThin) {
      ctx.globalAlpha = clamp(alpha * s.alpha, 0, 1);
      ctx.strokeStyle = color;
      ctx.lineWidth = wThick * grow; ctx.stroke(paths.thick);
      ctx.lineWidth = wThin * grow; ctx.stroke(paths.thin);
    }
    pass(pal.crackGlow, 0.2 * flick * (0.5 + s.heat), 13, 7);
    pass(pal.crackBody, 0.5 * flick, 5, 2.8);
    pass(pal.css(0.6 + 0.3 * s.heat + 0.1 * s.flare), 0.95, 2.4, 1.4);
    pass(pal.crackCore, 0.7 + 0.3 * s.flare, 1, 0.6);
    /* the running front of each arm: a bead of white heat */
    paths.tips.forEach(function (p) {
      glow(ctx, sprites.gold, p.x, p.y, 18 * p.w + 6, 0.6 * s.alpha);
      glow(ctx, sprites.white, p.x, p.y, 7 * p.w + 3, 0.9 * s.alpha);
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* the hot spots: forks and the impact, glowing and turning white as they heat */
  function drawHotSpots(ctx, cracks, sprites, s) {
    var clamp = L().clamp;
    ctx.globalCompositeOperation = 'lighter';
    cracks.nodes.forEach(function (n, i) {
      var k = clamp((s.reach - n.d) / 220, 0, 1) * s.heat * s.alpha;
      if (k <= 0) return;
      var big = i === 0 ? 1.9 : 1;
      glow(ctx, sprites.red, n.x, n.y, 150 * big * k, 0.55 * k);
      glow(ctx, sprites.gold, n.x, n.y, 80 * big * k * n.r, 0.85 * k);
      if (k > 0.45) glow(ctx, sprites.white, n.x, n.y, 34 * big * (k - 0.25), (k - 0.45) * 1.6 + s.flare);
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* where a piece is at u (0..1 of the burst): a fast pop, then a slow-motion drift up the draft */
  function piecePose(p, u, lean) {
    var clamp = L().clamp;
    var pop = 1 - Math.exp(-9 * u);
    var go = p.speed * (0.42 * pop + 0.58 * u);
    return {
      x: p.cx + p.dirX * go + lean * u * u,
      y: p.cy + p.dirY * go - p.rise * u * u,
      rot: p.spin * (0.3 * pop + 0.7 * u),
      sc: 1 + p.z * (0.55 * pop + 0.45 * u),
      flip: Math.cos(p.flip * u * Math.PI * 0.7),
      /* one heat field: pieces at the hit start white-hot, far ones start already dull */
      heat: clamp((HEAT_FAR + (1 - HEAT_FAR) * Math.pow(p.near, 0.6)) * (1 - u / (p.life * 0.8)), 0, 1),
      alpha: 1 - clamp((u - p.life * 0.5) / (p.life * 0.45), 0, 1)
    };
  }

  /* clear: 0..1, all the pieces dim by it (as the card lands) */
  function drawPieces(ctx, pieces, tiles, u, lean, dpr, clear) {
    var c = clear == null ? 1 : clear;
    for (var i = 0; i < pieces.length; i += 1) {
      var p = pieces[i]; var tile = tiles[i];
      var q = piecePose(p, u, lean);
      if (q.alpha <= 0.01) continue;
      var cos = Math.cos(q.rot); var sin = Math.sin(q.rot);
      var sx = q.sc * (0.15 + 0.85 * Math.abs(q.flip)); var sy = q.sc;
      ctx.setTransform(cos * sx * dpr, sin * sx * dpr, -sin * sy * dpr, cos * sy * dpr, q.x * dpr, q.y * dpr);
      var dx = p.bx - p.cx; var dy = p.by - p.cy;
      var ph = tile.canvas.height;
      var a = q.alpha * c;
      ctx.globalAlpha = a;
      ctx.drawImage(tile.canvas, 0, 0, tile.px, ph, dx, dy, tile.w, tile.h);
      var lit = q.heat * (0.55 + 0.45 * Math.abs(q.flip));
      if (a * lit > LIT_MIN) {
        ctx.globalAlpha = a * lit;
        ctx.drawImage(tile.canvas, tile.px, 0, tile.px, ph, dx, dy, tile.w, tile.h);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  window.HAVOC_FORGE_PAINT = Object.freeze({
    buildCracks: buildCracks, buildPieces: buildPieces, pieceCount: pieceCount,
    palette: palette, makeSprites: makeSprites, bakePiece: bakePiece, glow: glow,
    drawScreen: drawScreen, drawCracks: drawCracks, drawHotSpots: drawHotSpots,
    drawPieces: drawPieces, piecePose: piecePose, crackCache: crackCache
  });
})();
