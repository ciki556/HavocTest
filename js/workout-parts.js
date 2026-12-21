/* HAVOC workout page, orange look (B3): the parts the orange design added around js/workout.js,
   kept out of workout.js (over 800 lines). window.HavocWorkoutParts:
     photoFor(dayTitle)        the photo for the day (push, pull, legs, upper, lower, gym)
     estKg(exercises, toNumber) the planned sets' weight × reps, summed (0 when nothing is weighed)
     tab() / setTab(name)      'ex' or 'sum': the Exercises / Summary switch on the logging page
     isOpen(ei)                an "Up next" row is open (its details shown)
     connect(getData)          workout.js hands over a function giving the Summary's numbers:
                               { done, total, liftedKg, volume: {now, then, day, date} | null,
                                 xp, today, canDuel }
     refresh()                 paints the Summary again if it is showing
   Taps: [data-wo-tab] switches the panel, [data-expand] opens or closes an Up next row. Both are
   handled here (document-level, so redraws keep working); workout.js's own taps are untouched. */
(function () {
  'use strict';

  var state = { tab: 'ex', open: Object.create(null), getData: null, streak: null, duelAsked: false };

  function t(text) { return window.BroteinI18n ? window.BroteinI18n.t(text) : text; }
  function fill(template, values) {
    return t(template).replace(/\{(\w+)\}/g, function (m, k) { return values && k in values ? String(values[k]) : m; });
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name, cls) { return window.FL_ICON ? window.FL_ICON(name, cls) : ''; }
  function fmt(n) { return window.HavocUI && window.HavocUI.fmt ? window.HavocUI.fmt(n) : Math.round(n).toLocaleString(); }

  /* the day's photo: by the words in its title, the push photo otherwise. Full-body, core and
     mobility days get 'gym' (the push photo until PHOTO_FILES has a gym key, requests/B3.md 1). */
  var PHOTO_RULES = [
    [/leg|lower|squat|glute/i, 'legs'], [/pull|back|row/i, 'pull'], [/push|chest|press/i, 'push'],
    [/upper|arm|shoulder/i, 'upper'], [/full|total|core|abs|mobility|stretch/i, 'gym']
  ];
  function photoFor(title) {
    var hit = PHOTO_RULES.find(function (rule) { return rule[0].test(String(title || '')); });
    return hit ? hit[1] : 'push';
  }

  function estKg(exercises, toNumber) {
    return Math.round((exercises || []).reduce(function (sum, ex) {
      if (ex.timed) return sum;
      return sum + ex.rows.reduce(function (n, row) { return n + (toNumber(row.w) || 0) * (toNumber(row.r) || 0); }, 0);
    }, 0));
  }

  /* ---- the Exercises / Summary switch ---- */
  function applyTab() {
    var root = document.documentElement;
    root.classList.toggle('wo-tab-sum', state.tab === 'sum');
    document.querySelectorAll('[data-wo-tab]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-wo-tab') === state.tab));
    });
    if (state.tab === 'sum') paint();
  }
  function setTab(name) {
    state.tab = name === 'sum' ? 'sum' : 'ex';
    applyTab();
  }

  /* ---- the Summary ---- */
  function kv(key, value, cls) {
    return '<div><span class="k-kv-k">' + esc(key) + '</span><span class="k-kv-v' + (cls ? ' ' + cls : '') + '" data-no-translate>' + value + '</span></div>';
  }
  function streakValue() {
    var s = state.streak;
    if (!s) return '';
    var current = Math.max(0, Number(s.current) || 0);
    return String(s.today === 'pending' ? current + 1 : current);
  }
  function volumeHead(v) {
    if (!v || !(v.then > 0) || !(v.now > 0)) {
      return { icon: icon('dumbbell', 'k-ic-you'), title: t('No volume to compare yet'), sub: '' };
    }
    var pct = Math.round((v.now / v.then - 1) * 100);
    var sub = v.date ? fill('Against {day} on {date}', { day: v.day, date: v.date }) : '';
    if (pct > 0) return { icon: icon('trendUp', 'k-ic-up'), title: fill('Volume up {n}%', { n: pct }), sub: sub };
    if (pct < 0) return { icon: icon('trendDown', 'k-ic-down'), title: fill('Volume down {n}%', { n: -pct }), sub: sub };
    return { icon: icon('dumbbell', 'k-ic-you'), title: t('Same volume as last time'), sub: sub };
  }
  function summaryHtml(d) {
    var head = volumeHead(d.volume);
    var rows = [
      kv(t('Sets done'), esc(fill('{done} of {total}', { done: d.done, total: d.total }))),
      kv(t('Lifted'), esc(fmt(d.liftedKg)) + ' kg')
    ];
    if (d.xp != null) rows.push(kv(t('RP when you finish'), icon('star') + esc(String(d.xp)), 'is-you'));
    var streak = streakValue();
    if (streak) rows.push(kv(t('Streak day'), esc(streak)));
    return '<div class="k-section-head wo-head-row"><h2>' + esc(t('So far today')) + '</h2></div>'
      + '<div class="k-xrow is-open wo-sum-card">'
      + '<div class="k-xrow-head wo-sum-head">' + head.icon
      + '<span class="k-xrow-main"><span class="k-xrow-title" data-no-translate>' + esc(head.title) + '</span>'
      + (head.sub ? '<span class="k-xrow-sub" data-no-translate>' + esc(head.sub) + '</span>' : '') + '</span></div>'
      + '<div class="k-xrow-body">' + rows.join('') + '</div></div>'
      + '<a class="zd-done wo-duel wo-sum-duel" id="woSumDuel" href="/html/duels.html" hidden></a>';
  }
  function paint() {
    var slot = document.getElementById('woSum');
    if (!slot || !state.getData) return;
    var data = state.getData();
    if (!data) return;
    var duel = document.getElementById('woSumDuel');
    var keep = duel && !duel.hidden ? duel : null;
    slot.innerHTML = summaryHtml(data);
    if (keep) slot.replaceChild(keep, document.getElementById('woSumDuel'));
    askStreak();
    askDuel(data);
  }
  function askStreak() {
    if (state.streak || state.streakAsked || !window.BroteinStreak || !window.BroteinStreak.mine) return;
    state.streakAsked = true;
    Promise.resolve(window.BroteinStreak.mine()).then(function (s) {
      state.streak = s || null;
      if (s && state.tab === 'sum') paint();
    }).catch(function (error) { console.warn('Workout summary: no streak', error); });
  }
  function askDuel(data) {
    var row = document.getElementById('woSumDuel');
    if (!row || !window.BroteinDuels || !data.canDuel || state.duelAsked) return;
    state.duelAsked = true;
    window.BroteinDuels.finish(row, { today: data.today })
      .catch(function (error) { console.warn('Workout summary: no duel row', error); });
  }

  /* ---- taps ---- */
  document.addEventListener('click', function (event) {
    var tab = event.target.closest('[data-wo-tab]');
    if (tab) { setTab(tab.getAttribute('data-wo-tab')); return; }
    var expand = event.target.closest('[data-expand]');
    if (!expand) return;
    var ei = expand.getAttribute('data-expand');
    var row = expand.closest('.k-xrow');
    var open = !state.open[ei];
    if (open) state.open[ei] = true; else delete state.open[ei];
    if (row) row.classList.toggle('is-open', open);
    expand.setAttribute('aria-expanded', String(open));
  });

  window.HavocWorkoutParts = Object.freeze({
    photoFor: photoFor,
    estKg: estKg,
    tab: function () { return state.tab; },
    setTab: setTab,
    applyTab: applyTab,
    isOpen: function (ei) { return Boolean(state.open[String(ei)]); },
    connect: function (getData) { state.getData = typeof getData === 'function' ? getData : null; },
    refresh: function () { if (state.tab === 'sum') paint(); }
  });
})();
