/* Screen lock for the one-screen pages (the intro steps, 404, offline).
   Does nothing unless <html data-screen="one">. While the content fits above the page's fixed
   bottom bar (or the window), html gets .is-screen-locked (css/havoc.css: no scroll, no
   rubber-band). It unlocks by itself when the content does not fit (small phone, large text,
   a longer language) and while a field has focus or the keyboard is open, so the field can be
   scrolled into view. Pinch zoom is blocked on every page by js/no-zoom.js.
   Public: window.HavocScreen.check(). */
(function () {
  'use strict';
  var root = document.documentElement;
  if (root.getAttribute('data-screen') !== 'one') return;

  var LOCKED = 'is-screen-locked';
  var FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
  var BAR = '[data-screen-bar], .intro-bar-in';
  var KEYBOARD_RATIO = 0.85;   // the visual viewport below this share of the window: keyboard open
  var REFOCUS_MS = 300;        // after a field loses focus, wait for the keyboard to close
  var SLACK_PX = 1;            // rounding
  var typing = false;
  var queued = false;
  var refocusTimer = 0;

  function isFixed(el) { return getComputedStyle(el).position === 'fixed'; }

  function barTop(main) {
    var bar = main.querySelector(BAR);
    if (!bar) return innerHeight;
    var box = bar.getBoundingClientRect();
    return box.height > 0 ? Math.min(box.top, innerHeight) : innerHeight;
  }

  /* The lowest point of main's visible content, skipping fixed layers (the bar itself). */
  function contentBottom(main) {
    var bottom = 0;
    var walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (el) { return isFixed(el) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }
    });
    for (var el = walker.nextNode(); el; el = walker.nextNode()) {
      var box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) bottom = Math.max(bottom, box.bottom);
    }
    return bottom;
  }

  function keyboardOpen() {
    var vv = window.visualViewport;
    return !!vv && vv.height < innerHeight * KEYBOARD_RATIO;
  }

  function fits() {
    var main = document.querySelector('main');
    if (!main || typing || keyboardOpen()) return false;
    if (root.scrollWidth > innerWidth + SLACK_PX) return false;
    return contentBottom(main) <= barTop(main) + SLACK_PX;
  }

  function check() {
    queued = false;
    var lock = fits();
    if (lock === root.classList.contains(LOCKED)) return;
    root.classList.toggle(LOCKED, lock);
    if (lock && (scrollX || scrollY)) toTop();
  }

  /* html has scroll-behavior: smooth; the jump back is never animated. */
  function toTop() {
    try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (err) { window.scrollTo(0, 0); }
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  }

  function onFocusIn(e) {
    if (!e.target.matches || !e.target.matches(FIELD)) return;
    clearTimeout(refocusTimer);
    typing = true;
    root.classList.remove(LOCKED);
  }

  function onFocusOut() {
    clearTimeout(refocusTimer);
    refocusTimer = setTimeout(function () {
      var active = document.activeElement;
      typing = !!(active && active.matches && active.matches(FIELD));
      check();
    }, REFOCUS_MS);
  }

  /* main has a min-height of the window, so it does not resize when its content grows (a late
     font, a card drawn after the first check): its children are watched too. */
  function watchMain() {
    var main = document.querySelector('main');
    if (!main) return;
    var sizes = window.ResizeObserver ? new ResizeObserver(queue) : null;
    function watchChildren() {
      if (!sizes) return;
      sizes.observe(main);
      for (var i = 0; i < main.children.length; i++) sizes.observe(main.children[i]);
    }
    watchChildren();
    if (window.MutationObserver) {
      new MutationObserver(function () { watchChildren(); queue(); }).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    }
  }

  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  window.addEventListener('resize', queue);
  window.addEventListener('orientationchange', queue);
  window.addEventListener('load', queue);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', queue);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queue, function () {});
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { watchMain(); queue(); });
  } else {
    watchMain();
    queue();
  }

  window.HavocScreen = { check: check };
}());
