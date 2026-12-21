/* No page zoom, on every page (stamped head; 404 and offline load it by hand).
   The viewport meta says maximum-scale=1, user-scalable=no, which the home-screen app and
   Android follow, and which stops iOS zooming into a focused field (inputs are also 16px or
   more, css/havoc.css section 7). Safari tabs on iOS ignore it for pinches, so the pinch itself
   is cancelled here: Safari's own gesture events, and a touchmove with two or more fingers.
   Double-tap zoom is off through touch-action: manipulation (css/havoc.css); as a guard for
   Safari tabs, a second tap within DOUBLE_TAP_MS on plain page (not on anything you can press,
   type in or drag) is cancelled too.
   What still works: one-finger scrolling and momentum, sliders, text selection, taps on
   controls, and the gym map's and the picture editor's pinch (Leaflet and .pic-stage read the
   touches on their own box before they reach the document; only the browser's page zoom is
   cancelled). */
(function () {
  'use strict';
  var MULTI_TOUCH = 2;
  var DOUBLE_TAP_MS = 300;
  var PRESSABLE = 'a, button, input, select, textarea, label, summary, [role], [tabindex], [data-tick], ' +
    '[data-step], [data-day], [data-act], [data-duel-act], .leaflet-container, .pic-stage';
  var lastTap = 0;

  function cancel(e) { if (e.cancelable) e.preventDefault(); }
  function cancelPinch(e) {
    if (e.touches && e.touches.length >= MULTI_TOUCH) cancel(e);
  }
  function onPlainPage(target) {
    var el = target && target.nodeType === 1 ? target : (target && target.parentElement);
    return !el || !el.closest || !el.closest(PRESSABLE);
  }
  function guardDoubleTap(e) {
    if (e.touches && e.touches.length) return;   // another finger is still down
    var now = Date.now();
    var quick = now - lastTap < DOUBLE_TAP_MS;
    lastTap = now;
    if (quick && onPlainPage(e.target)) cancel(e);
  }

  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
    document.addEventListener(type, cancel, { passive: false });
  });
  document.addEventListener('touchmove', cancelPinch, { passive: false });
  document.addEventListener('touchend', guardDoubleTap, { passive: false });
}());
