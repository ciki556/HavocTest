/* HAVOC page kit helpers: window.HavocUI (and window.HK, the mockup's name, for the motion modules).
   Ported from zz-havoc/concept-11/pages/kit.js without the mockup's fake data and ?state=.
   Loaded blocking in <head> after js/havoc-icons.js and js/scenes.js; it touches the page only
   on DOMContentLoaded. Styles: css/havoc.css (the k-* classes).

     HavocUI.esc(text)              HTML-escapes text for innerHTML
     HavocUI.fmt(n)                 1,234 (en-GB grouping)
     HavocUI.date(iso, withYear)    DD/MM or DD/MM/YYYY
     HavocUI.icon(name, cls)        an inline SVG (FL_ICON), class "ic"
     HavocUI.avatar(initial, tone, size, imgUrl)   a lit disc: tone 'you' | 'them' | ''
     HavocUI.rank(key, name, rp)    the rank line markup
     HavocUI.scene(opts)            a scene SVG reading the colour variables
     HavocUI.paintScenes(root)      fills every [data-scene] element in root with its photo
                                    (img.k-pc-img; the scene SVG is the fallback)
     HavocUI.photoUrl(name)         /photos/orange-<name>.jpg?v= (push pull legs upper lower bench event)
     HavocUI.weekRow(days, opts)    the 7-day row: days = [{ label, state: trained|today|rest|missed|'' }]
     HavocUI.filmstrip(chain)       the streak strip: chain = [{ label, state: trained|now|missed|'' }]
     HavocUI.openSheet(id) / closeSheet(id)   a <div class="k-overlay" id hidden><div class="k-sheet">
     HavocUI.confirm({ title, body, confirm, cancel, danger }) -> Promise<boolean>
     HavocUI.toast(text, opts)      BroteinToast.show when the page has it, else the kit's bar
     HavocUI.once(key)              true the first time a key is seen on this device
     HavocUI.t(text)                the text through BroteinI18n.t when it is there

   Wired by itself on every page: [data-k-seg] buttons, .k-chip[aria-pressed] (in [data-k-single]
   only one), .k-toggle and .k-switch[role=switch] (k:change events), [data-k-open="id"],
   [data-k-close], [data-k-clear] in .k-search, and the quiet top title (.k-top-title.is-quiet).
   [data-k-back] links (Settings, Duels, Ranked) go back to the page you came from when it
   is one of this app's own pages, else to their href (Home). */
(function () {
  'use strict';

  var TOAST_MS = 2600;
  var SHEET_MS = 520;
  var ONCE_KEY = 'brotein_crack_seen';
  var ONCE_MAX = 200;
  var GROUPING = new Intl.NumberFormat('en-GB');

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function reduced() {
    if (document.documentElement.getAttribute('data-motion') === 'off') return true;
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function t(text) {
    var i18n = window.BroteinI18n;
    if (i18n && typeof i18n.t === 'function') {
      try { return i18n.t(text); } catch (e) { return text; }
    }
    return text;
  }
  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) {
    var num = Number(n);
    return Number.isFinite(num) ? GROUPING.format(num) : '';
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function date(iso, withYear) {
    var d = iso instanceof Date ? iso : new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    var s = pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
    return withYear ? s + '/' + d.getFullYear() : s;
  }
  function icon(name, extraClass) {
    return window.FL_ICON ? window.FL_ICON(name, extraClass) : '';
  }
  function avatar(initial, tone, size, imgUrl) {
    var cls = 'k-av' + (tone === 'you' ? ' is-you' : tone === 'them' ? ' is-them' : '');
    var style = size ? ' style="--av:' + Number(size) + 'px"' : '';
    var inner = imgUrl ? '<img src="' + esc(imgUrl) + '" alt="">' : esc(String(initial || '?').charAt(0));
    return '<span class="' + cls + '"' + style + ' aria-hidden="true">' + inner + '</span>';
  }
  function rank(key, name, rp) {
    return '<span class="k-rank" data-rank="' + esc(key) + '">' + esc(name) +
      (rp == null ? '' : ' <span class="k-num">' + fmt(rp) + ' RP</span>') + '</span>';
  }

  /* ---------- scenes ---------- */
  var DEFAULT_LIGHT = { amber: '#ffb547', cold: '#6e8bff' };
  function tokenColour(tone) {
    var name = tone === 'cold' ? '--them' : '--scene-light';
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim().toLowerCase();
  }
  /* A fill, stroke or stop colour that is the tone's colour gets a style reading the variable,
     so a colorway only changes the variables; the literal colour stays as the fallback. */
  function themeScene(svg, tone) {
    var key = tone === 'cold' ? 'cold' : 'amber';
    var colours = [DEFAULT_LIGHT[key], tokenColour(key)].filter(Boolean);
    var cssVar = key === 'cold' ? 'var(--them)' : 'var(--scene-light)';
    return String(svg).replace(/(stop-color|fill|stroke)="([^"]+)"/g, function (all, attr, value) {
      if (colours.indexOf(value.toLowerCase()) === -1) return all;
      return all + ' style="' + attr + ':' + cssVar + '"';
    });
  }
  function scene(opts) {
    var o = opts || {};
    if (!window.FL_SCENE) return '';
    return themeScene(window.FL_SCENE(o), o.tone === 'cold' ? 'cold' : 'amber');
  }
  /* The orange look puts a real photo on every scene (photos/orange-*.jpg, Unsplash; credits in
     html/credits.html). The scene SVG stays as the fallback: it is drawn only when the photo does
     not load, or when the element asks for it with data-photo="off". data-photo="push" (a name
     from PHOTO_FILES) picks another photo. */
  var PHOTO_V = 1;
  var PHOTO_FILES = { push: 1, pull: 1, legs: 1, upper: 1, lower: 1, bench: 1, event: 1, gym: 1 };
  var SCENE_PHOTO = {
    rack: 'push', benchpress: 'bench', bench: 'bench', pullup: 'pull',
    plates: 'legs', floorbar: 'legs', mat: 'lower',
    dumbbells: 'upper', kettlebells: 'upper', curls: 'upper', events: 'event'
  };
  function photoFor(el) {
    var asked = el.getAttribute('data-photo');
    if (asked === 'off') return '';
    if (asked && PHOTO_FILES[asked]) return asked;
    return SCENE_PHOTO[el.getAttribute('data-scene')] || 'push';
  }
  function photoUrl(name) { return '/photos/orange-' + name + '.jpg?v=' + PHOTO_V; }
  function sceneFor(el) {
    return scene({
      prop: el.getAttribute('data-scene'),
      tone: el.getAttribute('data-tone') || 'amber',
      seed: Number(el.getAttribute('data-seed')) || 7,
      lx: el.hasAttribute('data-lx') ? Number(el.getAttribute('data-lx')) : undefined,
      raised: el.hasAttribute('data-raised'),
      dim: el.getAttribute('data-dim') || 0
    });
  }
  function paintOne(el) {
    var name = photoFor(el);
    if (!name) { el.innerHTML = sceneFor(el); return; }
    var img = document.createElement('img');
    img.className = 'k-pc-img';
    img.alt = '';
    img.decoding = 'async';
    img.setAttribute('data-photo-name', name);
    img.addEventListener('error', function () {
      if (!img.parentNode) return;
      try { el.innerHTML = sceneFor(el); } catch (e) { if (window.console) console.warn('HAVOC: scene not drawn', e); }
    });
    var dim = Number(el.getAttribute('data-dim')) || 0;
    if (dim > 0 && dim < 1) img.style.opacity = String(1 - dim);
    img.src = photoUrl(name);
    el.textContent = '';
    el.appendChild(img);
    el.classList.add('has-photo');
  }
  function paintScenes(root) {
    $$('[data-scene]', root).forEach(function (el) {
      try {
        paintOne(el);
      } catch (e) {
        if (window.console) console.warn('HAVOC: scene not drawn', e);
      }
    });
  }

  /* ---------- rows the pages share ---------- */
  /* Day circles (STYLE.md "Week row"): trained = white circle + black check, today = a 2px arc,
     rest = a short grey dash, anything else a plain card circle. The label sits above. */
  var DAY_ICON = { trained: 'check', missed: 'x' };
  var TODAY_ARC = '<svg class="k-day-ring" viewBox="0 0 41 41" aria-hidden="true"><circle cx="20.5" cy="20.5" r="19.5" pathLength="100" stroke-dasharray="62 100"/></svg>';
  function weekRow(days, opts) {
    var o = opts || {};
    var list = (days || []).map(function (d) {
      var state = d && d.state ? String(d.state) : '';
      var inner = DAY_ICON[state] ? icon(DAY_ICON[state]) : state === 'today' ? TODAY_ARC : state === 'rest' ? '<i class="k-day-dash"></i>' : '';
      return '<li class="k-week-day' + (state ? ' is-' + esc(state) : '') + '"' +
        (state === 'today' ? ' aria-current="date"' : '') + '>' +
        '<span class="k-week-let">' + esc(d && d.label) + '</span><span class="k-day">' + inner + '</span>' +
        (d && d.title ? '<span class="sr-only">' + esc(d.title) + '</span>' : '') + '</li>';
    }).join('');
    return (o.label ? '<p class="k-week-label">' + esc(o.label) + '</p>' : '') +
      '<ol class="k-week"' + (o.ariaLabel ? ' aria-label="' + esc(o.ariaLabel) + '"' : '') + '>' + list + '</ol>';
  }
  function filmstrip(chain) {
    var frames = (chain || []).map(function (f) {
      var state = f && f.state ? String(f.state) : '';
      var ic = state === 'trained' || state === 'now' ? icon('flame') : '';
      return '<li class="k-film-frame' + (state ? ' is-' + esc(state) : '') + '">' + ic +
        '<i>' + esc(f && f.label) + '</i></li>';
    }).join('');
    return '<ol class="k-film">' + frames + '</ol>';
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function ownToast() {
    var el = document.getElementById('k-toast');
    if (el) return el;
    el = document.createElement('div');
    el.className = 'k-toast';
    el.id = 'k-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    return el;
  }
  function toast(text, opts) {
    var words = t(String(text || ''));
    if (window.BroteinToast && typeof window.BroteinToast.show === 'function') {
      window.BroteinToast.show(words, opts);
      return;
    }
    if (!document.body) return;
    var el = ownToast();
    el.textContent = words;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, TOAST_MS);
  }

  /* ---------- overlays: sheets and the confirm dialog ---------- */
  var openStack = [];
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
  function trapKeys(e) {
    var top = openStack[openStack.length - 1];
    if (!top) return;
    if (e.key === 'Escape') {
      /* exercise-library's own sheets (How to do it, Swap) sit above kit sheets and close themselves first */
      if (document.querySelector('.ex-sheet.is-open')) return;
      e.preventDefault(); top.close(false); return;
    }
    if (e.key !== 'Tab') return;
    var items = $$(FOCUSABLE, top.el).filter(function (n) { return n.offsetParent !== null; });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function setPageInert(on) {
    var main = $('main');
    if (main) main.inert = on;
    document.body.classList.toggle('is-locked-scroll', on);
  }
  function showOverlay(el, onClose) {
    var back = document.activeElement;
    el.hidden = false;
    setPageInert(true);
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('is-on'); }); });
    var entry = {
      el: el,
      close: function (value) {
        if (openStack.indexOf(entry) === -1) return;
        openStack = openStack.filter(function (x) { return x !== entry; });
        el.classList.remove('is-on');
        if (!openStack.length) setPageInert(false);
        setTimeout(function () { el.hidden = true; if (onClose) onClose(value); }, reduced() ? 0 : SHEET_MS);
        if (back && back.focus) back.focus({ preventScroll: true });
      }
    };
    openStack.push(entry);
    var focusEl = $('[autofocus], .k-sheet h2, .k-dialog h2', el);
    if (focusEl) {
      if (/^H\d$/.test(focusEl.tagName)) {
        if (!focusEl.hasAttribute('tabindex')) focusEl.setAttribute('tabindex', '-1');
        focusEl.classList.add('k-focus-target');
      }
      setTimeout(function () { focusEl.focus({ preventScroll: true }); }, 30);
    }
    el.addEventListener('click', function onBackdrop(e) {
      if (e.target === el) { el.removeEventListener('click', onBackdrop); entry.close(false); }
    });
    return entry;
  }
  function openSheet(id) {
    var el = document.getElementById(id);
    if (!el || !el.hidden) return null;
    return showOverlay(el);
  }
  function closeSheet(id) {
    var el = id ? document.getElementById(id) : null;
    var entry = openStack.filter(function (x) { return !el || x.el === el; }).pop();
    if (entry) entry.close(false);
  }
  var confirmCount = 0;
  function confirmDialog(opts) {
    var o = opts || {};
    return new Promise(function (resolve) {
      confirmCount += 1;
      var id = 'k-confirm-' + confirmCount;
      var el = document.createElement('div');
      el.className = 'k-overlay is-center';
      el.hidden = true;
      el.innerHTML = '<div class="k-dialog" role="alertdialog" aria-modal="true" aria-labelledby="' + id + '-t"' +
          (o.body ? ' aria-describedby="' + id + '-b"' : '') + '>' +
        '<h2 id="' + id + '-t">' + esc(t(o.title || 'Are you sure?')) + '</h2>' +
        (o.body ? '<p id="' + id + '-b">' + esc(t(o.body)) + '</p>' : '') +
        '<div class="k-btn-row"><button class="k-btn" type="button" data-k-answer="no">' + esc(t(o.cancel || 'Cancel')) + '</button>' +
        '<button class="k-btn ' + (o.danger ? 'is-danger' : 'is-primary') + '" type="button" data-k-answer="yes">' + esc(t(o.confirm || 'OK')) + '</button></div></div>';
      document.body.appendChild(el);
      var entry = showOverlay(el, function (value) { el.remove(); resolve(value === true); });
      el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-k-answer]');
        if (b) entry.close(b.getAttribute('data-k-answer') === 'yes');
      });
      setTimeout(function () { var b = $('[data-k-answer="no"]', el); if (b) b.focus(); }, 40);
    });
  }

  /* ---------- once per device (the crack, a first unlock) ---------- */
  function once(key) {
    var name = String(key || '');
    if (!name) return false;
    var seen = [];
    try { seen = JSON.parse(localStorage.getItem(ONCE_KEY) || '[]'); } catch (e) { seen = []; }
    if (!Array.isArray(seen)) seen = [];
    if (seen.indexOf(name) !== -1) return false;
    var next = seen.concat([name]).slice(-ONCE_MAX);
    try { localStorage.setItem(ONCE_KEY, JSON.stringify(next)); } catch (e) { /* no storage: it may show again */ }
    return true;
  }

  /* ---------- the top bar over a scene: fully clear or solid, never a fade ----------
     A .k-top.is-over bar (css/havoc.css) is fully clear while only the hero's photo is under
     it, and solid (the page colour) the moment anything else (a kicker, a title, a map, a card) reaches
     its bottom edge. With no hero on show it is always solid. It is checked in the scroll
     event itself, before the frame is drawn, and a few px early, so a fast flick never shows
     a line of text under the clear bar. */
  var BAR_EARLY_PX = 8;
  var HERO_SEL = '.k-hero, .gf-hero';
  var HERO_BODY_SEL = '.k-hero-body, .gf-hero-body';
  var SCENE_SEL = '.k-hero-media';
  function isShown(el) { return Boolean(el) && el.getClientRects().length > 0; }
  function firstShown(list) { return list.filter(isShown)[0] || null; }
  /* the hero shown under this bar: the nearest box around the bar that holds one */
  function heroFor(bar) {
    for (var box = bar.parentElement; box; box = box.parentElement) {
      var hero = firstShown($$(HERO_SEL, box));
      if (hero) return hero;
      if (box === document.body) return null;
    }
    return null;
  }
  /* the first thing in the hero that is not the scene: it reaches the bar first */
  function sceneLead(hero) {
    var first = firstShown(Array.prototype.slice.call(hero.children).filter(function (el) {
      return !el.matches(SCENE_SEL);
    }));
    if (!first || !first.matches(HERO_BODY_SEL)) return first;
    return firstShown(Array.prototype.slice.call(first.children)) || first;
  }
  function barShouldBeSolid(bar) {
    var hero = heroFor(bar);
    var lead = hero ? sceneLead(hero) : null;
    if (!lead) return true;
    return lead.getBoundingClientRect().top < bar.getBoundingClientRect().bottom + BAR_EARLY_PX;
  }
  function syncSceneBars() {
    $$('.k-top.is-over').forEach(function (bar) {
      if (!isShown(bar)) return;
      var solid = barShouldBeSolid(bar);
      if (bar.classList.contains('is-stuck') !== solid) bar.classList.toggle('is-stuck', solid);
    });
  }
  var barFrame = 0;
  function syncSceneBarsSoon() {
    if (barFrame) return;
    barFrame = requestAnimationFrame(function () { barFrame = 0; syncSceneBars(); });
  }
  function wireSceneBars() {
    /* capture: the Food questions layer and other boxes scroll on their own */
    document.addEventListener('scroll', syncSceneBars, { capture: true, passive: true });
    window.addEventListener('load', syncSceneBars);
    if ('MutationObserver' in window) {
      new MutationObserver(syncSceneBarsSoon).observe(document.body, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class']
      });
    }
    syncSceneBars();
  }

  /* ---------- the top bar: the small title shows once the big one scrolls away ----------
     The line is the bar's own bottom edge (status bar included), not a fixed 64 px. */
  var BAR_FALLBACK_PX = 64;
  var REWIRE_DELAY_MS = 150;
  function barClear(bar) {
    var h = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
    return '-' + (h > 0 ? h : BAR_FALLBACK_PX) + 'px 0px 0px 0px';
  }
  /* true once the top of the watched heading has gone above the observer's (shrunk) top line */
  function isUnderBar(entry) {
    var line = entry.rootBounds ? entry.rootBounds.top : BAR_FALLBACK_PX;
    return entry.boundingClientRect.top < line;
  }
  var titleWatch = null;
  function wireTopTitle() {
    var small = $('.k-top-title.is-quiet');
    var bar = small ? small.closest('.k-top') : $('.k-top.is-over');
    if (!bar || !('IntersectionObserver' in window)) return;
    if (titleWatch) titleWatch.disconnect();
    titleWatch = null;
    var bigs = $$('.k-title h1, .k-hero-title');
    var big = bigs.filter(function (h) { return h.getClientRects().length > 0; })[0] || bigs[0];
    syncSceneBars();
    if (!big || !small) return;
    titleWatch = new IntersectionObserver(function (entries) {
      /* a heading that is still hidden (drawn after the data loads) does not count as scrolled away */
      var shown = big.getClientRects().length > 0;
      entries.forEach(function (entry) {
        small.classList.toggle('is-on', shown && isUnderBar(entry) && !entry.isIntersecting);
      });
    }, { rootMargin: barClear(bar), threshold: [0, 1] });
    titleWatch.observe(big);
  }
  var rewireTimer = 0;
  function onResize() {
    syncSceneBars();
    clearTimeout(rewireTimer);
    rewireTimer = setTimeout(wireTopTitle, REWIRE_DELAY_MS);
  }

  /* ---------- shared taps ---------- */
  function emit(el, detail) {
    el.dispatchEvent(new CustomEvent('k:change', { bubbles: true, detail: detail }));
  }
  function onClick(e) {
    var hit = e.target.closest('[data-k-open], [data-k-close], [data-k-seg] button, .k-chip[aria-pressed], .k-toggle, .k-switch[role="switch"], [data-k-clear]');
    if (!hit) return;
    if (hit.hasAttribute('data-k-open')) { e.preventDefault(); openSheet(hit.getAttribute('data-k-open')); return; }
    if (hit.hasAttribute('data-k-close')) { e.preventDefault(); closeSheet(hit.getAttribute('data-k-close')); return; }
    if (hit.hasAttribute('data-k-clear')) {
      var input = $('input', hit.closest('.k-search'));
      if (!input) return;
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      return;
    }
    if (hit.matches('[data-k-seg] button')) {
      var seg = hit.closest('[data-k-seg]');
      $$('button', seg).forEach(function (b) { b.setAttribute('aria-pressed', String(b === hit)); });
      emit(seg, { value: hit.getAttribute('data-value') || hit.textContent.trim() });
      return;
    }
    if (hit.matches('.k-chip[aria-pressed]')) {
      var group = hit.closest('[data-k-single]');
      var on = group ? true : hit.getAttribute('aria-pressed') !== 'true';
      if (group) $$('.k-chip', group).forEach(function (c) { c.setAttribute('aria-pressed', 'false'); });
      hit.setAttribute('aria-pressed', String(on));
      emit(hit, { value: hit.getAttribute('data-value') || hit.textContent.trim(), on: on });
      return;
    }
    if (hit.matches('.k-toggle, .k-switch[role="switch"]')) {
      if (hit.disabled || hit.getAttribute('aria-disabled') === 'true') return;
      var sw = hit.matches('.k-switch') ? hit : $('.k-switch', hit);
      var next = hit.getAttribute('aria-checked') !== 'true';
      hit.setAttribute('aria-checked', String(next));
      if (sw && sw !== hit) sw.setAttribute('aria-checked', String(next));
      emit(hit, { on: next });
    }
  }
  function onInput(e) {
    var box = e.target.closest && e.target.closest('.k-search');
    if (!box) return;
    var clear = $('[data-k-clear]', box);
    if (clear) clear.hidden = !e.target.value;
  }

  /* A Back link with data-k-back: history.back() when the page before was one of ours (same origin,
     another page), else the link's own href. On the window in the capture phase, so it runs before
     page-transition.js (which skips a click whose default is prevented). */
  function cameFromOwnPage() {
    var from = null;
    try { from = document.referrer ? new URL(document.referrer) : null; } catch (err) { return false; }
    return Boolean(from && from.origin === location.origin && from.pathname !== location.pathname && history.length > 1);
  }
  function onBackClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target && e.target.closest ? e.target.closest('a[data-k-back]') : null;
    if (!link || !cameFromOwnPage()) return;
    e.preventDefault();
    history.back();
  }
  window.addEventListener('click', onBackClick, true);

  function boot() {
    paintScenes(document);
    wireSceneBars();
    wireTopTitle();
    window.addEventListener('resize', onResize);
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', trapKeys);
    document.dispatchEvent(new CustomEvent('k:ready'));
  }

  window.HavocUI = {
    $: $, $$: $$, t: t, esc: esc, fmt: fmt, date: date, icon: icon, avatar: avatar, rank: rank,
    scene: scene, themeScene: themeScene, paintScenes: paintScenes, photoUrl: photoUrl,
    weekRow: weekRow, filmstrip: filmstrip,
    toast: toast, openSheet: openSheet, closeSheet: closeSheet, confirm: confirmDialog,
    once: once, reduced: reduced,
    /* call after drawing a hero later, so the small top title follows the visible big title */
    rewireTitle: wireTopTitle,
    /* for pages with their own small-title watch; the bar's clear/solid switch is the kit's own */
    barClear: barClear, isUnderBar: isUnderBar, syncBars: syncSceneBars
  };
  /* The motion modules were written against the mockup's HK. */
  window.HK = window.HK || {
    icon: icon, esc: esc, fmt: fmt, toast: toast,
    openSheet: openSheet, closeSheet: closeSheet, confirm: confirmDialog, $: $, $$: $$
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
