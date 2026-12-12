/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/streak-ignite.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* streak-ignite (Floodlight II): the streak flame lights when the workout is finished.
   Morning count: today only counts once the workout is done, so this plays once, on finish.

   HM.play('streak-ignite', root, { from: 29, to: 30 })
     root: an element holding the streak count ([data-streak-num]) and the 10-day film
           (HavocUI.filmstrip, or the mockup's .film-frames), e.g. Home B's reel card or the
           finish screen's streak block. An optional [data-streak-flame] icon grows.
     to:   the new streak; default the number already shown in the count.
     from: the morning streak; default to - 1.
     fast: true right after the Finish tap: shorter waits, the new number lands in under 1s.
   Render the END state first (take-done / finish markup), then call play: the module shows
   the morning number and an ember for a moment and lights it up. If today's film frame is
   still "todo", it is turned into a trained frame. Motion off or reduced motion: the end
   state is shown at once. Returns a promise that resolves when the run is over (~1.3s). */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[streak-ignite] motion-core.js must load first'); return; }

  var NAME = 'streak-ignite';
  var P = 'm-streak-ignite-';
  var RUN_MS = 1340;          // longest piece: sparks end at 480 + 110 + 700 ms, number roll at 600 + 140 + 460
  var SLIDE_MS = 520;         // matches --m-si-slide
  var FAST_RUN_MS = 1020;     // fast: sparks end at 200 + 110 + 700 ms, number roll at 250 + 140 + 460
  var FAST_SLIDE_MS = 320;    // matches the fast --m-si-slide
  var NUM_SEL = '.reel-count b, .streak-top .t-display, [data-streak-num]';
  /* the mockup's film (.film-frame) and the kit's (HavocUI.filmstrip: .k-film > .k-film-frame) */
  var FRAME_SEL = '.film-frame, .k-film-frame';
  var FLAME_SEL = '.reel-count > .ic, .streak-top .big .ic, [data-streak-flame]';
  var FLAME_PATH = 'M12 2c.5 3.5 5.5 6 5.5 11.5A5.5 5.5 0 0 1 12 22a5.5 5.5 0 0 1-5.5-5.5c0-2.6 1.4-4.3 2.5-5.3 0 1.8.8 3 2 3.3C10.5 11 11.5 6.5 12 2z';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  /* Sparks: [x px, y px, delay ms]. Thrown up and out, a little uneven so it reads as fire. */
  var SPARKS = [[-14, -26, 0], [12, -30, 30], [-6, -36, 60], [18, -16, 20], [-19, -12, 50], [4, -40, 90], [9, -22, 110]];

  var runs = typeof WeakMap === 'function' ? new WeakMap() : null;

  function el(tag, cls) {
    var node = document.createElement(tag);
    node.className = cls;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function flameSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', FLAME_PATH);
    svg.appendChild(path);
    return svg;
  }

  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function readNum(node) {
    var n = node ? parseInt(String(node.textContent).replace(/[^0-9]/g, ''), 10) : NaN;
    return isFinite(n) ? n : null;
  }

  /* Today's frame: the one marked "Now", else the last frame. */
  function todayFrame(root) {
    var frames = root.querySelectorAll(FRAME_SEL);
    return root.querySelector('.film-frame.is-now, .k-film-frame.is-now') || (frames.length ? frames[frames.length - 1] : null);
  }

  /* End state for today's frame: trained, with a flame (the morning markup has a play icon). */
  function lightFrame(frame) {
    if (!frame || frame.classList.contains('is-trained')) return;
    frame.classList.remove('is-todo');
    frame.classList.add('is-trained');
    var now = frame.querySelector('.now');
    if (now) frame.replaceChild(flameSvg(), now);
    else if (!frame.querySelector('.ic')) frame.insertBefore(flameSvg(), frame.querySelector('i'));
    var label = frame.getAttribute('aria-label');
    if (label) frame.setAttribute('aria-label', label.replace(/: todo$/, ': trained'));
  }

  /* Takes away everything a run added and leaves the plain end state. */
  function cleanUp(root, parts) {
    root.classList.remove(P + 'run', P + 'sliding', P + 'fast');
    parts.added.forEach(function (node) { if (node.parentNode) node.parentNode.removeChild(node); });
    if (parts.frame) parts.frame.classList.remove(P + 'frame');
    if (parts.flame) parts.flame.classList.remove(P + 'flame');
    if (parts.flameWrap) parts.flameWrap.classList.remove(P + 'flame-wrap');
    if (parts.strip) parts.strip.style.removeProperty('--m-si-shift');
    if (parts.num) {
      parts.num.classList.remove(P + 'num');
      parts.num.textContent = fmt(parts.to);
    }
  }

  function stopRun(root) {
    var prev = runs && runs.get(root);
    if (!prev) return;
    clearTimeout(prev.timer);
    clearTimeout(prev.slideTimer);
    cleanUp(root, prev);
    prev.resolve();
    runs.delete(root);
  }

  function rollNumber(num, from, to, added) {
    num.textContent = '';
    num.classList.add(P + 'num');
    var oldN = el('span', P + 'old');
    oldN.textContent = fmt(from);
    var newN = document.createElement('span');
    newN.className = P + 'new';
    newN.textContent = fmt(to);
    num.appendChild(oldN);
    num.appendChild(newN);
    added.push(oldN, newN);
  }

  function addSparks(frame, added) {
    SPARKS.forEach(function (s) {
      var spark = el('span', P + 'spark');
      spark.style.setProperty('--m-si-x', s[0] + 'px');
      spark.style.setProperty('--m-si-y', s[1] + 'px');
      spark.style.setProperty('--m-si-d', s[2] + 'ms');
      frame.appendChild(spark);
      added.push(spark);
    });
  }

  function play(target, opts) {
    var root = target && target.nodeType === 1 ? target : null;
    if (!root) { console.warn('[HM] streak-ignite: no element to play on'); return Promise.resolve(null); }
    var o = opts || {};
    stopRun(root);

    var num = root.querySelector(NUM_SEL);
    var shown = readNum(num);
    var to = isFinite(o.to) ? Number(o.to) : (shown != null ? shown : 1);
    var from = isFinite(o.from) ? Number(o.from) : Math.max(0, to - 1);
    var frame = todayFrame(root);
    lightFrame(frame);

    if (!HM.enabled()) {
      if (num) num.textContent = fmt(to);
      return Promise.resolve(root);
    }

    var parts = { added: [], to: to, num: num, frame: frame, strip: root.querySelector('.film-frames, .k-film'), flame: root.querySelector(FLAME_SEL), flameWrap: null };

    /* 1. film: one frame's width (plus the gap) to the right, then home to today */
    if (parts.strip && frame) {
      var gap = parseFloat(getComputedStyle(parts.strip).columnGap) || 0;
      parts.strip.style.setProperty('--m-si-shift', Math.round(frame.getBoundingClientRect().width + gap) + 'px');
    }
    /* 2. today's frame: cover, ember, halo, sparks */
    if (frame) {
      frame.classList.add(P + 'frame');
      var cover = el('span', P + 'cover');
      var ember = el('span', P + 'ember');
      var halo = el('span', P + 'halo');
      frame.insertBefore(cover, frame.firstChild);
      frame.appendChild(ember);
      frame.appendChild(halo);
      parts.added.push(cover, ember, halo);
      addSparks(frame, parts.added);
    }
    /* 3. the big flame and the number */
    if (parts.flame) {
      parts.flame.classList.add(P + 'flame');
      var wrap = parts.flame.parentNode;
      if (wrap && wrap !== root && wrap.children.length === 1) {
        /* the finish screen wraps its flame in its own span: the halo can sit behind it */
        wrap.classList.add(P + 'flame-wrap');
        var bigHalo = el('span', P + 'halo');
        wrap.insertBefore(bigHalo, parts.flame);
        parts.flameWrap = wrap;
        parts.added.push(bigHalo);
      }
    }
    if (num) {
      if (to - from === 1 || to === from) rollNumber(num, from, to, parts.added);
      else HM.countUp(num, from, to, 600);
    }

    void root.offsetWidth; // restart the CSS animations on a replay
    root.classList.toggle(P + 'fast', Boolean(o.fast));
    root.classList.add(P + 'run', P + 'sliding');
    var slideMs = o.fast ? FAST_SLIDE_MS : SLIDE_MS;
    var runMs = o.fast ? FAST_RUN_MS : RUN_MS;

    return new Promise(function (resolve) {
      parts.resolve = function () { resolve(root); };
      parts.slideTimer = setTimeout(function () { root.classList.remove(P + 'sliding'); }, slideMs);
      parts.timer = setTimeout(function () {
        cleanUp(root, parts);
        if (runs) runs.delete(root);
        resolve(root);
      }, runMs);
      if (runs) runs.set(root, parts);
    });
  }

  /* Demo page: every [data-streak-ignite] block plays, with its own from / to. */
  function demo(doc) {
    var scope = doc && doc.querySelectorAll ? doc : document;
    var roots = scope.querySelectorAll('[data-streak-ignite]');
    return Promise.all(Array.prototype.map.call(roots, function (r) {
      var to = parseInt(r.getAttribute('data-to'), 10);
      var from = parseInt(r.getAttribute('data-from'), 10);
      return play(r, { to: isFinite(to) ? to : undefined, from: isFinite(from) ? from : undefined });
    }));
  }

  HM.register(NAME, { play: play, demo: demo });
})();
