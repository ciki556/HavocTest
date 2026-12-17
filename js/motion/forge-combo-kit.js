/* HAVOC forge combo, the kit: the helpers, the combo numbers, the sparks and the combo meter.
   Ported from ecosystem/prototypes/set-tick/designs/6 (bags.js, combo.js, sparks.js, meter.js)
   and the stage's lib.js as one classic script. js/motion/forge-combo.js uses it (load this first).

   window.HavocForgeKit (frozen):
     lib      clamp, lerp, rng, range, CSS_EASE, haptic, isSlowDevice, capDpr, wholeSecondsLeft,
              restFraction, createBag, t (i18n)
     bags     openBag, releaseAll, openCount, part, addClass, centreIn, after
     combo    comboFor(done, of), sparkCount(c, slow), inkCss(c), glowCss(c)
     sparks   LOOKS, heatColor(h), playBurst(bag, host, at, look, seed)
     meter    createComboMeter(), ARRIVE_MS
   Colours come from the CSS variables in css/havoc-forge-combo.css (--fc-*), read at run time,
   so a colorway can change them. Nothing here touches the DOM when the file loads. */
(function () {
  'use strict';

  if (window.HavocForgeKit) return;

  /* ---------- lib ---------- */
  var MAX_DPR = 2;
  var CSS_EASE = Object.freeze({
    expo: 'cubic-bezier(.16, 1, .3, 1)',
    spring: 'cubic-bezier(.34, 1.56, .64, 1)',
    springSoft: 'cubic-bezier(.22, 1.25, .36, 1)',
    kit: 'cubic-bezier(.2, .8, .2, 1)'
  });

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function range(rnd, min, max) { return min + (max - min) * rnd(); }

  function capDpr() { return Math.min(MAX_DPR, Math.max(1, Number(window.devicePixelRatio) || 1)); }

  /* mulberry32: the same seed always draws the same numbers, each in [0, 1) */
  function rng(seed) {
    var a = Number(seed) >>> 0;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function wholeSecondsLeft(leftS) {
    var n = Number(leftS);
    return isFinite(n) && n > 0 ? Math.ceil(n - 1e-9) : 0;
  }

  function restFraction(leftS, totalS) {
    var total = Number(totalS);
    if (!(total > 0)) return 0;
    return clamp((Number(leftS) || 0) / total, 0, 1);
  }

  /* navigator.vibrate where it exists (never on iOS Safari), never an error */
  function haptic(pattern) {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    try { return Boolean(navigator.vibrate(pattern)); } catch (e) { return false; }
  }

  function isSlowDevice() {
    var cores = navigator.hardwareConcurrency || 8;
    var memory = navigator.deviceMemory || 8;
    return cores <= 4 || memory <= 3;
  }

  /* the page's words in the page's language (js/i18n.js), English when it is not there */
  function t(text) {
    try { return window.BroteinI18n && window.BroteinI18n.t ? window.BroteinI18n.t(text) : text; } catch (e) { return text; }
  }

  /* A bag keeps everything a moment makes; release() undoes all of it, newest first. */
  function createBag() {
    var undo = [];
    var released = false;
    function keep(fn) { if (released) fn(); else undo.push(fn); }
    return {
      get released() { return released; },
      add: function (fn) { keep(fn); return fn; },
      timeout: function (fn, ms) {
        var id = setTimeout(fn, ms);
        keep(function () { clearTimeout(id); });
        return id;
      },
      /* a frame loop: fn(t) with t in ms from its first frame; return false to stop */
      loop: function (fn) {
        var raf = 0; var t0 = null; var stopped = false;
        function stop() { stopped = true; cancelAnimationFrame(raf); }
        function frame(now) {
          if (stopped) return;
          if (t0 === null) t0 = now;
          if (fn(now - t0) === false) { stopped = true; return; }
          raf = requestAnimationFrame(frame);
        }
        raf = requestAnimationFrame(frame);
        keep(stop);
        return stop;
      },
      /* Web Animations (transform and opacity only for DOM); fill both by default */
      anim: function (el, frames, opts) {
        if (!el || typeof el.animate !== 'function') return null;
        var a;
        try { a = el.animate(frames, Object.assign({ fill: 'both', easing: 'linear' }, opts)); } catch (e) { return null; }
        keep(function () { try { a.cancel(); } catch (e) { /* already gone */ } });
        return a;
      },
      node: function (n) { keep(function () { if (n && n.parentNode) n.parentNode.removeChild(n); }); return n; },
      /* a canvas sized for the dpr (capped at 2); released by setting it to 0 x 0 (frees the memory on iOS) */
      canvas: function (width, height) {
        var dpr = capDpr();
        var c = document.createElement('canvas');
        c.setAttribute('aria-hidden', 'true');
        c.width = Math.max(1, Math.round(width * dpr));
        c.height = Math.max(1, Math.round(height * dpr));
        c.style.width = width + 'px';
        c.style.height = height + 'px';
        keep(function () { c.width = 0; c.height = 0; if (c.parentNode) c.parentNode.removeChild(c); });
        return c;
      },
      release: function () {
        if (released) return;
        released = true;
        while (undo.length) {
          var fn = undo.pop();
          try { fn(); } catch (e) { if (window.console) console.warn('[forge-combo] a cleanup step failed', e); }
        }
      }
    };
  }

  /* ---------- bags: every bag the moment opens, so destroy() can release them all ---------- */
  var live = [];

  function openBag() {
    var bag = createBag();
    live = live.concat([bag]);
    bag.add(function () { live = live.filter(function (b) { return b !== bag; }); });
    return bag;
  }
  function releaseAll() { live.slice().forEach(function (bag) { bag.release(); }); }
  function openCount() { return live.length; }

  /* a span the bag removes again */
  function part(bag, parent, cls, before) {
    var n = document.createElement('span');
    n.className = cls;
    n.setAttribute('aria-hidden', 'true');
    n.setAttribute('data-no-translate', '');
    if (before) parent.insertBefore(n, before); else parent.appendChild(n);
    return bag.node(n);
  }

  /* a class the bag takes off again */
  function addClass(bag, el, cls) {
    el.classList.add(cls);
    bag.add(function () { el.classList.remove(cls); });
  }

  /* the centre of `el` in the pixels of `host` (host must be positioned) */
  function centreIn(host, el) {
    var h = host.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    return { x: r.left - h.left + r.width / 2, y: r.top - h.top + r.height / 2, w: h.width };
  }

  /* resolves after ms; a release before then resolves too */
  function after(bag, ms) {
    return new Promise(function (resolve) { bag.add(resolve); bag.timeout(resolve, ms); });
  }

  /* ---------- colours from the CSS variables ---------- */
  /* fallbacks only when a variable is missing (the values in css/havoc-forge-combo.css) */
  var RAMP_FALLBACK = [[255, 248, 232], [255, 218, 155], [255, 181, 71], [255, 116, 30], [150, 44, 8]];
  var RAMP_VARS = ['--fc-ramp-0', '--fc-ramp-1', '--fc-ramp-2', '--fc-ramp-3', '--fc-ramp-4'];
  var ramp = null;

  function readRgb(style, name, fallback) {
    var raw = String(style.getPropertyValue(name) || '').trim();
    var parts = raw.split(',').map(function (v) { return Number(v); });
    if (parts.length !== 3 || parts.some(function (v) { return !isFinite(v); })) return fallback.slice();
    return parts.map(function (v) { return Math.round(clamp(v, 0, 255)); });
  }

  /* read once per moment (a colorway may change between them) */
  function refreshRamp() {
    var style = getComputedStyle(document.documentElement);
    ramp = RAMP_VARS.map(function (name, i) { return readRgb(style, name, RAMP_FALLBACK[i]); });
    return ramp;
  }

  /* [r, g, b] on the heat ramp: 1 white-hot, 0 dull red */
  function heatColor(h) {
    var stops = ramp || refreshRamp();
    var x = (1 - clamp(Number(h) || 0, 0, 1)) * (stops.length - 1);
    var i = Math.min(stops.length - 2, Math.floor(x));
    var f = x - i;
    var a = stops[i];
    var b = stops[i + 1];
    return [0, 1, 2].map(function (k) { return Math.round(lerp(a[k], b[k], f)); });
  }

  /* ---------- combo: the numbers for x1, x2, x3 ... (no DOM) ---------- */
  var HEAT_FLOOR = 0.3;      // x1 on a card of several sets: warm, not yet white
  var HEAT_TOP = 0.7;        // the set before the last: gold, so only the full combo is white
  var SPARKS_BASE = 8;
  var SPARKS_PER_HEAT = 10;
  var SPARKS_FULL = 22;
  var SLOW_SHARE = 0.6;
  var MAX_POP_SIZE = 4;
  var INK_FROM = 0.1;
  var GLOW_FROM = 0.35;

  function whole(v, min) { return Math.max(min, Math.floor(Number(v) || 0)); }

  function heatOf(combo, of, full) {
    if (combo <= 0) return 0;
    if (full) return 1;
    return HEAT_FLOOR + (HEAT_TOP - HEAT_FLOOR) * ((combo - 1) / Math.max(1, of - 2));
  }

  function comboFor(done, of) {
    var sets = whole(of, 1);
    var combo = clamp(whole(done, 0), 0, sets);
    var full = combo > 0 && combo >= sets;
    var heat = heatOf(combo, sets, full);
    return Object.freeze({
      combo: combo,
      of: sets,
      full: full,
      heat: heat,
      size: clamp(combo, 1, MAX_POP_SIZE),
      sparks: full ? SPARKS_FULL : Math.round(SPARKS_BASE + heat * SPARKS_PER_HEAT),
      rings: full ? 2 : 1,
      label: 'x' + combo,
      tag: full ? t('Full combo') : '',
      ink: Object.freeze(heatColor(INK_FROM + (1 - INK_FROM) * heat)),
      glow: GLOW_FROM + (1 - GLOW_FROM) * heat
    });
  }

  function sparkCount(c, slow) { return Math.max(0, Math.round(c.sparks * (slow ? SLOW_SHARE : 1))); }
  function inkCss(c) { return 'rgb(' + c.ink.join(', ') + ')'; }

  /* a white core, an orange glow that grows with the heat, and a hard black drop so it reads on any row */
  function glowCss(c) {
    var g = c.glow.toFixed(2);
    var spread = Math.round(10 + 18 * c.heat);
    return '0 0 2px rgba(var(--fc-white-rgb), ' + g + '), 0 0 ' + spread + 'px rgba(var(--fc-ember-rgb), ' + g + '), 0 2px 0 rgba(var(--fc-black-rgb), .9)';
  }

  /* ---------- sparks: one small Canvas 2D burst, drawn with additive light ---------- */
  var TRAIL_S = 0.024;
  var FULL_TURN = Math.PI * 2;
  var UP = -Math.PI / 2;
  var LOOKS = Object.freeze({
    fan: Object.freeze({ mode: 'fan', count: 12, spread: 1.35, speed: [240, 500], life: [0.26, 0.48], size: [1.4, 2.6], gravity: 1500, drag: 3.2, r0: 13, box: 300 }),
    ring: Object.freeze({ mode: 'ring', count: 26, spread: 0, speed: [300, 520], life: [0.32, 0.56], size: [1.2, 2.3], gravity: 380, drag: 4.2, r0: 20, rimX: 2.2, box: 320 })
  });

  function angleFor(look, rnd, i, count) {
    if (look.mode === 'ring') return (i / count) * FULL_TURN + range(rnd, -0.12, 0.12);
    return UP + range(rnd, -look.spread, look.spread);
  }

  function makeSparks(seed, look) {
    var rnd = rng(seed);
    var count = Math.max(0, Math.round(look.count));
    var out = [];
    for (var i = 0; i < count; i += 1) {
      var a = angleFor(look, rnd, i, count);
      var v = range(rnd, look.speed[0], look.speed[1]);
      var r0 = look.r0 || 0;
      out.push(Object.freeze({
        ox: Math.cos(a) * r0 * (look.rimX || 1),
        oy: Math.sin(a) * r0,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: range(rnd, look.life[0], look.life[1]),
        size: range(rnd, look.size[0], look.size[1]),
        heat: range(rnd, 0.82, 1)
      }));
    }
    return Object.freeze(out);
  }

  /* linear drag k, gravity g pulling down (+y), closed form */
  function sparkAt(s, tS, look) {
    var tt = Math.max(0, tS);
    var k = look.drag;
    var g = look.gravity;
    var e = 1 - Math.exp(-k * tt);
    return { x: (s.vx * e) / k, y: (g * tt) / k + ((s.vy - g / k) * e) / k };
  }

  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }

  function drawSpark(g, s, tS, look) {
    var u = tS / s.life;
    if (u <= 0 || u >= 1) return;
    var head = sparkAt(s, tS, look);
    var tail = sparkAt(s, Math.max(0, tS - TRAIL_S), look);
    var alpha = 1 - u * u;
    g.beginPath();
    g.moveTo(s.ox + tail.x, s.oy + tail.y);
    g.lineTo(s.ox + head.x, s.oy + head.y);
    g.strokeStyle = rgba(heatColor(s.heat * (1 - u * 0.85)), alpha * 0.32);
    g.lineWidth = s.size * 3.2;
    g.stroke();
    g.strokeStyle = rgba(heatColor(Math.min(1, s.heat * (1.15 - u))), alpha);
    g.lineWidth = s.size;
    g.stroke();
  }

  /* One burst centred on `at` ({ x, y } in host pixels) on a canvas the bag owns. look.delayMs waits
     before the first spark; look.z: the canvas z-index. Resolves when the last spark is out. */
  function playBurst(bag, host, at, look, seed) {
    var sparks = makeSparks(seed, look);
    if (!sparks.length || !host) return Promise.resolve();
    var box = look.box;
    var canvas = bag.canvas(box, box);
    var dpr = canvas.width / box;
    canvas.className = 'fc-sparks';
    canvas.style.left = (at.x - box / 2).toFixed(1) + 'px';
    canvas.style.top = (at.y - box / 2).toFixed(1) + 'px';
    if (look.z !== undefined) canvas.style.zIndex = String(look.z);
    host.appendChild(canvas);
    var g = canvas.getContext('2d');
    if (!g) return Promise.resolve();
    var delayS = (look.delayMs || 0) / 1000;
    var endS = delayS + Math.max.apply(null, sparks.map(function (s) { return s.life; }));
    return new Promise(function (resolve) {
      bag.add(resolve);
      bag.loop(function (tMs) {
        var tS = tMs / 1000;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, box, box);
        if (tS >= endS) { resolve(); return false; }
        g.translate(box / 2, box / 2);
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        sparks.forEach(function (s) { drawSpark(g, s, tS - delayS, look); });
        g.globalCompositeOperation = 'source-over';
        return true;
      });
    });
  }

  /* ---------- the combo meter: a heated bar on the set header line ----------
     const meter = createComboMeter()
       meter.show(sets, combo, { animate })   draw it for a comboFor() result
       meter.ensure(sets)                     draw it still if the card has ticked sets and no meter
       meter.settle(sets, bag)                the moment that drew with `bag` is over
       meter.destroy()                        every meter goes, nothing left
     A meter keeps itself in step with its card: an untick shrinks it at once, a card drawn again
     (the rows replaced) or 0 sets done removes it. */
  var ARRIVE_MS = 370;        // the meter takes the combo when the flying number arrives
  var FILL_MS = 210;
  var LABEL_MS = 210;
  var FLEX_MS = 220;

  function doneCount(sets) { return sets.querySelectorAll('.wo-set.is-done').length; }
  function rowCount(sets) { return sets.querySelectorAll('.wo-set').length; }

  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    n.className = cls;
    n.setAttribute('aria-hidden', 'true');
    n.setAttribute('data-no-translate', '');
    parent.appendChild(n);
    return n;
  }

  function createComboMeter() {
    var meters = new Map();          // .wo-sets element -> meter

    function build(sets) {
      var bag = createBag();
      if (!sets.classList.contains('fc-sets')) {
        sets.classList.add('fc-sets');
        bag.add(function () { sets.classList.remove('fc-sets'); });
      }
      var root = bag.node(el('span', 'fc-meter', sets));
      var track = el('span', 'fc-track', root);
      var fill = el('i', 'fc-fill', track);
      var glow = el('i', 'fc-fill-glow', fill);
      var head = el('i', 'fc-head', track);
      var label = el('b', 'fc-label', root);
      var m = { sets: sets, bag: bag, root: root, track: track, fill: fill, glow: glow, head: head, label: label, notches: 0, shown: 0, of: 0, moving: null };
      var watch = new MutationObserver(function () { follow(m); });
      watch.observe(sets, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      bag.add(function () { watch.disconnect(); });
      bag.add(function () { if (m.moving) m.moving.release(); });
      meters.set(sets, m);
      bag.add(function () { meters.delete(sets); });
      return m;
    }

    function setNotches(m, of) {
      if (m.notches === of) return;
      Array.prototype.forEach.call(m.track.querySelectorAll('.fc-notch'), function (n) { n.remove(); });
      for (var k = 1; k < of; k += 1) {
        var n = el('i', 'fc-notch', m.track);
        n.style.left = ((k / of) * 100).toFixed(3) + '%';
      }
      m.notches = of;
    }

    /* the resting look for a combo (no movement) */
    function paint(m, c) {
      setNotches(m, c.of);
      m.fill.style.transform = 'scaleX(' + (c.combo / c.of).toFixed(4) + ')';
      m.glow.style.opacity = c.heat.toFixed(3);
      m.label.textContent = '';
      if (c.full) m.label.appendChild(document.createElement('small')).textContent = t('Full');
      m.label.appendChild(document.createTextNode(c.label));
      m.label.style.color = inkCss(c);
      m.label.style.textShadow = glowCss(c);
      m.shown = c.combo;
      m.of = c.of;
    }

    /* the card changed under the meter: an untick, or the rows were drawn again */
    function follow(m) {
      var c = comboFor(doneCount(m.sets), rowCount(m.sets));
      if (c.combo === 0 || !m.sets.isConnected) { m.bag.release(); return; }
      if (c.combo === m.shown && c.of === m.of) return;
      /* a set ticked on this card: the tick's moment raises the meter (its fill grows then);
         the app marks the row done while it saves, before the moment plays */
      if (c.combo > m.shown && c.of === m.of) return;
      if (m.moving) { m.moving.release(); m.moving = null; }
      paint(m, c);
    }

    function animate(m, from, c) {
      if (m.moving) m.moving.release();
      var bag = createBag();
      m.moving = bag;
      var to = (c.combo / c.of).toFixed(4);
      function opts(ms) { return { duration: ms, delay: ARRIVE_MS, easing: CSS_EASE.expo, fill: 'backwards' }; }
      bag.anim(m.fill, [{ transform: 'scaleX(' + from + ')' }, { transform: 'scaleX(' + to + ')' }], opts(FILL_MS));
      bag.anim(m.head, [
        { transform: 'translateX(' + ((from - 1) * 100) + '%)', opacity: 1 },
        { transform: 'translateX(' + ((to - 1) * 100) + '%)', opacity: 1, offset: 0.7 },
        { transform: 'translateX(' + ((to - 1) * 100) + '%)', opacity: 0 }
      ], { duration: FILL_MS, delay: ARRIVE_MS, easing: CSS_EASE.expo });
      bag.anim(m.label, [
        { transform: 'scale(1.35)', opacity: 0 },
        { transform: 'scale(.94)', opacity: 1, offset: 0.3 },
        { transform: 'scale(1)', opacity: 1 }
      ], { duration: LABEL_MS, delay: ARRIVE_MS, easing: 'ease-out', fill: 'backwards' });
      if (c.full) {
        bag.anim(m.track, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(2.2)', offset: 0.25 }, { transform: 'scaleY(1)' }],
          { duration: FLEX_MS, delay: ARRIVE_MS, easing: 'ease-out' });
      }
      return { bag: bag, label: m.label };
    }

    /* meters whose card is gone (a card drawn again) */
    function prune() {
      Array.from(meters.values()).forEach(function (m) { if (!m.sets.isConnected) m.bag.release(); });
    }

    return Object.freeze({
      /* Returns { bag, label }: the bag holding the moving parts (null when nothing moves) and the
         label the flying number lands in. */
      show: function (sets, c, o) {
        var moving = !o || o.animate !== false;
        prune();
        if (!sets) return { bag: null, label: null };
        if (c.combo <= 0) { var old = meters.get(sets); if (old) old.bag.release(); return { bag: null, label: null }; }
        var m = meters.get(sets) || build(sets);
        var from = m.of === c.of ? m.shown / c.of : 0;
        paint(m, c);
        if (!moving) { if (m.moving) { m.moving.release(); m.moving = null; } return { bag: null, label: m.label }; }
        return animate(m, from.toFixed(4), c);
      },
      ensure: function (sets) {
        prune();
        if (!sets || meters.has(sets)) return;
        var c = comboFor(doneCount(sets), rowCount(sets));
        if (c.combo > 0) paint(build(sets), c);
      },
      settle: function (sets, bag) {
        var m = meters.get(sets);
        if (m && bag && m.moving === bag) m.moving = null;
        if (bag) bag.release();
      },
      destroy: function () {
        Array.from(meters.values()).forEach(function (m) { m.bag.release(); });
      }
    });
  }

  window.HavocForgeKit = Object.freeze({
    lib: Object.freeze({
      clamp: clamp, lerp: lerp, rng: rng, range: range, CSS_EASE: CSS_EASE, haptic: haptic,
      isSlowDevice: isSlowDevice, capDpr: capDpr, wholeSecondsLeft: wholeSecondsLeft,
      restFraction: restFraction, createBag: createBag, t: t
    }),
    bags: Object.freeze({ openBag: openBag, releaseAll: releaseAll, openCount: openCount, part: part, addClass: addClass, centreIn: centreIn, after: after }),
    combo: Object.freeze({ comboFor: comboFor, sparkCount: sparkCount, inkCss: inkCss, glowCss: glowCss }),
    sparks: Object.freeze({ LOOKS: LOOKS, heatColor: heatColor, refreshRamp: refreshRamp, playBurst: playBurst }),
    meter: Object.freeze({ createComboMeter: createComboMeter, ARRIVE_MS: ARRIVE_MS })
  });
})();
