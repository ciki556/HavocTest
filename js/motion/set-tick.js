/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/set-tick.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* set-tick (Floodlight II): logging a set.

   HM.play('set-tick', row, { bar: barHost, left: 90, total: 90 })
     row:   the ticked .set-row (already re-rendered as .is-done). Its .tick button is found inside.
     bar:   optional. The rest bar (.wo-bar.is-rest) or the element holding it (workout.js els.bar).
            Leave it out for the last set (no rest follows).
     left:  seconds of rest left (default total). total: the full rest (default 90).
     hold:  optional ms from the tap before the rest counts down (workout.js: the tick + 500 ms);
            the ring stays full until then, so it ends with the clock.
   Render the END state first (row .is-done, rest bar painted), then call play.
   What runs (about 600ms; the timer ring then drains for the rest):
     0ms     the check pops and fills from the middle; a ring ripples out from it (two rings)
     0ms     the row lifts 3px and settles, with a short amber wash
     120ms   the rest bar rises 28px into place
     160ms   the ring before "Rest" draws in, then drains with the clock
   Motion off or reduced motion: no pop, ripple, settle or rise; the ring is drawn at once and
   steps down once a second, like the drain bar. Never blocks a tap. Returns a promise (~600ms). */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[set-tick] motion-core.js must load first'); return; }

  var NAME = 'set-tick';
  var P = 'm-set-tick-';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var EXPO = 'cubic-bezier(.16, 1, .3, 1)';
  var SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
  var SPRING_SOFT = 'cubic-bezier(.22, 1.25, .36, 1)';
  var DEFAULT_REST_S = 90;
  var RUN_MS = 600;          // longest UI piece: the second ripple (140 + 460)
  var RING_R = 9;
  var RING_C = 2 * Math.PI * RING_R;
  var RING_DRAW_MS = 360;
  var RING_DELAY_MS = 160;
  var BAR_DELAY_MS = 120;
  var STEP_MS = 1000;

  var live = typeof WeakMap === 'function' ? new WeakMap() : null;

  function span(cls) {
    var node = document.createElement('span');
    node.className = cls;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function anim(node, frames, opts) {
    if (!node || typeof node.animate !== 'function') return null;
    try { return node.animate(frames, opts); } catch (e) { return null; }
  }

  function done(a) {
    return a ? a.finished.then(function () {}, function () {}) : Promise.resolve();
  }

  /* Cancel what a previous run left on this node (Replay, or two quick ticks). */
  function track(node, list) {
    if (!live || !node) return;
    (live.get(node) || []).forEach(function (a) { if (a) a.cancel(); });
    live.set(node, list);
  }

  function removeAll(root, sel) {
    Array.prototype.forEach.call(root.querySelectorAll(sel), function (n) { n.remove(); });
  }

  /* ---------- the check: fill + ring ripple ---------- */
  function playCheck(tick) {
    removeAll(tick, '.' + P + 'fill, .' + P + 'ring');
    tick.classList.add(P + 'host', P + 'run');
    var fill = span(P + 'fill');
    var ring1 = span(P + 'ring');
    var ring2 = span(P + 'ring');
    tick.insertBefore(ring2, tick.firstChild);
    tick.insertBefore(ring1, tick.firstChild);
    tick.insertBefore(fill, tick.firstChild);
    var icon = tick.querySelector('svg');
    var list = [
      anim(tick, [{ transform: 'scale(.88)' }, { transform: 'scale(1.06)', offset: .45 }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }),
      anim(fill, [{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: EXPO, fill: 'forwards' }),
      anim(icon, [{ transform: 'scale(.4) rotate(-20deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: 60, easing: SPRING, fill: 'backwards' }),
      anim(ring1, [{ transform: 'scale(1)', opacity: .9 }, { transform: 'scale(1.75)', opacity: 0 }], { duration: 520, delay: 40, easing: EXPO, fill: 'both' }),
      anim(ring2, [{ transform: 'scale(1)', opacity: .5 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 460, delay: 140, easing: EXPO, fill: 'both' })
    ];
    track(tick, list);
    /* The real .is-done amber takes over under the full disc, then the parts go. */
    done(list[1]).then(function () { tick.classList.remove(P + 'run'); });
    return Promise.all(list.map(done)).then(function () {
      fill.remove(); ring1.remove(); ring2.remove();
    });
  }

  /* ---------- the row settles ---------- */
  function playRow(row) {
    removeAll(row, '.' + P + 'wash');
    row.classList.add(P + 'row');
    var wash = span(P + 'wash');
    row.insertBefore(wash, row.firstChild);
    var list = [
      anim(row, [{ transform: 'translateY(-3px) scale(1.012)' }, { transform: 'none' }], { duration: 420, easing: SPRING_SOFT }),
      anim(wash, [{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: 'ease-out', fill: 'both' })
    ];
    track(row, list);
    return Promise.all(list.map(done)).then(function () { wash.remove(); row.classList.remove(P + 'row'); });
  }

  /* ---------- the rest bar and its timer ring ---------- */
  function findBar(host) {
    var node = typeof host === 'string' ? document.querySelector(host) : host;
    if (!node || node.nodeType !== 1) return null;
    if (node.classList.contains('wo-bar')) return node.classList.contains('is-rest') ? node : null;
    return node.querySelector('.wo-bar.is-rest');
  }

  function ringSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', P + 'clock');
    svg.setAttribute('viewBox', '0 0 22 22');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    ['track', 'sweep'].forEach(function (part) {
      var c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('class', P + part);
      c.setAttribute('cx', '11');
      c.setAttribute('cy', '11');
      c.setAttribute('r', String(RING_R));
      if (part === 'sweep') {
        c.setAttribute('transform', 'rotate(-90 11 11)');
        c.setAttribute('stroke-dasharray', RING_C.toFixed(2));
      }
      svg.appendChild(c);
    });
    return svg;
  }

  function offsetFor(leftS, totalS) {
    var frac = Math.max(0, Math.min(1, leftS / totalS));
    return (RING_C * (1 - frac)).toFixed(2);
  }

  /* Motion off: the ring steps once a second and stops when the bar is repainted. */
  function stepRing(sweep, leftS, totalS, holdMs) {
    var left = leftS;
    sweep.style.strokeDashoffset = offsetFor(left, totalS);
    if (holdMs > 0) { setTimeout(function () { if (sweep.isConnected) stepRing(sweep, leftS, totalS, 0); }, holdMs); return; }
    var id = setInterval(function () {
      left -= 1;
      if (!sweep.isConnected || left <= 0) { clearInterval(id); if (sweep.isConnected) sweep.style.strokeDashoffset = RING_C.toFixed(2); return; }
      sweep.style.strokeDashoffset = offsetFor(left, totalS);
    }, STEP_MS);
  }

  function playBar(bar, leftS, totalS, motion, holdMs) {
    var label = bar.querySelector('.rest-label');
    if (!label) return Promise.resolve();
    var old = label.querySelector('.' + P + 'clock');
    if (old) old.remove();
    label.classList.add(P + 'label');
    var svg = ringSvg();
    label.insertBefore(svg, label.firstChild);
    var sweep = svg.querySelector('.' + P + 'sweep');
    if (!motion) { stepRing(sweep, leftS, totalS, holdMs); return Promise.resolve(); }
    sweep.style.strokeDashoffset = RING_C.toFixed(2);
    var drainMs = Math.max(0, leftS * 1000);
    var extra = Math.max(0, holdMs - RING_DELAY_MS - RING_DRAW_MS);   // the ring waits full for the clock
    var total = RING_DRAW_MS + extra + drainMs;
    var list = [
      anim(bar, [{ transform: 'translateY(28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, delay: BAR_DELAY_MS, easing: EXPO, fill: 'backwards' }),
      anim(sweep, [
        { strokeDashoffset: RING_C.toFixed(2), easing: EXPO },
        { strokeDashoffset: offsetFor(leftS, totalS), offset: total ? RING_DRAW_MS / total : 1, easing: 'linear' },
        { strokeDashoffset: offsetFor(leftS, totalS), offset: total ? (RING_DRAW_MS + extra) / total : 1, easing: 'linear' },
        { strokeDashoffset: RING_C.toFixed(2) }
      ], { duration: total || 1, delay: RING_DELAY_MS, fill: 'forwards' })
    ];
    track(bar, list);
    return done(list[0]);
  }

  function play(target, opts) {
    var o = opts || {};
    var row = typeof target === 'string' ? document.querySelector(target) : target;
    if (!row || row.nodeType !== 1) { console.warn('[HM] set-tick: no set row'); return Promise.resolve(); }
    var totalS = o.total > 0 ? o.total : DEFAULT_REST_S;
    var leftS = o.left >= 0 ? Math.min(o.left, totalS) : totalS;
    var motion = HM.enabled();
    var tick = row.classList.contains('tick') ? row : row.querySelector('.tick');
    var bar = o.bar ? findBar(o.bar) : null;
    var runs = [];
    if (motion && tick) runs.push(playCheck(tick));
    if (motion && row !== tick) runs.push(playRow(row));
    if (bar) runs.push(playBar(bar, leftS, totalS, motion, o.hold > 0 ? Number(o.hold) : 0));
    var wait = motion ? new Promise(function (r) { setTimeout(r, RUN_MS); }) : Promise.resolve();
    return Promise.all(runs.concat([wait])).then(function () {});
  }

  /* ---------- demo: set-tick.html paints the real parts in [data-set-tick-demo] and plays ---------- */
  function demo(root) {
    var stage = (root || document).querySelector('[data-set-tick-demo]');
    if (!stage || typeof window.SetTickDemo !== 'function') return Promise.resolve();
    return window.SetTickDemo(stage);
  }

  HM.register(NAME, { play: play, demo: demo });
})();
