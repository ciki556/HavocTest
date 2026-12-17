/* HAVOC forge combo (set tick design 6): the forge strike with a combo per exercise.
   Ported from ecosystem/prototypes/set-tick/designs/6 (index.js, tick.js, rest.js, end.js) as a
   classic script. Needs js/havoc-motion.js (window.HM) and js/motion/forge-combo-kit.js first.
   Styles: css/havoc-forge-combo.css. If this file or the kit does not load, nothing registers and
   js/workout.js plays the old 'set-tick' instead.

   HM.play('forge-combo', target, opts), opts.phase:
     'tick' (default)  target: the ticked .wo-set (already .is-done). The check is struck white-hot
                       with sparks, the combo (x1, x2, x3 ... the ticked sets of that exercise's card)
                       is stamped beside it and flies into the heated meter on the card; the last set
                       of the exercise adds FULL COMBO, a ring of sparks and a heat sweep. ~600 ms.
                       opts.seed: a number, for the sparks.
     'rest-start'      target: the rest bar (.wo-bar.is-rest) or #woBar. The bar lands as a hot ingot.
                       opts { total, left, hold }: seconds; hold = seconds before the countdown starts
                       (the ingot stays fully hot until then, then cools with the clock).
     'rest-tick'       the same target and opts, every 250 ms; opts.jump: the numbers jumped
                       (the hold ended, the app came back): re-sync.
     'rest-end'        target: the NEW bar. opts.reason: 'done' (white-hot flash, sparks, LIFT),
                       'skip' (a quiet fade), 'restart' or 'cancel' (clean up, no moment).
     'meter'           target: a .wo-sets or an element holding cards: draws the still meter on any
                       card that has ticked sets and none yet (after a card is drawn again).
     'destroy'         everything goes.
   Motion off or reduced motion (HM.enabled() false): no movement; the meter is drawn at once and
   the rest's heat and ring step once a second. Nothing here takes taps. */
(function () {
  'use strict';

  var HM = window.HM;
  var K = window.HavocForgeKit;
  if (!HM || !K) { if (window.console) console.warn('[forge-combo] havoc-motion.js and forge-combo-kit.js must load first'); return; }
  if (HM.get('forge-combo')) return;

  var NAME = 'forge-combo';
  var L = K.lib;
  var B = K.bags;
  var C = K.combo;
  var S = K.sparks;
  var CSS_EASE = L.CSS_EASE;

  /* ================= the tick ================= */
  var TICK_MS = 600;
  var HIT_MS = 80;
  var OVER_Z = 58;          // over the rest veil (55), under the rest bar (60)
  var EASE_IN = 'cubic-bezier(.55, 0, 1, .45)';
  var KNOCK = [
    { transform: 'none', easing: EASE_IN },
    { transform: 'translateY(2px)', offset: 0.3, easing: CSS_EASE.expo },
    { transform: 'none' }
  ];
  var KNOCK_MS = 260;
  var STAMP_X = -48;        // the number sits left of the check, so the check stays seen
  var STAMP_Y = -4;
  var STAMP_FONT = { 1: 30, 2: 36, 3: 42, 4: 46 };   // px, as in havoc-forge-combo.css
  var LABEL_FONT = 20;
  var LABEL_NUM_HALF = 11;
  var COOL_MS = 260;
  var TAG_MS = 300;
  var FULL_RING_MS = 70;
  var SWEEP_MS = 460;
  var SWEEP_DELAY_MS = 110;
  var BUZZ = 12;
  var BUZZ_FULL = [14, 40, 22];

  var meter = K.meter.createComboMeter();
  var ARRIVE_MS = K.meter.ARRIVE_MS;
  var running = new WeakMap();   // row -> bag of the tick still playing on it
  var lastHeat = 1;              // the heat of the last tick, for the rest that follows it

  function rectIn(outer, el) {
    var o = outer.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
  }

  function place(el, r) {
    el.style.left = r.x.toFixed(1) + 'px';
    el.style.top = r.y.toFixed(1) + 'px';
    el.style.width = r.w.toFixed(1) + 'px';
    el.style.height = r.h.toFixed(1) + 'px';
  }

  /* the real button: the check drops in and the button is knocked */
  function strikeButton(bag, tick) {
    var icon = tick.querySelector('svg');
    if (icon) {
      bag.anim(icon, [
        { transform: 'scale(1.8)', opacity: 0, easing: EASE_IN },
        { transform: 'scale(.86)', opacity: 1, offset: 0.3, easing: CSS_EASE.spring },
        { transform: 'none', opacity: 1 }
      ], { duration: 280 });
    }
    bag.anim(tick, [
      { transform: 'none', easing: EASE_IN },
      { transform: 'scale(.86)', offset: 0.24, easing: CSS_EASE.springSoft },
      { transform: 'none' }
    ], { duration: 340 });
  }

  /* the white-hot disc with the check stamped in it, and the shock ring(s), over the button */
  function strikeLight(bag, over, tick, r, c) {
    var strike = B.part(bag, over, 'fc-strike');
    place(strike, r);
    var glow = B.part(bag, strike, 'fc-glow');
    var icon = tick.querySelector('svg');
    if (icon) glow.appendChild(icon.cloneNode(true));
    bag.anim(glow, [
      { transform: 'scale(.86)', opacity: 0, offset: 0 },
      { transform: 'scale(.86)', opacity: 1, offset: 0.15, easing: CSS_EASE.springSoft },
      { transform: 'none', opacity: 1, offset: 0.3, easing: 'ease-out' },
      { transform: 'none', opacity: 0 }
    ], { duration: 540 });
    for (var k = 0; k < c.rings; k += 1) {
      var ring = B.part(bag, strike, 'fc-ring');
      bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.95 - k * 0.25 }, { transform: 'scale(' + (1.95 + k * 0.65) + ')', opacity: 0 }],
        { duration: 340 + k * 140, delay: HIT_MS + k * 70, easing: CSS_EASE.expo });
    }
  }

  /* heat runs from the tick along the row: a white layer that goes fast, an amber one that stays */
  function heatRow(bag, over, c) {
    var peak = 0.7 + 0.3 * c.heat;
    function layer(cls, dur) {
      bag.anim(B.part(bag, over, cls), [
        { transform: 'scaleX(.12)', opacity: peak * 0.8 },
        { transform: 'none', opacity: peak, offset: 0.3 },
        { transform: 'none', opacity: 0 }
      ], { duration: dur, delay: HIT_MS, easing: 'ease-out' });
    }
    layer('fc-heat', 520);
    layer('fc-heat is-hot', 300);
    layer('fc-seam', 480);
  }

  /* The combo number, stamped like hot metal. `to`: the meter label from the anchor ({ x, y } px),
     or null. The number is its heat colour; a white-hot copy on top cools off it. */
  function stampNumber(bag, anchor, c, to) {
    var stamp = B.part(bag, anchor, 'fc-stamp is-' + c.size);
    stamp.style.color = C.inkCss(c);
    stamp.style.textShadow = C.glowCss(c);
    stamp.textContent = c.label;
    var hot = B.part(bag, stamp, 'fc-stamp-hot');
    hot.textContent = c.label;
    var tag = c.tag ? B.part(bag, stamp, 'fc-stamp-tag') : null;
    if (tag) tag.textContent = c.tag;
    function at(x, y, s) { return 'translate(-50%, -50%) translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px) scale(' + s + ')'; }
    var end = to || { x: STAMP_X, y: STAMP_Y - 30 };
    var endScale = to ? (LABEL_FONT / STAMP_FONT[c.size]).toFixed(3) : 0.9;
    var hitAt = HIT_MS / ARRIVE_MS;
    bag.anim(stamp, [
      { transform: at(STAMP_X, STAMP_Y, 1.7), opacity: 0, easing: EASE_IN },
      { transform: at(STAMP_X, STAMP_Y, 0.92), opacity: 1, offset: hitAt, easing: CSS_EASE.springSoft },
      { transform: at(STAMP_X, STAMP_Y, 1), opacity: 1, offset: 0.62, easing: 'cubic-bezier(.6, 0, .9, .5)' },
      { transform: at(end.x, end.y, endScale), opacity: 0.25 }
    ], { duration: ARRIVE_MS });
    bag.anim(hot, [{ opacity: 1 }, { opacity: 0 }], { duration: COOL_MS, delay: HIT_MS, easing: 'ease-in', fill: 'backwards' });
    if (tag) bag.anim(tag, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: TAG_MS, delay: HIT_MS - 20 });
  }

  /* a full combo: a band of heat sweeps over the whole card */
  function sweepCard(bag, sets) {
    if (!sets) return;
    var clip = B.part(bag, sets, 'fc-clip');
    var band = B.part(bag, clip, 'fc-sweep');
    bag.anim(band, [
      { transform: 'translateX(-100%) skewX(-12deg)', opacity: 0 },
      { transform: 'translateX(40%) skewX(-12deg)', opacity: 1, offset: 0.3 },
      { transform: 'translateX(240%) skewX(-12deg)', opacity: 0 }
    ], { duration: SWEEP_MS, delay: SWEEP_DELAY_MS, easing: 'cubic-bezier(.3, .1, .3, 1)', fill: 'backwards' });
  }

  /* the point the number flies from: the check's middle, on a layer over the screen */
  function anchorAt(bag, host, centre) {
    var layer = B.part(bag, host, 'fc-layer');
    layer.style.zIndex = String(OVER_Z);
    var anchor = B.part(bag, layer, 'fc-anchor');
    anchor.style.transform = 'translate(' + centre.x.toFixed(1) + 'px, ' + centre.y.toFixed(1) + 'px)';
    return anchor;
  }

  function offsetTo(tick, label) {
    var tr = tick.getBoundingClientRect();
    var l = label.getBoundingClientRect();
    return { x: l.right - LABEL_NUM_HALF - (tr.left + tr.width / 2), y: l.top + l.height / 2 - (tr.top + tr.height / 2) };
  }

  function sparkLooks(c) {
    var slow = L.isSlowDevice();
    var fan = Object.assign({}, S.LOOKS.fan, { count: C.sparkCount(c, slow), speed: [240, 440 + 120 * c.heat], delayMs: HIT_MS, z: OVER_Z + 1 });
    if (!c.full) return [fan];
    var ring = Object.assign({}, S.LOOKS.ring, { count: S.LOOKS.ring.count * (slow ? 0.6 : 0.8), r0: 16, rimX: 1, speed: [260, 440], delayMs: HIT_MS + FULL_RING_MS, z: OVER_Z + 1 });
    return [fan, ring];
  }

  function playTick(row, o) {
    S.refreshRamp();
    var sets = row.closest('.wo-sets');
    var of = sets ? sets.querySelectorAll('.wo-set').length : 1;
    var c = C.comboFor(sets ? sets.querySelectorAll('.wo-set.is-done').length : 1, of);
    lastHeat = c.heat;
    if (!HM.enabled()) { meter.show(sets, c, { animate: false }); return Promise.resolve(); }
    L.haptic(c.full ? BUZZ_FULL.slice() : BUZZ);
    var old = running.get(row);
    if (old) old.release();
    var bag = B.openBag();
    running.set(row, bag);
    bag.add(function () { if (running.get(row) === bag) running.delete(row); });
    var drawn = meter.show(sets, c, { animate: true });     // writes first, then the layout reads
    bag.add(function () { meter.settle(sets, drawn.bag); });
    var tick = row.querySelector('.wo-tick') || row.querySelector('.tick');
    var host = row.closest('.wo') || row.parentElement;
    var over = B.part(bag, host, 'fc-over');
    over.style.zIndex = String(OVER_Z);
    place(over, rectIn(host, row));
    bag.anim(row, KNOCK, { duration: KNOCK_MS });
    bag.anim(over, KNOCK, { duration: KNOCK_MS });
    heatRow(bag, over, c);
    if (tick) {
      var r = rectIn(host, tick);
      var centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      var seed = (Number(o.seed) >>> 0) || ((Date.now() & 0xffff) * 2654435761) >>> 0;
      strikeButton(bag, tick);
      strikeLight(bag, over, tick, rectIn(row, tick), c);
      sparkLooks(c).forEach(function (look, k) { S.playBurst(bag, host, centre, look, seed + k * 7919); });
      stampNumber(bag, anchorAt(bag, host, centre), c, drawn.label ? offsetTo(tick, drawn.label) : null);
    }
    if (c.full) sweepCard(bag, sets);
    return B.after(bag, TICK_MS).then(function () { bag.release(); });
  }

  /* ================= the rest: the ingot cools as the time drains ================= */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var RING_R = 9;
  var RING_C = 2 * Math.PI * RING_R;
  var COOL_HALO = 0.22;
  var BEAT_FROM_S = 3;
  var BEAT_MS = 700;
  var ENTRANCE_MS = 360;
  var FLARE_MS = 900;
  var FLARE_FLOOR = 0.5;
  var SHIMMER_MS = 6400;
  var SHIMMER_PASS = 0.45;

  var rest = null;   // { bag, drain, enter, bar, parts, width, shown, reduced }

  function ringSvg(bag, label) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'fc-clock');
    svg.setAttribute('viewBox', '0 0 22 22');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var circles = ['fc-track', 'fc-sweep-ring'].map(function (cls) {
      var c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('class', cls);
      c.setAttribute('cx', '11');
      c.setAttribute('cy', '11');
      c.setAttribute('r', String(RING_R));
      svg.appendChild(c);
      return c;
    });
    var sweep = circles[1];
    sweep.setAttribute('transform', 'rotate(-90 11 11)');
    sweep.setAttribute('stroke-dasharray', RING_C.toFixed(2));
    sweep.setAttribute('data-ring', '');
    label.insertBefore(svg, label.firstChild);
    bag.node(svg);
    return sweep;
  }

  function buildParts(bag, bar) {
    B.addClass(bag, bar, 'fc-bar');
    var ingot = B.part(bag, bar, 'fc-ingot', bar.firstChild);
    function layer(cls) { return B.part(bag, ingot, cls); }
    var label = bar.querySelector('.rest-label');
    if (label) B.addClass(bag, label, 'fc-label-rest');
    var hot = layer('fc-hot');
    return {
      ingot: ingot,
      hot: hot,
      shimmer: B.part(bag, hot, 'fc-shimmer'),
      rim: layer('fc-rim'),
      cool: layer('fc-cool'),
      beat: layer('fc-beat'),
      flare: layer('fc-flare'),
      halo: B.part(bag, bar, 'fc-halo'),
      haloBeat: B.part(bag, bar, 'fc-halo is-beat'),
      tip: B.part(bag, bar, 'fc-tip'),
      sweep: label ? ringSvg(bag, label) : null
    };
  }

  /* the look for `frac` of the rest left (1 just struck, 0 cold), as plain styles */
  function looksFor(frac, width) {
    return {
      hot: { opacity: frac.toFixed(3) },
      rim: { opacity: (frac * frac).toFixed(3) },
      cool: { opacity: (1 - frac).toFixed(3) },
      halo: { opacity: (COOL_HALO + (1 - COOL_HALO) * frac).toFixed(3) },
      tip: { transform: 'translateX(' + (frac * width).toFixed(1) + 'px)', opacity: frac > 0 ? '1' : '0' },
      sweep: { strokeDashoffset: (RING_C * (1 - frac)).toFixed(2) }
    };
  }

  function paintStatic(parts, frac, width) {
    var look = looksFor(frac, width);
    Object.keys(look).forEach(function (k) { if (parts[k]) Object.assign(parts[k].style, look[k]); });
  }

  /* the numbers a call gives: left never above total, hold in seconds (0 once counting) */
  function numbers(o) {
    var total = Number(o.total) > 0 ? Number(o.total) : 90;
    var left = Number(o.left) >= 0 ? Math.min(Number(o.left), total) : total;
    var hold = Number(o.hold) > 0 ? Number(o.hold) : 0;
    return { total: total, left: left, hold: hold, jump: Boolean(o.jump) };
  }

  /* (re)start the drain from the numbers now: one linear animation per part to the cold look,
     waiting `hold` seconds first (the rest's 0.5 s pause after the tick) */
  function sync(n) {
    if (rest.drain) rest.drain.release();
    rest.drain = B.openBag();
    rest.reduced = !HM.enabled();
    var frac = L.restFraction(n.left, n.total);
    if (rest.reduced) {
      if (rest.enter) rest.enter.release();
      rest.shown = L.wholeSecondsLeft(n.left);
      paintStatic(rest.parts, L.restFraction(rest.shown, n.total), rest.width);
      return;
    }
    paintStatic(rest.parts, frac, rest.width);
    var from = looksFor(frac, rest.width);
    var to = looksFor(0, rest.width);
    var opts = { duration: Math.max(1, n.left * 1000), delay: n.hold * 1000, fill: 'both' };
    Object.keys(from).forEach(function (k) {
      if (rest.parts[k]) rest.drain.anim(rest.parts[k], [from[k], to[k]], opts);
    });
    rest.drain.anim(rest.parts.shimmer, [
      { transform: 'translateX(-100%)', easing: 'ease-in-out' },
      { transform: 'translateX(260%)', offset: SHIMMER_PASS },
      { transform: 'translateX(260%)' }
    ], { duration: SHIMMER_MS, iterations: Infinity, fill: 'none' });
  }

  function entrance(parts, bar, heat) {
    var peak = FLARE_FLOOR + (1 - FLARE_FLOOR) * L.clamp(Number(heat) || 0, 0, 1);
    var bag = B.openBag();
    rest.enter = bag;
    bag.timeout(function () { bag.release(); }, FLARE_MS);
    bag.anim(bar, [{ transform: 'translateY(18px)' }, { transform: 'none' }], { duration: ENTRANCE_MS, easing: CSS_EASE.expo, fill: 'backwards' });
    bag.anim(parts.flare, [{ opacity: peak.toFixed(3) }, { opacity: 0 }], { duration: FLARE_MS, easing: 'ease-out', fill: 'forwards' });
  }

  function build(bar, n, withEntrance, heat) {
    var bag = B.openBag();
    var parts = buildParts(bag, bar);
    rest = { bag: bag, drain: null, enter: null, bar: bar, parts: parts, width: bar.getBoundingClientRect().width, shown: L.wholeSecondsLeft(n.left), reduced: !HM.enabled() };
    sync(n);
    if (withEntrance && !rest.reduced) entrance(parts, bar, heat);
  }

  /* the last seconds: the ingot glows once a second, stronger each time */
  function beat(shown) {
    var k = 1 - ((shown - 1) / BEAT_FROM_S) * 0.6;
    function pulse(peak) { return [{ opacity: 0 }, { opacity: peak.toFixed(3), offset: 0.18 }, { opacity: 0 }]; }
    var opts = { duration: BEAT_MS, easing: 'ease-out' };
    rest.bag.anim(rest.parts.beat, pulse(k), opts);
    rest.bag.anim(rest.parts.haloBeat, pulse(k), opts);
  }

  function stopRest() {
    if (!rest) return;
    if (rest.drain) rest.drain.release();
    if (rest.enter) rest.enter.release();
    rest.bag.release();
    rest = null;
  }

  function startRest(bar, o) {
    stopRest();
    if (!bar) return;
    S.refreshRamp();
    build(bar, numbers(o), true, lastHeat);
  }

  function tickRest(bar, o) {
    if (!rest || !bar) return;
    var n = numbers(o);
    if (rest.bar !== bar || !rest.parts.ingot.isConnected) {     // the bar was drawn again (a stepper)
      stopRest();
      build(bar, n, false, lastHeat);
      return;
    }
    if (n.jump || !HM.enabled() !== rest.reduced) { sync(n); return; }
    var shown = L.wholeSecondsLeft(n.left);
    if (shown === rest.shown) return;
    rest.shown = shown;
    if (rest.reduced) { paintStatic(rest.parts, L.restFraction(shown, n.total), rest.width); return; }
    if (n.hold <= 0 && shown > 0 && shown <= BEAT_FROM_S) beat(shown);
  }

  /* ================= the end of the rest ================= */
  var END_MS = 780;
  var SKIP_MS = 260;
  var SPARK_DELAY_MS = 40;
  var SPARK_Z = 4;
  var END_BUZZ = [60, 50, 140];   // about the app's 200 ms, as a strike and a ring

  function liftWord(bag, bar, at) {
    var word = B.part(bag, bar, 'fc-lift');
    word.textContent = L.t('Lift');
    word.style.left = at.x.toFixed(1) + 'px';
    bag.anim(word, [
      { transform: 'translate(-50%, 10px) scale(1.5)', opacity: 0, easing: 'cubic-bezier(.4, 0, .9, .6)' },
      { transform: 'translate(-50%, 0) scale(.96)', opacity: 1, offset: 0.12, easing: CSS_EASE.spring },
      { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.55, easing: 'ease-in' },
      { transform: 'translate(-50%, -14px) scale(1)', opacity: 0 }
    ], { duration: END_MS - 60, delay: 60 });
  }

  function playDone(bar) {
    S.refreshRamp();
    var bag = B.openBag();
    var tick = bar.querySelector('[data-tick]') || bar.querySelector('.wo-bar-btn');
    var at = tick ? B.centreIn(bar, tick) : { x: bar.clientWidth / 2, y: bar.clientHeight / 2, w: bar.clientWidth };
    B.addClass(bag, bar, 'fc-end');
    var flash = B.part(bag, bar, 'fc-flash');
    flash.style.setProperty('--fx', ((at.x / Math.max(1, at.w)) * 100).toFixed(1) + '%');
    bag.anim(flash, [{ opacity: 1 }, { opacity: 1, offset: 0.16 }, { opacity: 0 }], { duration: 600, easing: 'ease-out' });
    if (tick) {
      B.addClass(bag, tick, 'fc-tick');
      var ring = B.part(bag, tick, 'fc-ring is-wide', tick.firstChild);
      bag.anim(tick, [
        { transform: 'none' },
        { transform: 'scale(.9)', offset: 0.16, easing: CSS_EASE.springSoft },
        { transform: 'none' }
      ], { duration: 420, delay: SPARK_DELAY_MS });
      bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.25, 1.7)', opacity: 0 }], { duration: 420, delay: SPARK_DELAY_MS, easing: CSS_EASE.expo });
    }
    var look = Object.assign({}, S.LOOKS.ring, { count: S.LOOKS.ring.count * (L.isSlowDevice() ? 0.6 : 1), delayMs: SPARK_DELAY_MS, z: SPARK_Z });
    S.playBurst(bag, bar, at, look, Math.round(at.x * 131 + at.y));
    liftWord(bag, bar, at);
    return B.after(bag, END_MS).then(function () { bag.release(); });
  }

  function playSkip(bar) {
    var bag = B.openBag();
    var flash = B.part(bag, bar, 'fc-flash is-soft');
    bag.anim(flash, [{ opacity: 0.55 }, { opacity: 0 }], { duration: SKIP_MS, easing: 'ease-out' });
    return B.after(bag, SKIP_MS).then(function () { bag.release(); });
  }

  function endRest(bar, o) {
    stopRest();
    var reason = o.reason;
    if (reason === 'done') L.haptic(END_BUZZ.slice());
    if (!bar || !HM.enabled()) return Promise.resolve();
    if (reason === 'done') return playDone(bar);
    if (reason === 'skip') return playSkip(bar);
    return Promise.resolve();
  }

  /* ================= the entry ================= */
  function toEl(target) {
    var node = typeof target === 'string' ? document.querySelector(target) : target;
    return node && node.nodeType === 1 ? node : null;
  }

  function restBar(target) {
    var node = toEl(target);
    if (!node) return null;
    if (node.classList.contains('wo-bar')) return node.classList.contains('is-rest') ? node : null;
    return node.querySelector('.wo-bar.is-rest');
  }

  function anyBar(target) {
    var node = toEl(target);
    if (!node) return null;
    return node.classList.contains('wo-bar') ? node : node.querySelector('.wo-bar');
  }

  function ensureMeters(target) {
    var node = toEl(target);
    if (!node) return;
    var list = node.classList.contains('wo-sets') ? [node] : Array.prototype.slice.call(node.querySelectorAll('.wo-sets'));
    list.forEach(function (sets) { meter.ensure(sets); });
  }

  function destroy() {
    stopRest();
    B.releaseAll();
    meter.destroy();
    lastHeat = 1;
  }

  function play(target, opts) {
    var o = opts || {};
    var phase = o.phase || 'tick';
    if (phase === 'tick') {
      var row = toEl(target);
      if (!row) { if (window.console) console.warn('[HM] forge-combo: no set row'); return Promise.resolve(); }
      return playTick(row, o);
    }
    if (phase === 'rest-start') { startRest(restBar(target), o); return Promise.resolve(); }
    if (phase === 'rest-tick') { tickRest(restBar(target), o); return Promise.resolve(); }
    if (phase === 'rest-end') return endRest(anyBar(target), o);
    if (phase === 'meter') { ensureMeters(target); return Promise.resolve(); }
    if (phase === 'destroy') { destroy(); return Promise.resolve(); }
    return Promise.resolve();
  }

  HM.register(NAME, { play: play });
})();
