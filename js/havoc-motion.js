/* HAVOC motion: the core (window.HM) and the modules every page plays.
   Ported from the Floodlight II mockup (zz-havoc/concept-11/motion): motion-core, micro,
   dock-fan, pull-refresh and the in-page part of screen-transitions, in one file.
   Page-only modules (crack, rank-up, streak-ignite ...) are in js/motion/ and loaded by the
   pages that play them. Loaded blocking in <head>: nothing here touches document.body at load.
   Styles: css/havoc-motion.css. */
/* Havoc motion core (Floodlight II): window.HM
   Every helper is safe with a missing element: it does nothing and never throws.
   Motion is off when the system asks for reduced motion, or html[data-motion="off"]
   (kept only so a test can force it). There is no motion switch in Settings. */
(function () {
  'use strict';

  var DEFAULT_STAGGER_MS = 40;
  var DEFAULT_COUNT_MS = 600;
  var registry = {};
  var listeners = [];

  function warn(msg, err) {
    if (window.console && console.warn) console.warn('[HM] ' + msg, err || '');
  }

  function systemReduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function attrSaysOff() {
    return document.documentElement.getAttribute('data-motion') === 'off';
  }

  function enabled() {
    return !(attrSaysOff() || systemReduced());
  }

  /* Tests only: force motion off or back on for this page (nothing is stored). */
  function set(on) {
    if (on) document.documentElement.removeAttribute('data-motion');
    else document.documentElement.setAttribute('data-motion', 'off');
    listeners.forEach(function (fn) {
      try { fn(enabled()); } catch (e) { warn('change listener failed', e); }
    });
    return enabled();
  }

  function onChange(fn) {
    if (typeof fn === 'function') listeners = listeners.concat([fn]);
  }

  function toEl(target) {
    if (!target) return null;
    if (typeof target === 'string') return document.querySelector(target);
    return target.nodeType === 1 ? target : null;
  }
  function toList(targets) {
    if (!targets) return [];
    if (typeof targets === 'string') return Array.prototype.slice.call(document.querySelectorAll(targets));
    if (targets.nodeType === 1) return [targets];
    return Array.prototype.filter.call(targets, function (t) { return t && t.nodeType === 1; });
  }

  function defaultFmt(n) {
    return Math.round(n).toLocaleString('en-US');
  }

  /* Counts a number from `from` to `to` in `ms`, ease-out. Returns a promise. */
  function countUp(target, from, to, ms, fmt) {
    var el = toEl(target);
    var format = typeof fmt === 'function' ? fmt : defaultFmt;
    var start = Number(from) || 0;
    var end = Number(to) || 0;
    var dur = Number(ms) > 0 ? Number(ms) : DEFAULT_COUNT_MS;
    if (!el) return Promise.resolve();
    if (el._hmCount) cancelAnimationFrame(el._hmCount);
    if (!enabled()) { el.textContent = format(end); return Promise.resolve(); }
    return new Promise(function (resolve) {
      var t0 = null;
      function frame(now) {
        if (t0 === null) t0 = now;
        var p = Math.min(1, (now - t0) / dur);
        var eased = 1 - Math.pow(1 - p, 4);
        el.textContent = format(start + (end - start) * eased);
        if (p < 1) { el._hmCount = requestAnimationFrame(frame); return; }
        el._hmCount = 0;
        resolve();
      }
      el.textContent = format(start);
      el._hmCount = requestAnimationFrame(frame);
    });
  }

  /* Adds `cls` to each element with a growing delay (`step` ms). Re-adding restarts the animation. */
  function stagger(targets, cls, step) {
    var els = toList(targets);
    var gap = Number(step) >= 0 ? Number(step) : DEFAULT_STAGGER_MS;
    var name = cls || 'hm-rise';
    var on = enabled();
    els.forEach(function (el) { el.classList.remove(name); el.style.animationDelay = ''; });
    if (els.length) void els[0].offsetWidth; /* restart the CSS animation */
    els.forEach(function (el, i) {
      el.style.animationDelay = on ? (i * gap) + 'ms' : '0ms';
      el.classList.add(name);
    });
    return els;
  }

  /* Web Animations API wrapper. With motion off it jumps to the last frame.
     Returns a promise that resolves when done (never rejects). */
  function spring(target, keyframes, opts) {
    var el = toEl(target);
    if (!el || !keyframes || typeof el.animate !== 'function') return Promise.resolve(null);
    var o = Object.assign({ duration: 420, easing: 'cubic-bezier(.34, 1.56, .64, 1)', fill: 'both' }, opts || {});
    if (!enabled()) o = Object.assign({}, o, { duration: 1, delay: 0, iterations: 1 });
    try {
      var anim = el.animate(keyframes, o);
      return anim.finished.then(function () { return anim; }, function () { return anim; });
    } catch (e) {
      warn('spring failed', e);
      return Promise.resolve(null);
    }
  }

  /* Runs fn(el) once when el first scrolls into view (or at once without IntersectionObserver). */
  function onVisible(target, fn, threshold) {
    var el = toEl(target);
    if (!el || typeof fn !== 'function') return function () {};
    function run() { try { fn(el); } catch (e) { warn('onVisible callback failed', e); } }
    if (!('IntersectionObserver' in window)) { run(); return function () {}; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        io.disconnect();
        run();
      });
    }, { threshold: typeof threshold === 'number' ? threshold : 0.3 });
    io.observe(el);
    return function () { io.disconnect(); };
  }

  /* Each module: HM.register('name', { play: function (el, opts) {...}, demo: function (root) {...} }) */
  function register(name, mod) {
    if (!name || !mod || typeof mod.play !== 'function') { warn('register needs a name and a play function: ' + name); return false; }
    var entry = Object.freeze({ name: name, play: mod.play, demo: typeof mod.demo === 'function' ? mod.demo : null });
    registry = Object.assign({}, registry, (function () { var o = {}; o[name] = entry; return o; })());
    return true;
  }

  function play(name, el, opts) {
    var mod = registry[name];
    if (!mod) { warn('no motion called ' + name); return Promise.resolve(null); }
    try { return Promise.resolve(mod.play(toEl(el) || el, opts || {})); }
    catch (e) { warn(name + ' play failed', e); return Promise.resolve(null); }
  }

  /* Replay hook: a module's demo() runs again; with no name, every registered demo runs. */
  function replay(name) {
    var names = name ? [name] : Object.keys(registry);
    names.forEach(function (n) {
      var mod = registry[n];
      if (!mod) { warn('no motion called ' + n); return; }
      try {
        if (mod.demo) mod.demo(document);
        else mod.play(null, {});
      } catch (e) { warn(n + ' replay failed', e); }
    });
  }

  function list() { return Object.keys(registry); }
  function get(name) { return registry[name] || null; }

  window.HM = Object.freeze({
    version: 1,
    enabled: enabled,
    set: set,
    onChange: onChange,
    countUp: countUp,
    stagger: stagger,
    spring: spring,
    onVisible: onVisible,
    register: register,
    play: play,
    replay: replay,
    list: list,
    get: get
  });
})();

/* micro (Floodlight II): the small motions every screen shares.

   One call wires a whole page (kit pages and the main app):
     HM.play('micro', document, { kind: 'wire' })
   It sets html.m-micro (which switches micro.css on) and listens once, on the root, for:
     press    pointerdown on a button: it scales down (90ms), and on release springs back (360ms).
              Keyboard clicks get one short pulse.
     switch   any .k-switch whose aria-checked changes: the knob stretches and springs across (380ms).
     chip     any .k-chip / .chip / .seg button whose aria-pressed turns "true": a pop and a flash
              of light from the tap point (320ms / 460ms).
     toast    .toast slides up on a soft spring (460ms) and drops away (220ms); a new message
              while it is showing gives it a small bump (260ms).
     sheet    .k-overlay > .k-sheet springs in (560ms) and leaves fast (240ms). Drag the grabber
              or the sheet head down to dismiss it; let go early and it springs back (420ms).
     skeleton .k-skel blocks get a floodlight beam (1.6s loop) instead of the grey shimmer.
   Nothing here blocks a tap: no preventDefault, no waiting on an animation.

   Single parts, for screens that do not wire the whole page:
     HM.play('micro', el, { kind: 'press' })            one press pulse
     HM.play('micro', switchEl, { kind: 'toggle' })     knob spring for its current state
     HM.play('micro', chipEl, { kind: 'chip' })         pop for its current state
     HM.play('micro', root, { kind: 'skeleton' })       beam, staggered 70ms down the blocks
     HM.play('micro', toastEl, { kind: 'toast', text: 'Saved.', ms: 2600 })   show (no text: bump)
     HM.play('micro', overlayEl, { kind: 'sheet', dismiss: true })            fling it away
   Motion off or reduced motion: CSS lands on the end state at once (motion-core.css), and every
   WAAPI run goes through HM.spring, which then lasts 1ms. Dragging a sheet still follows the
   finger (that is direct touch, not an animation). */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[micro] motion-core.js must load first'); return; }

  var NAME = 'micro';
  var ROOT_CLASS = 'm-micro';
  var PRESS_SEL = '.btn, .k-btn, .k-cta, .k-play, .icon-btn, .k-chip, .chip[aria-pressed], .k-seg button, .k-toggle, [data-m-press]';
  var PRESS_SKIP = '[disabled], [aria-disabled="true"], [data-m-press="off"], #dock *, .vdock *, .rail *';
  var CHIP_SEL = '.k-chip, .k-seg button';
  var EXPO = 'cubic-bezier(.16, 1, .3, 1)';
  var SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
  var EASE_IN = 'cubic-bezier(.4, 0, 1, 1)';
  var PRESS_DOWN_MS = 90;
  var PRESS_UP_MS = 360;
  var PULSE_MS = 220;
  var WIDE_PX = 240;           // wide buttons shrink less, so the edges move about the same
  var SCALE_WIDE = 0.97;
  var SCALE_SMALL = 0.94;
  var BUMP_MS = 260;
  var TOAST_MS = 2600;
  var SNAP_MS = 420;
  var FLING_MIN_MS = 160;
  var FLING_MAX_MS = 280;
  var SHEET_CLEAR_MS = 460;    // after the kit hides the overlay (kit SHEET_MS is 420)
  var DRAG_START_PX = 4;
  var DISMISS_PX = 140;
  var DISMISS_SHARE = 0.35;
  var FLICK_PX_PER_MS = 0.6;
  var FLICK_MIN_PX = 24;
  var RUBBER = 0.15;
  var SKEL_STEP_MS = 70;

  var wired = typeof WeakSet === 'function' ? new WeakSet() : null;
  var presses = typeof WeakMap === 'function' ? new WeakMap() : null;
  var toastTimers = typeof WeakMap === 'function' ? new WeakMap() : null;

  function warn(msg, err) { if (window.console && console.warn) console.warn('[micro] ' + msg, err || ''); }
  function isEl(x) { return !!x && x.nodeType === 1; }
  function closest(node, sel) { return isEl(node) && node.closest ? node.closest(sel) : null; }

  /* Restart a CSS animation class: remove, one style flush, add. */
  function restartClass(el, add, remove) {
    if (remove) el.classList.remove(remove);
    el.classList.remove(add);
    void el.offsetWidth;
    el.classList.add(add);
  }

  /* ---------- press ---------- */
  function pressScale(el) { return el.offsetWidth >= WIDE_PX ? SCALE_WIDE : SCALE_SMALL; }
  /* A part that already has its own move or turn (a positioned pill, a fan row) is left alone.
     A plain scale is fine: that is the CSS :active press, which this replaces while it runs. */
  function ownTransform(el) {
    var t = getComputedStyle(el).transform;
    if (!t || t === 'none') return false;
    var v = (t.match(/^matrix\(([^)]+)\)$/) || [])[1];
    if (!v) return true;
    var n = v.split(',').map(parseFloat);
    return Math.abs(n[1]) > 0.001 || Math.abs(n[2]) > 0.001 || Math.abs(n[4]) > 0.5 || Math.abs(n[5]) > 0.5;
  }
  function pressDown(el) {
    if (!el || typeof el.animate !== 'function' || ownTransform(el)) return;
    var s = pressScale(el);
    var prev = presses && presses.get(el);
    if (prev && prev.up) prev.up.cancel();
    var o = { duration: HM.enabled() ? PRESS_DOWN_MS : 1, easing: 'ease-out', fill: 'forwards' };
    var down = el.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')' }], o);
    if (presses) presses.set(el, { down: down, up: null, s: s });
    var sw = el.matches('.k-switch') ? el : el.querySelector('.k-switch');
    if (sw) sw.classList.add('m-micro-down');
  }
  function pressUp(el) {
    var p = presses && presses.get(el);
    var sw = el && (el.matches('.k-switch') ? el : el.querySelector('.k-switch'));
    if (sw) sw.classList.remove('m-micro-down');
    if (!p || !p.down) return;
    var down = p.down;
    /* Even a quick tap shows the full press: wait for the press-in to land, then spring back. */
    down.finished.then(function () {
      var o = { duration: HM.enabled() ? PRESS_UP_MS : 1, easing: SPRING };
      var up = el.animate([{ transform: 'scale(' + p.s + ')' }, { transform: 'scale(1)' }], o);
      down.cancel();
      if (presses) presses.set(el, { down: null, up: up, s: p.s });
    }, function () {});
  }
  function pulse(el) {
    if (!isEl(el) || ownTransform(el)) return Promise.resolve(null);
    var s = pressScale(el);
    return HM.spring(el, [{ transform: 'scale(1)' }, { transform: 'scale(' + s + ')', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: PULSE_MS, easing: 'ease-out', fill: 'none' });
  }

  /* ---------- switch ---------- */
  function toggle(el) {
    var sw = isEl(el) ? (el.matches('.k-switch') ? el : el.querySelector('.k-switch')) : null;
    if (!sw) return Promise.resolve(null);
    var on = sw.getAttribute('aria-checked') === 'true';
    restartClass(sw, on ? 'm-micro-sw-on' : 'm-micro-sw-off', on ? 'm-micro-sw-off' : 'm-micro-sw-on');
    return Promise.resolve(sw);
  }

  /* ---------- chip ---------- */
  var lastTapX = null;
  /* Stop a press on this element so its spring-back does not cover the chip pop. */
  function stopPress(el) {
    var p = presses && presses.get(el);
    if (!p) return;
    if (p.down) p.down.cancel();
    if (p.up) p.up.cancel();
    presses.delete(el);
  }
  function chip(el) {
    if (!isEl(el)) return Promise.resolve(null);
    stopPress(el);
    el.classList.add('m-micro-chip');
    var on = el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true';
    if (on && lastTapX && lastTapX.el === el) el.style.setProperty('--m-micro-x', lastTapX.x + '%');
    else el.style.removeProperty('--m-micro-x');
    restartClass(el, on ? 'm-micro-chip-pop' : 'm-micro-chip-drop', on ? 'm-micro-chip-drop' : 'm-micro-chip-pop');
    return Promise.resolve(el);
  }

  /* ---------- skeleton ---------- */
  function skeleton(root) {
    var scope = isEl(root) || root === document ? root : document;
    var blocks = scope.querySelectorAll('.k-skel, .m-micro-skel');
    Array.prototype.forEach.call(blocks, function (b, i) { b.style.setProperty('--m-skel-i', String(i % 8)); });
    document.documentElement.classList.add(ROOT_CLASS);
    return Promise.resolve(blocks.length);
  }

  /* ---------- toast ---------- */
  function bump(el) {
    return HM.spring(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.04)', offset: 0.4 }, { transform: 'scale(1)' }],
      { duration: BUMP_MS, easing: 'ease-out', fill: 'none', composite: 'add' });
  }
  function toast(el, opts) {
    if (!isEl(el)) return Promise.resolve(null);
    document.documentElement.classList.add(ROOT_CLASS);
    if (!opts.text) return bump(el);
    var showing = el.classList.contains('is-on');
    el.textContent = String(opts.text);
    if (showing) bump(el);
    el.classList.add('is-on');
    if (toastTimers) {
      clearTimeout(toastTimers.get(el));
      toastTimers.set(el, setTimeout(function () { el.classList.remove('is-on'); }, Number(opts.ms) > 0 ? Number(opts.ms) : TOAST_MS));
    }
    return Promise.resolve(el);
  }
  function watchToast(t) {
    if (!t || t._mMicroToast || typeof MutationObserver !== 'function') return;
    t._mMicroToast = true;
    /* The kit and app write new text on every toast: if it was already up, bump it. */
    new MutationObserver(function (records) {
      var justShown = records.some(function (r) {
        return r.attributeName === 'class' && !/(^|\s)is-on(\s|$)/.test(r.oldValue || '');
      });
      var newText = records.some(function (r) { return r.type !== 'attributes'; });
      if (newText && !justShown && t.classList.contains('is-on')) bump(t);
    }).observe(t, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  }

  /* ---------- sheet ---------- */
  function closeOverlay(overlay) {
    var ev = new CustomEvent('m-micro:dismiss', { bubbles: true, cancelable: true });
    if (!overlay.dispatchEvent(ev)) return;
    if (window.HavocUI && overlay.id && typeof window.HavocUI.closeSheet === 'function') { window.HavocUI.closeSheet(overlay.id); return; }
    var btn = overlay.querySelector('[data-k-close], [data-close]');
    if (btn) { btn.click(); return; }
    overlay.classList.remove('is-on');
  }
  function clearInline(sheet, ms) {
    setTimeout(function () {
      sheet.style.transform = '';
      sheet.style.transition = '';
    }, ms);
  }
  function fling(sheet, overlay, velocity) {
    var h = sheet.offsetHeight || 1;
    var at = parseFloat((sheet.style.transform.match(/-?[\d.]+/) || [0])[0]) || 0;
    var left = Math.max(0, h - at);
    var ms = velocity > 0 ? Math.round(left / velocity) : FLING_MAX_MS;
    ms = HM.enabled() ? Math.min(FLING_MAX_MS, Math.max(FLING_MIN_MS, ms)) : 1;
    sheet.classList.remove('m-micro-dragging');
    sheet.style.transition = 'transform ' + ms + 'ms cubic-bezier(.3, .7, .4, 1)';
    sheet.style.transform = 'translateY(100%)';
    closeOverlay(overlay);
    clearInline(sheet, Math.max(ms, SHEET_CLEAR_MS));
  }
  function snapBack(sheet) {
    sheet.classList.remove('m-micro-dragging');
    sheet.style.transition = 'transform ' + (HM.enabled() ? SNAP_MS : 1) + 'ms ' + SPRING;
    sheet.style.transform = '';
    clearInline(sheet, SNAP_MS + 20);
  }
  function sheetDrag(root) {
    var drag = null;
    root.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      var handle = closest(e.target, '.k-sheet .k-grabber, .k-sheet .k-sheet-head');
      if (!handle || closest(e.target, 'button, a, input, select, textarea, [role="switch"]')) return;
      var sheet = handle.closest('.k-sheet');
      var overlay = sheet.closest('.k-overlay');
      if (!overlay || !overlay.classList.contains('is-on')) return;
      drag = { sheet: sheet, overlay: overlay, id: e.pointerId, y0: e.clientY, dy: 0, moving: false, t: e.timeStamp, y: e.clientY, v: 0, h: sheet.offsetHeight };
    });
    root.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dy = e.clientY - drag.y0;
      if (!drag.moving) {
        if (Math.abs(dy) < DRAG_START_PX) return;
        drag.moving = true;
        drag.sheet.classList.add('m-micro-dragging');
        drag.overlay.classList.add('m-micro-held');
        try { drag.sheet.setPointerCapture(e.pointerId); } catch (err) { /* already released */ }
      }
      var dt = e.timeStamp - drag.t;
      if (dt > 0) drag.v = (e.clientY - drag.y) / dt;
      drag.t = e.timeStamp;
      drag.y = e.clientY;
      drag.dy = dy;
      drag.sheet.style.transform = 'translateY(' + (dy > 0 ? dy : dy * RUBBER).toFixed(1) + 'px)';
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      d.overlay.classList.remove('m-micro-held');
      if (!d.moving) return;
      var far = d.dy > Math.min(DISMISS_PX, d.h * DISMISS_SHARE);
      var flick = d.v > FLICK_PX_PER_MS && d.dy > FLICK_MIN_PX;
      if (e.type !== 'pointercancel' && (far || flick)) fling(d.sheet, d.overlay, Math.max(d.v, 0));
      else snapBack(d.sheet);
    }
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
  }

  /* ---------- wire a whole page ---------- */
  function onAttr(records) {
    records.forEach(function (r) {
      var el = r.target;
      if (r.attributeName === 'aria-checked' && el.classList.contains('k-switch')) toggle(el);
      else if ((r.attributeName === 'aria-pressed' || r.attributeName === 'aria-selected') && el.matches(CHIP_SEL)) {
        if (el.getAttribute(r.attributeName) !== r.oldValue) chip(el);
      }
    });
  }
  function findToasts() { Array.prototype.forEach.call(document.querySelectorAll('.k-toast'), watchToast); }
  function wire(rootIn) {
    var root = rootIn && (rootIn === document || isEl(rootIn)) ? rootIn : document;
    document.documentElement.classList.add(ROOT_CLASS);
    findToasts();
    if (wired && wired.has(root)) return Promise.resolve(root);
    if (wired) wired.add(root);
    /* The kit makes #toast in its own boot: look again once it is ready. */
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', findToasts);
    document.addEventListener('k:ready', findToasts);

    root.addEventListener('pointerdown', function (e) {
      var b = closest(e.target, PRESS_SEL);
      if (!b || b.matches(PRESS_SKIP)) return;
      if (b.matches(CHIP_SEL)) {
        var r = b.getBoundingClientRect();
        lastTapX = { el: b, x: r.width ? Math.round(((e.clientX - r.left) / r.width) * 100) : 50 };
      }
      pressDown(b);
      var release = function () {
        b.removeEventListener('pointerup', release);
        b.removeEventListener('pointercancel', release);
        b.removeEventListener('pointerleave', release);
        pressUp(b);
      };
      b.addEventListener('pointerup', release);
      b.addEventListener('pointercancel', release);
      b.addEventListener('pointerleave', release);
    }, { passive: true });
    /* Enter or Space on a focused button: a click with no pointer (detail 0). */
    root.addEventListener('click', function (e) {
      if (e.detail !== 0) return;
      var b = closest(e.target, PRESS_SEL);
      /* Chips and segments that change state get their own pop instead. */
      if (b && !b.matches(PRESS_SKIP) && !b.matches(CHIP_SEL)) pulse(b);
    });
    if (typeof MutationObserver === 'function') {
      new MutationObserver(onAttr).observe(root === document ? document.documentElement : root, {
        subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-checked', 'aria-pressed', 'aria-selected']
      });
    }
    sheetDrag(root);
    skeleton(root);
    return Promise.resolve(root);
  }

  /* ---------- the module ---------- */
  var KINDS = {
    wire: function (el) { return wire(el); },
    press: function (el) { return pulse(el); },
    toggle: function (el) { return toggle(el); },
    chip: function (el) { return chip(el); },
    skeleton: function (el) { return skeleton(el); },
    toast: function (el, opts) { return toast(el, opts); },
    sheet: function (el, opts) {
      var overlay = isEl(el) ? (el.matches('.k-overlay') ? el : el.closest('.k-overlay')) : null;
      var sheet = overlay && overlay.querySelector('.k-sheet');
      if (!sheet) return Promise.resolve(null);
      document.documentElement.classList.add(ROOT_CLASS);
      if (opts.dismiss) fling(sheet, overlay, 0);
      return Promise.resolve(overlay);
    }
  };

  function play(el, opts) {
    var o = opts || {};
    var kind = KINDS[o.kind || 'wire'];
    if (!kind) { warn('unknown kind ' + o.kind); return Promise.resolve(null); }
    if (!el && o.kind && o.kind !== 'wire') return Promise.resolve(null);
    return kind(el, o);
  }

  HM.register(NAME, { play: play });
})();

/* dock-fan: dock idea 2's pill fanning the places up (Floodlight II).
   Open: the pill stretches up, the place rows rise from the pill in a spring stagger, the scrim
   fades in. Close: the same in reverse, top row first. Press, drag and release: the row under the
   finger lights (dock-variants.js sets .is-hot; dock-fan.css draws it) and the picked row leaves last.

   Wire it once, after FL_DOCKV.mount(2, nav, ...):
     HM.play('dock-fan', nav, { attach: true, scrim: scrimEl })
   It then follows nav's "is-open" class by itself; nothing else in the dock changes.
   Motion off or reduced motion: no script animation, the end state shows at once. */
(function () {
  'use strict';
  var HM = window.HM;
  if (!HM) return;

  var NAME = 'dock-fan';
  var ATTR = 'data-m-dock-fan';
  var SCRIM_ATTR = 'data-m-dock-fan-scrim';
  var PICKED = 'm-dock-fan-picked';
  var SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
  var EASE_OUT = 'cubic-bezier(.22, 1, .36, 1)';
  var EASE_IN = 'cubic-bezier(.4, 0, 1, 1)';
  /* Open ends at 60 + 7 x 16 + 220 = 392ms with eight places; close at 7 x 10 + 150 = 220ms.
     The first place waits 60ms (fanDelay) so the dark backdrop is up before any name shows. */
  var T = Object.freeze({
    fanDelay: 60, rowIn: 220, stepIn: 16, rowRise: 28, pillIn: 240,
    rowOut: 150, stepOut: 10, rowDrop: 14, pillOut: 200,
    pickDelay: 60, pickOut: 200, pickWindow: 250
  });
  var PILL_IN = [[1, 1], [1.025, 1.1, 0.35], [0.995, 0.97, 0.7], [1, 1]];
  var PILL_OUT = [[1, 1], [0.98, 0.92, 0.4], [1, 1]];
  var states = new WeakMap();

  function warn(msg) { if (window.console && console.warn) console.warn('[HM] ' + NAME + ': ' + msg); }

  function rowsOf(nav) { return Array.prototype.slice.call(nav.querySelectorAll('.vd-row')); }

  /* Scale keyframes for the pill, or their inverse for what sits on it (so the text keeps its shape). */
  function scaleFrames(steps, inverse) {
    return steps.map(function (s) {
      var x = inverse ? 1 / s[0] : s[0];
      var y = inverse ? 1 / s[1] : s[1];
      var frame = { scale: x.toFixed(4) + ' ' + y.toFixed(4) };
      return s.length > 2 ? Object.assign(frame, { offset: s[2] }) : frame;
    });
  }

  function run(state, el, frames, opts) {
    if (!el || typeof el.animate !== 'function') return null;
    try {
      var anim = el.animate(frames, opts);
      state.anims = state.anims.concat([anim]);
      return anim;
    } catch (e) { warn('animate failed: ' + e); return null; }
  }

  function stop(state) {
    state.anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* already gone */ } });
    state.anims = [];
    if (state.picked) { state.picked.classList.remove(PICKED); state.picked = null; }
  }

  function done(state) {
    var all = state.anims.map(function (a) { return a.finished.catch(function () { return a; }); });
    return Promise.all(all).then(function () { return null; });
  }

  /* The orange menu: the white button (.vd-menu-btn) is what shows, so it stretches itself and
     its two icons take the inverse (they keep their shape). Without the button (an older dock),
     the pill stretches as before. Every part is optional. */
  function stretchPill(nav, state, steps, ms) {
    var pill = nav.querySelector('.vd-pill');
    if (!pill) return;
    var target = pill.querySelector('.vd-menu-btn') || pill;
    var opts = { duration: ms, easing: EASE_OUT };
    run(state, target, scaleFrames(steps, false), opts);
    Array.prototype.forEach.call(target.querySelectorAll('.vd-ic, .vd-name-btn, .k-play'), function (child) {
      run(state, child, scaleFrames(steps, true), opts);
    });
  }

  function fanOpen(nav, state) {
    stop(state);
    if (!HM.enabled()) return Promise.resolve(null);
    stretchPill(nav, state, PILL_IN, T.pillIn);
    /* Rows are in place order; the first (Home) sits nearest the pill, so it rises first. */
    rowsOf(nav).forEach(function (row, i) {
      run(state, row, [
        { opacity: 0, transform: 'translateY(' + T.rowRise + 'px) scale(.92)', easing: SPRING },
        { opacity: 1, offset: 0.4 },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      ], { duration: T.rowIn, delay: T.fanDelay + i * T.stepIn, fill: 'backwards' });
    });
    return done(state);
  }

  function fanClose(nav, state, picked) {
    stop(state);
    if (!HM.enabled()) return Promise.resolve(null);
    stretchPill(nav, state, PILL_OUT, T.pillOut);
    var rows = rowsOf(nav).filter(function (r) { return r !== picked; });
    /* Top row first, folding down into the pill. */
    rows.reverse().forEach(function (row, k) {
      run(state, row, [
        { opacity: 1, transform: 'translateY(0) scale(1)' },
        { opacity: 0, transform: 'translateY(' + T.rowDrop + 'px) scale(.96)' }
      ], { duration: T.rowOut, delay: k * T.stepOut, easing: EASE_IN, fill: 'backwards' });
    });
    if (picked) {
      /* The place you let go on stays lit, swells a little and leaves last. */
      picked.classList.add(PICKED);
      state.picked = picked;
      var anim = run(state, picked, [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 1, transform: 'scale(1.04)', offset: 0.45 },
        { opacity: 0, transform: 'scale(1.04)' }
      ], { duration: T.pickOut, delay: T.pickDelay, easing: EASE_OUT, fill: 'backwards' });
      var clear = function () { if (state.picked === picked) { picked.classList.remove(PICKED); state.picked = null; } };
      if (anim) anim.finished.then(clear, clear); else clear();
    }
    return done(state);
  }

  /* The row the finger was on, if it let go a moment ago (the close that follows is a pick). */
  function recentPick(state) {
    var fresh = state.lastHot && (performance.now() - state.lastHotAt) < T.pickWindow;
    var row = fresh ? state.lastHot : null;
    state.lastHot = null;
    return row;
  }

  function onMutations(nav, state, records) {
    records.forEach(function (rec) {
      var el = rec.target;
      if (el !== nav) {
        var was = /(?:^|\s)is-hot(?:\s|$)/.test(rec.oldValue || '');
        if (was && !el.classList.contains('is-hot') && el.classList.contains('vd-row')) {
          state.lastHot = el;
          state.lastHotAt = performance.now();
        }
        return;
      }
      var open = nav.classList.contains('is-open');
      if (open === state.open) return;
      state.open = open;
      /* An instant open or close (page restored, first paint) shows the end state. */
      if (nav.classList.contains('vd-instant')) { stop(state); return; }
      if (open) fanOpen(nav, state);
      else fanClose(nav, state, recentPick(state));
    });
  }

  function attach(nav, scrim) {
    var existing = states.get(nav);
    if (existing) return existing.api;
    var state = { anims: [], open: nav.classList.contains('is-open'), lastHot: null, lastHotAt: 0, picked: null };
    nav.setAttribute(ATTR, '');
    if (scrim) scrim.setAttribute(SCRIM_ATTR, '');
    var observer = new MutationObserver(function (records) { onMutations(nav, state, records); });
    observer.observe(nav, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    var api = Object.freeze({
      open: function () { return fanOpen(nav, state); },
      close: function () { return fanClose(nav, state, null); },
      detach: function () {
        observer.disconnect();
        stop(state);
        nav.removeAttribute(ATTR);
        if (scrim) scrim.removeAttribute(SCRIM_ATTR);
        states.delete(nav);
      }
    });
    states.set(nav, { api: api });
    return api;
  }

  function resolveScrim(opt) {
    if (opt && opt.nodeType === 1) return opt;
    if (typeof opt === 'string') return document.querySelector(opt);
    return document.querySelector('.dock-scrim');
  }

  /* el: the dock nav (built by FL_DOCKV.mount(2, ...)). opts.attach (default): follow is-open from
     now on, returns { open, close, detach }. opts.open true or false: play that half once only
     (the caller sets is-open itself). */
  function play(el, opts) {
    var o = opts || {};
    var nav = el && el.nodeType === 1 ? el : null;
    if (!nav) return null;
    if (!nav.querySelector('.vd-pill') || !nav.querySelector('.vd-fan')) { warn('not dock idea 2, left alone'); return null; }
    var api = attach(nav, resolveScrim(o.scrim));
    if (o.open === true) return api.open();
    if (o.open === false) return api.close();
    return api;
  }

  HM.register(NAME, { play: play });
})();

/* pull-refresh (Floodlight II): pull to refresh on Home and Chats.
   Pull down at the top of the page: a lit spark comes out of the dark and brightens the
   further you pull. Let go past the line: the spark spins into a ring that turns while the
   feed loads, then the feed rows drop in one after another. Let go early: it slides back.

   Attach once per screen (safe to call again; the newest options win):
     HM.play('pull-refresh', root, opts)  -> promise of { refresh(), detach() }
       root:      the element the finger pulls, e.g. Home's #layer-home or Chats' #main.
                  It must stay in the page (re-rendering its inside is fine).
       opts.load: function () { return promise }  the refresh itself (re-render the feed here).
                  Default: a 900ms stand-in. Rejecting, or taking over 10s, counts as failed.
       opts.rows: selector (inside root) of the rows that drop in afterwards.
                  Default: '.feed-list > *, .soc-rows > li, [data-pr-row]'.
       opts.scroller: the element that scrolls. Default: the page itself.
       opts.host:     where the spark sits. Default: the page (fixed at the top of the screen);
                      with a scroller, its parent (that parent needs position: relative).
       opts.when:     function () { return false to ignore a pull } (e.g. a sheet is open).
   Other calls:
     HM.play('pull-refresh', root, { action: 'refresh' })  runs a refresh as if pulled.
     HM.play('pull-refresh', root, { action: 'demo' })     a scripted pull, release and refresh.
     HM.play('pull-refresh', root, { action: 'detach' })   takes every listener and part away.
   Motion off or reduced motion: nothing moves; the spark lights in place, the ring shows still
   while loading and the rows are there at once. */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[pull-refresh] motion-core.js must load first'); return; }

  var NAME = 'pull-refresh';
  var P = 'm-pull-refresh-';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var DEFAULT_ROWS = '.feed-list > *, .soc-rows > li, [data-pr-row]';

  var SLOP = 8;              // finger travel (px) before a drag counts as a pull
  var MAX_PULL = 160;        // the rubber band never goes past this (px)
  var ARM_AT = 64;           // pulled this far (after the rubber band) = it refreshes on release
  var HOLD_AT = 56;          // where the content waits while loading (px)
  var SETTLE_MS = 360;       // content sliding to the hold point or back (matches CSS)
  var MORPH_MS = 240;        // spark spinning into the ring (matches CSS)
  var MIN_LOAD_MS = 600;     // the ring turns at least this long, so it never just flashes
  var MAX_LOAD_MS = 10000;   // a load that takes longer counts as failed
  var FAKE_LOAD_MS = 900;    // stand-in load when no opts.load is given
  var DONE_MS = 200;         // ring flaring out (matches CSS)
  var ROW_STEP = 40;         // stagger between rows (--stagger)
  var ROW_MS = 360;          // one row dropping in (matches CSS)
  var ROW_CAP = 8;           // rows after the 8th drop in with the 8th
  var DEMO_PULL_MS = 520;    // the scripted pull in the demo

  var SPARK_PATH = 'M12 1.5 13.9 10.1 22.5 12 13.9 13.9 12 22.5 10.1 13.9 1.5 12 10.1 10.1Z';

  var states = typeof WeakMap === 'function' ? new WeakMap() : null;

  function warn(msg, err) { if (window.console) console.warn('[' + NAME + '] ' + msg, err || ''); }
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function clamp01(n) { return n < 0 ? 0 : (n > 1 ? 1 : n); }
  /* Rubber band: follows the finger at first, then gets heavier, never past MAX_PULL. */
  function band(dy) { return dy <= 0 ? 0 : MAX_PULL * (1 - 1 / (dy / MAX_PULL + 1)); }

  function svg(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function span(cls) {
    var node = document.createElement('span');
    node.className = cls;
    return node;
  }

  /* ---------- the parts: a dark disc with the spark and the ring in it ---------- */

  function buildWell(host, fixed) {
    var well = span(P + 'well' + (fixed ? ' is-fixed' : ''));
    well.setAttribute('aria-hidden', 'true');
    var disc = span(P + 'disc');
    var glow = span(P + 'glow');
    var spark = span(P + 'spark');
    var sparkSvg = svg('svg', { viewBox: '0 0 24 24', focusable: 'false' });
    sparkSvg.appendChild(svg('path', { d: SPARK_PATH, 'class': P + 'spark-dim' }));
    sparkSvg.appendChild(svg('path', { d: SPARK_PATH, 'class': P + 'spark-lit' }));
    spark.appendChild(sparkSvg);
    var ring = span(P + 'ring');
    var ringSvg = svg('svg', { viewBox: '0 0 28 28', focusable: 'false' });
    ringSvg.appendChild(svg('circle', { cx: 14, cy: 14, r: 11, pathLength: 100, 'class': P + 'track' }));
    ringSvg.appendChild(svg('circle', { cx: 14, cy: 14, r: 11, pathLength: 100, 'class': P + 'arc' }));
    ring.appendChild(ringSvg);
    disc.appendChild(glow);
    disc.appendChild(spark);
    disc.appendChild(ring);
    well.appendChild(disc);
    var status = span('sr-only ' + P + 'status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    host.appendChild(well);
    host.appendChild(status);
    return { well: well, disc: disc, glow: glow, spark: spark, ring: ring, status: status };
  }

  /* ---------- drawing one moment of the pull ---------- */

  function draw(s, y) {
    s.y = y;
    var p = clamp01(y / ARM_AT);
    var on = HM.enabled();
    s.ui.well.style.setProperty('--m-pr-p', p.toFixed(3));
    s.ui.well.style.transform = on ? 'translate3d(0,' + (y / 2 - 20).toFixed(1) + 'px,0)' : '';
    s.ui.well.classList.toggle('is-still', !on);
    s.ui.well.classList.toggle('is-armed', p >= 1);
    s.ui.well.classList.toggle('is-shown', y > 0);
    if (on) s.content.style.transform = y > 0 ? 'translate3d(0,' + y.toFixed(1) + 'px,0)' : '';
  }

  function setPhase(s, phase) {
    s.phase = phase;
    s.ui.well.setAttribute('data-phase', phase);
  }

  /* Content glides to y; afterwards the inline transform goes, so nothing fixed inside breaks. */
  function glide(s, y) {
    if (!HM.enabled()) { draw(s, y); if (!y) s.content.style.transform = ''; return Promise.resolve(); }
    s.content.classList.add(P + 'glide');
    s.ui.well.classList.add(P + 'glide');
    draw(s, y);
    return wait(SETTLE_MS).then(function () {
      s.content.classList.remove(P + 'glide');
      s.ui.well.classList.remove(P + 'glide');
      if (!y) s.content.style.transform = '';
    });
  }

  /* ---------- the refresh ---------- */

  function runLoad(s) {
    var load = typeof s.opts.load === 'function' ? s.opts.load : function () { return wait(FAKE_LOAD_MS); };
    var work;
    try { work = Promise.resolve(load()); } catch (e) { work = Promise.reject(e); }
    var timeout = wait(MAX_LOAD_MS).then(function () { throw new Error('load took over ' + MAX_LOAD_MS + 'ms'); });
    return Promise.all([Promise.race([work, timeout]), wait(HM.enabled() ? MIN_LOAD_MS : 0)]);
  }

  function dropRows(s) {
    var rows;
    try { rows = s.root.querySelectorAll(s.opts.rows || DEFAULT_ROWS); } catch (e) { warn('bad rows selector', e); return 0; }
    if (!HM.enabled() || !rows.length) return 0;
    Array.prototype.forEach.call(rows, function (row, i) {
      row.classList.remove(P + 'drop');
      row.style.setProperty('--m-pr-d', (Math.min(i, ROW_CAP - 1) * ROW_STEP) + 'ms');
    });
    void s.root.offsetWidth; // restart the animation if the rows are the same nodes as last time
    Array.prototype.forEach.call(rows, function (row) { row.classList.add(P + 'drop'); });
    var total = (Math.min(rows.length, ROW_CAP) - 1) * ROW_STEP + ROW_MS;
    s.rowTimer = setTimeout(function () {
      Array.prototype.forEach.call(rows, function (row) {
        row.classList.remove(P + 'drop');
        row.style.removeProperty('--m-pr-d');
      });
    }, total + 50);
    return total;
  }

  function refresh(s) {
    if (s.phase === 'loading' || s.phase === 'done') return s.running || Promise.resolve();
    clearTimeout(s.rowTimer);
    setPhase(s, 'loading');
    s.ui.status.textContent = 'Refreshing';
    glide(s, HOLD_AT);
    s.running = runLoad(s).then(function () { return finish(s, true); }, function (err) {
      warn('refresh failed', err);
      return finish(s, false);
    });
    return s.running;
  }

  function finish(s, ok) {
    if (s.detached) return Promise.resolve(false);
    setPhase(s, ok ? 'done' : 'failed');
    s.ui.status.textContent = ok ? 'Updated' : 'Could not refresh. Pull to try again.';
    var flare = HM.enabled() ? DONE_MS : 0;
    return wait(flare).then(function () {
      var back = glide(s, 0);
      var rowsMs = ok ? dropRows(s) : 0;
      return Promise.all([back, wait(rowsMs)]);
    }).then(function () {
      if (s.detached) return false;
      setPhase(s, 'idle');
      draw(s, 0);
      s.running = null;
      return ok;
    });
  }

  /* ---------- the finger (touch) and, on a computer, the mouse ---------- */

  function atTop(s) {
    var sc = s.scroller;
    var top = (sc === document.scrollingElement || sc === document.documentElement || sc === document.body)
      ? (window.scrollY || sc.scrollTop || 0) : sc.scrollTop;
    return top <= 0;
  }

  function allowed(s) {
    if (s.phase !== 'idle') return false;
    if (document.body.classList.contains('is-locked-scroll')) return false;
    if (s.root.closest('[hidden], .is-behind')) return false;
    if (typeof s.opts.when === 'function') {
      try { if (s.opts.when() === false) return false; } catch (e) { warn('when() failed', e); return false; }
    }
    return atTop(s);
  }

  function begin(s, x, y) {
    if (!allowed(s)) { s.track = null; return; }
    s.track = { x: x, y: y, axis: '' };
  }

  /* Returns true while this gesture is a pull (the caller then stops the page scrolling). */
  function move(s, x, y) {
    var t = s.track;
    if (!t) return false;
    var dx = x - t.x;
    var dy = y - t.y;
    if (!t.axis) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return false;
      t.axis = (dy > 0 && Math.abs(dy) > Math.abs(dx)) ? 'pull' : 'other';
      if (t.axis === 'pull') { t.y = y - SLOP; dy = SLOP; setPhase(s, 'pull'); }
    }
    if (t.axis !== 'pull') return false;
    draw(s, band(Math.max(0, dy - SLOP)));
    return true;
  }

  function end(s) {
    var t = s.track;
    s.track = null;
    if (!t || t.axis !== 'pull' || s.phase !== 'pull') return;
    if (s.y >= ARM_AT) { refresh(s); return; }
    setPhase(s, 'idle');
    glide(s, 0);
  }

  function listen(s) {
    var root = s.root;
    function first(e) { return e.touches && e.touches[0]; }
    var onStart = function (e) { var f = first(e); if (f && e.touches.length === 1) begin(s, f.clientX, f.clientY); };
    var onMove = function (e) {
      var f = first(e);
      if (f && move(s, f.clientX, f.clientY) && e.cancelable) e.preventDefault();
    };
    var onEnd = function () { end(s); };
    var onDown = function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      begin(s, e.clientX, e.clientY);
      if (s.track) s.track.mouse = true;
    };
    var onPMove = function (e) {
      if (!s.track || !s.track.mouse) return;
      if (move(s, e.clientX, e.clientY)) { s.dragged = true; e.preventDefault(); }
    };
    var onUp = function () { if (s.track && s.track.mouse) end(s); };
    /* A mouse pull ends with a click on whatever is under it: swallow that one click. */
    var onClick = function (e) { if (s.dragged) { s.dragged = false; e.preventDefault(); e.stopPropagation(); } };
    root.addEventListener('touchstart', onStart, { passive: true });
    root.addEventListener('touchmove', onMove, { passive: false });
    root.addEventListener('touchend', onEnd);
    root.addEventListener('touchcancel', onEnd);
    root.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onPMove);
    window.addEventListener('pointerup', onUp);
    root.addEventListener('click', onClick, true);
    return function () {
      root.removeEventListener('touchstart', onStart);
      root.removeEventListener('touchmove', onMove);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', onEnd);
      root.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onPMove);
      window.removeEventListener('pointerup', onUp);
      root.removeEventListener('click', onClick, true);
    };
  }

  /* ---------- the scripted pull (demo and Replay) ---------- */

  function demoPull(s) {
    if (s.phase !== 'idle') return s.running || Promise.resolve();
    if (!HM.enabled()) return refresh(s);
    setPhase(s, 'pull');
    return new Promise(function (res) {
      var t0 = performance.now();
      function frame(now) {
        if (s.detached) { res(); return; }
        var k = clamp01((now - t0) / DEMO_PULL_MS);
        var eased = 1 - Math.pow(1 - k, 3);
        draw(s, band(eased * 150));
        if (k < 1) requestAnimationFrame(frame);
        else res();
      }
      requestAnimationFrame(frame);
    }).then(function () { return refresh(s); });
  }

  /* ---------- attach / detach ---------- */

  function detach(s) {
    if (!s || s.detached) return;
    s.detached = true;
    s.unlisten();
    clearTimeout(s.rowTimer);
    s.content.classList.remove(P + 'glide');
    s.content.style.transform = '';
    [s.ui.well, s.ui.status].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    if (states) states.delete(s.root);
    var anyLeft = document.querySelector('.' + P + 'well.is-fixed');
    if (!anyLeft) document.documentElement.classList.remove(P + 'on');
  }

  function attach(root, opts) {
    var scroller = opts.scroller ? (typeof opts.scroller === 'string' ? document.querySelector(opts.scroller) : opts.scroller) : null;
    var fixed = !scroller && !opts.host;
    var host = opts.host
      ? (typeof opts.host === 'string' ? document.querySelector(opts.host) : opts.host)
      : (scroller ? scroller.parentElement : document.body);
    if (!host) { warn('no host for the spark'); return null; }
    var s = {
      root: root,
      content: opts.content ? (root.querySelector(opts.content) || root) : root,
      scroller: scroller || document.scrollingElement || document.documentElement,
      opts: opts,
      ui: buildWell(host, fixed),
      phase: 'idle',
      y: 0,
      track: null,
      running: null,
      detached: false
    };
    s.content.classList.add(P + 'content');
    s.unlisten = listen(s);
    if (fixed) document.documentElement.classList.add(P + 'on');
    setPhase(s, 'idle');
    draw(s, 0);
    if (states) states.set(root, s);
    return s;
  }

  function controller(s) {
    return Object.freeze({
      refresh: function () { return refresh(s); },
      detach: function () { detach(s); }
    });
  }

  function play(root, opts) {
    if (!root || !root.nodeType) { warn('needs an element to pull'); return null; }
    var o = opts || {};
    var s = states && states.get(root);
    if (o.action === 'detach') { detach(s); return null; }
    if (!s) s = attach(root, Object.assign({}, o, { action: undefined }));
    else if (!o.action) s.opts = Object.assign({}, s.opts, o);
    if (!s) return null;
    if (o.action === 'refresh') return refresh(s).then(function () { return controller(s); });
    if (o.action === 'demo') return demoPull(s).then(function () { return controller(s); });
    return controller(s);
  }

  /* Demo page: every [data-pr-demo] stage is a little scrolling screen with a scripted pull. */
  function demo(doc) {
    var stages = (doc || document).querySelectorAll('[data-pr-demo]');
    Array.prototype.forEach.call(stages, function (stage, i) {
      var scroller = stage.querySelector('[data-pr-scroll]');
      if (!scroller) return;
      var o = { scroller: scroller, host: stage.querySelector('[data-pr-host]') || stage, content: '[data-pr-content]' };
      var s = states && states.get(scroller);
      if (!s) play(scroller, o);
      if (scroller.scrollTop) scroller.scrollTop = 0;
      /* Replay during a run waits for it to settle back to rest, then pulls again from there,
         so every pull starts and ends with the header in the same resting place. */
      var pull = function () { play(scroller, { action: 'demo' }); };
      setTimeout(function () {
        var now = states && states.get(scroller);
        if (now && now.running) now.running.then(function () { setTimeout(pull, 200); });
        else pull();
      }, 200 + i * 300);
    });
  }

  HM.register(NAME, { play: play, demo: demo });
})();

/* Screen transitions, the in-page part (Floodlight II). js/page-transition.js owns the moves
   between pages (view transitions, drawn in css/havoc-motion.css); this plays the entry on the
   page that arrives: the hero scene drifts in, the big title slides up and the first rows
   rise one after another. Going back (pop, tab-prev, morph-back) plays it the other way.
   HM.play('screen-transitions', el, { dir: 'forward' | 'back', withRoot }) plays it on el
   (default: main). Motion off or reduced motion: nothing moves. */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) return;

  var NAME = 'screen-transitions';
  var ANIM_ID = 'm-st';

  /* timings (ms), the CSS keeps the view-transition ones in step */
  var ROOT_IN_MS = 280;
  var ROOT_DELAY_MS = 60;
  var HERO_MS = 600;
  var TITLE_MS = 420;
  var TITLE_DELAY_MS = 60;
  var ROW_MS = 300;
  var ROW_DELAY_MS = 100;
  var ROW_STEP_MS = 40;
  var MAX_ROWS = 6;
  var EASE_EXPO = 'cubic-bezier(.16, 1, .3, 1)';
  var EASE_QUART = 'cubic-bezier(.25, 1, .5, 1)';

  /* What moves, first match wins. data-st-* lets a screen point at its own parts. */
  var HERO_SEL = ['[data-st-hero]', '.take-hero .scene-media', '.k-hero-media', '.cover-shots',
    '.duel-hero .poster-side', '.title-card .badge-metal', '.scene-media'];
  var TITLE_SEL = ['[data-st-title]', '.take-title', '.k-hero-title', '.k-title', '.cover-title .t-hero',
    '.duel-hero .poster-scores', '.title-card .t-display', 'h1'];
  var ROW_SEL = '[data-st-row], .k-row, .k-section, .card';
  var ROOT_SEL = '[data-st-root]';


  function warn(msg, err) { if (window.console && console.warn) console.warn('[HM] ' + NAME + ': ' + msg, err || ''); }
  function normDir(dir) { return dir === 'back' ? 'back' : 'forward'; }
  function toEl(target) {
    if (!target) return null;
    if (typeof target === 'string') { try { return document.querySelector(target); } catch (e) { return null; } }
    return target.nodeType === 1 ? target : null;
  }

  /* ---------- finding the parts ---------- */

  /* The screen in front: [data-st-root], the top layer of index.html, a kit page, or <main>. */
  function findRoot() {
    var marked = document.querySelector(ROOT_SEL);
    if (marked) return marked;
    var top = document.body && document.body.getAttribute('data-top');
    var layer = top && document.getElementById('layer-' + top);
    if (layer && !layer.hidden) return layer;
    return document.querySelector('.k-page') || document.querySelector('main') || document.body;
  }

  function visible(el) {
    if (!el || el.closest('[hidden]')) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
  }

  function firstMatch(root, list) {
    for (var i = 0; i < list.length; i++) {
      var found = Array.prototype.filter.call(root.querySelectorAll(list[i]), visible);
      if (found.length) return found;
    }
    return [];
  }

  function parts(root) {
    var hero = firstMatch(root, HERO_SEL);
    var title = firstMatch(root, TITLE_SEL).slice(0, 1);
    var taken = hero.concat(title);
    var rows = Array.prototype.filter.call(root.querySelectorAll(ROW_SEL), function (el) {
      if (!visible(el)) return false;
      /* skip a row that holds the hero or title, or sits inside them or inside another row */
      return !taken.some(function (t) { return el.contains(t) || t.contains(el); });
    });
    rows = rows.filter(function (el) { return !rows.some(function (o) { return o !== el && o.contains(el); }); });
    return { hero: hero, title: title, rows: rows.slice(0, MAX_ROWS) };
  }

  /* ---------- the entry, on the live screen (inside the new view-transition picture too) ---------- */

  function stop(root) {
    if (!root || typeof root.getAnimations !== 'function') return;
    root.getAnimations({ subtree: true }).forEach(function (a) { if (a.id === ANIM_ID) a.cancel(); });
  }

  function run(el, frames, opts) {
    if (!el || typeof el.animate !== 'function') return null;
    try {
      var a = el.animate(frames, Object.assign({ fill: 'backwards' }, opts));
      a.id = ANIM_ID;
      return a;
    } catch (e) { warn('animate failed', e); return null; }
  }

  /* withRoot: also fade and push the whole screen (the fallback, when no view transition does it) */
  function entry(root, dir, withRoot) {
    var el = toEl(root) || findRoot();
    if (!el) return Promise.resolve(null);
    stop(el);
    if (!HM.enabled()) return Promise.resolve(el);
    var back = normDir(dir) === 'back';
    var p = parts(el);
    var anims = [];
    if (withRoot) {
      anims.push(run(el, back
        ? [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }],
      { duration: ROOT_IN_MS, delay: ROOT_DELAY_MS, easing: EASE_EXPO }));
    }
    p.hero.forEach(function (h) {
      anims.push(run(h, back
        ? [{ transform: 'translateY(-28px) scale(1.04)' }, { transform: 'none' }]
        : [{ transform: 'translateY(40px) scale(1.06)' }, { transform: 'none' }],
      { duration: HERO_MS, easing: EASE_EXPO }));
    });
    p.title.forEach(function (t) {
      anims.push(run(t, back
        ? [{ opacity: 0, transform: 'translateY(-20px)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: 'translateY(32px)' }, { opacity: 1, transform: 'none' }],
      { duration: TITLE_MS, delay: TITLE_DELAY_MS, easing: EASE_EXPO }));
    });
    /* going back the rows come in from the bottom up */
    var rows = back ? p.rows.slice().reverse() : p.rows;
    rows.forEach(function (r, i) {
      anims.push(run(r, back
        ? [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
      { duration: ROW_MS, delay: ROW_DELAY_MS + i * ROW_STEP_MS, easing: EASE_QUART }));
    });
    var done = anims.filter(Boolean).map(function (a) { return a.finished.then(null, function () {}); });
    return Promise.all(done).then(function () { return el; });
  }

  /* The arrival: page-transition.js names the move it played (BroteinTransition.kind). */
  var BACK_KINDS = { pop: true, 'tab-prev': true, 'morph-back': true };
  function arrive(kind) {
    if (!kind || !HM.enabled()) return;
    entry(findRoot(), BACK_KINDS[kind] ? 'back' : 'forward', false);
  }
  function wireArrival() {
    var bt = window.BroteinTransition;
    if (bt && bt.kind) { arrive(bt.kind); return; }
    window.addEventListener('brotein-transition', function (e) { arrive(e.detail && e.detail.kind); }, { once: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireArrival);
  else wireArrival();

  HM.register(NAME, {
    play: function (el, opts) {
      var o = opts || {};
      return entry(toEl(el) || findRoot(), o.dir, !!o.withRoot);
    }
  });
})();

/* Every page: the press, switch, chip, skeleton, toast and sheet-drag motion. */
(function () {
  'use strict';
  function wire() { if (window.HM && window.HM.get('micro')) window.HM.play('micro', document, { kind: 'wire' }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();

/* HavocCrack: the break for the big moments, callable from any page.
   HavocCrack.play({ kind, kicker, title, value, line, impact, shareText, share, rank, color, seed,
                     screen, onClose })
     kind:   'pb'        personal best   -> shatter 'glass' (Obsidian punch / Floodlight glass, taking turns)
             'rank'      rank up         -> shatter 'lightning', coloured by opts.rank (the NEW rank key)
             'duel'      duel won        -> shatter 'forge', blue
             'duel-lost' duel lost       -> shatter 'forge', red/amber lava (no Share)
             'milestone' 25, 50, 75 ...  -> shatter 'implosion', always at the centre of the screen
             anything else plays as 'pb'.
     impact: { x, y } in viewport px, or an element (the break starts at its centre); default the
             middle of the screen. Ignored for 'milestone'.
     screen: the element that breaks; default the whole page as it is on screen.
   Loads js/motion/shatter-core.js and only the effect the moment needs, the first time. If they
   cannot load (or the effect fails before anything shows), the old crack (crack-geometry.js +
   crack.js) plays instead. Reduced motion: the result card fades in, nothing breaks.
   HavocCrack.load(kind) -> Promise<boolean>: true when something can show for that kind (no kind:
   the shared core). Returns a promise that resolves when the card has settled; never rejects. */
(function () {
  'use strict';

  var LEGACY = ['/js/motion/crack-geometry.js?v=1', '/js/motion/crack.js?v=2'];
  var CORE = ['/js/motion/shatter-core.js?v=2'];
  var EFFECT_FILES = {
    glass: ['/js/motion/shatter-glass.js?v=2'],
    lightning: ['/js/motion/shatter-lightning.js?v=1'],
    forge: ['/js/motion/shatter-forge-paint.js?v=1', '/js/motion/shatter-forge.js?v=1'],
    implosion: ['/js/motion/shatter-implosion.js?v=1']
  };
  /* kind -> [shatter effect, the old crack's kind for the fallback, tone] */
  var ROUTE = {
    pb: ['glass', 'pb', ''],
    rank: ['lightning', 'rank', ''],
    duel: ['forge', 'duel', 'win'],
    'duel-lost': ['forge', 'duel', 'loss'],
    milestone: ['implosion', 'pb', '']
  };
  var STILL_META = { name: 'still', budget: 2500, centered: false };
  var files = {};

  function warn(msg, err) { if (window.console && console.warn) console.warn('[HavocCrack] ' + msg, err || ''); }

  /* one promise a file; a failure removes the tag and clears it, so a later call can retry */
  function loadOne(src) {
    if (!files[src]) {
      files[src] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src;
        s.async = false;
        s.onload = function () { resolve(); };
        s.onerror = function () { delete files[src]; s.remove(); reject(new Error('could not load ' + src)); };
        document.head.appendChild(s);
      });
    }
    return files[src];
  }
  function loadAll(list) {
    return list.reduce(function (chain, src) { return chain.then(function () { return loadOne(src); }); }, Promise.resolve());
  }

  function motionOn() { return !(window.HM && typeof window.HM.enabled === 'function') || window.HM.enabled(); }
  function routeOf(kind) { return ROUTE[kind] ? kind : 'pb'; }

  function loadLegacy() {
    if (window.HM && window.HM.get('crack')) return Promise.resolve(true);
    var geo = window.HAVOC_CRACK_GEO ? Promise.resolve() : loadOne(LEGACY[0]);
    return geo.then(function () { return loadOne(LEGACY[1]); })
      .then(function () { return Boolean(window.HM && window.HM.get('crack')); })
      .catch(function (e) { warn('old crack not loaded', e); return false; });
  }
  function loadCore() {
    if (window.HAVOC_SHATTER) return Promise.resolve(true);
    return loadAll(CORE).then(function () { return Boolean(window.HAVOC_SHATTER); });
  }
  /* the effect for a kind (just the core under reduced motion: the card only fades in) */
  function loadShatter(kind) {
    var effect = ROUTE[kind][0];
    return loadCore().then(function (ok) {
      if (!ok) return false;
      if (!motionOn() || window.HAVOC_SHATTER.get(effect)) return true;
      return loadAll(EFFECT_FILES[effect]).then(function () { return Boolean(window.HAVOC_SHATTER.get(effect)); });
    });
  }
  function load(kind) {
    var ready = kind ? loadShatter(routeOf(kind)) : loadCore();
    return ready.catch(function (e) { warn('shatter not loaded', e); return false; })
      .then(function (ok) { return ok || loadLegacy(); });
  }

  function impactOf(target) {
    if (!target) return null;
    if (target.nodeType === 1) {
      var r = target.getBoundingClientRect();
      if (!r.width && !r.height) return null;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return isFinite(target.x) && isFinite(target.y) ? { x: Number(target.x), y: Number(target.y) } : null;
  }

  function optsFor(kind, o, impact) {
    var route = ROUTE[kind];
    var out = {
      kind: kind, kicker: o.kicker, title: o.title, value: o.value, line: o.line,
      impact: kind === 'milestone' ? { x: window.innerWidth / 2, y: window.innerHeight / 2 } : impact,
      seed: o.seed, shareText: o.shareText, onShare: o.onShare, onClose: o.onClose,
      share: kind === 'duel-lost' ? false : o.share
    };
    if (route[2]) out.tone = route[2];
    if (o.rank) out.rank = String(o.rank);
    if (o.color) out.color = o.color;
    if (o.variant) out.variant = o.variant;   /* 'glass' only: force obsidian or floodlight */
    return out;
  }

  function playLegacy(kind, o, impact, screen) {
    return loadLegacy().then(function (ok) {
      if (!ok) return null;
      return window.HM.play('crack', screen, {
        kind: ROUTE[kind][1], kicker: o.kicker, title: o.title, value: o.value, line: o.line,
        impact: impact, seed: o.seed, shareText: o.shareText, share: kind === 'duel-lost' ? false : o.share,
        onShare: o.onShare, onClose: o.onClose
      });
    });
  }

  function playShatter(kind, opts, screen) {
    var S = window.HAVOC_SHATTER;
    if (motionOn()) return S.play(ROUTE[kind][0], screen, opts);
    return S.lib.useCss(S.CSS).then(function () { return S.lib.createRun(screen, opts, STILL_META).still(); });
  }

  function play(opts) {
    var o = opts || {};
    var kind = routeOf(o.kind);
    var impact = impactOf(o.impact);   /* read now: the element may move while the files load */
    var screen = o.screen || document.body;
    var shatterOpts = optsFor(kind, o, impact);
    var fallback = function () { return playLegacy(kind, o, kind === 'milestone' ? shatterOpts.impact : impact, screen); };
    return loadShatter(kind).catch(function (e) { warn('shatter not loaded', e); return false; })
      .then(function (ok) {
        if (!ok) return fallback();
        return playShatter(kind, shatterOpts, screen).catch(function (e) {
          if (!e || !e.beforeBegin) throw e;
          warn(ROUTE[kind][0] + ' could not start; playing the old crack', e);
          return fallback();
        });
      })
      .catch(function (e) { warn('play failed', e); return null; });
  }

  window.HavocCrack = Object.freeze({ play: play, load: load });
})();
