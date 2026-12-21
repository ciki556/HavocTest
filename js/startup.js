/* HAVOC startup animation (ported from zz-havoc/concept-11/startup/startup.js): window.HavocStartup
   Loaded blocking in <head>, right after js/gate.js. It plays once per launch of the app
   (sessionStorage "brotein_startup_played"), on the page the launch lands on:
     the first launch ever : the long reveal, about 3.4 s (localStorage "brotein_startup_seen")
     every later launch    : a short flash, about 0.8 s
     reduced motion        : a short fade of the logo, 0.3 s (no movement)
   It never plays on a page gate.js is sending somewhere else (BroteinAccess.leaving): the next
   page plays it. So a locked app plays it on the code screen, then shows the code screen.
   Tap anywhere (or Esc, Enter, Space) skips. Nothing on the page waits for it.
   For tests only: ?startup=off (nothing), ?startup=first | short (that mode, nothing stored).
   HavocStartup.play({ mode, onDone, root, behind, logoSrc }) -> Promise (see below).
   The logo is never redrawn or recoloured: only its box moves; every light is around it. */
(function () {
  'use strict';

  if (window.HavocStartup) return;

  var SEEN_KEY = 'brotein_startup_seen';
  var PLAYED_KEY = 'brotein_startup_played';
  var BOOT_SAFETY_MS = 4000;
  var PARAM = 'startup';
  var MODES = { first: true, short: true, off: true, fade: true };
  var MOTE_COUNT = 22;
  var MOTE_SEED = 11;
  var ASSET_WAIT_MS = 600;
  var SKIP_MS = 260;

  /* Every timing in one place, in ms from the start of the timeline. */
  var TIMINGS = {
    first: {
      total: 3400,
      motesIn: [420, 1300],     /* after the lamp: drift up the beam towards the tile */
      motesCollapse: [1300, 1720],
      beamSweep: [420, 1700],   /* the floodlight swings onto the tile */
      lamp: [420, 1100],
      tile: [1240, 1960],       /* the tile resolves out of the light */
      halo: [1240, 2200],
      streak: [1300, 2050],
      word: [1780, 2520],       /* HAVOC tracks in */
      skipHint: [900, 1300],
      push: [2760, 3400],       /* push through into Home */
      reveal: [2960, 3400]      /* the black lifts once the mark is gone, Home lights up */
    },
    short: {
      total: 820,
      tile: [0, 300],
      halo: [40, 560],
      streak: [70, 520],
      beam: [0, 600],
      push: [420, 800],
      reveal: [540, 820]        /* after the mark is gone (.3 of the push) */
    },
    fade: { total: 300, reveal: [0, 300] }
  };

  var EASE = {
    out: 'cubic-bezier(.16, 1, .3, 1)',
    inOut: 'cubic-bezier(.65, 0, .35, 1)',
    pushIn: 'cubic-bezier(.4, 0, .7, .5)',
    pop: 'cubic-bezier(.34, 1.4, .64, 1)',
    soft: 'cubic-bezier(.4, 0, .2, 1)',
    fadeOut: 'cubic-bezier(.4, 0, 1, 1)'
  };

  var DEFAULT_LOGO = '/photos/havoc-logo.png?v=1';

  var current = null; /* the run in progress: { overlay, anims, ... } */

  /* ---------- small helpers ---------- */

  function warn(msg, err) {
    if (window.console && console.warn) console.warn('[HavocStartup] ' + msg, err || '');
  }
  function readStore(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeStore(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) { /* private mode: the animation still plays */ }
  }
  function param() {
    try { return (new URLSearchParams(location.search).get(PARAM) || '').toLowerCase(); } catch (e) { return ''; }
  }
  function motionOn() {
    if (window.HM && typeof window.HM.enabled === 'function') return window.HM.enabled();
    var off = document.documentElement.getAttribute('data-motion') === 'off';
    try { off = off || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }
    return !off;
  }
  function inFrame() {
    try { return window.self !== window.top; } catch (e) { return true; }
  }

  /** Which mode plays: ?startup= wins, then the asked mode, then first/short by the seen flag.
      Inside an iframe (the gallery) 'auto' plays nothing unless ?startup= says so. */
  function resolveMode(asked) {
    var forced = param();
    var mode = MODES[forced] ? forced : (asked || 'auto');
    if (mode === 'auto') {
      if (inFrame()) return 'off';
      mode = readStore(SEEN_KEY) ? 'short' : 'first';
    }
    /* reduced motion: a short fade of the logo instead of any movement */
    if (mode !== 'off' && mode !== 'fade' && !motionOn()) return 'fade';
    return MODES[mode] ? mode : 'short';
  }

  /* Seeded random numbers, so every run (and every screenshot) is the same. */
  function prng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function el(tag, cls, parent) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (parent) parent.appendChild(node);
    return node;
  }

  /* ---------- building the overlay ---------- */

  function build(root, logoSrc, mode) {
    var overlay = el('div', 'hs-overlay');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.setAttribute('data-mode', mode);
    if (root !== document.body) overlay.classList.add('hs-in-frame');
    var parts = { overlay: overlay };
    parts.backdrop = el('div', 'hs-backdrop', overlay);
    parts.beam = el('div', 'hs-beam', overlay);
    parts.lamp = el('div', 'hs-lamp', overlay);
    var stage = el('div', 'hs-stage', overlay);
    parts.mark = el('div', 'hs-mark', stage);
    parts.halo = el('div', 'hs-halo', parts.mark);
    parts.streak = el('div', 'hs-streak', parts.mark);
    parts.tile = el('div', 'hs-tile', parts.mark);
    parts.img = el('img', '', parts.tile);
    parts.img.alt = '';
    parts.img.decoding = 'async';
    parts.img.src = logoSrc;
    parts.word = el('div', 'hs-word', parts.mark);
    parts.word.textContent = 'HAVOC';
    parts.motes = el('div', 'hs-motes', overlay);
    if (mode === 'first') {
      parts.skip = el('p', 'hs-skip', overlay);
      parts.skip.textContent = 'Tap to skip';
    }
    root.appendChild(overlay);
    return parts;
  }

  function waitForAssets(parts) {
    var waits = [];
    if (parts.img.decode) waits.push(parts.img.decode().catch(function () { /* shown as it comes */ }));
    if (document.fonts && document.fonts.load) {
      waits.push(document.fonts.load('700 40px "General Sans"').catch(function () { /* fallback font */ }));
    }
    var cap = new Promise(function (done) { setTimeout(done, ASSET_WAIT_MS); });
    return Promise.race([Promise.all(waits), cap]);
  }

  /* ---------- animation helpers ---------- */

  /* fill 'both' for a part's first animation; 'forwards' for one that follows another on the
     same part, so it does not hold its first frame over the earlier one. */
  function anim(run, node, frames, span, easing, fill) {
    if (!node || !node.animate) return null;
    var a = node.animate(frames, {
      delay: span[0],
      duration: Math.max(1, span[1] - span[0]),
      easing: easing || 'linear',
      fill: fill || 'both'
    });
    run.anims.push(a);
    return a;
  }

  /* Never above scale(1): a bigger layer would widen the page and make the phone zoom out. */
  function behindFrames() {
    return [
      { transform: 'scale(.97)', filter: 'brightness(.25)' },
      { transform: 'scale(1)', filter: 'brightness(1)' }
    ];
  }

  /* Particles live in the light: .hs-motes has the beam's box and cone (startup.css) and turns
     with it, so every point starts, drifts and ends inside the cone. They wake after the lamp,
     drift slowly up the beam towards the tile, then fall into it. */
  var BEAM_CLIP = [0.475, 0.525, 0.72, 0.28]; /* top left, top right, bottom right, bottom left (x) */

  function halfWidthAt(f, w) {
    var top = (BEAM_CLIP[1] - BEAM_CLIP[0]) / 2;
    var bottom = (BEAM_CLIP[2] - BEAM_CLIP[3]) / 2;
    return (top + (bottom - top) * f) * w;
  }

  function beamFrames(withOpacity) {
    var frames = [
      { transform: 'rotate(-34deg)', opacity: 0 },
      { transform: 'rotate(-14deg)', opacity: 0.85, offset: 0.45 },
      { transform: 'rotate(0deg)', opacity: 0.7 }
    ];
    return withOpacity ? frames : frames.map(function (f) {
      var copy = { transform: f.transform };
      if (f.offset !== undefined) copy.offset = f.offset;
      return copy;
    });
  }

  function buildMotes(run, parts, t) {
    var box = parts.motes.getBoundingClientRect();
    var tileBox = parts.tile.getBoundingClientRect();
    var w = box.width;
    var h = box.height;
    if (!w || !h) return;
    var cx = tileBox.left - box.left + tileBox.width / 2;
    var cy = tileBox.top - box.top + tileBox.height / 2;
    var rand = prng(MOTE_SEED);
    anim(run, parts.motes, beamFrames(false), t.beamSweep, EASE.inOut);
    for (var i = 0; i < MOTE_COUNT; i += 1) {
      var mote = el('span', 'hs-mote', parts.motes);
      /* start low in the cone, drift up a little and in towards its middle */
      var f0 = 0.56 + rand() * 0.36;
      var f1 = f0 - (0.06 + rand() * 0.08);
      var side = rand() * 2 - 1;
      var x0 = w / 2 + side * halfWidthAt(f0, w) * 0.78;
      var x1 = w / 2 + side * halfWidthAt(f1, w) * 0.6;
      var size = 0.5 + rand() * 0.9;
      var start = 'translate(' + x0 + 'px,' + (f0 * h) + 'px) scale(' + size + ')';
      var mid = 'translate(' + x1 + 'px,' + (f1 * h) + 'px) scale(' + size + ')';
      var end = 'translate(' + cx + 'px,' + cy + 'px) scale(0.2)';
      var lag = Math.round(rand() * 260);
      var peak = 0.45 + rand() * 0.5;
      anim(run, mote, [
        { transform: start, opacity: 0 },
        { transform: mid, opacity: peak }
      ], [t.motesIn[0] + lag, t.motesIn[1]], EASE.soft);
      run.anims.push(mote.animate([
        { transform: mid, opacity: peak },
        { transform: end, opacity: 0 }
      ], {
        delay: t.motesCollapse[0] + Math.round(rand() * 120),
        duration: t.motesCollapse[1] - t.motesCollapse[0],
        easing: EASE.inOut,
        fill: 'forwards'
      }));
    }
  }

  function timelineFirst(run, parts) {
    var t = TIMINGS.first;
    buildMotes(run, parts, t);
    anim(run, parts.lamp, [{ opacity: 0 }, { opacity: 0.9 }], t.lamp, EASE.soft);
    anim(run, parts.beam, beamFrames(true), t.beamSweep, EASE.inOut);
    anim(run, parts.tile, [
      { opacity: 0, transform: 'scale(.9)', clipPath: 'circle(0% at 50% 50%)' },
      { opacity: 1, transform: 'scale(1)', clipPath: 'circle(150% at 50% 50%)' }
    ], t.tile, EASE.out);
    anim(run, parts.halo, [
      { opacity: 0, transform: 'scale(.6)' },
      { opacity: 1, transform: 'scale(1)', offset: 0.4 },
      { opacity: 0.55, transform: 'scale(1)' }
    ], t.halo, EASE.out);
    anim(run, parts.streak, [
      { opacity: 0, transform: 'scaleX(0)' },
      { opacity: 1, transform: 'scaleX(.8)', offset: 0.35 },
      { opacity: 0, transform: 'scaleX(1)' }
    ], t.streak, EASE.out);
    anim(run, parts.word, [
      { opacity: 0, letterSpacing: '.9em', textIndent: '.9em' },
      { opacity: 1, letterSpacing: '.3em', textIndent: '.3em' }
    ], t.word, EASE.out);
    anim(run, parts.skip, [{ opacity: 0 }, { opacity: 0.7 }], t.skipHint, EASE.soft);
    pushOut(run, parts, t, { scale: 1.7, beam: 0.7, lamp: 0.9 });
  }

  function timelineShort(run, parts) {
    var t = TIMINGS.short;
    parts.word.hidden = true;
    anim(run, parts.tile, [
      { opacity: 0, transform: 'scale(.84)' },
      { opacity: 1, transform: 'scale(1)' }
    ], t.tile, EASE.pop);
    anim(run, parts.halo, [
      { opacity: 0, transform: 'scale(.5)' },
      { opacity: 1, transform: 'scale(1)', offset: 0.35 },
      { opacity: 0.4, transform: 'scale(1.1)' }
    ], t.halo, EASE.out);
    anim(run, parts.streak, [
      { opacity: 0, transform: 'scaleX(0)' },
      { opacity: 1, transform: 'scaleX(.75)', offset: 0.3 },
      { opacity: 0, transform: 'scaleX(1)' }
    ], t.streak, EASE.out);
    anim(run, parts.beam, [
      { opacity: 0 }, { opacity: 0.5, offset: 0.4 }, { opacity: 0.35 }
    ], t.beam, EASE.soft);
    pushOut(run, parts, t, { scale: 1.35, beam: 0.35, lamp: 0 });
  }

  /* The hand-off: the mark pushes towards you, the black lifts, Home lights up behind. */
  function pushOut(run, parts, t, from) {
    /* The mark is gone by .3 of the push (in time, so the easing sits on each step, not on the
       whole run), before the black lifts off Home. */
    anim(run, parts.mark, [
      { transform: 'scale(1)', opacity: 1, easing: EASE.fadeOut },
      { transform: 'scale(' + (1 + (from.scale - 1) * 0.3) + ')', opacity: 0, offset: 0.3, easing: EASE.pushIn },
      { transform: 'scale(' + from.scale + ')', opacity: 0 }
    ], t.push, 'linear');
    if (from.lamp) anim(run, parts.lamp, [{ opacity: from.lamp }, { opacity: 0 }], t.push, EASE.soft, 'forwards');
    anim(run, parts.beam, [{ opacity: from.beam }, { opacity: 0 }], t.push, EASE.soft, 'forwards');
    if (parts.skip) anim(run, parts.skip, [{ opacity: 0.7 }, { opacity: 0 }], [t.push[0], t.push[0] + 200], EASE.soft, 'forwards');
    anim(run, parts.backdrop, [{ opacity: 1 }, { opacity: 0 }], t.reveal, EASE.inOut);
    anim(run, run.behind, behindFrames(), t.reveal, EASE.out);
    run.leaveAt = t.push[0];
  }

  function timelineFade(run, parts) {
    var t = TIMINGS.fade;
    parts.word.hidden = true;
    parts.tile.style.opacity = '1';
    anim(run, parts.overlay, [{ opacity: 1 }, { opacity: 0 }], t.reveal, 'ease-out');
    run.leaveAt = 0;
  }

  /* ---------- running ---------- */

  function finish(run) {
    if (run.done) return;
    run.done = true;
    clearTimeout(run.timer);
    detachSkip(run);
    run.anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* already gone */ } });
    if (run.parts && run.parts.overlay.parentNode) run.parts.overlay.parentNode.removeChild(run.parts.overlay);
    if (current === run) current = null;
    if (typeof run.onDone === 'function') {
      try { run.onDone(run.mode); } catch (e) { warn('onDone failed', e); }
    }
    run.resolve(run.mode);
  }

  function markLeaving(run) {
    if (run.parts) run.parts.overlay.classList.add('is-leaving');
  }

  function skip() {
    var run = current;
    if (!run || run.done || run.skipping || !run.parts) return;
    run.skipping = true;
    clearTimeout(run.timer);
    clearTimeout(run.leaveTimer);
    markLeaving(run);
    run.anims.forEach(function (a) { try { a.pause(); } catch (e) { /* ignore */ } });
    var out = run.parts.overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SKIP_MS, easing: EASE.soft, fill: 'forwards' });
    run.anims.push(out);
    if (run.behind && run.behind.animate) {
      var now = getComputedStyle(run.behind);
      run.anims.push(run.behind.animate([
        { transform: now.transform, filter: now.filter },
        { transform: 'scale(1)', filter: 'brightness(1)' }
      ], { duration: SKIP_MS, easing: EASE.out, fill: 'forwards' }));
    }
    run.timer = setTimeout(function () { finish(run); }, SKIP_MS + 20);
  }

  function onKey(e) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      skip();
    }
  }

  function attachSkip(run) {
    run.onPointer = function (e) { e.preventDefault(); skip(); };
    run.parts.overlay.addEventListener('pointerdown', run.onPointer);
    document.addEventListener('keydown', onKey, true);
  }
  function detachSkip(run) {
    if (run.parts && run.onPointer) run.parts.overlay.removeEventListener('pointerdown', run.onPointer);
    document.removeEventListener('keydown', onKey, true);
  }

  function defaultBehind() {
    return document.querySelector('main');
  }

  function start(run) {
    if (run.done) return;
    if (run.mode === 'first') timelineFirst(run, run.parts);
    else if (run.mode === 'short') timelineShort(run, run.parts);
    else timelineFade(run, run.parts);
    var total = TIMINGS[run.mode].total;
    run.state = 'playing';
    run.leaveTimer = setTimeout(function () { markLeaving(run); run.state = 'leaving'; }, run.leaveAt || 0);
    if (!run.hold) run.timer = setTimeout(function () { finish(run); }, total + 30);
  }

  /**
   * Plays the startup animation. Returns a promise of the mode that played.
   * A second call while one is playing returns the first call's promise.
   */
  function play(opts) {
    var o = opts || {};
    if (current && !current.done) return current.promise;
    document.documentElement.classList.remove('hs-booting');
    var mode = resolveMode(o.mode);
    var run = { mode: mode, onDone: o.onDone, anims: [], done: false, state: 'waiting', hold: !!o.hold };
    run.promise = new Promise(function (resolve) { run.resolve = resolve; });
    /* Only a real first launch uses up the long reveal: a forced mode (gallery, demo buttons),
       a frame or a demo root leaves the flag alone. */
    var pickedByAuto = !MODES[param()] && (o.mode || 'auto') === 'auto';
    var onRealPage = !inFrame() && (!o.root || o.root === document.body);
    if ((mode === 'first' || mode === 'short') && pickedByAuto && onRealPage) writeStore(SEEN_KEY, '1');
    if (mode === 'off') {
      run.state = 'done';
      finish(run);
      return run.promise;
    }
    var root = o.root || document.body;
    run.behind = o.behind === undefined ? defaultBehind() : o.behind;
    run.parts = build(root, o.logoSrc || DEFAULT_LOGO, mode);
    current = run;
    attachSkip(run);
    waitForAssets(run.parts).then(function () { start(run); }, function (e) { warn('assets', e); start(run); });
    return run.promise;
  }

  /** For screenshots: freezes the timeline at ms (from its start). Needs play({ hold: true }). */
  function seek(ms) {
    if (!current) return false;
    current.anims.forEach(function (a) {
      try { a.pause(); a.currentTime = ms; } catch (e) { /* ignore */ }
    });
    return true;
  }

  function state() { return current ? current.state : 'idle'; }
  function forget() { writeStore(SEEN_KEY, null); }
  function stop() { if (current) finish(current); }

  window.HavocStartup = {
    play: play,
    skip: skip,
    stop: stop,
    seek: seek,
    state: state,
    forget: forget,
    resolveMode: resolveMode,
    TIMINGS: TIMINGS,
    SEEN_KEY: SEEN_KEY
  };

  /* ---------- once per launch, from <head> ---------- */
  function readSession(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function markPlayed() {
    try { sessionStorage.setItem(PLAYED_KEY, '1'); } catch (e) { /* no storage: it may play again */ }
  }
  function autoplay() {
    if (param() === 'off') return;                                     /* tests */
    if (window.BroteinAccess && window.BroteinAccess.leaving) return;  /* the next page plays it */
    if (inFrame()) return;
    var forced = MODES[param()] ? param() : '';
    if (!forced && readSession(PLAYED_KEY)) return;
    markPlayed();
    if (resolveMode('auto') === 'off') return;
    var root = document.documentElement;
    root.classList.add('hs-booting');
    /* Never leave the page hidden, whatever happens to the overlay. */
    setTimeout(function () { root.classList.remove('hs-booting'); }, BOOT_SAFETY_MS);
    var go = function () {
      play({ mode: 'auto' }).then(null, function (e) { warn('play', e); root.classList.remove('hs-booting'); });
    };
    if (document.body && document.readyState !== 'loading') go();
    else document.addEventListener('DOMContentLoaded', go, { once: true });
  }
  try { autoplay(); } catch (e) { warn('autoplay', e); document.documentElement.classList.remove('hs-booting'); }
})();
