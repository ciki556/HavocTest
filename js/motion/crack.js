/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/crack.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* crack (Floodlight II): the screen cracks and shatters, for HAVOC's rare big moments
   (a new personal best, a rank up, a duel won). Needs crack-geometry.js loaded first.

   HM.play('crack', el, opts)
     el:    the screen to break (an element; default document.body, which breaks exactly what is
            on screen, fixed and sticky parts included). It is never changed: the shards are
            copies of it, and it is there again, whole, after Done. Pages call HavocCrack.play
            (js/havoc-motion.js), which loads this file when it is needed.
     opts:  kind     'pb' | 'rank' | 'duel' (picks the default words below)
            kicker, title, value, line   the words on the result card
            impact   { x, y } in viewport px, where the tap or the finish happened (default centre)
            seed     a number: the same seed and impact give the same cracks
            shareText, onShare(text), onClose(); share false: no Share button (a lost duel)
   Timeline (ms): 0-120 still, 120 impact (a jagged hole, a flash and a small shake), 140-520
   the cracks race out in a one-sided fan, 600 the screen splits along them (the drawn cracks
   fade, the light shows in the gaps), 880 the shards tilt and fly at you, 1180 the result card
   slams in, 1430 the thud, 1440 the logo stamp, 1580 Share and Done, all still by 2100.
   A tap during the run fades the break out and the card in (about 160 ms). Done or Escape closes.
   The crack style comes from the logo's shattered H: a fan of long wedge-shaped gaps that taper
   to a point, each bent once by 15 to 25 degrees, two short cracks going back, slanted chips.
   Motion off or reduced motion: the card fades in, nothing breaks.
   Returns a promise that resolves with the overlay once it is settled (not when closed). */
(function () {
  'use strict';

  var HM = window.HM;
  var GEO = window.HAVOC_CRACK_GEO;
  if (!HM || !GEO) { if (window.console) console.warn('[crack] motion-core.js and crack-geometry.js must load first'); return; }

  var NAME = 'crack';
  var P = 'm-crack';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SHARE_PATH = 'M12 2.6 7.3 7.3l1.4 1.4L11 6.4V15h2V6.4l2.3 2.3 1.4-1.4zM5 11h3v2H6v7h12v-7h-2v-2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z';
  var LOGO_FALLBACK = '/photos/havoc-logo.png?v=1';
  var head = GEO.head;
  var clamp = GEO.clamp;
  var rng = GEO.rng;

  /* The timeline, in ms from the start. */
  var T = Object.freeze({
    impact: 120, split: 600, burst: 880, flyEnd: 1380,
    card: 1180, value: 1250, thud: 1430, stamp: 1440, line: 1500, actions: 1580, settled: 2100
  });
  var FADE_MS = 240;          // motion off: the card fades in; and the overlay fades out on close
  var SEAM_FADE_MS = 120;     // the drawn cracks fade once the screen splits; the shard edges take over
  var EDGE_FADE_MS = 180;     // the lit shard edges fade once they fly
  var SKIP_OUT_MS = 140;      // a tap mid-run: the break fades out ...
  var SKIP_IN_MS = 160;       // ... and the card parts not yet shown fade in
  var MAX_SHARDS = 9;
  var SLOW_SHARDS = 7;        // fewer copies of the screen on a slow phone
  var MAX_DPR = 2;
  var TITLE_FROM = 1.2;       // the slam starts this much bigger ...
  var VALUE_FROM = 1.3;
  var SLAM_EDGE = 8;          // ... but always keeps this far (px) inside the screen

  var current = null;
  var uid = 0;

  /* ---------- small helpers ---------- */
  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function deco(tag, cls) {
    var n = node(tag, cls);
    n.setAttribute('aria-hidden', 'true');
    return n;
  }
  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }
  function isSlowDevice() {
    var cores = navigator.hardwareConcurrency || 8;
    var memory = navigator.deviceMemory || 8;
    return cores <= 4 || memory <= 3;
  }

  /* The fixed words go through the page's language (BroteinI18n via HavocUI.t) when it is there. */
  function t(text) {
    var ui = window.HavocUI;
    if (ui && typeof ui.t === 'function') { try { return ui.t(text); } catch (e) { return text; } }
    return text;
  }

  /* ---------- what the card says ---------- */
  function words(o) {
    /* The page says what happened (exercise, rank, rival); these are only the fallbacks. */
    var base = {
      pb: { kicker: '', title: 'New personal best', value: '', line: '', share: 'New personal best on HAVOC.' },
      rank: { kicker: '', title: 'Rank up', value: '', line: '', share: 'I just ranked up on HAVOC.' },
      duel: { kicker: '', title: 'Duel won', value: '', line: '', share: 'I won my HAVOC duel this week.' }
    }[o.kind] || null;
    var b = base || { kicker: '', title: 'Big moment', value: '', line: '', share: 'A big moment on HAVOC.' };
    return {
      kicker: o.kicker != null ? o.kicker : b.kicker,
      title: o.title || t(b.title),
      value: o.value != null ? String(o.value) : b.value,
      line: o.line != null ? o.line : b.line,
      share: o.share === false ? '' : (o.shareText || t(b.share))
    };
  }

  /* ---------- drawing (pure: the frame at time t) ---------- */
  function colors(root) {
    var cs = getComputedStyle(root);
    var rgb = (cs.getPropertyValue('--you-rgb') || '255, 181, 71').trim();
    return {
      rgb: rgb,
      hot: (cs.getPropertyValue('--you-hot') || '#FFE6B8').trim()
    };
  }

  /* the visible part of a crack: a wedge from w0 at its start to a point at its drawn length */
  function crackShape(ctx, cr, len) {
    var pts = head(cr.p, len);
    if (pts.length < 2) return false;
    var left = [];
    var right = [];
    var run = 0;
    for (var i = 0; i < pts.length; i += 1) {
      if (i > 0) run += GEO.dist(pts[i - 1], pts[i]);
      var a = pts[Math.max(0, i - 1)];
      var b = pts[Math.min(pts.length - 1, i + (i === 0 ? 1 : 0))];
      var ang = Math.atan2(b.y - a.y, b.x - a.x);
      var f = clamp(run / cr.len, 0, 1);
      var hw = (cr.w0 + (cr.w1 - cr.w0) * f) / 2;
      if (i === pts.length - 1) hw = Math.min(hw, 0.4);   // the running tip is sharp
      left.push({ x: pts[i].x - Math.sin(ang) * hw, y: pts[i].y + Math.cos(ang) * hw });
      right.push({ x: pts[i].x + Math.sin(ang) * hw, y: pts[i].y - Math.cos(ang) * hw });
    }
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (var l = 1; l < left.length; l += 1) ctx.lineTo(left[l].x, left[l].y);
    for (var r = right.length - 1; r >= 0; r -= 1) ctx.lineTo(right[r].x, right[r].y);
    ctx.closePath();
    return true;
  }

  function polygon(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  /* the drawn cracks: full until the split, then gone within SEAM_FADE_MS */
  function crackAlpha(t) {
    if (t < T.split) return 1;
    return clamp(1 - (t - T.split) / SEAM_FADE_MS, 0, 1);
  }

  function drawFlash(ctx, x, y, r, alpha, col) {
    if (alpha <= 0 || r <= 0) return;
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 255, 255, ' + alpha + ')');
    g.addColorStop(0.25, 'rgba(' + col.rgb + ', ' + alpha * 0.7 + ')');
    g.addColorStop(1, 'rgba(' + col.rgb + ', 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  /* the hole at the impact: dark, a faint glow deep inside and a thin hot rim, until the light
     layer takes over at the split */
  function drawHole(ctx, run, a) {
    var o = run.o;
    var r = run.plan.r;
    var g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r);
    g.addColorStop(0, 'rgba(' + run.col.rgb + ', .32)');
    g.addColorStop(0.6, 'rgba(' + run.col.rgb + ', .08)');
    g.addColorStop(1, 'rgba(' + run.col.rgb + ', 0)');
    ctx.globalAlpha = a;
    ctx.fillStyle = '#000';
    polygon(ctx, run.plan.hole);
    ctx.fill();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = run.col.hot;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /* each crack: a black wedge-shaped gap with a thin hot rim */
  function drawCracks(ctx, run, t, a) {
    run.plan.cracks.forEach(function (cr) {
      if (t < cr.start) return;
      var p = clamp((t - cr.start) / cr.dur, 0, 1);
      var len = cr.len * easeOutCubic(p);
      if (len < 1 || !crackShape(ctx, cr, len)) return;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = run.col.hot;
      ctx.lineWidth = cr.main ? 1 : 0.8;
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  function drawDust(ctx, run, t) {
    var col = run.col;
    run.plan.dust.forEach(function (d) {
      var dt = t - d.t0;
      if (dt < 0 || dt > d.life) return;
      var k = 0.0028;                                  // drag
      var travel = (1 - Math.exp(-k * dt)) / k;
      var x = d.x + d.vx * travel;
      var y = d.y + d.vy * travel + 0.00022 * dt * dt; // a little weight
      var life = dt / d.life;
      var alpha = (life < 0.15 ? life / 0.15 : 1 - (life - 0.15) / 0.85);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = d.hot ? '#FFFFFF' : 'rgb(' + col.rgb + ')';
      if (!d.sliver) { ctx.fillRect(x - d.size / 2, y - d.size / 2, d.size, d.size); return; }
      /* a slanted sliver, the shape of the chips flying off the H */
      var s = d.size;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(d.rot + d.spin * dt / 1000);
      ctx.beginPath();
      ctx.moveTo(-s / 2, 0);
      ctx.lineTo(s * 0.1, -s * 0.16);
      ctx.lineTo(s / 2, 0);
      ctx.lineTo(-s * 0.1, s * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
    ctx.globalAlpha = 1;
  }

  function draw(run, t) {
    var ctx = run.ctx;
    if (!ctx) return;
    var o = run.o;
    var rect = run.rect;
    ctx.setTransform(run.dpr, 0, 0, run.dpr, 0, 0);
    ctx.clearRect(0, 0, run.w, run.h);
    /* only the broken screen is drawn on; the header above it never breaks */
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.left, rect.top, rect.width, rect.height);
    ctx.clip();

    var a = crackAlpha(t);
    if (t >= T.impact && a > 0) {
      drawHole(ctx, run, a);
      drawCracks(ctx, run, t, a);
    }

    ctx.globalCompositeOperation = 'lighter';
    if (t >= T.impact && t < T.impact + 260) {   // impact flash
      var fp = (t - T.impact) / 260;
      drawFlash(ctx, o.x, o.y, 20 + 90 * easeOutCubic(fp), 1 - fp, run.col);
    }
    if (t >= T.burst && t < T.burst + 420) {     // the burst flash, small and short
      var bp = (t - T.burst) / 420;
      drawFlash(ctx, o.x, o.y, 40 + Math.hypot(run.w, run.h) * 0.2 * easeOutCubic(bp), 0.35 * (1 - bp) * (1 - bp), run.col);
    }
    drawDust(ctx, run, t);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  /* ---------- the DOM ---------- */
  function shareIcon() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', SHARE_PATH);
    svg.appendChild(p);
    return svg;
  }

  function polyCss(pts) {
    return 'polygon(' + pts.map(function (q) { return q.x.toFixed(1) + 'px ' + q.y.toFixed(1) + 'px'; }).join(', ') + ')';
  }

  function placeAt(n, rect) {
    n.style.left = rect.left + 'px';
    n.style.top = rect.top + 'px';
    n.style.width = rect.width + 'px';
    n.style.height = rect.height + 'px';
  }

  /* Parts a copy must not carry: they would load, play or run a second time (captcha frames,
     videos) or are an earlier crack. */
  var NOT_COPIED = 'script, iframe, video, audio, object, embed, .' + P;

  /* A copy of the screen that cannot be focused or read twice by a screen reader. */
  function copyOf(el, rect, page) {
    var clip = deco('div', P + '-clip');
    placeAt(clip, rect);
    var copy = el.cloneNode(true);
    if (copy.removeAttribute) copy.removeAttribute('id');
    Array.prototype.forEach.call(copy.querySelectorAll(NOT_COPIED), function (n) { n.parentNode.removeChild(n); });
    Array.prototype.forEach.call(copy.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
    /* the whole page: the copy is a viewport-sized box scrolled like the page (see play) */
    if (page) copy.style.setProperty('overflow', 'hidden', 'important');
    copy.setAttribute('inert', '');
    copy.classList.add(P + '-copy');
    clip.appendChild(copy);
    return clip;
  }

  /* the visible centre of a shard: its points, held inside the screen */
  function centroid(pts, w, h) {
    var sx = 0;
    var sy = 0;
    pts.forEach(function (q) { sx += clamp(q.x, 0, w); sy += clamp(q.y, 0, h); });
    return { x: sx / pts.length, y: sy / pts.length };
  }

  function edgeSvg(pts, w, h) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', P + '-edge');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('aria-hidden', 'true');
    var d = pts.map(function (q) { return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ');
    ['glow', 'core'].forEach(function (k) {
      var poly = document.createElementNS(SVG_NS, 'polygon');
      poly.setAttribute('points', d);
      poly.setAttribute('class', P + '-edge-' + k);
      svg.appendChild(poly);
    });
    return svg;
  }

  /* the score's "v" stays a small lower-case v, so "512 v 448" never reads as a letter */
  function fillValue(valueEl, text) {
    var parts = text.split(' v ');
    if (parts.length !== 2) { valueEl.textContent = text; return; }
    valueEl.appendChild(document.createTextNode(parts[0] + ' '));
    valueEl.appendChild(node('span', P + '-vs', 'v'));
    valueEl.appendChild(document.createTextNode(' ' + parts[1]));
  }

  function buildCard(info, id, logo) {
    var card = node('div', P + '-card');
    var stamp = node('img', P + '-stamp');
    stamp.src = logo;
    stamp.width = 56;
    stamp.height = 56;
    stamp.alt = 'HAVOC';
    stamp.decoding = 'async';
    var kicker = node('p', P + '-kicker', info.kicker);
    var title = node('h2', P + '-title', info.title);
    title.id = id;
    var value = node('p', P + '-value');
    fillValue(value, info.value);
    value.style.setProperty('--len', String(Math.max(4, info.value.length)));
    var line = node('p', P + '-line', info.line);
    /* Share and Done sit at the bottom, near the thumb (outside the card, which moves) */
    var actions = node('div', P + '-actions');
    var share = node('button', 'k-btn is-primary is-block');
    share.type = 'button';
    share.setAttribute('data-crack-share', '');
    share.appendChild(shareIcon());
    share.appendChild(document.createTextNode(t('Share')));
    var done = node('button', 'k-btn is-block', t('Done'));
    done.type = 'button';
    done.setAttribute('data-crack-done', '');
    var status = node('p', P + '-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    [share, done, status].forEach(function (n) { actions.appendChild(n); });
    /* a part the page left empty takes no room */
    [kicker, value, line].forEach(function (n) { if (!n.textContent) n.hidden = true; });
    /* nothing to share (a lost duel): no Share button */
    if (!info.share) share.hidden = true;
    [stamp, kicker, title, value, line].forEach(function (n) { card.appendChild(n); });
    return { card: card, stamp: stamp, kicker: kicker, title: title, value: value, line: line, actions: actions, share: share, done: done, status: status };
  }

  function buildBreak(run, el, parts) {
    var rect = run.rect;
    var backdrop = deco('span', P + '-backdrop');
    placeAt(backdrop, rect);
    /* the light, the shards and the drawn cracks shake together, as one screen */
    var quake = deco('div', P + '-quake');
    var light = deco('span', P + '-light');
    light.style.setProperty('--ix', run.o.x + 'px');
    light.style.setProperty('--iy', run.o.y + 'px');
    var fx = deco('div', P + '-fx');
    fx.style.perspectiveOrigin = run.o.x + 'px ' + run.o.y + 'px';
    var shards = run.plan.shards.map(function (pts) {
      var shard = deco('div', P + '-shard');
      shard.style.clipPath = polyCss(pts);
      var c = centroid(pts, run.w, run.h);
      shard.style.transformOrigin = c.x.toFixed(1) + 'px ' + c.y.toFixed(1) + 'px';
      shard.appendChild(copyOf(el, rect, run.page));
      var sheen = deco('span', P + '-sheen');
      var shade = deco('span', P + '-shade');
      var edge = edgeSvg(pts, run.w, run.h);
      [sheen, shade, edge].forEach(function (n) { shard.appendChild(n); });
      fx.appendChild(shard);
      return { el: shard, sheen: sheen, shade: shade, edge: edge, c: c };
    });
    var canvas = deco('canvas', P + '-canvas');
    canvas.width = Math.round(run.w * run.dpr);
    canvas.height = Math.round(run.h * run.dpr);
    [light, fx, canvas].forEach(function (n) { quake.appendChild(n); });
    parts.root.appendChild(backdrop);
    parts.root.appendChild(quake);
    var scrollTop = run.page ? (window.scrollY || document.documentElement.scrollTop || 0) : (el.scrollTop || 0);
    return Object.assign(parts, { backdrop: backdrop, quake: quake, light: light, fx: fx, canvas: canvas, shards: shards, scrollTop: scrollTop });
  }

  function build(run, el) {
    var root = node('div', P);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', run.id);
    root.setAttribute('tabindex', '-1');
    var bg = deco('span', P + '-bg');
    var pool = deco('span', P + '-pool');
    root.appendChild(bg);
    root.appendChild(pool);
    var parts = { root: root, bg: bg, pool: pool, shards: [] };
    if (run.motion && el) buildBreak(run, el, parts);

    var card = buildCard(run.info, run.id, run.logo);
    var stage = node('div', P + '-stage');
    stage.appendChild(card.card);
    root.appendChild(stage);
    root.appendChild(card.actions);
    parts.stage = stage;
    return Object.assign(parts, card);
  }

  /* the calm pool of light sits right behind the value */
  function placePool(parts) {
    var r = parts.value.getBoundingClientRect();
    if (r.height > 0) parts.pool.style.top = (r.top + r.height / 2) + 'px';
  }

  /* ---------- the animations (Web Animations API, transform and opacity only) ---------- */
  function anim(run, el, frames, opts) {
    if (!el || typeof el.animate !== 'function') return null;
    var a = el.animate(frames, Object.assign({ fill: 'both', easing: 'linear' }, opts));
    run.anims.push(a);
    return a;
  }

  function shardFrames(s, o, diag, rnd) {
    var dx = s.c.x - o.x;
    var dy = s.c.y - o.y;
    var len = Math.max(1, Math.hypot(dx, dy));
    var ux = dx / len;
    var uy = dy / len;
    var outer = clamp(len / (diag * 0.35), 0, 1);   // 0 near the impact, 1 far out
    var gap = 6 + rnd() * 6;
    var fly = 240 + rnd() * 260;
    var z2 = 160 + rnd() * 240;
    var rz1 = (rnd() - 0.5) * 2;
    var rz2 = (rnd() - 0.5) * 26;
    var tilt = 22 + outer * 30 + rnd() * 8;           // the outer shards tilt 40 to 60 degrees
    var rx = -uy * tilt;
    var ry = ux * tilt;
    function tf(x, y, z, a, b, c) {
      return 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, ' + z.toFixed(1) + 'px) rotateX(' + a.toFixed(1) + 'deg) rotateY(' + b.toFixed(1) + 'deg) rotateZ(' + c.toFixed(1) + 'deg)';
    }
    var still = tf(0, 0, 0, 0, 0, 0);
    var split = tf(ux * gap, uy * gap, 0, 0, 0, rz1);   // flat while it splits: nothing overlaps
    var gone = tf(ux * fly, uy * fly + 60, z2, rx, ry, rz2);
    return [
      { transform: still, offset: 0 },
      { transform: still, offset: T.split / T.flyEnd, easing: 'cubic-bezier(.2, .8, .3, 1)' },
      { transform: split, offset: T.burst / T.flyEnd, easing: 'cubic-bezier(.5, 0, .9, .45)' },
      { transform: gone, offset: 1 }
    ];
  }

  function animateBreak(run) {
    var p = run.parts;
    var rnd = rng(run.seed ^ 0x9E3779B9);
    var diag = Math.hypot(run.w, run.h);
    var fly = T.flyEnd - T.burst;
    /* the screen outside the broken part dims to black while it cracks */
    anim(run, p.bg, [{ opacity: 0 }, { opacity: 0, offset: T.impact / T.split }, { opacity: 1 }], { duration: T.split, easing: 'ease-in' });
    /* behind the shards: the real screen until the impact (so the hole is not seen early), then black */
    var b0 = T.impact / (T.burst + 200);
    anim(run, p.backdrop, [{ opacity: 0 }, { opacity: 0, offset: b0 }, { opacity: 1, offset: b0 + 0.001 },
      { opacity: 1, offset: T.burst / (T.burst + 200) }, { opacity: 0 }], { duration: T.burst + 200 });
    /* impact: a short, heavy shake of the whole broken screen */
    anim(run, p.quake, [
      { transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(-4px, 3px, 0)', offset: 0.18 },
      { transform: 'translate3d(3px, -2px, 0)', offset: 0.4 }, { transform: 'translate3d(-2px, 1px, 0)', offset: 0.65 },
      { transform: 'translate3d(0, 0, 0)' }
    ], { duration: 200, delay: T.impact, fill: 'none' });
    /* light shows in the gaps once the screen splits; soft, never a sun */
    var lightSpan = T.settled - T.split;
    anim(run, p.light, [
      { opacity: 0, transform: 'scale(.6)' },
      { opacity: 0.3, transform: 'scale(.85)', offset: (T.burst - T.split) / lightSpan },
      { opacity: 0.45, transform: 'scale(1.05)', offset: (T.burst + 120 - T.split) / lightSpan },
      { opacity: 0, transform: 'scale(1.15)' }
    ], { duration: lightSpan, delay: T.split });
    p.shards.forEach(function (s) {
      anim(run, s.el, shardFrames(s, run.o, diag, rnd), { duration: T.flyEnd });
      anim(run, s.el, [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: fly, delay: T.burst, easing: 'ease-in' });
      /* the lit edge carries the seam while it splits, then fades as the shard flies */
      anim(run, s.edge, [{ opacity: 0 }, { opacity: 1, offset: 160 / (T.burst + EDGE_FADE_MS - T.split) },
        { opacity: 1, offset: (T.burst - T.split) / (T.burst + EDGE_FADE_MS - T.split) }, { opacity: 0 }],
        { duration: T.burst + EDGE_FADE_MS - T.split, delay: T.split, easing: 'ease-out' });
      anim(run, s.sheen, [{ opacity: 0 }, { opacity: 0.3, offset: 0.3 }, { opacity: 0 }], { duration: fly, delay: T.burst });
      /* it darkens as it tilts away from the light, so the depth reads */
      anim(run, s.shade, [{ opacity: 0 }, { opacity: 0.45 }], { duration: fly * 0.7, delay: T.burst, easing: 'ease-in' });
    });
  }

  /* scale from `from` (held inside the screen width) to 1, solid by 30 % of the way */
  function slamFrames(run, el, from) {
    var width = el.getBoundingClientRect().width;
    var fit = width > 0 ? (run.w - 2 * SLAM_EDGE) / width : from;
    var s0 = Math.max(1, Math.min(from, fit));
    var s1 = 1 + (s0 - 1) * 0.7;
    return [{ opacity: 0, transform: 'scale(' + s0.toFixed(3) + ')' },
      { opacity: 1, transform: 'scale(' + s1.toFixed(3) + ')', offset: 0.3 }, { opacity: 1, transform: 'scale(1)' }];
  }

  function animateCard(run) {
    var p = run.parts;
    var slam = 'cubic-bezier(.55, 0, .9, .4)';
    var rise = 'cubic-bezier(.16, 1, .3, 1)';
    anim(run, p.pool, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.35 }, { opacity: 0.8, transform: 'scale(1)' }],
      { duration: T.settled - T.card, delay: T.card, easing: 'ease-out' });
    anim(run, p.kicker, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: T.card + 120, easing: rise });
    /* a solid, heavy hit: fully there early, from a small overshoot that never runs off the screen */
    anim(run, p.title, slamFrames(run, p.title, TITLE_FROM), { duration: 230, delay: T.card, easing: slam });
    anim(run, p.value, slamFrames(run, p.value, VALUE_FROM), { duration: 180, delay: T.value, easing: slam });
    /* the thud: the whole card gives a little as the value lands */
    anim(run, p.card, [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 6px, 0)', offset: 0.25 },
      { transform: 'translate3d(0, -2px, 0)', offset: 0.6 }, { transform: 'translate3d(0, 0, 0)' }], { duration: 260, delay: T.thud, fill: 'none' });
    anim(run, p.stamp, [{ opacity: 0, transform: 'scale(1.8) rotate(-10deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 190, delay: T.stamp, easing: slam });
    anim(run, p.line, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: T.line, easing: rise });
    anim(run, p.actions, [{ opacity: 0, transform: 'translate3d(0, 18px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: T.actions, easing: rise });
  }

  /* ---------- running, skipping, closing ---------- */
  function loop(run) {
    var t0 = null;
    function frame(now) {
      if (run.settled || run.paused) return;
      if (t0 === null) t0 = now;
      var t = now - t0;
      draw(run, t);
      if (t < T.settled) run.raf = requestAnimationFrame(frame);
      else settle(run);
    }
    run.raf = requestAnimationFrame(frame);
  }

  /* drop everything that broke; the card's resting state is its plain CSS */
  function clearBreak(run) {
    var p = run.parts;
    [p.backdrop, p.quake].forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
  }

  function settle(run) {
    if (run.settled) return;
    run.settled = true;
    cancelAnimationFrame(run.raf);
    clearTimeout(run.skipTimer);
    run.anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* already gone */ } });
    run.anims = [];
    clearBreak(run);
    run.parts.root.classList.add('is-done');
    run.resolve(run.parts.root);
  }

  /* A tap mid-run: the break fades out, the card parts not yet shown fade in, then it settles. */
  function skip(run) {
    if (run.settled || run.skipping) return;
    run.skipping = true;
    var p = run.parts;
    var parts = [p.pool, p.kicker, p.title, p.value, p.stamp, p.line, p.actions];
    var now = parts.map(function (n) {
      var cs = getComputedStyle(n);
      return { n: n, opacity: cs.opacity, transform: cs.transform === 'none' ? 'none' : cs.transform };
    });
    run.anims.forEach(function (a) {
      var target = a.effect && a.effect.target;
      if (parts.indexOf(target) >= 0 || target === p.bg) { try { a.cancel(); } catch (e) { /* already gone */ } }
    });
    var rise = 'cubic-bezier(.16, 1, .3, 1)';
    var fades = now.map(function (s) {
      var end = s.n === p.pool ? 0.8 : 1;
      var endTf = s.n === p.stamp ? 'rotate(-4deg)' : 'none';
      return anim(run, s.n, [{ opacity: s.opacity, transform: s.transform }, { opacity: end, transform: endTf }], { duration: SKIP_IN_MS, easing: rise });
    });
    fades.push(anim(run, p.bg, [{ opacity: getComputedStyle(p.bg).opacity }, { opacity: 1 }], { duration: SKIP_OUT_MS }));
    [p.quake, p.backdrop].forEach(function (n) {
      if (n) fades.push(anim(run, n, [{ opacity: getComputedStyle(n).opacity }, { opacity: 0 }], { duration: SKIP_OUT_MS }));
    });
    /* settle once every fade has really finished (they can start a frame late); a timer backs it up */
    var end = function () { settle(run); };
    var waits = fades.filter(Boolean).map(function (a) { return a.finished; });
    if (waits.length) Promise.all(waits).then(end, end);
    run.skipTimer = setTimeout(end, Math.max(SKIP_OUT_MS, SKIP_IN_MS) + 200);
  }

  /* For frame-by-frame checks: freeze the run at t ms (canvas and every animation). */
  function seek(run, t) {
    if (run.settled) return false;
    run.paused = true;
    cancelAnimationFrame(run.raf);
    run.anims.forEach(function (a) { a.pause(); a.currentTime = t; });
    draw(run, t);
    return true;
  }

  function doShare(run) {
    var text = run.info.share;
    var status = run.parts.status;
    if (typeof run.opts.onShare === 'function') {
      try { run.opts.onShare(text); } catch (e) { console.warn('[HM] crack onShare failed', e); }
      return;
    }
    if (navigator.share) {
      navigator.share({ title: 'HAVOC', text: text }).catch(function (e) {
        if (e && e.name !== 'AbortError') { console.warn('[HM] crack share failed', e); status.textContent = t('Could not share. Try again.'); }
      });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { status.textContent = t('Copied. Paste it anywhere.'); },
        function (e) { console.warn('[HM] crack copy failed', e); status.textContent = text; });
      return;
    }
    status.textContent = text;
  }

  function remove(run, instant) {
    if (run.closed) return;
    run.closed = true;
    settle(run);
    document.removeEventListener('keydown', run.onKey, true);
    if (current === run) current = null;
    var root = run.parts.root;
    function gone() {
      if (root.parentNode) root.parentNode.removeChild(root);
      if (run.lastFocus && run.lastFocus.focus && document.contains(run.lastFocus)) run.lastFocus.focus();
    }
    if (instant) gone();
    else {
      root.style.pointerEvents = 'none';
      var out = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'linear', fill: 'both' });
      out.finished.then(gone, gone);
    }
    if (!instant && typeof run.opts.onClose === 'function') {
      try { run.opts.onClose(); } catch (e) { console.warn('[HM] crack onClose failed', e); }
    }
  }

  function wire(run) {
    var p = run.parts;
    /* a tap during the run skips to the card; that same tap does not also press a button */
    p.root.addEventListener('pointerdown', function () {
      if (!run.settled) { run.swallow = true; skip(run); }
    });
    p.root.addEventListener('click', function (e) {
      if (run.swallow) { run.swallow = false; e.stopPropagation(); e.preventDefault(); return; }
      if (e.target.closest('[data-crack-done]')) remove(run, false);
      else if (e.target.closest('[data-crack-share]')) doShare(run);
    }, true);
    run.onKey = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); remove(run, false); return; }
      if (e.key !== 'Tab') return;
      if (e.shiftKey && (document.activeElement === p.share || document.activeElement === p.root)) { e.preventDefault(); p.done.focus(); }
      else if (!e.shiftKey && document.activeElement === p.done) { e.preventDefault(); p.share.focus(); }
    };
    document.addEventListener('keydown', run.onKey, true);
  }

  function impactOf(o, w, h) {
    var i = o.impact;
    if (i && isFinite(i.x) && isFinite(i.y)) return { x: clamp(i.x, 0, w), y: clamp(i.y, 0, h) };
    return { x: w / 2, y: h / 2 };
  }

  function makeRun(el, o) {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var run = {
      id: P + '-title-' + uid,
      opts: o,
      info: words(o),
      motion: HM.enabled() && Boolean(el),
      w: w, h: h,
      dpr: Math.min(MAX_DPR, window.devicePixelRatio || 1),
      o: impactOf(o, w, h),
      logo: o.logo || LOGO_FALLBACK,
      anims: [],
      lastFocus: document.activeElement
    };
    run.seed = isFinite(o.seed) ? Number(o.seed) : hash(String(o.kind || 'crack') + ':' + Math.round(run.o.x) + ':' + Math.round(run.o.y));
    if (run.motion) {
      /* the whole page breaks as the viewport the visitor sees */
      run.page = el === document.body || el === document.documentElement;
      var r = run.page ? { left: 0, top: 0, width: w, height: h } : el.getBoundingClientRect();
      run.rect = { left: r.left, top: r.top, width: r.width, height: r.height };
      run.plan = GEO.plan(w, h, run.o, run.seed, T, { maxShards: isSlowDevice() ? SLOW_SHARDS : MAX_SHARDS });
    }
    return run;
  }

  function play(target, opts) {
    var o = opts || {};
    var el = target && target.nodeType === 1 ? target : document.body;
    if (el === document.documentElement) el = document.body;
    if (current) remove(current, true);
    uid += 1;
    var run = makeRun(el, o);
    run.parts = build(run, el);
    var done = new Promise(function (resolve) { run.resolve = resolve; });
    current = run;
    wire(run);
    document.body.appendChild(run.parts.root);
    placePool(run.parts);
    try { run.parts.root.focus({ preventScroll: true }); } catch (e) { run.parts.root.focus(); }

    if (!run.motion) {
      /* motion off: the end state, with one simple fade; settles when the fade has finished */
      run.parts.root.classList.add('is-still');
      var fade = anim(run, run.parts.root, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS });
      var end = function () { settle(run); };
      if (fade && fade.finished) fade.finished.then(end, end);
      else setTimeout(end, FADE_MS);
      return done;
    }

    /* the copies keep the screen's scroll position */
    run.parts.shards.forEach(function (s) {
      var copy = s.el.querySelector('.' + P + '-copy');
      if (copy && run.parts.scrollTop) copy.scrollTop = run.parts.scrollTop;
    });
    run.ctx = run.parts.canvas.getContext('2d');
    run.col = colors(run.parts.root);
    run.parts.root.__crackSeek = function (t) { return seek(run, t); };   // frame checks only
    animateBreak(run);
    animateCard(run);
    draw(run, 0);
    loop(run);
    return done;
  }

  /* Demo page: the screen in [data-crack-screen] breaks, with the kind in data-crack-kind. */
  function demo() {
    var el = document.querySelector('[data-crack-screen]');
    var kind = (el && el.getAttribute('data-crack-kind')) || 'pb';
    var spot = el && el.getAttribute('data-crack-at');
    var hit = spot ? el.querySelector(spot) : null;
    var r = hit ? hit.getBoundingClientRect() : null;
    var impact = r ? { x: r.left + r.width / 2, y: clamp(r.top + r.height / 2, 80, window.innerHeight - 160) } : null;
    return play(el, { kind: kind, impact: impact });
  }

  HM.register(NAME, { play: play, demo: demo });
})();
