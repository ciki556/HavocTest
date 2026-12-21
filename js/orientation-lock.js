/* Portrait only (PLAN 0A, Andrija's answer 6: lock rotation). Stamped head; 404 and offline load
   it by hand.
   - The home-screen app asks the browser to lock portrait (screen.orientation.lock works only
     where the browser allows it, mostly installed Android apps; manifest.json also says
     "orientation": "portrait"). A refusal is expected and ignored.
   - iOS cannot be locked from a web page, so on a phone held sideways html gets .is-landscape and
     a cover (.k-upright, styled in css/havoc.css section 7) asks to turn the phone upright.
     The cover only shows on touch phones (the CSS checks hover: none and the small side), never
     on a desktop window that happens to be wide. */
(function () {
  'use strict';
  var CLASS = 'is-landscape';
  var TITLE = 'Turn your phone upright';
  var SUB = 'HAVOC is made for portrait.';
  var PHONE_ICON = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" ' +
    'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/></svg>';

  function t(text) {
    var i18n = window.BroteinI18n;
    return i18n && typeof i18n.t === 'function' ? i18n.t(text) : text;
  }

  function standalone() {
    try {
      return window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    } catch (e) { return false; }
  }

  function lockPortrait() {
    var so = window.screen && window.screen.orientation;
    if (!standalone() || !so || typeof so.lock !== 'function') return;
    try {
      var p = so.lock('portrait');
      if (p && typeof p.catch === 'function') p.catch(function () { /* not allowed here: the cover covers it */ });
    } catch (e) { /* not allowed here */ }
  }

  /* The device says sideways AND the page is wider than tall. The device's word keeps a portrait
     phone with the keyboard open (a short layout viewport) from reading as sideways (C6); the
     page's shape keeps a screen that is landscape by nature (a desktop, an emulator) from
     covering a tall window. */
  function deviceSideways() {
    var so = window.screen && window.screen.orientation;
    if (so && typeof so.type === 'string') return so.type.indexOf('landscape') === 0;
    if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90;
    return !!(window.matchMedia && window.matchMedia('(orientation: landscape)').matches);
  }
  function isLandscape() {
    return deviceSideways() && window.innerWidth > window.innerHeight;
  }

  function ensureCover() {
    var body = document.body;
    if (!body || body.querySelector(':scope > .k-upright')) return;
    var cover = document.createElement('div');
    cover.className = 'k-upright';
    cover.setAttribute('role', 'alert');
    cover.innerHTML = PHONE_ICON + '<b></b><span></span>';
    cover.querySelector('b').textContent = t(TITLE);
    cover.querySelector('span').textContent = t(SUB);
    body.appendChild(cover);
  }

  function update() {
    document.documentElement.classList.toggle(CLASS, isLandscape());
    ensureCover();
  }

  function start() {
    update();
    lockPortrait();
  }

  var so = window.screen && window.screen.orientation;
  if (so && typeof so.addEventListener === 'function') so.addEventListener('change', update);
  window.addEventListener('orientationchange', update);
  window.addEventListener('resize', update);
  document.addEventListener('languagechange', function () {
    var cover = document.querySelector('body > .k-upright');
    if (!cover) return;
    cover.querySelector('b').textContent = t(TITLE);
    cover.querySelector('span').textContent = t(SUB);
  });
  document.documentElement.classList.toggle(CLASS, isLandscape());
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
}());
