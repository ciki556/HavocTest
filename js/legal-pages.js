/* HAVOC public pages (privacy, terms, contact, collaborations, credits): the Floodlight shell
   around the stamped header and footer (tools/stamp-shared.py, not edited here).
   - a menu button and sheet on phones, built from the header's own links (so the stamp stays
     the one list), with Build my plan / Log in for guests and Open HAVOC for members
     (html.is-guest / html.is-member from gate.js still decide which shows);
   - aria-current on the header, sheet and footer link of this page;
   - a thin amber reading line under the header on long documents (transform only);
   - [data-pub-copy] copies the contact address; [data-icon] gets a HAVOC icon.
   Needs js/havoc-ui.js (stamped head). Never parses the path itself: BroteinTransition.pageName. */
(function () {
  'use strict';
  var UI = window.HavocUI;
  if (!UI) return;
  var EMAIL = 'contact@brotein.net';
  // The 1.6 px outline set (havoc-icons.js has no list glyph, so it is drawn here).
  var MENU_ICON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>';

  function pageName() {
    var nav = window.BroteinTransition;
    if (nav && typeof nav.pageName === 'function') return nav.pageName(location.pathname);
    return '';
  }

  function fileOf(href) {
    var nav = window.BroteinTransition;
    if (!href) return '';
    try {
      var path = new URL(href, location.href).pathname;
      return nav && typeof nav.pageName === 'function' ? nav.pageName(path) : '';
    } catch (e) { return ''; }
  }

  function markCurrent(page) {
    if (!page) return;
    UI.$$('header.wrap .links a[href], footer.foot nav a[href]').forEach(function (a) {
      if (fileOf(a.getAttribute('href')) === page) a.setAttribute('aria-current', 'page');
    });
  }

  function sheetRow(a, page) {
    var word = UI.esc(a.textContent.trim());
    if (a.classList.contains('is-off') || !a.getAttribute('href')) {
      return '<li class="is-off"><div class="k-row" aria-disabled="true"><span class="pub-nav-word">' + word + '</span>' +
        '<span class="pub-nav-off">' + UI.esc(UI.t('Not available right now')) + '</span></div></li>';
    }
    var here = fileOf(a.getAttribute('href')) === page ? ' aria-current="page"' : '';
    return '<li><a class="k-row" href="' + UI.esc(a.getAttribute('href')) + '"' + here + '>' +
      '<span class="pub-nav-word">' + word + '</span>' + UI.icon('caretRight') + '</a></li>';
  }

  function buildSheet(nav, page) {
    var rows = UI.$$('.links a', nav).map(function (a) { return sheetRow(a, page); }).join('');
    var build = UI.$('.acts .btn.accent.guest-only', nav);
    var login = UI.$('.acts .btn.quiet.guest-only', nav);
    var open = UI.$('.acts .btn.member-only', nav);
    var account = '';
    if (build) account += '<a class="k-cta guest-only" href="' + UI.esc(build.getAttribute('href')) + '">' + UI.esc(build.textContent.trim()) + '</a>';
    if (login) account += '<a class="k-ghost guest-only" href="' + UI.esc(login.getAttribute('href')) + '">' + UI.esc(login.textContent.trim()) + '</a>';
    if (open) account += '<a class="k-cta member-only" href="' + UI.esc(open.getAttribute('href')) + '">' + UI.esc(open.textContent.trim()) + '</a>';
    var el = document.createElement('div');
    el.className = 'k-overlay';
    el.id = 'pub-nav';
    el.hidden = true;
    el.innerHTML = '<div class="k-sheet pub-sheet" role="dialog" aria-modal="true" aria-labelledby="pub-nav-title">' +
      '<span class="k-grabber" aria-hidden="true"></span>' +
      '<div class="k-sheet-head"><h2 id="pub-nav-title">HAVOC</h2>' +
      '<button class="icon-btn" type="button" data-k-close="pub-nav" aria-label="' + UI.esc(UI.t('Close')) + '">' + UI.icon('x') + '</button></div>' +
      '<ul class="k-list pub-nav-list">' + rows + '</ul>' + account + '</div>';
    document.body.appendChild(el);
  }

  function addMenu(page) {
    var nav = UI.$('header.wrap .nav');
    if (!nav) return;
    var acts = UI.$('.acts', nav);
    if (acts && UI.$('.links a', nav)) {
      var btn = document.createElement('button');
      btn.className = 'icon-btn pub-menu';
      btn.type = 'button';
      btn.setAttribute('data-k-open', 'pub-nav');
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-label', UI.t('Open the menu'));
      btn.innerHTML = MENU_ICON;
      acts.appendChild(btn);
      buildSheet(nav, page);
    }
    var bar = document.createElement('span');
    bar.className = 'pub-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = '<i></i>';
    nav.parentNode.appendChild(bar);
  }

  /* The reading line: only on pages long enough to need it. */
  function wireProgress() {
    var bar = UI.$('.pub-progress i');
    if (!bar || !UI.$('.doc')) return;
    var ticking = false;
    function paint() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var done = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.transform = 'scaleX(' + done.toFixed(3) + ')';
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(paint); }
    }, { passive: true });
    window.addEventListener('resize', paint, { passive: true });
    paint();
  }

  function copyEmail() {
    var done = function () { UI.toast('Copied the email address.'); };
    var fail = function () { UI.toast(EMAIL); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(EMAIL).then(done, fail);
    } else {
      fail();
    }
  }

  function paintIcons() {
    UI.$$('[data-icon]').forEach(function (el) {
      el.insertAdjacentHTML('afterbegin', UI.icon(el.getAttribute('data-icon')));
      el.removeAttribute('data-icon');
    });
  }

  // "On this page  8 parts": the count comes from the list, in the page's language.
  function paintTocCount() {
    UI.$$('.doc-toc').forEach(function (toc) {
      var out = toc.querySelector('.doc-toc-count');
      if (!out) return;
      out.setAttribute('data-no-translate', '');
      out.textContent = UI.t('{n} parts').replace('{n}', String(toc.querySelectorAll('ol a').length));
    });
  }

  function boot() {
    var page = pageName();
    markCurrent(page);
    addMenu(page);
    paintIcons();
    wireProgress();
    paintTocCount();
    document.addEventListener('languagechange', paintTocCount);
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-pub-copy]')) copyEmail();
    });
  }

  window.HavocLegal = { EMAIL: EMAIL, copyEmail: copyEmail };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
