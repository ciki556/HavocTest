/* No page zoom, on every page (stamped head; 404 and offline load it by hand).
   The viewport meta says maximum-scale=1, user-scalable=no, which the home-screen app and
   Android follow, and which stops iOS zooming into a focused field. Safari tabs on iOS ignore
   it for pinches, so the pinch itself is cancelled here: Safari's own gesture events, and a
   touchmove with two or more fingers. Double-tap zoom is off through touch-action: manipulation
   on html (css/havoc.css).
   What still works: one-finger scrolling and momentum, sliders, text selection, and the gym
   map's pinch (Leaflet reads the touches on its own box before they reach the document and
   zooms the map; only the browser's page zoom is cancelled). */
(function () {
  'use strict';
  var MULTI_TOUCH = 2;

  function cancel(e) { if (e.cancelable) e.preventDefault(); }
  function cancelPinch(e) {
    if (e.touches && e.touches.length >= MULTI_TOUCH) cancel(e);
  }

  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
    document.addEventListener(type, cancel, { passive: false });
  });
  document.addEventListener('touchmove', cancelPinch, { passive: false });
}());
