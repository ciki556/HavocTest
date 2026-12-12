/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/rp-countup.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* rp-countup (Floodlight II): after a workout the RP number counts up (1,240 -> 1,248),
   the rank bar fills to the new value and the tick marks light as the bar passes them.

   HM.play('rp-countup', scope, opts)
     scope  the Ranked layer, the Home top bar, the rank pill itself, or null (= document).
     opts   { from, to, gain, floor, ceil, step, ms, delay, num, bar, label }
            from   start RP (default: the number already shown)
            to     end RP (default: from + gain; gain defaults to 0)
            floor / ceil  the RP at the ends of the bar (default: the rank around `to` in
                   the page's floor and ceil, else 900 and 1800: Gold to Platinum)
            step   RP between tick marks (default 100); 0 = no ticks
            ms     count and fill time (default 900), delay before it starts (default 150)
            num / bar / label  element or selector, when the defaults below do not fit
   Finds by default: the number  .title-card .rp, .rank-pill .num, [data-rp-num]
                     the bar     .rank-progress .bar   (optional: the pill has none)
                     the label   .rank-progress .labels .t-label  ("560 RP to Platinum")
   Motion off or reduced motion: the end state at once. Returns a promise (never rejects). */
(function () {
  'use strict';
  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[rp-countup] motion-core.js must load first'); return; }

  var NAME = 'rp-countup';
  var DEFAULT_MS = 900;
  var DEFAULT_DELAY = 150;
  var DEFAULT_STEP = 100;
  var FALLBACK_FLOOR = 900;
  var FALLBACK_CEIL = 1800;
  var TICK_FLARE_MS = 320;
  var NUM_POP_MS = 280;
  var NUM_SEL = '.title-card .rp, .rank-pill .num, [data-rp-num]';
  var BAR_SEL = '.rank-progress .bar';
  var LABEL_SEL = '.rank-progress .labels .t-label';
  var TO_NEXT = /^([\d,.]+)([\s ]RP to .+)$/;
  var runs = typeof WeakMap === 'function' ? new WeakMap() : null;

  function warn(msg) { if (window.console) console.warn('[rp-countup] ' + msg); }

  function pick(scope, given, sel) {
    if (given && given.nodeType === 1) return given;
    if (typeof given === 'string') return document.querySelector(given);
    if (scope.matches && scope.matches(sel)) return scope;
    return scope.querySelector(sel);
  }

  function parseRp(text) {
    var n = parseInt(String(text || '').replace(/[^\d-]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  /* "1,240 RP" keeps whatever comes after the number (" RP", " RP" or nothing). */
  function formatter(el) {
    var m = /^[\d,.\s]*\d(.*)$/.exec((el && el.textContent) || '');
    var suffix = m ? m[1] : '';
    return function (n) { return Math.round(n).toLocaleString('en-GB') + suffix; };
  }

  function tierAround(rp) {
    var ladder = window.BroteinRanks && Array.isArray(window.BroteinRanks.ladder) ? window.BroteinRanks.ladder : null;
    if (!ladder) return { floor: FALLBACK_FLOOR, ceil: FALLBACK_CEIL };
    var lines = ladder.map(function (r) { return r.line; }).filter(function (l) { return typeof l === 'number'; });
    var below = lines.filter(function (l) { return l <= rp; });
    var above = lines.filter(function (l) { return l > rp; });
    if (!below.length || !above.length) return { floor: FALLBACK_FLOOR, ceil: FALLBACK_CEIL };
    return { floor: Math.max.apply(null, below), ceil: Math.min.apply(null, above) };
  }

  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }

  /* The bar gets a wrapper (for the ticks, which stand taller than the 6px bar) and a glint
     at the fill's end. Safe to run again: it reuses what is already there. */
  function prepareBar(bar, floor, ceil, step) {
    var fill = bar.querySelector('i');
    if (!fill) return null;
    var track = bar.parentNode && bar.parentNode.classList.contains('m-rp-countup-track') ? bar.parentNode : null;
    if (!track) {
      track = document.createElement('div');
      track.className = 'm-rp-countup-track';
      bar.parentNode.insertBefore(track, bar);
      track.appendChild(bar);
    }
    var head = fill.querySelector('.m-rp-countup-head');
    if (!head) {
      head = document.createElement('span');
      head.className = 'm-rp-countup-head';
      head.setAttribute('aria-hidden', 'true');
      fill.appendChild(head);
    }
    var old = track.querySelector('.m-rp-countup-ticks');
    if (old) track.removeChild(old);
    var ticksBox = document.createElement('span');
    ticksBox.className = 'm-rp-countup-ticks';
    ticksBox.setAttribute('aria-hidden', 'true');
    var ticks = [];
    if (step > 0) {
      for (var v = Math.ceil((floor + 1) / step) * step; v < ceil; v += step) {
        var t = document.createElement('span');
        t.className = 'm-rp-countup-tick';
        t.style.left = ((v - floor) / (ceil - floor) * 100) + '%';
        ticksBox.appendChild(t);
        ticks.push({ el: t, value: v, lit: false });
      }
    }
    track.appendChild(ticksBox);
    fill.classList.add('m-rp-countup-fill');
    return { bar: bar, fill: fill, head: head, ticks: ticks };
  }

  function paintBar(parts, progress) {
    parts.fill.style.transform = 'translate3d(' + ((progress - 1) * 100) + '%, 0, 0)';
  }

  function lightTicks(parts, value, animate) {
    parts.ticks.forEach(function (t) {
      if (t.lit || t.value > value) return;
      t.lit = true;
      t.el.classList.add('is-lit');
      if (animate) {
        HM.spring(t.el, [
          { transform: 'scaleY(1)' }, { transform: 'scaleY(1.9)', offset: .35 }, { transform: 'scaleY(1)' }
        ], { duration: TICK_FLARE_MS, easing: 'cubic-bezier(.25, 1, .5, 1)', fill: 'none' });
      }
    });
  }

  function writeState(s, value) {
    s.num.textContent = s.fmt(value);
    if (s.label) s.label.textContent = Math.max(0, s.ceil - Math.round(value)).toLocaleString('en-GB') + s.labelSuffix;
    if (s.parts) paintBar(s.parts, clamp01((value - s.floor) / (s.ceil - s.floor)));
  }

  function finish(s) {
    writeState(s, s.to);
    if (s.parts) {
      lightTicks(s.parts, s.to, false);
      s.parts.head.style.opacity = '0';
      s.parts.fill.style.willChange = '';
      s.parts.bar.setAttribute('aria-valuenow', String(Math.round(clamp01((s.to - s.floor) / (s.ceil - s.floor)) * 100)));
    }
    s.num.removeAttribute('aria-busy');
  }

  function play(scope, opts) {
    var o = opts || {};
    var root = scope && scope.nodeType === 1 ? scope : document;
    var num = pick(root, o.num, NUM_SEL);
    if (!num) { warn('no RP number found'); return Promise.resolve(null); }
    var bar = root === num ? null : pick(root, o.bar, BAR_SEL);
    var label = bar ? pick(root, o.label, LABEL_SEL) : null;
    var labelMatch = label ? TO_NEXT.exec(label.textContent) : null;

    var from = typeof o.from === 'number' ? o.from : parseRp(num.textContent);
    var to = typeof o.to === 'number' ? o.to : from + (Number(o.gain) || 0);
    var tier = tierAround(to);
    var floor = typeof o.floor === 'number' ? o.floor : tier.floor;
    var ceil = typeof o.ceil === 'number' && o.ceil > floor ? o.ceil : Math.max(tier.ceil, floor + 1);
    var step = typeof o.step === 'number' ? o.step : DEFAULT_STEP;
    var ms = Number(o.ms) > 0 ? Number(o.ms) : DEFAULT_MS;
    var delay = Number(o.delay) >= 0 ? Number(o.delay) : DEFAULT_DELAY;

    if (getComputedStyle(num).display === 'inline') num.classList.add('m-rp-countup-inline');
    var s = {
      num: num, fmt: formatter(num), from: from, to: to, floor: floor, ceil: ceil,
      label: labelMatch ? label : null, labelSuffix: labelMatch ? labelMatch[2] : '',
      parts: bar ? prepareBar(bar, floor, ceil, step) : null
    };

    var token = {};
    if (runs) runs.set(num, token);
    var current = function () { return !runs || runs.get(num) === token; };

    if (!HM.enabled()) { finish(s); return Promise.resolve(num); }

    num.setAttribute('aria-busy', 'true');
    writeState(s, from);
    if (s.parts) {
      s.parts.fill.style.willChange = 'transform';
      lightTicks(s.parts, from, false);
    }

    return new Promise(function (resolve) {
      var t0 = null;
      function frame(now) {
        if (!current()) { resolve(null); return; }
        if (t0 === null) t0 = now + delay;
        var t = clamp01((now - t0) / ms);
        var value = from + (to - from) * easeOutQuart(t);
        writeState(s, value);
        if (s.parts) {
          s.parts.head.style.opacity = String(t > 0 && t < 1 ? Math.sin(Math.PI * Math.min(1, t * 1.4)) : 0);
          lightTicks(s.parts, value, true);
        }
        if (t < 1) { requestAnimationFrame(frame); return; }
        finish(s);
        if (to !== from) {
          HM.spring(num, [
            { transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: .4 }, { transform: 'scale(1)' }
          ], { duration: NUM_POP_MS, easing: 'cubic-bezier(.25, 1, .5, 1)', fill: 'none' });
        }
        resolve(num);
      }
      requestAnimationFrame(frame);
    });
  }

  HM.register(NAME, {
    play: function (el, opts) {
      try { return play(el, opts); }
      catch (e) { warn('play failed: ' + (e && e.message)); return Promise.resolve(null); }
    },
    demo: function (root) {
      var doc = root || document;
      HM.play(NAME, doc.querySelector('#rpc-ranked'), { from: 1240, to: 1248 });
      HM.play(NAME, doc.querySelector('#rpc-pill'), { from: 1240, to: 1248 });
      HM.play(NAME, doc.querySelector('#rpc-big'), { from: 1240, to: 1420, ms: 1300, delay: 300 });
    }
  });
})();
