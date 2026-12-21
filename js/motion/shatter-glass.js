/* HAVOC shatter, the personal-best chooser: registers HAVOC_SHATTER 'glass' ({ play, budget 2500 }).
   It plays one of the two personal-best looks a run and loads only that look's files:
     'obsidian'    Obsidian punch    shatter-obsidian-scene.js + shatter-obsidian.js       (Canvas 2D)
     'floodlight'  Floodlight glass  shatter-floodlight-gl.js (only with WebGL) + shatter-floodlight.js
   Which one: opts.variant when given ('obsidian' | 'floodlight', or the prototype's 1 | 4); otherwise
   the one NOT shown last time (localStorage brotein_shatter_pb_look), so it is never the same twice
   in a row; with nothing stored, the seed picks (seed & 1). The key is written when the look
   starts, and put back if it failed before anything was on screen (the caller then falls back).
   Reduced motion (opts.reduced, or !HM.enabled()): no look is loaded, the card fades in.
   Classic script: needs js/motion/shatter-core.js (window.HAVOC_SHATTER) first.
     HAVOC_SHATTER.play('glass', document.body, { kind: 'pb', kicker, title, value, line, impact, ... }) */
(function () {
  'use strict';

  var S = window.HAVOC_SHATTER;
  if (!S) { if (window.console) console.warn('[shatter glass] shatter-core.js must load first'); return; }
  if (S.get('glass')) return;
  var lib = S.lib;

  var BUDGET_MS = 2500;
  var STORE_KEY = 'brotein_shatter_pb_look';
  var VARIANTS = Object.freeze(['obsidian', 'floodlight']);
  var ALIASES = Object.freeze({ obsidian: 'obsidian', floodlight: 'floodlight', 1: 'obsidian', 4: 'floodlight' });
  var FILES = Object.freeze({
    obsidian: Object.freeze(['/js/motion/shatter-obsidian-scene.js?v=2', '/js/motion/shatter-obsidian.js?v=2']),
    floodlight: Object.freeze(['/js/motion/shatter-floodlight.js?v=2'])
  });
  var GL_FILE = '/js/motion/shatter-floodlight-gl.js?v=2';
  var META = Object.freeze({ name: 'glass', budget: BUDGET_MS, centered: false });

  function warn(msg, err) { if (window.console && console.warn) console.warn('[shatter glass] ' + msg, err || ''); }

  /* ---------- loading (one promise a file; a failure clears it so a later play can retry) ---------- */
  var loads = {};
  function loadOne(src) {
    if (!loads[src]) {
      loads[src] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src;
        s.async = false;
        s.onload = function () { resolve(); };
        s.onerror = function () { delete loads[src]; s.remove(); reject(new Error('could not load ' + src)); };
        document.head.appendChild(s);
      });
    }
    return loads[src];
  }
  function loadInOrder(list) {
    return list.reduce(function (chain, src) { return chain.then(function () { return loadOne(src); }); }, Promise.resolve());
  }
  /* the floodlight's WebGL part is optional: if it does not load, the look draws in 2D */
  function loadVariant(variant, o) {
    if (variant !== 'floodlight' || o.gl === false || !lib.supportsWebGL()) return loadInOrder(FILES[variant]);
    var gl = window.HAVOC_FLOODLIGHT_GL ? Promise.resolve() : loadOne(GL_FILE).catch(function (e) { warn('WebGL part not loaded; drawing in 2D', e); });
    return gl.then(function () { return loadInOrder(FILES[variant]); });
  }

  /* ---------- which look ---------- */
  function readLast() {
    try { return window.localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function remember(variant) {
    try {
      if (variant) window.localStorage.setItem(STORE_KEY, variant);
      else window.localStorage.removeItem(STORE_KEY);
    } catch (e) { /* private mode: it simply alternates by seed */ }
  }
  function asked(v) { return v == null ? null : (ALIASES[String(v).toLowerCase()] || null); }
  function seedOf(o) {
    return typeof o.seed === 'number' && isFinite(o.seed) ? o.seed >>> 0 : lib.hashSeed('pb:' + Date.now());
  }
  /* opts.variant, else the other one than last time, else by seed */
  function choose(o) {
    var forced = asked(o.variant);
    if (o.variant != null && !forced) warn('unknown variant ' + o.variant + '; choosing one');
    if (forced) return forced;
    var last = readLast();
    if (VARIANTS.indexOf(last) >= 0) return VARIANTS[1 - VARIANTS.indexOf(last)];
    return VARIANTS[seedOf(o) & 1];
  }

  function reducedOf(o) {
    if (o.reduced != null) return Boolean(o.reduced);
    var HM = window.HM;
    return HM && typeof HM.enabled === 'function' ? !HM.enabled() : lib.prefersReducedMotion();
  }

  function play(target, opts) {
    var o = opts || {};
    var css = lib.useCss(S.CSS);
    if (reducedOf(o)) return css.then(function () { return lib.createRun(target, o, META).still(); });
    var variant = choose(o);
    return Promise.all([css, loadVariant(variant, o)]).then(function () {
      var design = S.get(variant);
      if (!design) throw new Error(variant + ' did not register');
      var before = readLast();
      remember(variant);
      var run;
      try { run = Promise.resolve(design.play(target, Object.assign({}, o, { variant: variant }))); } catch (e) { run = Promise.reject(e); }
      return run.catch(function (e) {
        var now = lib.currentRun();
        if (!(now && now.begun && now.name === variant)) remember(before);   // nothing showed: it does not count
        throw e;
      });
    });
  }

  S.register('glass', { play: play, budget: BUDGET_MS, centered: false });
})();
