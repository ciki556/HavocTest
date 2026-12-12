/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/achievement-unlock.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* achievement-unlock (Floodlight II): an achievement you just earned.

   1) Toast (after a workout):  HM.play('achievement-unlock', null, opts)
      A toast rises at the bottom, the medal flips in, a light sweeps across it and the RP chip
      counts up. Tapping the toast opens Achievements. It leaves on its own after `hold`.
      opts { key, title, note, icon, points, unit, href, onOpen, delay, hold }
        key     achievement key, e.g. 'streak_30' (added to the default link as ?new=<key>)
        title   'Thirty days'   note 'A 30-day streak'   icon: a FL_ICON / HK.icon name ('flame')
        points  RP (or XP) the chip counts to; 0 or missing = no chip.  unit: default 'RP'
        href    where a tap goes; default /html/achievements.html, plus ?new=<key>
        onOpen  optional fn(event, opts): called on tap; call event.preventDefault() in it to
                stay on the page (e.g. to open an in-app layer instead)
        delay   ms before it starts (default 0)   hold: ms it stays up (default 4200)
      Several calls queue: one toast at a time. Resolves when that toast has gone.
      HM.play('achievement-unlock', null, { dismiss: true }) takes it down early and drops the queue.

   2) In place (Achievements page): HM.play('achievement-unlock', rowOrMedal, opts)
      el: the .ach-row button (or anything holding an .ach-medal). The medal flips in with the
      sweep, the row glows once and a "New" chip is added to .k-row-end (it stays).
      opts { now: true } plays at once; by default it waits until the row is on screen.
      Resolves when the run is over (~1.4s).

   Motion off or reduced motion: the end state at once (the toast still shows and leaves). */
(function () {
  'use strict';

  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[achievement-unlock] motion-core.js must load first'); return; }

  var NAME = 'achievement-unlock';
  var P = 'm-achievement-unlock';
  var HOLD_MS = 4200;         // how long the toast stays up
  var LEAVE_MS = 260;         // matches --m-au-leave
  var RUN_MS = 1660;          // longest toast piece: shine starts 760 + runs 900
  var ROW_RUN_MS = 1400;      // row glow
  var CHIP_AT_MS = 640;       // matches --m-au-chip-at
  var COUNT_MS = 600;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var MEDAL_PATH = 'M6 2h4.5l2 5h-4.5zM13.5 2H18l-2 5h-1.5zM12 8a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm0 3.5-1.2 2.4-2.6.4 1.9 1.8-.5 2.6 2.4-1.2 2.4 1.2-.5-2.6 1.9-1.8-2.6-.4z';

  var queue = Promise.resolve();
  var current = null;         // { root, timers, resolve }
  var dismissed = 0;          // bumped by dismiss(): a toast still waiting then never shows

  function warn(msg) { if (window.console) console.warn('[' + NAME + '] ' + msg); }

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* An icon as a DOM <svg>, from the page's icon set (path only), else the medal. */
  function iconPath(name) {
    var markup = '';
    try {
      if (name && window.HavocUI && typeof window.HavocUI.icon === 'function' && (window.FL_ICON_NAMES || []).indexOf(name) === -1) markup = window.HavocUI.icon(name) || '';
      else if (name && window.FL_ICON && (window.FL_ICON_NAMES || []).indexOf(name) !== -1) markup = window.FL_ICON(name);
    } catch (e) { markup = ''; }
    var m = /\sd="([^"]+)"/.exec(markup);
    return m ? m[1] : MEDAL_PATH;
  }
  function iconSvg(name) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', iconPath(name));
    svg.appendChild(path);
    return svg;
  }

  function sweepInto(medal) {
    var clip = node('span', P + '-clip');
    clip.setAttribute('aria-hidden', 'true');
    clip.appendChild(node('span', P + '-sweep'));
    medal.appendChild(clip);
    return clip;
  }

  function defaultHref(key) {
    var base = '/html/achievements.html';
    return base + (key ? '?new=' + encodeURIComponent(key) : '');
  }

  function unitOf(o) { return o.unit ? String(o.unit) : 'RP'; }
  function pointsOf(o) { var n = Math.round(Number(o.points)); return isFinite(n) && n > 0 ? n : 0; }
  function plus(n) { return '+' + Math.round(n).toLocaleString('en-US'); }

  function spoken(o) {
    var pts = pointsOf(o);
    return 'Achievement unlocked: ' + (o.title || 'New achievement') + '.' + (pts ? ' ' + plus(pts) + ' ' + unitOf(o) + '.' : '');
  }

  /* ---------- toast ---------- */
  function buildMedal(o) {
    var medal = node('span', P + '-medal ' + P + '-flip');
    medal.setAttribute('aria-hidden', 'true');
    var glow = node('span', P + '-glow');
    medal.appendChild(glow);
    medal.appendChild(iconSvg(o.icon || 'medal'));
    sweepInto(medal);
    return medal;
  }

  function buildText(o) {
    var text = node('span', P + '-text');
    text.appendChild(node('span', P + '-kicker', 'Achievement unlocked'));
    text.appendChild(node('span', P + '-title', o.title || 'New achievement'));
    if (o.note) text.appendChild(node('span', P + '-note', o.note));
    return text;
  }

  function buildChip(o) {
    var chip = node('span', 'k-badge is-you ' + P + '-chip');
    chip.setAttribute('aria-hidden', 'true');
    var num = node('b', 'hm-num', HM.enabled() ? '+0' : plus(pointsOf(o)));
    chip.appendChild(num);
    chip.appendChild(document.createTextNode(' ' + unitOf(o)));
    return chip;
  }

  function buildToast(o) {
    var root = node('div', P + ' is-running');
    var card = node('a', P + '-card');
    card.href = o.href || defaultHref(o.key);
    card.setAttribute('aria-label', spoken(o) + ' Open achievements');
    var shine = node('span', P + '-shine');
    shine.setAttribute('aria-hidden', 'true');
    card.appendChild(shine);
    card.appendChild(buildMedal(o));
    card.appendChild(buildText(o));
    if (pointsOf(o)) card.appendChild(buildChip(o));
    var live = node('span', P + '-sr');
    live.setAttribute('role', 'status');
    root.appendChild(card);
    root.appendChild(live);
    card.addEventListener('click', function (e) {
      if (typeof o.onOpen !== 'function') return;
      try { o.onOpen(e, o); } catch (err) { warn('onOpen failed: ' + err); }
    });
    return { root: root, card: card, live: live };
  }

  function removeNow(run) {
    run.timers.forEach(clearTimeout);
    if (run.root.parentNode) run.root.parentNode.removeChild(run.root);
    if (current === run) current = null;
    run.resolve();
  }

  function leave(run) {
    if (!HM.enabled()) { removeNow(run); return; }
    run.root.classList.add('is-leaving');
    run.timers.push(setTimeout(function () { removeNow(run); }, LEAVE_MS));
  }

  function showToast(o) {
    return new Promise(function (resolve) {
      var parts = buildToast(o);
      var run = { root: parts.root, timers: [], resolve: resolve };
      current = run;
      document.body.appendChild(parts.root);
      /* Announce once, after insertion, with the final numbers (the counter itself is hidden). */
      run.timers.push(setTimeout(function () { parts.live.textContent = spoken(o); }, 60));
      var num = parts.card.querySelector('.' + P + '-chip b');
      if (num && HM.enabled()) {
        run.timers.push(setTimeout(function () { HM.countUp(num, 0, pointsOf(o), COUNT_MS, plus); }, CHIP_AT_MS));
      }
      run.timers.push(setTimeout(function () { parts.root.classList.remove('is-running'); }, HM.enabled() ? RUN_MS : 0));
      var hold = isFinite(Number(o.hold)) && Number(o.hold) > 0 ? Number(o.hold) : HOLD_MS;
      run.timers.push(setTimeout(function () { leave(run); }, hold));
    });
  }

  function playToast(opts) {
    var o = Object.assign({}, opts || {});
    var delay = isFinite(Number(o.delay)) && Number(o.delay) > 0 ? Number(o.delay) : 0;
    var epoch = dismissed;
    var start = queue.then(function () {
      return new Promise(function (r) { setTimeout(r, delay); });
    }).then(function () {
      /* dismissed while it waited: it never shows */
      return document.body && epoch === dismissed ? showToast(o) : null;
    }).catch(function (e) { warn('toast failed: ' + e); });
    queue = start;
    return start;
  }

  /* ---------- in place, on a row of the Achievements page ---------- */
  function addNewChip(row) {
    var end = row.querySelector('.k-row-end');
    if (!end || end.querySelector('.' + P + '-new')) return;
    end.insertBefore(node('span', 'k-badge is-you ' + P + '-new', 'New'), end.firstChild);
  }

  function runRow(row, medal) {
    return new Promise(function (resolve) {
      Array.prototype.forEach.call(medal.querySelectorAll('.' + P + '-clip'), function (c) { c.parentNode.removeChild(c); });
      row.classList.remove(P + '-row');
      medal.classList.remove(P + '-flip');
      void medal.offsetWidth;            // restart the CSS animations on a replay
      row.classList.add(P + '-row');
      medal.classList.add(P + '-flip');
      var clip = sweepInto(medal);
      addNewChip(row);
      setTimeout(function () {
        row.classList.remove(P + '-row');
        medal.classList.remove(P + '-flip');
        if (clip.parentNode) clip.parentNode.removeChild(clip);
        resolve(row);
      }, HM.enabled() ? ROW_RUN_MS : 0);
    });
  }

  function playRow(el, opts) {
    var medal = el.classList.contains('ach-medal') ? el : el.querySelector('.ach-medal');
    if (!medal) { warn('no .ach-medal in that element'); return Promise.resolve(null); }
    var row = el.closest('.ach-row, .k-row') || el;
    if (opts && opts.now) return runRow(row, medal);
    return new Promise(function (resolve) {
      HM.onVisible(row, function () { runRow(row, medal).then(resolve); }, 0.6);
    });
  }

  /* ---------- registry ---------- */
  function play(el, opts) {
    if (opts && opts.dismiss) { dismiss(); return Promise.resolve(null); }
    if (el && el.nodeType === 1) return playRow(el, opts || {});
    return playToast(opts);
  }

  /* Demo: drop any toast still up, then play the toast and the page row together. */
  function demo(root) {
    var scope = root && root.querySelector ? root : document;
    if (current) removeNow(current);
    queue = Promise.resolve();
    var data = window.AU_DEMO || {};
    var row = scope.querySelector('[data-au-demo-row]');
    if (row) playRow(row, { now: true });
    return playToast(data.toast || { key: 'streak_30', title: 'Thirty days', note: 'A 30-day streak', icon: 'flame', points: 25 });
  }

  /* Takes the toast down and drops any that wait: leaving the finish screen. */
  function dismiss() {
    dismissed += 1;
    queue = Promise.resolve();
    /* gone at once: the screen it belongs to is already fading out under it */
    if (current) removeNow(current);
  }

  HM.register(NAME, { play: play, demo: demo });
})();
