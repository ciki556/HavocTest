/* HAVOC Stat Builder screens: start, setup, the trials note, the review gate and history
 * (window.HavocSBScreens). Each function returns an element; the flow lives in app.js.
 * No screen says how many questions there are or how many are left. */
(function (root) {
  'use strict';

  const D = root.HavocSBDom;
  const h = D.h;
  const LOGO = 'assets/havoc-logo.png';

  function topBar(opts) {
    const o = opts || {};
    const actions = (o.actions || []).map(function (a) {
      return h('button', { class: 'icon-btn on-scene', type: 'button', 'aria-label': a.label, onclick: a.onClick }, [D.icon(a.icon)]);
    });
    return h('header', { class: 'k-top' + (o.over ? ' is-over' : '') }, [
      h('span', { class: 'k-top-logo' }, [h('img', { src: LOGO, alt: 'HAVOC', width: 44, height: 44, decoding: 'async' })]),
      h('p', { class: 'k-top-title' }, o.title || 'Stat Builder'),
      h('div', { class: 'k-top-actions' }, actions)
    ]);
  }

  function hero(prop, kicker, title, line, opts) {
    const o = opts || {};
    return h('section', { class: 'k-hero sb-hero' + (o.short ? ' is-short' : '') }, [
      D.scene(prop, { seed: o.seed || 11, lx: o.lx }),
      h('div', { class: 'k-hero-body' }, [
        kicker ? h('p', { class: 'k-kicker' }, kicker) : null,
        h('h1', { class: 'k-hero-title' + (o.long ? ' is-long' : ''), tabindex: '-1', 'data-st-title': '' }, title),
        line ? h('p', { class: 'k-hero-line' }, line) : null
      ])
    ]);
  }

  /* ---------- start ---------- */
  // opts: { resume: bool, lastRun: result|null, trialsFirst, onStart(trialsFirst), onResume(), onFresh(), onLastSheet(), onHistory() }
  function start(opts) {
    let trialsFirst = Boolean(opts.trialsFirst);
    const seg = h('div', { class: 'k-seg sb-seg', role: 'group', 'aria-label': 'When to do the trials' }, [
      [false, 'Trials at the end'], [true, 'Trials first']
    ].map(function (pair) {
      return h('button', { type: 'button', 'aria-pressed': pair[0] === trialsFirst ? 'true' : 'false', onclick: function (e) {
        trialsFirst = pair[0];
        Array.prototype.forEach.call(seg.children, function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); });
      } }, pair[1]);
    }));

    const body = [];
    if (opts.resume) {
      body.push(h('div', { class: 'sb-resume', 'data-st-row': '' }, [
        h('h2', { class: 'sb-h2' }, 'Pick up where you left off?'),
        h('p', { class: 'k-small' }, 'Your answers so far are saved on this phone.'),
        h('div', { class: 'k-btn-row sb-gap' }, [
          h('button', { class: 'k-btn', type: 'button', onclick: opts.onFresh }, 'Start over'),
          h('button', { class: 'k-btn is-primary', type: 'button', onclick: opts.onResume }, 'Continue')
        ])
      ]));
    } else {
      body.push(
        h('div', { class: 'sb-start-pick', 'data-st-row': '' }, [seg, h('p', { class: 'k-small sb-gap-s' }, 'Trials need a chair and 2 metres (6 feet) of clear floor.')]),
        h('button', { class: 'k-cta', type: 'button', onclick: function () { opts.onStart(trialsFirst); } }, 'Start')
      );
    }
    body.push(h('p', { class: 'k-small sb-care' }, 'If you have an injury or a health condition, skip the trials or ask a doctor first.'));

    if (opts.lastRun) {
      body.push(h('ul', { class: 'k-list sb-gap-l' }, [
        h('li', {}, [h('button', { class: 'k-row', type: 'button', onclick: opts.onLastSheet }, [
          h('span', { class: 'k-row-icon' }, [D.icon('shield')]),
          h('span', { class: 'k-row-text' }, [h('b', {}, 'Your last sheet'), h('span', {}, opts.lastRun.class.name)]),
          h('span', { class: 'k-row-end' }, [D.icon('play')])
        ])]),
        h('li', {}, [h('button', { class: 'k-row', type: 'button', onclick: opts.onHistory }, [
          h('span', { class: 'k-row-icon' }, [D.icon('clock')]),
          h('span', { class: 'k-row-text' }, [h('b', {}, 'History'), h('span', {}, 'Every sheet you locked in')]),
          h('span', { class: 'k-row-end' }, [D.icon('play')])
        ])])
      ]));
    }

    return h('div', { class: 'sb-screen sb-start' }, [
      topBar({ over: true }),
      hero('rack', null, 'Build your character', 'Answer straight. About 15 minutes. Pause any time.', { long: true, seed: 3 }),
      h('div', { class: 'k-pad sb-start-body' }, body)
    ]);
  }

  /* ---------- setup ---------- */
  // opts: { context, ageBands: [..], onContinue(context), onBack() }
  function setup(opts) {
    const ctx = Object.assign({}, opts.context);
    function chips(name, list, key) {
      const wrap = h('div', { class: 'k-chips is-wrap', role: 'group', 'aria-label': name }, list.map(function (pair) {
        return h('button', { class: 'k-chip', type: 'button', 'aria-pressed': ctx[key] === pair[0] ? 'true' : 'false', onclick: function (e) {
          ctx[key] = pair[0];
          Array.prototype.forEach.call(wrap.children, function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); });
        } }, pair[1]);
      }));
      return wrap;
    }
    const ages = [['none', "Don't scale"]].concat(opts.ageBands.map(function (b) { return [b, b]; }));
    const bodies = [['none', "Don't scale"], ['women', "Women's scale"], ['men', "Men's scale"]];
    return h('div', { class: 'sb-screen sb-setup' }, [
      topBar({ actions: [{ icon: 'x', label: 'Back to start', onClick: opts.onBack }] }),
      h('div', { class: 'k-title' }, [
        h('h1', { tabindex: '-1', 'data-st-title': '' }, 'Scale a few trials?'),
        h('p', {}, 'Used only to scale a few trials, the same way HAVOC Duels does. Stays on this phone.')
      ]),
      h('section', { class: 'k-section', 'data-st-row': '' }, [h('div', { class: 'k-section-head' }, [h('h2', {}, 'Age')]), chips('Age', ages, 'ageBand')]),
      h('section', { class: 'k-section', 'data-st-row': '' }, [h('div', { class: 'k-section-head' }, [h('h2', {}, 'Body scale')]), chips('Body scale', bodies, 'bodyScale')]),
      h('div', { class: 'k-pad sb-gap-l' }, [h('button', { class: 'k-cta', type: 'button', onclick: function () { opts.onContinue(ctx); } }, 'Continue')])
    ]);
  }

  /* ---------- the trials note (not a question) ---------- */
  function trialsIntro(opts) {
    const words = opts.interstitial;
    return h('div', { class: 'sb-screen sb-trials' }, [
      topBar({ over: true, actions: [{ icon: 'x', label: 'Pause and leave', onClick: opts.onPause }] }),
      hero('mat', 'Your body, now', words.title, null, { seed: 21, lx: 200 }),
      h('div', { class: 'k-pad' }, [
        h('p', { class: 'sb-trials-text' }, words.body),
        h('div', { class: 'k-btn-row sb-gap' }, [
          h('button', { class: 'sb-back', type: 'button', onclick: opts.onBack }, [D.chevron(), h('span', {}, 'Back')]),
          h('button', { class: 'sb-next', type: 'button', onclick: opts.onGo }, "I'm ready")
        ])
      ])
    ]);
  }

  /* ---------- the review gate ---------- */
  function gate(opts) {
    return h('div', { class: 'sb-screen sb-gate' }, [
      topBar({ over: true, actions: [{ icon: 'x', label: 'Pause and leave', onClick: opts.onPause }] }),
      hero('plates', "That's everything", 'Lock in your character?', 'Once you lock in, your sheet is drawn from your answers.', { long: true, seed: 33, lx: 230 }),
      h('div', { class: 'k-pad' }, [
        h('button', { class: 'k-cta', type: 'button', onclick: opts.onLock }, [D.icon('lock'), h('span', {}, 'Lock in')]),
        h('div', { class: 'k-btn-row sb-gap' }, [
          h('button', { class: 'k-btn', type: 'button', onclick: opts.onBack }, 'Go back'),
          h('button', { class: 'k-btn', type: 'button', onclick: opts.onChange }, 'Change an answer')
        ])
      ])
    ]);
  }

  // The "Change an answer" list: every screen's short label with your answer.
  function changeList(listEl, rows, onPick) {
    D.clear(listEl);
    rows.forEach(function (r) {
      listEl.appendChild(h('li', {}, [h('button', { class: 'k-row sb-change-row', type: 'button', onclick: function () { onPick(r.id); } }, [
        h('span', { class: 'k-row-text' }, [h('b', {}, r.label), h('span', { class: r.open ? 'is-open' : '' }, r.answer)])
      ])]));
    });
  }

  /* ---------- history ---------- */
  // opts: { runs: [result] newest first, statKeys, onOpen(i), onClear(), onBack(), note }
  function history(opts) {
    const runs = opts.runs;
    const rows = runs.map(function (r, i) {
      const before = runs[i + 1];
      const deltas = opts.statKeys.map(function (k) {
        const now = r.stats[k].score;
        const was = before && before.stats[k] ? before.stats[k].score : null;
        const d = now === null || was === null || !before ? null : now - was;
        return h('span', { class: 'sb-delta' + (d > 0 ? ' is-up' : d < 0 ? ' is-down' : '') }, [h('i', {}, k), d === null ? '' : (d > 0 ? '+' + d : d === 0 ? '±0' : String(d))]);
      });
      const show = function (v) { return v === null ? '?' : v; };
      return h('li', {}, [h('button', { class: 'k-row sb-hist-row', type: 'button', onclick: function () { opts.onOpen(i); } }, [
        h('span', { class: 'k-row-text' }, [
          h('b', {}, r.class.name),
          h('span', {}, (root.HavocUI ? root.HavocUI.date(r.completedAt, true) : r.completedAt.slice(0, 10)) + '  ·  Body ' + show(r.body) + '  ·  Life ' + show(r.life)),
          before ? h('span', { class: 'sb-deltas' }, deltas) : h('span', { class: 'sb-deltas is-first' }, 'Your starting point')
        ])
      ])]);
    });
    return h('div', { class: 'sb-screen sb-history' }, [
      topBar({ actions: [{ icon: 'x', label: 'Close history', onClick: opts.onBack }] }),
      h('div', { class: 'k-title' }, [h('h1', { tabindex: '-1', 'data-st-title': '' }, 'History'), h('p', {}, opts.note)]),
      h('section', { class: 'k-section' }, [h('ul', { class: 'k-list' }, rows)]),
      h('div', { class: 'k-pad sb-gap-l' }, [h('button', { class: 'k-btn is-danger is-block', type: 'button', onclick: opts.onClear }, 'Clear history')])
    ]);
  }

  root.HavocSBScreens = Object.freeze({ topBar: topBar, hero: hero, start: start, setup: setup, trialsIntro: trialsIntro, gate: gate, changeList: changeList, history: history });
})(window);
