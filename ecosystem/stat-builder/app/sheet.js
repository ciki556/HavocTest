/* HAVOC Stat Builder screens: the character sheet (window.HavocSBSheet).
 * It only shows a scored result. The words come from HavocStatResults.sheet(); nothing is
 * scored here. The one sum in "How this was worked out" is shown only when it matches the
 * engine's own score, so the screen can never show a number the engine did not give.
 *
 *   HavocSBSheet.render(view) -> { el, radar, rows }
 *   HavocSBSheet.howBody(view) -> element for the "How this was worked out" sheet */
(function (root) {
  'use strict';

  const D = root.HavocSBDom;
  const h = D.h;
  const S = root.HavocSBScreens;

  function show(v) { return v === null || v === undefined ? '?' : String(v); }

  function gradeChip(grade) {
    const cls = grade === 'S' ? ' is-s' : grade === 'A' ? ' is-a' : grade === '?' ? ' is-unrated' : '';
    return h('span', { class: 'sb-grade' + cls, 'aria-label': grade === '?' ? 'not rated' : 'grade ' + grade }, grade);
  }

  function changeChip(change) {
    if (!change) return null;
    const cls = change.charAt(0) === '+' ? ' is-up' : change.charAt(0) === '-' ? ' is-down' : '';
    return h('span', { class: 'sb-change' + cls, 'aria-label': 'change since last time ' + change }, change);
  }

  /* ---------- one stat row, opens to its anchors and answers ---------- */
  function statRow(row, detail, index) {
    const panelId = 'sb-stat-' + row.key;
    const btn = h('button', { class: 'k-row sb-stat', type: 'button', 'aria-expanded': 'false', 'aria-controls': panelId, 'data-st-row': '' }, [
      h('span', { class: 'sb-stat-key', 'aria-hidden': 'true' }, row.key),
      h('span', { class: 'k-row-text' }, [h('b', {}, row.name.split(' (')[0]), h('span', {}, row.rated ? 'Confidence ' + row.confidence : 'Not enough answers to rate')]),
      h('span', { class: 'sb-stat-end' }, [
        changeChip(row.change),
        h('b', { class: 'sb-stat-score k-num', 'data-score': row.score === null ? '' : row.score }, show(row.score)),
        gradeChip(row.grade)
      ])
    ]);
    const steps = Object.keys(row.anchors).map(Number).sort(function (a, b) { return a - b; });
    const hit = steps.filter(function (s) { return row.score !== null && row.score >= s; }).pop();
    const panel = h('div', { class: 'sb-stat-panel', id: panelId, hidden: true }, [
      h('p', { class: 'sb-panel-head' }, row.name),
      h('ol', { class: 'sb-anchors' }, steps.map(function (s) {
        return h('li', { class: s === hit ? 'is-here' : '' }, [h('b', { class: 'k-num' }, s + '+'), h('span', {}, row.anchors[s])]);
      })),
      h('ul', { class: 'sb-items' }, detail.items.map(function (it) {
        return h('li', {}, [h('span', {}, it.label), h('span', { class: 'sb-items-a' }, it.answer), h('b', { class: 'k-num' }, it.points === null ? '–' : it.points)]);
      }))
    ]);
    btn.addEventListener('click', function () {
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      panel.hidden = open;
    });
    return h('li', { style: '--i:' + index }, [btn, panel]);
  }

  function group(title, rows, details) {
    return h('section', { class: 'k-section sb-group' }, [
      h('div', { class: 'k-section-head' }, [h('h2', {}, title)]),
      h('ul', { class: 'k-list' }, rows.map(function (r, i) {
        return statRow(r, details.filter(function (d) { return d.key === r.key; })[0], i);
      }))
    ]);
  }

  function textSection(title, children) {
    return h('section', { class: 'k-section', 'data-st-row': '' }, [h('div', { class: 'k-section-head' }, [h('h2', {}, title)]), children]);
  }

  /* ---------- the simulated integration panel ---------- */
  function integration(view) {
    const p = view.payload;
    const sp = p.startingProfile;
    const json = JSON.stringify(p, null, 2);
    const missing = view.adapterMissing;
    return h('section', { class: 'k-section sb-int', 'aria-labelledby': 'sb-int-h' }, [
      h('div', { class: 'k-section-head' }, [h('h2', { id: 'sb-int-h' }, 'Simulated HAVOC integration')]),
      h('p', { class: 'k-small' }, 'In the app, locking in sends this event to the Progression engine. Here it is only shown. Nothing leaves this phone.'),
      h('dl', { class: 'sb-int-facts' }, [
        h('dt', {}, 'Event'), h('dd', {}, h('code', {}, p.event)),
        h('dt', {}, 'Adapter'), h('dd', {}, view.adapterKind + ', ' + (missing.length ? 'missing ' + missing.join(', ') : 'every function in place')),
        h('dt', {}, 'Result'), h('dd', {}, h('code', {}, p.result.schema + '  ' + p.result.assessmentId)),
        h('dt', {}, 'Starting profile'), h('dd', {}, sp ? 'From ' + (sp.assessmentId === p.result.assessmentId ? 'this sheet' : 'an earlier sheet, ' + sp.assessmentId) + '. Read once, never written back.' : 'None yet. A sheet with a low answer check is not used.'),
        h('dt', {}, 'Rewards'), h('dd', {}, 'None. No XP, levels, ranks or loot come from this.')
      ]),
      h('details', { class: 'sb-json' }, [h('summary', {}, 'Event payload (JSON)'), h('pre', { tabindex: '0', 'aria-label': 'Event payload' }, json)])
    ]);
  }

  /* ---------- the whole sheet ---------- */
  // view: { result, sheet, previous, payload, adapterKind, adapterMissing, actions: {...}, isLive }
  function render(view) {
    const s = view.sheet;
    const r = view.result;
    const a = view.actions;
    const rows = s.rows;
    const details = s.breakdown.stats;
    const radar = root.HavocSBRadar.create(rows.map(function (x) { return { key: x.key, name: x.name, score: x.score }; }), {
      ghost: view.previous ? Object.keys(view.previous.stats).map(function (k) { return { key: k, score: view.previous.stats[k].score }; }) : null
    });

    const head = h('section', { class: 'k-hero sb-sheet-hero' }, [
      D.scene((root.HavocStatBank.stats.filter(function (x) { return x.key === r.class.primary; })[0] || {}).prop || 'rack', { seed: 41, lx: 195 }),
      h('div', { class: 'k-hero-body' }, [
        h('p', { class: 'k-kicker' }, /^\d{4}-\d{2}-\d{2}$/.test(s.heading) && root.HavocUI ? 'Locked in ' + root.HavocUI.date(r.completedAt, true) : s.heading),
        h('h1', { class: 'k-hero-title sb-class' + (s.className.length > 9 ? ' is-long' : ''), tabindex: '-1', 'data-st-title': '' }, s.className),
        h('p', { class: 'k-hero-line' }, s.classLine),
        h('p', { class: 'sb-sides' }, [
          h('span', {}, [h('i', {}, 'Body'), h('b', { class: 'k-num', 'data-count': show(r.body) }, show(r.body))]),
          h('span', {}, [h('i', {}, 'Life'), h('b', { class: 'k-num', 'data-count': show(r.life) }, show(r.life))])
        ])
      ])
    ]);

    const web = h('figure', { class: 'sb-web', 'data-st-row': '' }, [
      radar.el,
      h('figcaption', { class: 'sb-web-key' }, [
        h('span', { class: 'is-you' }, 'This sheet'),
        view.previous ? h('span', { class: 'is-them' }, 'Last sheet') : null
      ])
    ]);

    const body = rows.filter(function (x) { return x.domain === 'body'; });
    const life = rows.filter(function (x) { return x.domain === 'life'; });

    const strengths = s.strengths.length ? textSection('Strengths', h('ul', { class: 'sb-lines' }, s.strengths.map(function (x) {
      return h('li', {}, [h('b', {}, x.name), h('span', {}, x.line)]);
    }))) : null;

    const weak = s.weaknesses.length ? textSection('Weak spots', h('ol', { class: 'sb-quests' }, s.weaknesses.map(function (x) {
      return h('li', {}, [
        h('b', {}, x.name), h('span', { class: 'sb-quests-line' }, x.line),
        h('ul', { class: 'sb-quest-list' }, x.quests.map(function (q) { return h('li', {}, q); })),
        h('span', { class: 'sb-quests-note' }, x.note)
      ]);
    }))) : null;

    const notes = s.notes.length ? textSection('Notes', h('ul', { class: 'sb-notes' }, s.notes.map(function (n) { return h('li', {}, n); }))) : null;
    const check = s.checkLine ? h('div', { class: 'k-pad sb-gap' }, [h('p', { class: 'k-banner is-info sb-check' }, [D.icon('info'), h('span', {}, s.checkLine)])]) : null;

    const buttons = h('section', { class: 'k-section sb-actions' }, [
      h('button', { class: 'k-cta', type: 'button', onclick: a.share }, [D.icon('share'), h('span', {}, 'Share card')]),
      h('div', { class: 'sb-action-grid' }, [
        h('button', { class: 'k-btn', type: 'button', onclick: a.how }, 'How this was worked out'),
        h('button', { class: 'k-btn', type: 'button', onclick: a.copyStats }, 'Copy stats'),
        h('button', { class: 'k-btn', type: 'button', onclick: a.copyJson }, 'Copy JSON'),
        h('button', { class: 'k-btn', type: 'button', onclick: a.downloadJson }, [D.icon('download'), h('span', {}, 'Download JSON')]),
        h('button', { class: 'k-btn', type: 'button', onclick: a.history }, 'History'),
        h('button', { class: 'k-btn is-primary', type: 'button', onclick: a.retake }, 'Retake')
      ]),
      h('p', { class: 'k-small sb-gap-s' }, view.retakeNote)
    ]);

    const el = h('div', { class: 'sb-screen sb-sheet' }, [
      S.topBar({ over: true, title: 'Character', actions: [{ icon: 'clock', label: 'History', onClick: a.history }, { icon: 'x', label: 'Close sheet', onClick: a.close }] }),
      head, web,
      group('Body', body, details), group('Life', life, details),
      strengths, weak, notes, check, buttons,
      integration(view),
      h('footer', { class: 'k-pad sb-foot' }, [h('p', {}, s.disclaimer), h('p', {}, view.footer)])
    ]);
    return { el: el, radar: radar };
  }

  /* ---------- "How this was worked out" ---------- */
  function sumLine(stat, detailItems, prior) {
    const counted = detailItems.filter(function (i) { return i.points !== null && i.weight > 0; });
    if (stat.score === null || !counted.length) return null;
    const sw = counted.reduce(function (t, i) { return t + i.weight; }, 0);
    const swp = counted.reduce(function (t, i) { return t + i.weight * i.points; }, 0);
    const shown = Math.round(Math.max(0, Math.min(100, (swp + prior.weight * prior.points) / (sw + prior.weight))));
    if (shown !== stat.score) return null;
    const r1 = function (n) { return Math.round(n * 10) / 10; };
    return '(' + r1(swp) + ' + ' + r1(prior.weight * prior.points) + ') ÷ (' + r1(sw) + ' + ' + prior.weight + ') = ' + stat.score;
  }

  function howBody(view) {
    const b = view.sheet.breakdown;
    const prior = view.prior;
    const stats = b.stats.map(function (st) {
      const line = sumLine(st, st.items, prior);
      return h('section', { class: 'sb-how-stat' }, [
        h('h3', {}, [h('span', {}, st.name), h('span', { class: 'sb-how-score' }, [h('b', { class: 'k-num' }, show(st.score)), gradeChip(st.grade)])]),
        h('p', { class: 'k-small' }, 'Confidence ' + st.confidence + ' (' + Math.round(st.confidenceValue * 100) + '% of this stat answered)'),
        h('table', { class: 'sb-how-table' }, [
          h('thead', {}, h('tr', {}, [h('th', { scope: 'col' }, 'Answer'), h('th', { scope: 'col' }, 'Kind × weight'), h('th', { scope: 'col' }, 'Points')])),
          h('tbody', {}, st.items.map(function (it) {
            return h('tr', {}, [
              h('td', {}, [h('b', {}, it.label), h('span', {}, it.answer), it.note ? h('em', {}, it.note) : null]),
              h('td', {}, it.kind + ' × ' + it.weight),
              h('td', { class: 'k-num' }, it.points === null ? '–' : it.points)
            ]);
          }))
        ]),
        line ? h('p', { class: 'sb-how-sum k-num' }, line) : null
      ]);
    });
    const rules = [b.points, b.prior, b.claimGap, b.confidenceRule, b.gradeRule, b.scale];
    return h('div', {}, [
      h('p', { class: 'k-small' }, 'Each kind of answer has a weight: puzzles and trials count most, how you feel counts least. A stat is the weighted average, starting from a small base.'),
      h('ul', { class: 'sb-how-rules' }, rules.map(function (r) { return h('li', {}, r); })),
      b.flags.length ? h('div', { class: 'sb-how-flags' }, [
        h('h3', {}, 'Answers that did not line up'),
        h('p', { class: 'k-small' }, b.flagsEffect),
        h('ul', {}, b.flags.map(function (f) { return h('li', {}, f); }))
      ]) : null
    ].concat(stats, [h('p', { class: 'k-small sb-gap' }, b.calibration || '')]));
  }

  root.HavocSBSheet = Object.freeze({ render: render, howBody: howBody });
})(window);
