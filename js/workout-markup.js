/* HAVOC workout page, orange look (B3): markup builders for js/workout.js, kept out of it
   (over 800 lines). Every builder takes plain values and returns HTML; workout.js keeps the
   state, the ids, the data-* hooks' handlers and the order things are drawn in.
   window.HavocWorkoutMarkup:
     photo(name, backHtml)       the day's photo with the round Back button over it
     tiles(info)                 the three tiles: exercises, about N min, est. kg (or sets)
     tabs(tab)                   the Exercises / Summary switch (data-wo-tab)
     week(days, lang)            the Mon-Sun row under the tiles, plus its words for screen readers
     prevRow(row)                an exercise above the one drawn large (data-view)
     upNext(row)                 an exercise still to come, as an expand row (data-view, data-expand)
     bar.all / start / rest / tick(info)   the bar beside the menu button, by state
     volume(exercises, toNumber) today's ticked kg, and the part of it that has a last time */
(function () {
  'use strict';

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
  function busy(on) { return on ? ' aria-busy="true"' : ''; }

  function photo(name, backHtml) {
    return '<div class="wo-photo" data-scene="rack" data-photo="' + esc(name) + '" data-seed="5" aria-hidden="true"></div>'
      + '<div class="wo-photo-top">' + backHtml + '</div>';
  }

  /* info: { count, minutes, estKg, sets, lang } */
  function tiles(info) {
    var third = info.estKg > 0
      ? [icon('weight'), fill('Est. {n} kg', { n: info.estKg.toLocaleString(info.lang) })]
      : [icon('check'), fill(info.sets === 1 ? '1 set' : '{n} sets', { n: info.sets })];
    return '<div class="k-tiles wo-tiles">' + [
      [icon('dumbbell'), fill(info.count === 1 ? '1 exercise' : '{n} exercises', { n: info.count })],
      [icon('clock'), fill('About {m} min', { m: info.minutes })],
      third
    ].map(function (tile) {
      return '<div class="k-tile">' + tile[0] + '<span class="k-tile-label" data-no-translate>' + esc(tile[1]) + '</span></div>';
    }).join('') + '</div>';
  }

  function tabs(tab) {
    var button = function (name, label) {
      return '<button type="button" role="tab" data-wo-tab="' + name + '" aria-selected="' + (tab === name) + '">' + esc(fill(label)) + '</button>';
    };
    return '<div class="k-seg wo-seg" role="tablist" aria-label="' + esc(fill('Workout view')) + '">'
      + button('ex', 'Exercises') + button('sum', 'Summary') + '</div>';
  }

  /* days: [{ date, today, past, done, label, title }] x 7 (workout.js weekRow) */
  function week(days, lang) {
    if (!days || days.length !== 7) return '';
    var items = days.map(function (day) {
      var kind = day.done ? 'is-done' : day.label ? 'is-session' : 'is-rest';
      var classes = ['wo-day', kind, day.today ? 'is-today' : '', day.past && !day.done ? 'is-past' : ''].filter(Boolean).join(' ');
      var name = day.today ? '<small>Today</small>' : '<small data-no-translate>' + esc(day.date.toLocaleDateString(lang, { weekday: 'short' })) + '</small>';
      var mark = day.done ? icon('check') : day.label ? '<b data-no-translate>' + esc(day.label) + '</b>' : '<i class="wo-dash"></i>';
      return '<li class="' + classes + '">' + name + '<span class="wo-day-mark">' + mark + '</span></li>';
    });
    var spoken = days.filter(function (day) { return day.label; }).map(function (day) {
      return day.date.toLocaleDateString(lang, { weekday: 'long' }) + (day.today ? ' (' + fill('Today') + ')' : '')
        + ': ' + day.title + (day.done ? ', ' + fill('done') : '');
    });
    return '<ol class="wo-week" aria-hidden="true">' + items.join('') + '</ol>'
      + (spoken.length ? '<p class="sr-only" data-no-translate>' + esc(fill('This week') + ': ' + spoken.join('. ') + '.') + '</p>' : '');
  }

  /* row: { ei, name, text, done, busy } */
  function prevRow(row) {
    var done = row.done ? ' is-done' : '';
    return '<li data-card="' + row.ei + '"><button type="button" class="wo-next wo-prev' + done + '" data-view="' + row.ei + '"' + busy(row.busy) + '>'
      + '<span class="wo-row-text"><b id="exName' + row.ei + '" data-no-translate>' + esc(row.name) + '</b>'
      + '<span data-no-translate>' + esc(row.text) + '</span></span>'
      + '<span class="wo-next-end' + done + '">' + (row.done ? icon('check') : icon('caretRight')) + '</span></button></li>';
  }

  function kv(key, valueHtml, cls) {
    return '<div><span class="k-kv-k">' + esc(key) + '</span><span class="k-kv-v' + (cls ? ' ' + cls : '') + '" data-no-translate>' + valueHtml + '</span></div>';
  }

  /* row: { ei, open, name, state, busy, lastDate, lastSetsHtml, best, rest, muscles }.
     Best set is last time's best, not a gain, so it reads in the plain text colour. */
  function upNext(row) {
    var ei = row.ei;
    var body = [
      row.lastDate ? kv(fill('Last time, {date}', { date: row.lastDate }), row.lastSetsHtml) : '',
      row.best ? kv(fill('Best set'), esc(row.best)) : '',
      kv(fill('Rest'), esc(fill('{n} s', { n: row.rest }))),
      row.muscles ? kv(fill('Muscles'), esc(row.muscles), 'wo-muscles') : ''
    ].join('');
    return '<li class="k-xrow wo-up' + (row.open ? ' is-open' : '') + '" data-card="' + ei + '">'
      + '<div class="wo-up-head">'
      + '<button type="button" class="wo-next wo-up-main" data-view="' + ei + '"' + busy(row.busy) + '>'
      + '<span class="k-rank-num" aria-hidden="true">' + (ei + 1) + '</span>'
      + '<span class="wo-row-text"><b id="exName' + ei + '" data-no-translate>' + esc(row.name) + '</b><span data-no-translate>' + esc(row.state) + '</span></span></button>'
      + '<button type="button" class="wo-up-chev" data-expand="' + ei + '" aria-expanded="' + Boolean(row.open) + '" aria-controls="woUp' + ei + '" aria-label="'
      + esc(fill('Details')) + '" aria-describedby="exName' + ei + '">' + icon('chevDown', 'k-xrow-chev') + '</button>'
      + '</div><div class="k-xrow-body" id="woUp' + ei + '">' + body + '</div></li>';
  }

  /* ---- the bar beside the menu button ---- */
  function stepper(field, value, unit, label) {
    return '<div class="wo-stepper" role="group" aria-label="' + esc(fill(label)) + '">'
      + '<button type="button" class="wo-step" data-step="' + field + '" data-dir="-1" aria-label="' + esc(fill('Less')) + '">' + icon('minus') + '</button>'
      + '<span class="wo-step-val" aria-live="polite" data-no-translate>' + esc(value || '0') + '<small>' + unit + '</small></span>'
      + '<button type="button" class="wo-step" data-step="' + field + '" data-dir="1" aria-label="' + esc(fill('More')) + '">' + icon('plus') + '</button></div>';
  }
  function barText(bold, sub, subAttrs) {
    return '<div class="wo-bar-txt"><b data-no-translate>' + esc(bold) + '</b><span' + (subAttrs || '') + '>' + esc(sub) + '</span></div>';
  }
  var bar = Object.freeze({
    /* { done, total, sub, error, finishing } */
    all: function (info) {
      var attrs = info.error ? ' class="is-bad" role="alert"' : '';
      return '<div class="wo-bar is-all">' + barText(fill('{done} of {total}', { done: info.done, total: info.total }), info.sub, attrs)
        + '<button type="button" class="k-btn is-primary wo-bar-btn" data-finish' + (info.finishing ? ' disabled' : '') + '><span>'
        + (info.finishing ? 'Saving…' : 'Finish workout') + '</span></button></div>';
    },
    /* { title, name, n, total }: one line; a long name is cut short, "set 1 of 2" never is */
    start: function (info) {
      var split = fill('First: {name}, set {n} of {total}', { name: '\u0001', n: info.n, total: info.total }).split('\u0001');
      var keep = function (text) { return esc(text || '').replace(/ /g, '&nbsp;'); };
      var label = esc(fill('Start {name}', { name: info.title }));
      return '<button type="button" class="wo-bar wo-start-bar" data-start aria-label="' + label + '">'
        + '<span class="wo-bar-txt"><b data-no-translate>' + label + '</b><span class="wo-first" data-no-translate>' + keep(split[0])
        + '<span class="nm">' + esc(info.name) + '</span>' + keep(split[1]) + '</span></span>'
        + '<span class="wo-bar-cta" aria-hidden="true">' + icon('play') + '<span>Start</span></span></button>';
    },
    /* { timed, weight, reps, name, n }: the clock, the next set, Skip, the fuse; steppers above */
    rest: function (info) {
      var next = esc(fill('Next: {name}, set {n}', { name: info.name, n: info.n }));
      var weight = info.timed ? '' : stepper('w', info.weight, 'kg', 'Next set weight');
      var reps = stepper('r', info.reps, info.timed ? 'sec' : 'reps', info.timed ? 'Next set seconds' : 'Next set reps');
      return '<div class="wo-rest-steps" role="group" aria-label="' + next + '"><div class="wo-steppers' + (info.timed ? ' is-one' : '') + '">' + weight + reps + '</div></div>'
        + '<div class="wo-bar is-rest"><div class="wo-bar-txt" role="timer" aria-label="' + esc(fill('Rest left')) + '">'
        + '<span class="rest-row"><b class="rest-clock wo-clock" data-no-translate></b><span class="rest-label">Rest left</span></span>'
        + '<span class="rest-next-label" data-no-translate>' + next + '</span></div>'
        + '<button type="button" class="k-btn is-primary wo-bar-btn wo-skip" data-skip><span>Skip</span></button>'
        + '<span class="wo-drain" aria-hidden="true"><i></i></span></div>';
    },
    /* { numbers, name, n, total } */
    tick: function (info) {
      return '<div class="wo-bar">' + barText(info.numbers, fill('{name}, set {n} of {total}', { name: info.name, n: info.n, total: info.total }), ' data-no-translate')
        + '<button type="button" class="k-btn is-primary wo-bar-btn" data-tick aria-label="' + esc(fill('Tick set {n} of {name}', { n: info.n, name: info.name })) + '">'
        + icon('check') + '<span>Tick</span></button></div>';
    }
  });

  /* today's ticked kg (lifted) and, for the sets that have a last time, now vs then */
  function volume(exercises, toNumber) {
    var sum = { lifted: 0, now: 0, then: 0 };
    (exercises || []).forEach(function (ex) {
      if (ex.timed) return;
      ex.rows.forEach(function (row, si) {
        if (!row.done) return;
        var kg = (toNumber(row.w) || 0) * (toNumber(row.r) || 0);
        var before = ex.last[si];
        sum = {
          lifted: sum.lifted + kg,
          now: sum.now + (before ? kg : 0),
          then: sum.then + (before ? (before.w || 0) * (before.r || 0) : 0)
        };
      });
    });
    return sum;
  }

  window.HavocWorkoutMarkup = Object.freeze({
    photo: photo, tiles: tiles, tabs: tabs, week: week, prevRow: prevRow, upNext: upNext, bar: bar, volume: volume
  });
})();
