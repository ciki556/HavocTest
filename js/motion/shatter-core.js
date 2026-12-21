/* HAVOC shatter core: window.HAVOC_SHATTER (frozen). Ported from ecosystem/prototypes/shatter/stage
   (core.js, run.js, snapshot.js) as one classic script: no imports, no DOM work at load.
   Styles: css/havoc-shatter.css (loaded by the effect with lib.useCss(HAVOC_SHATTER.CSS)).
   Over the 800-line soft ceiling on purpose: the brief asked for the stage as ONE core file, so a
   page loads the run, the card and the snapshot in one request before any effect file.

   ---- For the effect files (shatter-forge.js, shatter-lightning.js, shatter-obsidian.js, ...) ----
   var S = window.HAVOC_SHATTER; var lib = S.lib;
   S.register(name, { play: play, budget: 2500, centered: false })   (or register(name, play))
     play(target, opts) -> Promise that resolves with the overlay root once SETTLED (not closed).
       target: the element that breaks; document.body (the default) means the viewport as seen.
       opts:   kind      'pb' | 'rank' | 'duel' | 'duel-lost' | 'milestone' (default words, data-kind)
               kicker, title, value, line   the card's words (the caller translates them; a part
                                            left empty takes no room; title has an i18n default)
               impact    an element or { x, y } in viewport px (default the target's centre;
                         kind 'milestone' or meta.centered: always the viewport centre)
               seed      a number (same seed, same break); default a hash of kind and impact
               reduced   true/false to force; default !HM.enabled() (system reduced motion)
               onClose() called when Done/Escape closes it
               shareText the text Share sends (default per kind; 'duel-lost' has none, so no Share)
               share     false hides Share; onShare(text) replaces the built-in share
               color     the moment's own colour: a CSS colour, 'r, g, b', or { main, hot }
               rank      a rank key ('gold' ...): its --rank-<key> colours when no color is given
               tone      'win' | 'loss' (default: duel = win, duel-lost = loss)
   Inside play, the run does the overlay, the card, tap-to-skip, Share and Done:
     var run = lib.createRun(target, opts, meta);   meta = { name, budget, centered }
     if (run.reduced) return run.still();           the card fades in, nothing breaks
     var shot = await lib.snapshot(run.target, { bag: run.bag });   the viewport as pixels
     ... build layers into run.fx (behind the card) and run.top (in front) ...
     run.begin();                                   same task: then animate
     run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
     lib.cardIn(run, 1200);                         the default card slam, from 1200 ms
     run.bag.timeout(run.settle, 2100);             the effect says when it is settled
     return run.done;
   run: { name, kind, tone, info, opts, rect, vw, vh, impact, seed, rnd, dpr, reduced, slow, target,
          colors (lib.readColors at start), accent ({ main, mainRgb, hot, hotRgb } or null),
          root, bg, fx, pool, top, card { card, stamp, kicker, title, value, line, actions, share,
          done, status }, bag, done, begun, settled, closed, begin, still, settle, skip, close,
          onSkip(fn), cardIn(at) }
   run.bg is black at rest: animate it from 0, or the screen is hidden from the first frame.
   settle() releases run.bag (every animation, timer, loop, listener and canvas made through it),
   empties run.fx and run.top and leaves the card in its plain CSS resting state; close() releases
   the rest. After Done lib.liveBags() is 0. Make every canvas with run.bag.canvas(w, h, dpr).
   The page side calls S.play(name, target, opts): it rejects (err.beforeBegin = true) only when the
   effect failed before anything was on screen, so the caller can fall back to the old crack.
   lib: rng, hashSeed, range, pick, clamp, lerp, progress, ease, bezier, capDpr, MAX_DPR, BUDGET_MS,
        createBag, liveBags, words, KINDS, t, createRun, currentRun, cardIn, snapshot, domCopy,
        useCss, isSlowDevice, supportsWebGL, prefersReducedMotion, cssVar, toRgb, mixRgb,
        readColors, rankColors, LOGO_URL */
(function () {
  'use strict';

  if (window.HAVOC_SHATTER) return;

  var MAX_DPR = 2;                 // canvases never draw more than 2 pixels per CSS pixel
  var BUDGET_MS = 2500;            // a run, impact to settled card (an effect may set its own budget)
  var SAFETY_EXTRA_MS = 1000;      // an effect that never settles is settled for it after budget + this
  var LOGO_URL = '/photos/havoc-logo.png?v=1';
  var CSS_URL = '/css/havoc-shatter.css?v=2';
  var P = 'sh';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SHARE_PATH = 'M12 2.6 7.3 7.3l1.4 1.4L11 6.4V15h2V6.4l2.3 2.3 1.4-1.4zM5 11h3v2H6v7h12v-7h-2v-2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z';
  var FADE_MS = 240;               // reduced motion: the card fades in; the overlay fades out on close
  var SKIP_OUT_MS = 140;           // a tap mid-run: the break fades out ...
  var SKIP_IN_MS = 160;            // ... and the card parts not yet shown fade in
  var SLAM = 'cubic-bezier(.55, 0, .9, .4)';
  var RISE = 'cubic-bezier(.16, 1, .3, 1)';
  var SLAM_EDGE = 8;               // a slam starts bigger but always keeps this far (px) inside the screen
  var FONT_WAIT_MS = 400;
  var SNAP_MAX_PIXELS = 1.4e6;     // a snapshot never has more device pixels than this (iOS canvas memory)
  var SNAP_MAX_SVGS = 60;          // inline icons drawn into a snapshot, at most
  var NOT_COPIED = 'script, iframe, video, audio, object, embed, [data-shatter-root], .m-crack, .m-rank-up';

  function warn(msg, err) { if (window.console && console.warn) console.warn('[shatter] ' + msg, err || ''); }

  /* ---------- numbers ---------- */
  function capDpr(ratio) {
    var r = Number(ratio) || window.devicePixelRatio || 1;
    return Math.min(MAX_DPR, Math.max(1, r));
  }
  /* mulberry32: the same seed always draws the same numbers, each in [0, 1) */
  function rng(seed) {
    var a = Number(seed) >>> 0;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      var x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* FNV-1a: a stable 32-bit seed from any text */
  function hashSeed(text) {
    var s = String(text);
    var h = 2166136261;
    for (var i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function range(rnd, min, max) { return min + (max - min) * rnd(); }
  function pick(rnd, list) { return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]; }
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  /* where t is inside a part of the timeline that starts at `start` and lasts `dur`: 0 to 1 */
  function progress(t, start, dur) { return dur > 0 ? clamp((t - start) / dur, 0, 1) : (t >= start ? 1 : 0); }

  var BACK_C1 = 1.70158;
  function safe(fn) { return function (p) { return fn(clamp(Number(p) || 0, 0, 1)); }; }
  /* every curve takes 0..1 and gives 0 at 0 and 1 at 1; only outBack overshoots (to about 1.1) */
  var ease = Object.freeze({
    linear: safe(function (p) { return p; }),
    inQuad: safe(function (p) { return p * p; }),
    outQuad: safe(function (p) { return 1 - (1 - p) * (1 - p); }),
    inCubic: safe(function (p) { return p * p * p; }),
    outCubic: safe(function (p) { return 1 - Math.pow(1 - p, 3); }),
    inOutCubic: safe(function (p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }),
    outQuart: safe(function (p) { return 1 - Math.pow(1 - p, 4); }),
    inExpo: safe(function (p) { return p <= 0 ? 0 : Math.pow(2, 10 * p - 10); }),
    outExpo: safe(function (p) { return p >= 1 ? 1 : 1 - Math.pow(2, -10 * p); }),
    outBack: safe(function (p) { return 1 + (BACK_C1 + 1) * Math.pow(p - 1, 3) + BACK_C1 * Math.pow(p - 1, 2); })
  });

  /* the CSS cubic-bezier(x1, y1, x2, y2) as a function, so a canvas part can match a WAAPI part */
  function bezier(x1, y1, x2, y2) {
    var cx = 3 * x1; var bx = 3 * (x2 - x1) - cx; var ax = 1 - cx - bx;
    var cy = 3 * y1; var by = 3 * (y2 - y1) - cy; var ay = 1 - cy - by;
    function sx(s) { return ((ax * s + bx) * s + cx) * s; }
    function sy(s) { return ((ay * s + by) * s + cy) * s; }
    function dx(s) { return (3 * ax * s + 2 * bx) * s + cx; }
    return safe(function (x) {
      if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
      var s = x; var i;
      for (i = 0; i < 8; i += 1) {            // Newton first ...
        var err = sx(s) - x;
        if (Math.abs(err) < 1e-6) return sy(s);
        var d = dx(s);
        if (Math.abs(d) < 1e-6) break;
        s -= err / d;
      }
      var lo = 0; var hi = 1; s = x;          // ... then halving, which always ends
      for (i = 0; i < 30; i += 1) {
        var v = sx(s);
        if (Math.abs(v - x) < 1e-6) break;
        if (v < x) lo = s; else hi = s;
        s = (lo + hi) / 2;
      }
      return sy(s);
    });
  }

  /* ---------- colours (always from the CSS variables) ---------- */
  function cssVar(name, fallback, el) {
    try {
      var v = getComputedStyle(el || document.documentElement).getPropertyValue(name).trim();
      return v || fallback || '';
    } catch (e) { return fallback || ''; }
  }
  /* any colour as 'r, g, b' (hex, rgb(), rgba(), 'r, g, b', or anything a canvas understands); null if not */
  function toRgb(color) {
    var c = String(color == null ? '' : color).trim();
    if (!c) return null;
    var m = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(c) || /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(c);
    if (m) return m[1] + ', ' + m[2] + ', ' + m[3];
    m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
    if (m) {
      var h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
      return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(', ');
    }
    try {
      var cv = document.createElement('canvas');
      cv.width = 1; cv.height = 1;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#010203';
      ctx.fillStyle = c;
      var out = ctx.fillStyle;
      cv.width = 0; cv.height = 0;
      return out === '#010203' ? null : toRgb(out);
    } catch (e) { return null; }
  }
  /* 'r, g, b' between a and b (k 0..1) */
  function mixRgb(a, b, k) {
    var pa = String(a).split(',').map(Number); var pb = String(b).split(',').map(Number);
    return [0, 1, 2].map(function (i) { return Math.round(lerp(pa[i] || 0, pb[i] || 0, clamp(k, 0, 1))); }).join(', ');
  }
  /* the app's colours now (a theme may change them), each also as an -Rgb 'r, g, b' */
  function readColors(el) {
    var names = { you: '--you', youHot: '--you-hot', youInk: '--you-ink', youDeep: '--you-deep', youLabel: '--you-label',
      them: '--them', themSoft: '--them-soft', themPale: '--them-pale', themGlint: '--them-glint', themDeep: '--them-deep',
      text: '--text', muted: '--muted', surface: '--hv-surface', bg: '--hv-bg', danger: '--danger' };
    var fallback = { you: '#FFB547', youHot: '#FFE6B8', them: '#6E8BFF', text: '#F3F1EC', muted: '#B4B6BC', bg: '#000000' };
    var out = {};
    Object.keys(names).forEach(function (k) {
      var v = cssVar(names[k], fallback[k] || '', el);
      out[k] = v;
      out[k + 'Rgb'] = toRgb(v) || '255, 255, 255';
    });
    return Object.freeze(out);
  }
  /* a rank's colours from --rank-<key> and --rank-<key>-hot; missing: --them (main) and --you-hot (hot) */
  function rankColors(key, el) {
    var k = String(key || '').toLowerCase().replace(/[^a-z]/g, '');
    var main = (k && cssVar('--rank-' + k, '', el)) || cssVar('--them', '#6E8BFF', el);
    var hot = (k && cssVar('--rank-' + k + '-hot', '', el)) || cssVar('--you-hot', '#FFE6B8', el);
    return Object.freeze({ key: k, main: main, mainRgb: toRgb(main) || '110, 139, 255', hot: hot, hotRgb: toRgb(hot) || '255, 230, 184' });
  }
  /* the moment's own colour (opts.color, else opts.rank), or null */
  function accentOf(o) {
    var c = o.color;
    if (c && typeof c === 'object') {
      var m = toRgb(c.main); var h = toRgb(c.hot) || (m && mixRgb(m, '255, 255, 255', 0.5));
      if (m) return Object.freeze({ main: String(c.main), mainRgb: m, hot: c.hot ? String(c.hot) : 'rgb(' + h + ')', hotRgb: h });
    } else if (c) {
      var rgb = toRgb(c);
      if (rgb) {
        var hotRgb = mixRgb(rgb, '255, 255, 255', 0.5);
        return Object.freeze({ main: /,/.test(c) && !/\(/.test(c) ? 'rgb(' + rgb + ')' : String(c), mainRgb: rgb, hot: 'rgb(' + hotRgb + ')', hotRgb: hotRgb });
      }
    }
    return o.rank ? rankColors(o.rank) : null;
  }

  /* ---------- what the result card says ---------- */
  /* the fixed words go through the page's language (BroteinI18n via HavocUI.t) when it is there */
  function t(text) {
    var ui = window.HavocUI;
    if (ui && typeof ui.t === 'function') { try { return ui.t(text); } catch (e) { return text; } }
    return text;
  }
  /* the page says what happened (exercise, rank, rival, count); these are only the fallbacks (English
     keys that js/i18n.js already translates) */
  var WORDS = Object.freeze({
    pb: Object.freeze({ title: 'New personal best', share: 'New personal best on HAVOC.' }),
    rank: Object.freeze({ title: 'Rank up', share: 'I just ranked up on HAVOC.' }),
    duel: Object.freeze({ title: 'Duel won', share: 'I won my HAVOC duel this week.' }),
    'duel-lost': Object.freeze({ title: 'Good duel', share: '' }),
    milestone: Object.freeze({ title: 'Big moment', share: 'A big moment on HAVOC.' })
  });
  var KINDS = Object.freeze(Object.keys(WORDS));

  function text(v) { return v == null ? '' : String(v); }
  /* the page's words win; the defaults fill what it left out. A new frozen object. */
  function words(kind, o) {
    var opts = o || {};
    var k = WORDS[kind] ? kind : 'pb';
    var base = WORDS[k];
    var share = opts.shareText ? String(opts.shareText) : (base.share ? t(base.share) : '');
    return Object.freeze({
      kind: k,
      kicker: text(opts.kicker),
      title: opts.title ? String(opts.title) : t(base.title),
      value: text(opts.value),
      line: text(opts.line),
      share: opts.share === false ? '' : share
    });
  }

  /* ---------- cleanup ---------- */
  var liveBagCount = 0;
  /* how many bags are not released yet; after Done it must be 0 */
  function liveBags() { return liveBagCount; }

  /* A bag keeps everything a run makes; release() undoes all of it, newest first. */
  function createBag() {
    var undo = [];
    var anims = [];
    var released = false;
    liveBagCount += 1;
    function keep(fn) { if (released) fn(); else undo.push(fn); }
    var bag = {
      get released() { return released; },
      add: function (fn) { keep(fn); return fn; },
      on: function (target, type, fn, options) {
        target.addEventListener(type, fn, options);
        keep(function () { target.removeEventListener(type, fn, options); });
        return fn;
      },
      timeout: function (fn, ms) {
        var id = setTimeout(fn, ms);
        keep(function () { clearTimeout(id); });
        return id;
      },
      /* a frame loop: fn(t, dt), t in ms from its first frame; return false to stop */
      loop: function (fn) {
        var raf = 0; var t0 = null; var last = 0; var stopped = false;
        function stop() { stopped = true; cancelAnimationFrame(raf); }
        function frame(now) {
          if (stopped) return;
          if (t0 === null) { t0 = now; last = now; }
          var goOn = fn(now - t0, now - last);
          last = now;
          if (goOn === false) { stopped = true; return; }
          raf = requestAnimationFrame(frame);
        }
        raf = requestAnimationFrame(frame);
        keep(stop);
        return stop;
      },
      /* Web Animations (transform and opacity only); fill both by default */
      anim: function (el, frames, opts) {
        if (!el || typeof el.animate !== 'function') return null;
        var a = el.animate(frames, Object.assign({ fill: 'both', easing: 'linear' }, opts));
        anims.push(a);
        keep(function () { try { a.cancel(); } catch (e) { /* already gone */ } });
        return a;
      },
      anims: function () { return anims.slice(); },
      /* a node that goes when the bag is released */
      node: function (n) { keep(function () { if (n && n.parentNode) n.parentNode.removeChild(n); }); return n; },
      /* a canvas for the dpr (capped at 2); released by setting it to 0 x 0 (frees the memory on iOS) */
      canvas: function (width, height, dpr) {
        var d = dpr == null ? capDpr() : dpr;
        var c = document.createElement('canvas');
        c.setAttribute('aria-hidden', 'true');
        c.width = Math.max(1, Math.round(width * d));
        c.height = Math.max(1, Math.round(height * d));
        c.style.width = width + 'px';
        c.style.height = height + 'px';
        keep(function () { c.width = 0; c.height = 0; if (c.parentNode) c.parentNode.removeChild(c); });
        return c;
      },
      release: function () {
        if (released) return;
        released = true;
        liveBagCount -= 1;
        while (undo.length) {
          var fn = undo.pop();
          try { fn(); } catch (e) { warn('a cleanup step failed', e); }
        }
        anims.length = 0;
      }
    };
    return bag;
  }

  /* ---------- small things ---------- */
  var cssLoads = {};
  /* adds a stylesheet once; resolves true when it has loaded (false if it did not) */
  function useCss(href) {
    var url = new URL(href || CSS_URL, document.baseURI).href;
    if (!cssLoads[url]) {
      var have = document.querySelector('link[rel="stylesheet"][href="' + url.replace(location.origin, '') + '"], link[rel="stylesheet"][href="' + url + '"]');
      cssLoads[url] = have ? Promise.resolve(true) : new Promise(function (resolve) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = url;
        link.onload = function () { resolve(true); };
        link.onerror = function () { warn('stylesheet did not load', url); delete cssLoads[url]; link.remove(); resolve(false); };
        document.head.appendChild(link);
      });
    }
    return cssLoads[url];
  }
  function isSlowDevice() {
    var cores = navigator.hardwareConcurrency || 8;
    var memory = navigator.deviceMemory || 8;
    return cores <= 4 || memory <= 3;
  }
  var webglAnswer = null;
  /* can this browser draw with WebGL? asked once; the test context is given back at once */
  function supportsWebGL() {
    if (webglAnswer !== null) return webglAnswer;
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl');
      webglAnswer = Boolean(gl);
      var lose = gl && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      c.width = 0; c.height = 0;
    } catch (e) { webglAnswer = false; }
    return webglAnswer;
  }
  function prefersReducedMotion() {
    try { return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function motionOff() {
    var HM = window.HM;
    return HM && typeof HM.enabled === 'function' ? !HM.enabled() : prefersReducedMotion();
  }

  /* ---------- the run: overlay, card, skip, Share, Done ---------- */
  var current = null;
  var lastRun = null;
  var uid = 0;

  function currentRun() { return current; }

  function node(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }
  function deco(tag, cls) { var n = node(tag, cls); n.setAttribute('aria-hidden', 'true'); return n; }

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
  /* the score's "v" stays a small lower-case v, so "384 v 311" never reads as a letter */
  function fillValue(el, txt) {
    var parts = txt.split(' v ');
    if (parts.length !== 2) { el.textContent = txt; return; }
    el.append(parts[0] + ' ', node('span', P + '-vs', 'v'), ' ' + parts[1]);
  }

  function buildCard(info, id, logo) {
    var card = node('div', P + '-card');
    card.dataset.kind = info.kind;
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
    share.setAttribute('data-shatter-share', '');
    share.append(shareIcon(), t('Share'));
    share.hidden = !info.share;
    var done = node('button', 'k-btn is-block', t('Done'));
    done.type = 'button';
    done.setAttribute('data-shatter-done', '');
    var status = node('p', P + '-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    actions.append(share, done, status);
    [kicker, value, line].forEach(function (n) { if (!n.textContent) n.hidden = true; });
    card.append(stamp, kicker, title, value, line);
    return Object.freeze({ card: card, stamp: stamp, kicker: kicker, title: title, value: value, line: line,
      actions: actions, share: share, done: done, status: status });
  }

  function impactOf(i, rect, vw, vh, centered) {
    if (centered) return { x: vw / 2, y: vh / 2 };
    if (i && i.nodeType === 1) {
      var r = i.getBoundingClientRect();
      if (r.width || r.height) return { x: clamp(r.left + r.width / 2, 0, vw), y: clamp(r.top + r.height / 2, 0, vh) };
    } else if (i && isFinite(i.x) && isFinite(i.y)) return { x: clamp(Number(i.x), 0, vw), y: clamp(Number(i.y), 0, vh) };
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  /* the page (body or html) breaks as the viewport the visitor sees */
  function isPage(el) { return el === document.body || el === document.documentElement; }
  function rectOf(el, vw, vh) {
    if (isPage(el)) return Object.freeze({ left: 0, top: 0, width: vw, height: vh });
    var r = el.getBoundingClientRect();
    return Object.freeze({ left: r.left, top: r.top, width: r.width, height: r.height });
  }

  /* scale from `from` (held inside the screen width) to 1, solid by 30 % of the way */
  function slamFrames(run, el, from) {
    var width = el.getBoundingClientRect().width;
    var fit = width > 0 ? (run.vw - 2 * SLAM_EDGE) / width : from;
    var s0 = Math.max(1, Math.min(from, fit));
    var s1 = 1 + (s0 - 1) * 0.7;
    return [{ opacity: 0, transform: 'scale(' + s0.toFixed(3) + ')' },
      { opacity: 1, transform: 'scale(' + s1.toFixed(3) + ')', offset: 0.3 }, { opacity: 1, transform: 'scale(1)' }];
  }

  /* The default card entrance (the current crack's slam), from `at` ms after begin().
     Returns the time (ms) when its last part is at rest. Effects may write their own instead. */
  function cardIn(run, at) {
    var s = at || 0;
    var c = run.card;
    function a(el, frames, o) { return run.bag.anim(el, frames, o); }
    var up = function (px) { return [{ opacity: 0, transform: 'translate3d(0, ' + px + 'px, 0)' }, { opacity: 1, transform: 'none' }]; };
    a(run.pool, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.1)', offset: 0.35 }, { opacity: 0.8, transform: 'scale(1)' }],
      { duration: 900, delay: s, easing: 'ease-out' });
    a(c.title, slamFrames(run, c.title, 1.2), { duration: 230, delay: s, easing: SLAM });
    a(c.kicker, up(10), { duration: 320, delay: s + 120, easing: RISE });
    a(c.value, slamFrames(run, c.value, 1.3), { duration: 180, delay: s + 70, easing: SLAM });
    a(c.card, [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 6px, 0)', offset: 0.25 },
      { transform: 'translate3d(0, -2px, 0)', offset: 0.6 }, { transform: 'translate3d(0, 0, 0)' }], { duration: 260, delay: s + 250, fill: 'none' });
    a(c.stamp, [{ opacity: 0, transform: 'scale(1.8) rotate(-10deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 190, delay: s + 260, easing: SLAM });
    a(c.line, up(10), { duration: 420, delay: s + 320, easing: RISE });
    a(c.actions, up(18), { duration: 480, delay: s + 400, easing: RISE });
    return s + 880;
  }

  function readLook(el) {
    var cs = getComputedStyle(el);
    return { opacity: cs.opacity, transform: cs.transform === 'none' ? 'none' : cs.transform };
  }

  function toneOf(o, kind) {
    if (o.tone === 'win' || o.tone === 'loss') return o.tone;
    if (kind === 'duel') return 'win';
    return kind === 'duel-lost' ? 'loss' : '';
  }

  /* meta: the effect's { name, budget, centered }; opts: the play() opts */
  function createRun(target, opts, meta) {
    if (current) current.close(true);
    uid += 1;
    var o = opts || {};
    var m = meta || {};
    var el = target && target.nodeType === 1 ? target : document.body;
    if (el === document.documentElement) el = document.body;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var rect = rectOf(el, vw, vh);
    var info = words(o.kind, o);
    var centered = Boolean(m.centered) || info.kind === 'milestone';
    var impact = Object.freeze(impactOf(o.impact, rect, vw, vh, centered));
    var seed = typeof o.seed === 'number' && isFinite(o.seed) ? o.seed >>> 0
      : hashSeed(info.kind + ':' + Math.round(impact.x) + ':' + Math.round(impact.y));
    var reduced = o.reduced != null ? Boolean(o.reduced) : motionOff();
    var budget = Number(m.budget) > 0 ? Number(m.budget) : BUDGET_MS;
    var id = P + '-title-' + uid;
    var accent = accentOf(o);
    var tone = toneOf(o, info.kind);

    var root = node('div', P + '-root');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', id);
    root.setAttribute('tabindex', '-1');
    root.setAttribute('data-shatter-root', '');
    root.setAttribute('data-shatter', String(m.name || ''));
    root.dataset.kind = info.kind;
    if (tone) root.dataset.tone = tone;
    if (accent) root.style.setProperty('--sh-pool-rgb', accent.mainRgb);
    var bg = deco('span', P + '-bg');
    var fx = deco('div', P + '-fx');
    var pool = deco('span', P + '-pool');
    var stage = node('div', P + '-stage');
    var top = deco('div', P + '-top');
    var card = buildCard(info, id, o.logo || LOGO_URL);
    stage.appendChild(card.card);
    root.append(bg, fx, pool, stage, top, card.actions);

    var bag = createBag();      // the effect's: released when settled
    var shell = createBag();    // the run's own: released when closed
    var state = { begun: false, settled: false, closed: false, skipping: false, swallow: false, onSkip: null };
    var resolveDone = null;
    var done = new Promise(function (resolve) { resolveDone = resolve; });
    var lastFocus = document.activeElement;

    var run = {
      name: m.name || '', kind: info.kind, tone: tone, info: info, opts: o, rect: rect, vw: vw, vh: vh,
      impact: impact, seed: seed, rnd: rng(seed), dpr: capDpr(), reduced: reduced, slow: isSlowDevice(),
      target: el, page: isPage(el), colors: readColors(), accent: accent, budget: budget,
      root: root, bg: bg, fx: fx, pool: pool, top: top, card: card, bag: bag, done: done,
      get begun() { return state.begun; },
      get settled() { return state.settled; },
      get closed() { return state.closed; },
      begin: begin, still: still, settle: settle, skip: skip, close: close,
      /* the effect's own skip (it must call run.settle() itself, soon) */
      onSkip: function (fn) { state.onSkip = typeof fn === 'function' ? fn : null; },
      cardIn: function (at) { return cardIn(run, at); }
    };
    lastRun = run;

    function placePool() {
      var v = card.value.hidden ? card.title : card.value;
      var pr = v.getBoundingClientRect();
      if (pr.height > 0) pool.style.top = (pr.top + pr.height / 2) + 'px';
    }

    function focusables() { return [card.share, card.done].filter(function (b) { return !b.hidden; }); }

    function wire() {
      shell.on(root, 'pointerdown', function () {
        if (!state.settled) { state.swallow = true; skip(); }
      });
      shell.on(root, 'click', function (e) {
        if (state.swallow) { state.swallow = false; e.stopPropagation(); e.preventDefault(); return; }
        if (e.target.closest('[data-shatter-done]')) close(false);
        else if (e.target.closest('[data-shatter-share]')) share();
      }, true);
      shell.on(document, 'keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); close(false); return; }
        if (e.key !== 'Tab') return;
        var list = focusables();
        var at = document.activeElement;
        var first = list[0]; var last = list[list.length - 1];
        if (e.shiftKey && (at === first || at === root)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (at === last || at === root)) { e.preventDefault(); first.focus(); }
      }, true);
    }

    function share() {
      var txt = info.share;
      if (!txt) return;
      if (typeof o.onShare === 'function') {
        try { o.onShare(txt); } catch (e) { warn('onShare failed', e); }
        return;
      }
      if (navigator.share) {
        navigator.share({ title: 'HAVOC', text: txt }).catch(function (e) {
          if (e && e.name !== 'AbortError') { warn('share failed', e); card.status.textContent = t('Could not share. Try again.'); }
        });
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { card.status.textContent = t('Copied. Paste it anywhere.'); },
          function (e) { warn('copy failed', e); card.status.textContent = txt; });
        return;
      }
      card.status.textContent = txt;
    }

    function begin() {
      if (state.begun || state.closed) return;
      state.begun = true;
      current = run;
      document.body.appendChild(root);
      placePool();
      try { root.focus({ preventScroll: true }); } catch (e) { root.focus(); }
      wire();
      shell.timeout(function () {
        if (state.settled) return;
        warn((m.name || 'effect') + ' did not settle in ' + (budget + SAFETY_EXTRA_MS) + ' ms; settled for it');
        settle();
      }, budget + SAFETY_EXTRA_MS);
    }

    /* reduced motion (or nothing to break): the card fades in */
    function still() {
      begin();
      root.classList.add('is-still');
      var fade = bag.anim(root, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS });
      if (fade && fade.finished) fade.finished.then(settle, settle);
      else bag.timeout(settle, FADE_MS);
      return done;
    }

    function settle() {
      if (state.settled) return;
      state.settled = true;
      bag.release();
      fx.replaceChildren();
      top.replaceChildren();
      root.classList.add('is-done');
      resolveDone(root);
    }

    /* a tap mid-run: the break fades out, the card parts not yet shown fade in, then it settles */
    function skip() {
      if (!state.begun || state.settled || state.skipping) return;
      state.skipping = true;
      if (state.onSkip) {
        try { state.onSkip(run); return; } catch (e) { warn('effect skip failed; using the default', e); }
      }
      var parts = [bg, pool, card.card, card.stamp, card.kicker, card.title, card.value, card.line, card.actions]
        .filter(function (n) { return !n.hidden; });
      var from = parts.map(readLook);
      bag.anims().forEach(function (a) {
        var tg = a.effect && a.effect.target;
        if (parts.indexOf(tg) >= 0) { try { a.cancel(); } catch (e) { /* already gone */ } }
      });
      var fades = parts.map(function (n, i) { return bag.anim(n, [from[i], readLook(n)], { duration: SKIP_IN_MS, easing: RISE }); });
      [fx, top].forEach(function (n) { fades.push(bag.anim(n, [{ opacity: getComputedStyle(n).opacity }, { opacity: 0 }], { duration: SKIP_OUT_MS })); });
      var waits = fades.filter(Boolean).map(function (a) { return a.finished; });
      if (waits.length) Promise.all(waits).then(settle, settle);
      bag.timeout(settle, Math.max(SKIP_OUT_MS, SKIP_IN_MS) + 200);
    }

    function close(instant) {
      if (state.closed) return;
      state.closed = true;
      settle();
      shell.release();
      if (current === run) current = null;
      function gone() {
        root.remove();
        if (lastFocus && lastFocus.focus && document.contains(lastFocus)) {
          try { lastFocus.focus({ preventScroll: true }); } catch (e) { lastFocus.focus(); }
        }
      }
      if (instant || !root.isConnected) gone();
      else {
        root.style.pointerEvents = 'none';
        var out = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'linear', fill: 'both' });
        out.finished.then(gone, gone);
      }
      if (!instant && typeof o.onClose === 'function') {
        try { o.onClose(); } catch (e) { warn('onClose failed', e); }
      }
    }

    return run;
  }

  /* ---------- the screen as pixels or as a copy ---------- */
  function transparent(color) {
    return !color || color === 'transparent' || /rgba?\([^)]*[,/]\s*0\)$/.test(color);
  }
  function fontsReady() {
    if (!document.fonts || !document.fonts.ready) return Promise.resolve();
    return Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, FONT_WAIT_MS); })]);
  }
  function imageReady(img) {
    if (img.complete && img.naturalWidth) return Promise.resolve(true);
    if (!img.decode) return Promise.resolve(false);
    return img.decode().then(function () { return true; }, function () { return false; });
  }
  /* an image from another origin would taint the canvas (WebGL could not read it): drawn as a plain shape */
  function sameOrigin(img) {
    var src = img.currentSrc || img.src || '';
    if (/^(data|blob):/i.test(src)) return true;
    try { return new URL(src, location.href).origin === location.origin; } catch (e) { return false; }
  }
  function onScreen(r, view) {
    return r.right > view.left && r.bottom > view.top && r.left < view.left + view.width && r.top < view.top + view.height;
  }

  /* the part of the box an image covers, with object-fit and object-position */
  function imageBox(img, r, cs) {
    var iw = img.naturalWidth; var ih = img.naturalHeight;
    var fit = cs.objectFit || 'fill';
    if (fit === 'fill' || !iw || !ih) return { x: r.left, y: r.top, w: r.width, h: r.height };
    var scale = fit === 'contain' ? Math.min(r.width / iw, r.height / ih) : Math.max(r.width / iw, r.height / ih);
    var w = iw * scale; var h = ih * scale;
    var pos = (cs.objectPosition || '50% 50%').split(/\s+/);
    function frac(v) {
      if (v === 'left' || v === 'top') return 0;
      if (v === 'right' || v === 'bottom') return 1;
      var n = parseFloat(v);
      return /%$/.test(v) && isFinite(n) ? n / 100 : 0.5;
    }
    return { x: r.left + (r.width - w) * frac(pos[0]), y: r.top + (r.height - h) * frac(pos[1] || pos[0]), w: w, h: h };
  }

  function roundRect(ctx, x, y, w, h, radius) {
    var rr = clamp(radius, 0, Math.min(w, h) / 2);
    ctx.beginPath();
    if (rr > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, rr);
    else ctx.rect(x, y, w, h);
  }

  /* top-level comma split (colours inside rgb() keep their commas) */
  function splitTop(s) {
    var out = []; var depth = 0; var startAt = 0;
    for (var i = 0; i < s.length; i += 1) {
      if (s[i] === '(') depth += 1; else if (s[i] === ')') depth -= 1;
      else if (s[i] === ',' && depth === 0) { out.push(s.slice(startAt, i).trim()); startAt = i + 1; }
    }
    out.push(s.slice(startAt).trim());
    return out;
  }
  var SIDE_DEG = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to top right': 45, 'to right top': 45,
    'to bottom right': 135, 'to right bottom': 135, 'to bottom left': 225, 'to left bottom': 225, 'to top left': 315, 'to left top': 315 };
  /* the first linear or radial gradient of a background, as a canvas gradient (close enough under a break) */
  function gradientOf(ctx, bgImage, r) {
    var mt = /(linear|radial)-gradient\((.*)\)/.exec(bgImage || '');
    if (!mt) return null;
    var args = splitTop(mt[2]);
    var g; var first = args[0];
    var cx = r.left + r.width / 2; var cy = r.top + r.height / 2;
    if (mt[1] === 'linear') {
      var deg = 180;
      if (/deg$/.test(first)) { deg = parseFloat(first); args.shift(); } else if (SIDE_DEG[first] != null) { deg = SIDE_DEG[first]; args.shift(); }
      var a = (deg - 90) * Math.PI / 180;
      var half = Math.abs(r.width * Math.cos(a)) / 2 + Math.abs(r.height * Math.sin(a)) / 2;
      g = ctx.createLinearGradient(cx - Math.cos(a) * half, cy - Math.sin(a) * half, cx + Math.cos(a) * half, cy + Math.sin(a) * half);
    } else {
      if (!/^(rgb|#|transparent)/.test(first)) args.shift();
      g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(r.width, r.height) / 2);
    }
    var stops = args.map(function (s) {
      var c = /^(rgba?\([^)]*\)|#[0-9a-f]+|transparent)\s*([\d.]+%)?/i.exec(s);
      return c ? { color: c[1] === 'transparent' ? 'rgba(0, 0, 0, 0)' : c[1], at: c[2] ? parseFloat(c[2]) / 100 : null } : null;
    }).filter(Boolean);
    if (stops.length < 2) return null;
    stops.forEach(function (s, i) {
      var at = s.at != null ? s.at : i / (stops.length - 1);
      try { g.addColorStop(clamp(at, 0, 1), s.color); } catch (e) { /* a colour the canvas does not know */ }
    });
    return g;
  }

  function drawBox(ctx, r, cs) {
    var radius = parseFloat(cs.borderTopLeftRadius) || 0;
    var bw = parseFloat(cs.borderTopWidth) || 0;
    if (!transparent(cs.backgroundColor)) {
      roundRect(ctx, r.left, r.top, r.width, r.height, radius);
      ctx.fillStyle = cs.backgroundColor;
      ctx.fill();
    }
    var grad = cs.backgroundImage && cs.backgroundImage !== 'none' ? gradientOf(ctx, cs.backgroundImage, r) : null;
    if (grad) {
      roundRect(ctx, r.left, r.top, r.width, r.height, radius);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    if (bw > 0 && cs.borderTopStyle !== 'none' && !transparent(cs.borderTopColor)) {
      roundRect(ctx, r.left + bw / 2, r.top + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2));
      ctx.lineWidth = bw;
      ctx.strokeStyle = cs.borderTopColor;
      ctx.stroke();
    }
  }

  function transformText(txt, how) {
    if (how === 'uppercase') return txt.toUpperCase();
    if (how === 'lowercase') return txt.toLowerCase();
    return txt;
  }
  /* each word of a text node where the browser laid it out (only the words on screen) */
  function drawText(ctx, textNode, cs, view) {
    var txt = textNode.nodeValue;
    if (!txt || !txt.trim()) return;
    ctx.font = [cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily].join(' ');
    ctx.fillStyle = cs.color;
    ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    var rangeObj = document.createRange();
    var re = /\S+/g;
    var mt;
    while ((mt = re.exec(txt))) {
      rangeObj.setStart(textNode, mt.index);
      rangeObj.setEnd(textNode, mt.index + mt[0].length);
      var rects = rangeObj.getClientRects();
      if (!rects.length || !onScreen(rects[0], view)) continue;
      var wr = rects[0];
      var word = transformText(mt[0], cs.textTransform);
      var me = ctx.measureText(word);
      var asc = me.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.8;
      var desc = me.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.2;
      ctx.fillText(word, wr.left, wr.top + (wr.height - (asc + desc)) / 2 + asc);
    }
    if (rangeObj.detach) rangeObj.detach();
  }

  /* an inline <svg> icon as an image: a copy with its computed paint written in, through a blob: URL */
  var SVG_PAINT = ['fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'color'];
  function svgImage(svg, r) {
    try {
      var copy = svg.cloneNode(true);
      var from = [svg].concat(Array.prototype.slice.call(svg.querySelectorAll('*')));
      var to = [copy].concat(Array.prototype.slice.call(copy.querySelectorAll('*')));
      from.forEach(function (n, i) {
        var cs = getComputedStyle(n);
        SVG_PAINT.forEach(function (p) { var v = cs.getPropertyValue(p); if (v) to[i].style.setProperty(p, v); });
      });
      copy.setAttribute('xmlns', SVG_NS);
      copy.setAttribute('width', String(r.width));
      copy.setAttribute('height', String(r.height));
      copy.querySelectorAll('foreignObject, image, use[href^="http"]').forEach(function (n) { n.remove(); });
      var url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
      var img = new Image();
      img.decoding = 'async';
      var ready = new Promise(function (resolve) {
        img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      });
      img.src = url;
      return ready;
    } catch (e) { return Promise.resolve(null); }
  }

  function visible(el, cs) {
    return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hasAttribute('data-snap-skip');
  }
  function clips(cs) { return cs.overflow !== 'visible' || cs.contain === 'paint'; }

  /* snapshot(target, { dpr, maxPixels, canvas, bag }) -> Promise<{ canvas, ctx, rect, dpr, ms, tainted }>
     The target (document.body = the viewport as seen) drawn into a canvas the size of its box, only
     what is on screen: backgrounds (colours and the first gradient), borders, corner radii, every
     same-origin <img>, inline <svg> icons and every line of text. Shadows and transforms are not
     drawn. Waits for fonts and images first. With opts.bag the canvas is released with it;
     otherwise the caller sets its width and height to 0 when done. tainted: true if it could not
     be read back (do not upload it to WebGL then). */
  function snapshot(target, opts) {
    var o = opts || {};
    var t0 = performance.now();
    var el = target && target.nodeType === 1 ? target : document.body;
    if (el === document.documentElement) el = document.body;
    var vw = window.innerWidth; var vh = window.innerHeight;
    var view = { left: 0, top: 0, width: vw, height: vh };
    var rect = rectOf(el, vw, vh);
    var svgs = Array.prototype.slice.call(el.querySelectorAll('svg')).filter(function (s) {
      var r = s.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && onScreen(r, view) && !s.closest(NOT_COPIED) && !(s.parentElement && s.parentElement.closest('svg'));
    }).slice(0, SNAP_MAX_SVGS);
    var imgs = Array.prototype.slice.call(el.querySelectorAll('img')).filter(sameOrigin);
    return fontsReady().then(function () {
      return Promise.all([Promise.all(imgs.map(imageReady)),
        Promise.all(svgs.map(function (s) { return svgImage(s, s.getBoundingClientRect()); }))]);
    }).then(function (loaded) {
      var svgMap = new Map();
      svgs.forEach(function (s, i) { if (loaded[1][i]) svgMap.set(s, loaded[1][i]); });
      var cap = o.maxPixels || SNAP_MAX_PIXELS;
      var dpr = Math.max(0.5, Math.min(capDpr(o.dpr), Math.sqrt(cap / Math.max(1, rect.width * rect.height))));
      var canvas = o.canvas || document.createElement('canvas');
      if (o.bag) o.bag.add(function () { canvas.width = 0; canvas.height = 0; });
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      var ctx = canvas.getContext('2d');
      /* draw in viewport px, shifted so the target's corner is 0, 0 */
      ctx.setTransform(dpr, 0, 0, dpr, -rect.left * dpr, -rect.top * dpr);
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.left, rect.top, rect.width, rect.height);
      ctx.clip();
      var rootCs = getComputedStyle(el);
      var pageBg = getComputedStyle(document.documentElement).backgroundColor;
      ctx.fillStyle = !transparent(rootCs.backgroundColor) ? rootCs.backgroundColor : (!transparent(pageBg) ? pageBg : cssVar('--hv-bg', '#000'));
      ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
      paintTree(ctx, el, view, svgMap);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      svgMap.forEach(function (img) { img.src = ''; });
      var tainted = false;
      try { ctx.getImageData(0, 0, 1, 1); } catch (e) { tainted = true; }
      return { canvas: canvas, ctx: ctx, rect: rect, dpr: dpr, ms: performance.now() - t0, tainted: tainted };
    });
  }

  /* one walk of the tree, back to front; opacity is multiplied down (cached per element) */
  function paintTree(ctx, el, view, svgMap) {
    var alpha = new Map();
    function alphaOf(n, cs) {
      if (alpha.has(n)) return alpha.get(n);
      var own = parseFloat(cs.opacity); if (!isFinite(own)) own = 1;
      var up = n === el || !n.parentElement ? 1 : (alpha.has(n.parentElement) ? alpha.get(n.parentElement) : 1);
      alpha.set(n, own * up);
      return own * up;
    }
    var styles = new Map();
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
        if (n.matches(NOT_COPIED)) return NodeFilter.FILTER_REJECT;
        if (n.namespaceURI === SVG_NS) return svgMap.has(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        if (n.namespaceURI !== 'http://www.w3.org/1999/xhtml') return NodeFilter.FILTER_REJECT;
        var cs = getComputedStyle(n);
        if (!visible(n, cs)) return NodeFilter.FILTER_REJECT;
        styles.set(n, cs);
        /* off screen: skip it, and its children too when it clips them */
        var r = n.getBoundingClientRect();
        if (n !== el && !onScreen(r, view) && cs.position !== 'fixed' && (clips(cs) || !n.firstElementChild)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    for (var n = walker.currentNode; n; n = walker.nextNode()) {
      if (n.nodeType === 3) {
        var parent = n.parentElement;
        var pcs = styles.get(parent) || getComputedStyle(parent);
        ctx.globalAlpha = alphaOf(parent, pcs);
        drawText(ctx, n, pcs, view);
        continue;
      }
      if (n.namespaceURI === SVG_NS) {
        var sr = n.getBoundingClientRect();
        var parentCs = styles.get(n.parentElement) || getComputedStyle(n.parentElement);
        ctx.globalAlpha = alphaOf(n.parentElement, parentCs);
        ctx.drawImage(svgMap.get(n), sr.left, sr.top, sr.width, sr.height);
        continue;
      }
      paintElement(ctx, n, styles.get(n) || getComputedStyle(n), n === el, alphaOf);
    }
  }

  function paintElement(ctx, n, cs, isRoot, alphaOf) {
    var r = n.getBoundingClientRect();
    ctx.globalAlpha = alphaOf(n, cs);
    if (r.width <= 0 || r.height <= 0) return;
    if (!isRoot) drawBox(ctx, r, cs);
    if (n.tagName !== 'IMG') return;
    if (!sameOrigin(n)) {
      /* another origin (an avatar from storage): a quiet filled shape where it is */
      roundRect(ctx, r.left, r.top, r.width, r.height, parseFloat(cs.borderTopLeftRadius) || 0);
      ctx.fillStyle = cssVar('--hv-surface-2', '#202127');
      ctx.fill();
      return;
    }
    if (!n.naturalWidth) return;
    var ib = imageBox(n, r, cs);
    ctx.save();
    roundRect(ctx, r.left, r.top, r.width, r.height, parseFloat(cs.borderTopLeftRadius) || 0);
    ctx.clip();
    ctx.drawImage(n, ib.x, ib.y, ib.w, ib.h);
    ctx.restore();
  }

  /* domCopy(target, rect): a copy of the target placed exactly over it, inert and aria-hidden (the
     way the current crack makes its shards: clip-path it, then move it with transforms only) */
  function domCopy(target, rect) {
    var el = target && target.nodeType === 1 ? target : document.body;
    var clip = document.createElement('div');
    clip.setAttribute('aria-hidden', 'true');
    clip.className = 'sh-copy-clip';
    var r = rect || rectOf(el, window.innerWidth, window.innerHeight);
    clip.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    var copy = el.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll(NOT_COPIED).forEach(function (n) { n.remove(); });
    copy.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
    copy.setAttribute('inert', '');
    copy.classList.add('sh-copy');
    clip.appendChild(copy);
    if (isPage(el)) {
      var y = window.scrollY || document.documentElement.scrollTop || 0;
      if (y) copy.style.setProperty('top', -y + 'px', 'important');
    }
    return clip;
  }

  /* ---------- the registry ---------- */
  var registry = {};

  /* register(name, { play, budget, centered }) or register(name, play) */
  function register(name, design) {
    var d = typeof design === 'function' ? { play: design } : (design || {});
    if (!name || typeof d.play !== 'function') { warn('register(' + name + '): play(target, opts) is missing'); return false; }
    registry[name] = Object.freeze({ name: String(name), play: d.play, budget: Number(d.budget) || BUDGET_MS, centered: Boolean(d.centered) });
    return true;
  }
  function get(name) { return registry[name] || null; }
  function list() { return Object.keys(registry); }

  /* play(name, target, opts) -> Promise resolving with the settled overlay root.
     Rejects (err.beforeBegin = true) when the effect is missing or failed before anything showed;
     a failure after begin() settles what is there and resolves null. */
  function play(name, target, opts) {
    var d = registry[name];
    if (!d) {
      var miss = new Error('no shatter effect ' + name);
      miss.beforeBegin = true;
      return Promise.reject(miss);
    }
    var before = lastRun;
    var out;
    try { out = Promise.resolve(d.play(target, opts || {})); } catch (e) { out = Promise.reject(e); }
    return out.catch(function (e) {
      var run = lastRun !== before ? lastRun : null;
      if (run && run.begun) {
        warn(name + ' failed mid-run; settled what was there', e);
        run.settle();
        return null;
      }
      if (run) run.close(true);
      var err = e instanceof Error ? e : new Error(String(e));
      err.beforeBegin = true;
      throw err;
    });
  }

  var lib = Object.freeze({
    rng: rng, hashSeed: hashSeed, range: range, pick: pick, clamp: clamp, lerp: lerp, progress: progress,
    ease: ease, bezier: bezier, capDpr: capDpr, MAX_DPR: MAX_DPR, BUDGET_MS: BUDGET_MS, LOGO_URL: LOGO_URL,
    createBag: createBag, liveBags: liveBags, words: words, KINDS: KINDS, t: t,
    createRun: createRun, currentRun: currentRun, cardIn: cardIn, snapshot: snapshot, domCopy: domCopy,
    useCss: useCss, isSlowDevice: isSlowDevice, supportsWebGL: supportsWebGL, prefersReducedMotion: prefersReducedMotion,
    cssVar: cssVar, toRgb: toRgb, mixRgb: mixRgb, readColors: readColors, rankColors: rankColors
  });

  window.HAVOC_SHATTER = Object.freeze({
    version: 1, CSS: CSS_URL, lib: lib, register: register, get: get, list: list, play: play
  });
})();
