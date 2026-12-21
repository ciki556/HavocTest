/* HAVOC menu (the orange look, zz-havoc/orange-mocks/menu.js): one white square button at the
   bottom left, in a bar that fades the page out under it. Tap it (or press, slide up and let go)
   and the nine places fan up above it as big General Sans links; the grid icon turns into an X.
   An orange dot on the button means unread chats.
   Loaded with defer on every page (stamped head). It mounts only on member pages: a page with
   the rail (<nav class="rail">) whose body has no data-no-dock. Phones only: on computers
   (1081px and wider) css/havoc.css hides it and the rail is the navigation.

   A page says which place it belongs to with <body data-place="tools">; otherwise PARENT below
   names it from the file name. body[data-dock-name] names the place for screen readers (e.g.
   "Shop"); otherwise the place's name. Unread chats: the rail's #messagesLink badge (rail.js
   keeps it up to date) is copied onto Chats, and lights the dot on the button.
   window.HavocDock = { open(), close(), isOpen(), place, height() }: height() is how much room
   the bar takes at the bottom of the screen in px (the bar + the home indicator), 0 when there
   is no menu (computers, pages without it). Styles: css/havoc.css section 5. */
(function () {
  'use strict';

  var SWIPE_PX = 32;
  var DRAG_SLOP_PX = 8;
  var CLOSE_PX = 60;
  var CLICK_AFTER_SWIPE_MS = 350;

  var PLACES = [
    ['home', 'Home', '/html/home.html'],
    ['workout', 'Workout', '/html/workout.html'],
    ['ranked', 'Ranked', '/html/ranked.html'],
    ['duels', 'Duels', '/html/duels.html'],
    ['chats', 'Chats', '/html/social.html#messages'],
    ['profile', 'Profile', '/html/dashboard.html'],
    ['calendar', 'Calendar', '/html/calendar.html'],
    ['tools', 'Tools', '/html/toolbox.html'],
    ['settings', 'Settings', '/html/settings.html']
  ];
  var PARENT = {
    'home.html': 'home', 'workout.html': 'workout', 'ranked.html': 'ranked', 'duels.html': 'duels',
    'social.html': 'chats', 'friends.html': 'chats',
    'dashboard.html': 'profile', 'profile.html': 'profile', 'achievements.html': 'profile',
    'calendar.html': 'calendar', 'settings.html': 'settings'
  };
  /* The button's two drawings: a 2x2 grid and the X it turns into (orange-mocks/menu.js). */
  var MENU_ICON = '<svg class="vd-ic vd-ic-menu" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="currentColor">' +
    '<rect x="4" y="4" width="6.6" height="6.6" rx="2"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="2"/>' +
    '<rect x="4" y="13.4" width="6.6" height="6.6" rx="2"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="2"/></g></svg>';
  var CLOSE_ICON = '<svg class="vd-ic vd-ic-close" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var DESKTOP_MIN_PX = 1081;

  function t(text) { return window.HavocUI ? window.HavocUI.t(text) : text; }
  function esc(text) { return window.HavocUI ? window.HavocUI.esc(text) : String(text); }

  function pageNow() {
    var tr = window.BroteinTransition;
    var name = tr && tr.pageName ? tr.pageName(location.pathname) : String(location.pathname).split('/').pop();
    return String(name || 'index.html').replace(/^zz-violet-/, '');
  }
  function placeOf(page) {
    var own = document.body.getAttribute('data-place');
    if (own && PLACES.some(function (p) { return p[0] === own; })) return own;
    return PARENT[page] || 'tools';
  }

  function markup(current) {
    var rows = PLACES.map(function (p, i) {
      var on = p[0] === current ? ' aria-current="page"' : '';
      return '<li><a class="vd-row" href="' + p[2] + '" data-place="' + p[0] + '" style="--i:' + i + '"' + on + '>' +
        '<span>' + esc(t(p[1])) + '</span></a></li>';
    }).join('');
    var name = PLACES.filter(function (p) { return p[0] === current; })[0];
    /* .vd-pill stays the button's box: js/havoc-motion.js's dock-fan looks for .vd-pill + .vd-fan. */
    return '<div class="vd-fan" id="vd-menu" role="group" aria-label="' + esc(t('Go to')) + '"><ul>' + rows + '</ul></div>' +
      '<div class="vd-pill">' +
        '<button class="vd-menu-btn" id="vd-trigger" type="button" aria-expanded="false" aria-controls="vd-menu">' +
          '<span class="sr-only">' + esc(t('You are on')) + ' ' + esc(t(document.body.getAttribute('data-dock-name') || (name ? name[1] : 'Tools'))) + '</span>' +
          '<span class="sr-only" data-vd-hint>. ' + esc(t('Open the menu')) + '</span>' +
          MENU_ICON + CLOSE_ICON +
          '<span class="menu-dot" aria-hidden="true" hidden></span>' +
        '</button>' +
      '</div>';
  }

  /* A vertical swipe on el: onUp / onDown once per gesture. Returns "was the last gesture a swipe". */
  function swipe(el, onUp, onDown) {
    var startY = 0;
    var tracking = false;
    var fired = false;
    el.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      tracking = true;
      fired = false;
      startY = e.clientY;
    });
    document.addEventListener('pointermove', function (e) {
      if (!tracking || fired) return;
      var dy = e.clientY - startY;
      if (dy < -SWIPE_PX && onUp) { fired = true; onUp(); }
      else if (dy > CLOSE_PX && onDown) { fired = true; onDown(); }
    });
    function end() {
      tracking = false;
      if (fired) setTimeout(function () { fired = false; }, CLICK_AFTER_SWIPE_MS);
    }
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    return function wasSwipe() { var f = fired; fired = false; return f; };
  }

  /* Press the button, slide up the stack, let go on a place. */
  function dragPick(trigger, fan, api) {
    var active = false;
    var moved = false;
    var startY = 0;
    var openedHere = false;
    var hot = null;
    function setHot(row) {
      if (row === hot) return;
      if (hot) hot.classList.remove('is-hot');
      hot = row;
      if (hot) hot.classList.add('is-hot');
    }
    trigger.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      active = true;
      moved = false;
      startY = e.clientY;
      openedHere = !api.isOpen();
      if (openedHere) api.open({ noFocus: true });
      try { trigger.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    });
    trigger.addEventListener('pointermove', function (e) {
      if (!active) return;
      if (Math.abs(e.clientY - startY) > DRAG_SLOP_PX) moved = true;
      if (!moved) return;
      var under = document.elementFromPoint(e.clientX, e.clientY);
      setHot(under && fan.contains(under) ? under.closest('.vd-row') : null);
    });
    trigger.addEventListener('pointerup', function () {
      if (!active) return;
      active = false;
      var pick = hot;
      setHot(null);
      if (pick && pick.href) { api.close({ noFocus: true }); location.href = pick.href; return; }
      if (!moved && !openedHere) api.close();
    });
    trigger.addEventListener('pointercancel', function () { active = false; setHot(null); });
  }

  /* The rail's unread count, copied onto Chats (rail.js owns the number); the button's dot. */
  function mirrorBadge(nav) {
    var source = document.getElementById('messagesLink');
    var row = nav.querySelector('.vd-row[data-place="chats"]');
    var dot = nav.querySelector('.menu-dot');
    if (!source || !row) return;
    function copy() {
      var b = source.querySelector('.badge');
      var n = b ? parseInt(b.textContent, 10) : 0;
      var mine = row.querySelector('.count-badge');
      if (dot) dot.hidden = !(n > 0);
      if (!(n > 0)) { if (mine) mine.remove(); return; }
      if (!mine) {
        mine = document.createElement('span');
        mine.className = 'count-badge';
        row.appendChild(mine);
      }
      mine.textContent = String(n);
      mine.setAttribute('aria-label', n + ' ' + t('unread'));
    }
    copy();
    if ('MutationObserver' in window) new MutationObserver(copy).observe(source, { childList: true, subtree: true, characterData: true });
  }

  function mount() {
    var body = document.body;
    if (!body || window.HavocDock) return;
    if (body.hasAttribute('data-no-dock') || !document.querySelector('.rail')) {
      body.classList.add('k-no-dock');
      return;
    }
    var page = pageNow();
    var current = placeOf(page);
    var nav = document.createElement('nav');
    nav.className = 'vdock vdock-2';
    nav.id = 'dock';
    nav.setAttribute('aria-label', t('Main'));
    nav.innerHTML = markup(current);
    var scrim = document.createElement('div');
    scrim.className = 'dock-scrim';
    scrim.setAttribute('aria-hidden', 'true');
    body.appendChild(scrim);
    body.appendChild(nav);
    body.setAttribute('data-dockv', '2');
    body.classList.add('has-vdock');

    var main = document.querySelector('main');
    var trigger = nav.querySelector('#vd-trigger');
    var menu = nav.querySelector('#vd-menu');
    var hint = nav.querySelector('[data-vd-hint]');
    menu.inert = true;

    function isOpen() { return nav.classList.contains('is-open'); }
    function setOpen(open, opts) {
      var o = opts || {};
      if (o.instant) {
        nav.classList.add('vd-instant');
        requestAnimationFrame(function () { requestAnimationFrame(function () { nav.classList.remove('vd-instant'); }); });
      }
      var wasOpen = isOpen();
      nav.classList.toggle('is-open', open);
      scrim.classList.toggle('is-on', open);
      menu.inert = !open;
      if (main) main.inert = open;
      trigger.setAttribute('aria-expanded', String(open));
      if (hint) hint.textContent = '. ' + t(open ? 'Close the menu' : 'Open the menu');
      if (open && !o.noFocus) {
        var first = menu.querySelector('[aria-current="page"]') || menu.querySelector('a[href]');
        requestAnimationFrame(function () { if (first) first.focus({ preventScroll: true }); });
      }
      var focusLost = document.activeElement === body || menu.contains(document.activeElement);
      if (!open && wasOpen && !o.noFocus && focusLost) trigger.focus({ preventScroll: true });
    }
    var api = {
      open: function (o) { setOpen(true, o); },
      close: function (o) { setOpen(false, o); },
      isOpen: isOpen
    };

    var pill = nav.querySelector('.vd-pill');
    var wasSwipe = swipe(pill, function () { if (!isOpen()) api.open(); }, function () { if (isOpen()) api.close(); });
    /* The pointer opens on press (drag to pick); a click only counts from the keyboard. */
    trigger.addEventListener('click', function (e) {
      if (e.detail !== 0) { wasSwipe(); return; }
      if (isOpen()) api.close(); else api.open();
    });
    dragPick(trigger, menu, api);
    swipe(menu, null, function () { api.close(); });
    menu.addEventListener('click', function (e) {
      /* The place you are on: just close (Chats still jumps to its #messages part). */
      var row = e.target.closest('.vd-row');
      if (!row || row.getAttribute('aria-current') !== 'page') return;
      if (!row.hash) e.preventDefault();
      api.close();
    });
    menu.addEventListener('keydown', function (e) {
      var keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
      if (!keys[e.key]) return;
      var items = Array.prototype.slice.call(menu.querySelectorAll('a[href]'));
      var at = items.indexOf(document.activeElement);
      if (at < 0) return;
      e.preventDefault();
      items[(at - keys[e.key] + items.length) % items.length].focus();
    });
    scrim.addEventListener('click', function () { api.close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) api.close();
    });
    window.addEventListener('pageshow', function (e) {
      if (e.persisted && isOpen()) api.close({ instant: true, noFocus: true });
    });

    /* The fan's motion (js/havoc-motion.js, dock-fan), before the first open so it is watched. */
    try {
      if (window.HM && window.HM.get && window.HM.get('dock-fan')) window.HM.play('dock-fan', nav, { attach: true, scrim: scrim });
    } catch (err) {
      if (window.console) console.warn('HAVOC dock: no fan motion', err);
    }
    mirrorBadge(nav);
    /* The room the bar takes at the bottom (px): pages place things above it with this instead
       of measuring the old .tabbar or .shell > nav. */
    function height() {
      if (window.innerWidth >= DESKTOP_MIN_PX || getComputedStyle(nav).display === 'none') return 0;
      var probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;visibility:hidden;pointer-events:none;height:var(--k-dock-clear)';
      body.appendChild(probe);
      var h = probe.getBoundingClientRect().height;
      probe.remove();
      return Math.round(h);
    }
    window.HavocDock = { open: api.open, close: api.close, isOpen: isOpen, place: current, height: height };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
