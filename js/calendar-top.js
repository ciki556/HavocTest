/* Calendar's top line: today's date in caps over the page title ("SUNDAY, 20/12").
   The weekday follows the app language (i18n.js sets <html lang>); the date is DD/MM.
   Drawn again on a language change and when the page comes back after midnight. */
(function () {
  'use strict';

  var el = document.getElementById('calTopDate');
  if (!el) return;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function weekday(date) {
    var lang = document.documentElement.lang || undefined;
    try {
      return new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(date);
    } catch (e) {
      return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date);
    }
  }

  function draw() {
    var now = new Date();
    el.textContent = weekday(now) + ', ' + pad(now.getDate()) + '/' + pad(now.getMonth() + 1);
  }

  draw();
  document.addEventListener('languagechange', function () { setTimeout(draw, 0); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) draw(); });
  window.addEventListener('pageshow', draw);
})();
