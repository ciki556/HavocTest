/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/rank-up.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* rank-up (Floodlight II): the full-screen rank-up moment.

   HM.play('rank-up', host, opts)
     host:  where the overlay is mounted; default document.body. It is position: fixed.
     opts:  rank   ladder key of the new rank, e.g. 'platinum' (default: member.nextRank)
            name, badge, from, line   override what the ladder gives (from = the old rank name,
                                      line = text like '1,800 RP')
            shareText                 what Share sends
            onShare(text), onClose()  optional hooks
   Timeline: overlay fades in (0-240ms), the badge slams in and lands at 340ms, the flash,
   shards, rays and a small thud start on impact, the card rises at 760ms, all still by 1400ms.
   A tap during the run skips to the end. Continue or Escape closes it.
   Motion off or reduced motion: the card shows at once, nothing moves.
   Returns a promise that resolves with the overlay once it is settled (not when closed). */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[rank-up] motion-core.js must load first'); return; }

  var NAME = 'rank-up';
  var P = 'm-rank-up';
  var RUN_MS = 1400;     // last piece: the card's actions finish at 760 + 40 + 3 x 40 + 420 ms
  var LEAVE_MS = 240;    // matches --dur-2
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SHARE_PATH = 'M12 2.6 7.3 7.3l1.4 1.4L11 6.4V15h2V6.4l2.3 2.3 1.4-1.4zM5 11h3v2H6v7h12v-7h-2v-2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z';
  /* Shards: [angle deg, distance px, size px, spin deg, delay ms, shape 0-3, white?]. Uneven on purpose. */
  var SHARDS = [
    [-90, 190, 26, 200, 0, 0, 1], [-62, 150, 16, -260, 20, 2, 0], [-35, 210, 22, 150, 10, 1, 0],
    [-8, 170, 14, -180, 40, 3, 1], [18, 200, 28, 240, 0, 0, 0], [44, 140, 12, -140, 30, 2, 1],
    [70, 185, 20, 300, 15, 1, 0], [96, 160, 18, -220, 50, 3, 0], [122, 205, 24, 170, 5, 0, 1],
    [148, 150, 14, -300, 35, 2, 0], [174, 190, 20, 210, 20, 1, 1], [200, 165, 16, -160, 45, 3, 0],
    [226, 215, 26, 260, 0, 0, 0], [252, 145, 12, -240, 25, 2, 1], [-120, 120, 10, 120, 60, 1, 0],
    [60, 110, 10, -120, 55, 3, 1]
  ];
  /* Rays: [angle deg, length px, delay ms] */
  var RAYS = [[-90, 170, 0], [-54, 130, 20], [-18, 160, 10], [18, 140, 30], [54, 170, 0],
    [90, 120, 20], [126, 160, 10], [162, 130, 30], [198, 170, 0], [234, 140, 20]];

  var current = null;
  var uid = 0;

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function deco(tag, cls) {
    var n = node(tag, cls);
    n.setAttribute('aria-hidden', 'true');
    return n;
  }
  function shareIcon() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', SHARE_PATH);
    svg.appendChild(path);
    return svg;
  }

  /* What to show: the ladder entry for opts.rank, with any explicit overrides on top. */
  function details(o) {
    /* The page passes rank (a js/ranks.js key), and may pass name, badge, from and line;
       the rest comes from BroteinRanks (js/ranks.js) when the page loads it. */
    var R = window.BroteinRanks;
    var key = String(o.rank || 'platinum').toLowerCase();
    var idx = R && Array.isArray(R.KEYS) ? R.KEYS.indexOf(key) : -1;
    var prevKey = idx > 0 ? R.KEYS[idx - 1] : '';
    var nameOf = function (k) { return (R && typeof R.name === 'function' && R.name(k)) || k.charAt(0).toUpperCase() + k.slice(1); };
    var name = o.name || nameOf(key);
    var from = o.from || (prevKey && prevKey !== 'unranked' ? nameOf(prevKey) : '');
    var line = o.line || '';
    return {
      name: name,
      badge: o.badge || (R && typeof R.badgeUrl === 'function' ? R.badgeUrl(key) : '/photos/ranks/' + key + '.png?v=1'),
      from: from,
      line: line,
      share: o.shareText || 'I just reached ' + name + ' on HAVOC' + (line ? ', ' + line : '') + '.'
    };
  }

  function burst() {
    var wrap = deco('span', P + '-burst');
    RAYS.forEach(function (r) {
      var ray = node('i', P + '-ray');
      ray.style.setProperty('--a', r[0] + 90 + 'deg');
      ray.style.setProperty('--l', r[1] + 'px');
      ray.style.setProperty('--d', r[2] + 'ms');
      wrap.appendChild(ray);
    });
    SHARDS.forEach(function (s) {
      var rad = s[0] * Math.PI / 180;
      var shard = node('i', P + '-shard k' + s[5] + (s[6] ? ' is-white' : ''));
      shard.style.setProperty('--x', Math.round(Math.cos(rad) * s[1]) + 'px');
      shard.style.setProperty('--y', Math.round(Math.sin(rad) * s[1]) + 'px');
      shard.style.setProperty('--s', s[2] + 'px');
      shard.style.setProperty('--r', s[3] + 'deg');
      shard.style.setProperty('--d', s[4] + 'ms');
      shard.style.setProperty('--t', 760 + (s[1] % 7) * 20 + 'ms');
      wrap.appendChild(shard);
    });
    return wrap;
  }

  /* Fixed words go through the page's language (BroteinI18n via HavocUI.t) when it is there. */
  function t(text) {
    var ui = window.HavocUI;
    if (ui && typeof ui.t === 'function') { try { return ui.t(text); } catch (e) { return text; } }
    return text;
  }
  function fill(text, values) {
    return t(text).replace(/\{(\w+)\}/g, function (all, k) { return values[k] != null ? values[k] : all; });
  }

  function lineText(card, info) {
    var p = node('p', P + '-line');
    if (info.from) p.appendChild(document.createTextNode(fill('Up from {rank}.', { rank: info.from }) + ' '));
    if (info.line) {
      p.appendChild(node('b', '', info.line));
      p.appendChild(document.createTextNode(' ' + t('reached.')));
    }
    if (!info.from && !info.line) p.textContent = fill('You are {rank} now.', { rank: info.name });
    card.appendChild(p);
    return p;
  }

  function build(info, id) {
    var root = node('div', P);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', id);
    root.setAttribute('tabindex', '-1');
    root.appendChild(deco('span', P + '-glow'));
    root.appendChild(deco('span', P + '-cone'));

    var stage = node('div', P + '-stage');
    var badge = node('div', P + '-badge');
    badge.appendChild(deco('span', P + '-halo'));
    var img = node('img');
    img.src = info.badge;
    img.width = 184;
    img.height = 184;
    img.alt = fill('{rank} badge', { rank: info.name });
    badge.appendChild(img);
    badge.appendChild(deco('span', P + '-flash'));
    badge.appendChild(burst());

    var card = node('div', P + '-card');
    var kicker = node('p', P + '-kicker', t('New rank'));
    var title = node('h2', 't-display ' + P + '-title', info.name);
    title.id = id;
    title.style.setProperty('--len', String(Math.max(4, info.name.length)));
    card.appendChild(kicker);
    card.appendChild(title);
    var line = lineText(card, info);
    var actions = node('div', P + '-actions');
    var share = node('button', 'k-btn is-primary is-block');
    share.type = 'button';
    share.setAttribute('data-rank-up-share', '');
    share.appendChild(shareIcon());
    share.appendChild(document.createTextNode(t('Share')));
    var close = node('button', 'k-btn is-block', t('Continue'));
    close.type = 'button';
    close.setAttribute('data-rank-up-close', '');
    actions.appendChild(share);
    actions.appendChild(close);
    card.appendChild(actions);
    var status = node('p', P + '-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    card.appendChild(status);
    [kicker, title, line, actions].forEach(function (n, i) { n.style.setProperty('--i', String(i)); });

    stage.appendChild(badge);
    stage.appendChild(card);
    root.appendChild(stage);
    return { root: root, share: share, close: close, status: status };
  }

  function doShare(run) {
    var text = run.info.share;
    if (typeof run.opts.onShare === 'function') {
      try { run.opts.onShare(text); } catch (e) { console.warn('[HM] rank-up onShare failed', e); }
      return;
    }
    if (navigator.share) {
      navigator.share({ title: 'HAVOC', text: text }).catch(function (e) {
        if (e && e.name !== 'AbortError') { console.warn('[HM] rank-up share failed', e); run.parts.status.textContent = t('Could not share. Try again.'); }
      });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        run.parts.status.textContent = t('Copied. Paste it anywhere.');
      }, function (e) {
        console.warn('[HM] rank-up copy failed', e);
        run.parts.status.textContent = text;
      });
      return;
    }
    run.parts.status.textContent = text;
  }

  function settle(run) {
    if (run.settled) return;
    run.settled = true;
    clearTimeout(run.timer);
    run.parts.root.classList.add('is-done');
    run.resolve(run.parts.root);
  }

  function remove(run, instant) {
    if (run.closed) return;
    run.closed = true;
    settle(run);
    document.removeEventListener('keydown', run.onKey, true);
    if (current === run) current = null;
    var root = run.parts.root;
    function gone() {
      if (root.parentNode) root.parentNode.removeChild(root);
      if (run.lastFocus && run.lastFocus.focus && document.contains(run.lastFocus)) run.lastFocus.focus();
    }
    if (instant || !HM.enabled()) { gone(); }
    else { root.classList.add('is-leaving'); setTimeout(gone, LEAVE_MS); }
    if (!instant && typeof run.opts.onClose === 'function') {
      try { run.opts.onClose(); } catch (e) { console.warn('[HM] rank-up onClose failed', e); }
    }
  }

  function wire(run) {
    var parts = run.parts;
    /* A tap during the run skips to the end; that same tap does not also press a button. */
    parts.root.addEventListener('pointerdown', function () {
      if (!run.settled) { run.swallow = true; settle(run); }
    });
    parts.root.addEventListener('click', function (e) {
      if (run.swallow) { run.swallow = false; e.stopPropagation(); e.preventDefault(); return; }
      if (e.target.closest('[data-rank-up-close]')) remove(run, false);
      else if (e.target.closest('[data-rank-up-share]')) doShare(run);
    }, true);
    run.onKey = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); remove(run, false); return; }
      if (e.key !== 'Tab') return;
      /* keep focus inside: Share <-> Continue */
      var first = parts.share;
      var last = parts.close;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === parts.root)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', run.onKey, true);
  }

  function play(target, opts) {
    var host = target && target.nodeType === 1 ? target : document.body;
    if (!host) { console.warn('[HM] rank-up: no place to mount'); return Promise.resolve(null); }
    var o = opts || {};
    if (current) remove(current, true);

    uid += 1;
    var info = details(o);
    var run = { info: info, opts: o, parts: build(info, P + '-title-' + uid), lastFocus: document.activeElement };
    var done = new Promise(function (resolve) { run.resolve = resolve; });
    current = run;
    wire(run);
    if (!HM.enabled()) run.parts.root.classList.add('is-done');
    host.appendChild(run.parts.root);
    try { run.parts.root.focus({ preventScroll: true }); } catch (e) { run.parts.root.focus(); }
    if (!HM.enabled()) settle(run);
    else run.timer = setTimeout(function () { settle(run); }, RUN_MS);
    return done;
  }

  /* Demo page: plays on load and on Replay with the next rank from the shared data. */
  function demo() {
    return play(document.body, { rank: 'platinum' });
  }

  HM.register(NAME, { play: play, demo: demo });
})();
