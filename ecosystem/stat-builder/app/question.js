/* HAVOC Stat Builder screens: one question screen (window.HavocSBQuestion).
 *
 *   const q = HavocSBQuestion.render({ item, options, draft, check, onNext, onBack, canBack })
 *   q.el       the <form>
 *   q.focus()  focuses the question
 *   q.destroy() stops any timer
 *
 * item and options come from the bank (options in this run's order, from HavocStatRun.optionsFor).
 * check(draft) is HavocStatRun.check: null when the answer is usable, else the message to show.
 * It never scores and never shows how far along the run is. */
(function (root) {
  'use strict';

  const D = root.HavocSBDom;
  const h = D.h;
  const T = root.HavocSBTimer;
  const DECIMAL_ROOM = 2;   // lets "4.5" show in the field so it can be refused, not misread

  // Optional kg / lb helper: works out a bodyweight band, keeps only the band.
  const LIFT = {
    itemId: 'str.lift',
    kg: { body: [30, 250], lift: [1, 400] },
    lb: { body: [66, 550], lift: [2, 880] },
    bands: [[0.5, 'under_half'], [1, 'half_bw'], [1.5, 'bw1_1_5'], [2, 'bw1_5_2'], [Infinity, 'bw2']]
  };

  function render(opts) {
    const item = opts.item;
    let draft = opts.draft ? Object.assign({}, opts.draft) : null;
    let shownError = false;
    let timer = null;
    let restTimer = null;
    const cleanups = [];

    const promptId = 'sb-q-prompt';
    const helpId = 'sb-q-help';
    const errorId = 'sb-q-error';

    const prompt = h('h1', { class: 'sb-q-prompt', id: promptId, tabindex: '-1', 'data-st-title': '' }, item.prompt);
    const help = item.help ? h('p', { class: 'sb-q-help', id: helpId }, item.help) : null;
    const error = h('p', { class: 'k-error', id: errorId, role: 'alert', hidden: true });
    const next = h('button', { class: 'sb-next', type: 'submit' }, ['Next']);
    const back = h('button', { class: 'sb-back', type: 'button', 'aria-label': 'Back', disabled: !opts.canBack, onclick: function () { stopAll(); opts.onBack(); } }, [D.chevron(), h('span', {}, 'Back')]);

    const body = h('div', { class: 'sb-q-body' }, [prompt, help]);
    const form = h('form', { class: 'sb-q', novalidate: true, 'aria-labelledby': promptId }, [
      D.scene(sceneProp(item), { seed: hashSeed(item.id), dim: 0.25, lx: 120 + (hashSeed(item.id) % 150) }),
      body,
      h('div', { class: 'sb-q-bar' }, [h('div', { class: 'sb-q-bar-in' }, [back, next])])
    ]);

    const choiceBox = item.answerType === 'number' ? numberWidget() : optionList();
    body.appendChild(choiceBox.el);
    if (item.id === LIFT.itemId) body.appendChild(liftHelper(choiceBox));
    body.appendChild(error);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const problem = opts.check(draft);
      if (problem) { shownError = true; refresh(); prompt.focus(); return; }
      stopAll();
      opts.onNext(draft);
    });

    function refresh() {
      const problem = opts.check(draft);
      next.setAttribute('aria-disabled', problem ? 'true' : 'false');
      const show = problem && (shownError || (draft && draft.value !== undefined));
      error.hidden = !show;
      error.textContent = show ? problem : '';
      choiceBox.sync(draft);
    }

    function setDraft(d, fromTyping) {
      draft = d;
      if (!fromTyping) shownError = false;
      refresh();
    }

    /* ---------- pick one ---------- */
    function optionList() {
      const name = 'sb-opt';
      const rows = (opts.options || []).map(function (o) { return radio(name, o.id, o.label, false); });
      const exits = (item.exits || []).map(function (x) { return radio(name, x.id, x.label, true); });
      const set = h('fieldset', { class: 'sb-opts', 'aria-labelledby': promptId, 'aria-describedby': item.help ? helpId : null }, [
        h('legend', { class: 'sr-only' }, item.prompt),
        h('div', { class: 'sb-opts-main' }, rows.map(function (r) { return r.el; })),
        exits.length ? h('div', { class: 'sb-opts-exit' }, exits.map(function (r) { return r.el; })) : null
      ]);
      const all = rows.concat(exits);
      all.forEach(function (r) {
        r.input.addEventListener('change', function () {
          setDraft(r.isExit ? { exit: r.id } : { option: r.id });
        });
      });
      return {
        el: set,
        sync: function (d) {
          all.forEach(function (r) {
            const on = Boolean(d && (r.isExit ? d.exit === r.id : d.option === r.id));
            r.input.checked = on;
            r.el.classList.toggle('is-on', on);
          });
        }
      };
    }

    function radio(name, id, label, isExit) {
      const input = h('input', { type: 'radio', name: name, value: id, class: 'sb-opt-input' });
      const el = h('label', { class: 'sb-opt' + (isExit ? ' is-exit' : ''), 'data-st-row': '' }, [
        input,
        h('span', { class: 'sb-opt-mark', 'aria-hidden': 'true' }),
        h('span', { class: 'sb-opt-text' }, label)
      ]);
      return { el: el, input: input, id: id, isExit: isExit };
    }

    /* ---------- a number: counts and times ---------- */
    function numberWidget() {
      const inp = item.input;
      const unitWords = { s: 'seconds', reps: 'reps', ideas: 'ideas' };
      const field = h('input', {
        class: 'sb-num-input', id: 'sb-num', type: 'text', inputmode: 'numeric', pattern: '[0-9.]*',
        autocomplete: 'off', 'aria-describedby': [item.help ? helpId : '', errorId].join(' ').trim(),
        'aria-label': 'Your number, in ' + (unitWords[inp.unit] || inp.unit), placeholder: '0', maxlength: String(String(inp.max).length + DECIMAL_ROOM)
      });
      const minus = h('button', { class: 'sb-step', type: 'button', 'aria-label': 'One less' }, [D.icon('minus')]);
      const plus = h('button', { class: 'sb-step', type: 'button', 'aria-label': 'One more' }, [D.icon('plus')]);
      const unit = h('p', { class: 'sb-num-unit', 'aria-hidden': 'true' }, unitWords[inp.unit] || inp.unit);
      const tapZone = h('div', { class: 'sb-num-row', 'data-st-row': '' }, [minus, field, plus]);
      const parts = [];

      if (item.rest) parts.push(restLine(item.rest));
      let variantSeg = null;
      if (item.variants) {
        variantSeg = h('div', { class: 'k-seg sb-seg', role: 'group', 'aria-label': 'Which kind' }, item.variants.map(function (v) {
          return h('button', { type: 'button', 'aria-pressed': 'false', 'data-variant': v.id, onclick: function () {
            setDraft(Object.assign({}, numberDraft(), { variant: v.id }));
          } }, v.label);
        }));
        parts.push(variantSeg);
      }
      parts.push(tapZone, unit);

      const timerBtn = item.timer ? h('button', { class: 'sb-timer-btn', type: 'button' }, item.timer.label) : null;
      const tapIdea = item.timer && item.timer.counter
        ? h('button', { class: 'sb-tap-idea', type: 'button', hidden: true }, [h('b', {}, 'Tap'), h('span', {}, 'once for each idea')])
        : null;
      if (timerBtn) parts.push(timerBtn);
      if (tapIdea) parts.push(tapIdea);
      const live = h('p', { class: 'sr-only', 'aria-live': 'polite' });
      parts.push(live);

      const exits = (item.exits || []).map(function (x) { return radio('sb-exit', x.id, x.label, true); });
      if (exits.length) parts.push(h('fieldset', { class: 'sb-opts-exit is-under-num', 'aria-label': 'Or' }, exits.map(function (r) { return r.el; })));
      exits.forEach(function (r) {
        r.input.addEventListener('change', function () { stopAll(); field.value = ''; setDraft({ exit: r.id }); });
        // A second tap on the chosen exit clears it, so typing a number is possible again.
        r.el.addEventListener('click', function (e) {
          if (draft && draft.exit === r.id && e.target === r.input && r.input.dataset.was === '1') { r.input.checked = false; setDraft(null); }
        });
        r.input.addEventListener('pointerdown', function () { r.input.dataset.was = draft && draft.exit === r.id ? '1' : '0'; });
      });

      function numberDraft() {
        const keep = draft && draft.value !== undefined ? { value: draft.value } : {};
        const variant = draft && draft.variant ? draft.variant : (item.variants ? item.variants[0].id : undefined);
        return variant ? Object.assign(keep, { variant: variant }) : keep;
      }

      function setValue(v, fromTyping) {
        const d = numberDraft();
        if (v === null) delete d.value; else d.value = v;
        setDraft(d, fromTyping);
      }

      // Digits and one decimal point stay visible, so "4.5" is refused as typed
      // instead of quietly turning into 45.
      field.addEventListener('input', function () {
        const parts = field.value.replace(/,/g, '.').replace(/[^0-9.]/g, '').split('.');
        const clean = parts.length > 1 ? parts[0] + '.' + parts.slice(1).join('') : parts[0];
        if (clean !== field.value) field.value = clean;
        setValue(clean === '' || clean === '.' ? null : Number(clean), true);
      });
      minus.addEventListener('click', function () {
        const v = draft && typeof draft.value === 'number' ? Math.round(draft.value) : 0;
        setValue(Math.max(inp.min, v - inp.step));
      });
      plus.addEventListener('click', function () {
        const v = draft && typeof draft.value === 'number' ? Math.round(draft.value) : inp.min - inp.step;
        setValue(Math.min(inp.max, v + inp.step));
      });

      if (timerBtn) wireTimer(timerBtn, tapIdea, field, tapZone, live, setValue);

      return {
        el: h('div', { class: 'sb-num' }, parts),
        sync: function (d) {
          const v = d && typeof d.value === 'number' ? String(d.value) : '';
          if (document.activeElement !== field || field.value !== v) {
            if (!(timer && timer.running() && !item.timer.counter)) field.value = v;
          }
          field.setAttribute('aria-invalid', d && d.value !== undefined && opts.check(d) ? 'true' : 'false');
          tapZone.classList.toggle('is-off', Boolean(d && d.exit));
          if (variantSeg) {
            const chosen = (d && d.variant) || item.variants[0].id;
            Array.prototype.forEach.call(variantSeg.children, function (b) {
              b.setAttribute('aria-pressed', b.getAttribute('data-variant') === chosen ? 'true' : 'false');
            });
          }
          exits.forEach(function (r) {
            const on = Boolean(d && d.exit === r.id);
            r.input.checked = on;
            r.el.classList.toggle('is-on', on);
          });
        }
      };
    }

    function restLine(rest) {
      const clockEl = h('b', { class: 'k-num' }, T.clock(rest.seconds));
      const skip = h('button', { class: 'sb-link', type: 'button' }, 'Skip rest');
      const line = h('p', { class: 'sb-rest', 'data-st-row': '' }, [h('span', {}, 'Rest first '), clockEl, rest.skippable ? skip : null]);
      restTimer = T.create({
        mode: 'countdown', seconds: rest.seconds, silent: true,
        onTick: function (left) { clockEl.textContent = T.clock(left); },
        onEnd: function () { line.classList.add('is-done'); clockEl.textContent = 'Ready'; skip.hidden = true; }
      });
      skip.addEventListener('click', function () { restTimer.cancel(); line.classList.add('is-done'); clockEl.textContent = 'Ready'; skip.hidden = true; });
      // Starts on its own: it is only a guide. No sound until the person has tapped something.
      setTimeout(function () { if (restTimer) restTimer.start(); }, 0);
      return line;
    }

    function wireTimer(btn, tapIdea, field, tapZone, live, setValue) {
      const cfg = item.timer;
      let count = 0;
      btn.addEventListener('click', function () {
        if (timer && timer.running()) { stopTimer(true); return; }
        startTimer();
      });
      if (tapIdea) {
        tapIdea.addEventListener('click', function () {
          if (!(timer && timer.running())) return;
          count = Math.min(item.input.max, count + 1);
          setValue(count);
        });
      }
      if (cfg.tapToStop) {
        tapZone.addEventListener('click', function (e) {
          if (timer && timer.running() && !e.target.closest('.sb-step')) stopTimer(true);
        });
      }
      function startTimer() {
        if (restTimer) restTimer.cancel();
        count = 0;
        const isWatch = cfg.mode === 'stopwatch';
        if (isWatch || cfg.counter) setValue(0);
        timer = T.create({
          mode: cfg.mode, seconds: cfg.seconds, stopAt: cfg.stopAt, beepEvery: cfg.beepEvery,
          onTick: function (n) {
            if (isWatch) { field.value = String(n); }
            btn.textContent = 'Stop  ' + T.clock(n);
          },
          onEnd: function (n) {
            if (isWatch) setValue(Math.min(item.input.max, n));
            done(isWatch ? 'Time. ' + n + ' seconds.' : 'Time. Enter your count.', true);
          }
        });
        form.classList.add('is-timing');
        if (tapIdea) tapIdea.hidden = false;
        if (cfg.tapToStop) tapZone.classList.add('is-stopper');
        timer.start();
        live.textContent = 'Timer started.';
      }
      function stopTimer(byHand) {
        const n = timer.stop();
        if (cfg.mode === 'stopwatch' && byHand) setValue(Math.min(item.input.max, n));
        done(cfg.mode === 'stopwatch' ? 'Stopped at ' + n + (n === 1 ? ' second.' : ' seconds.') : 'Timer stopped.', false);
      }
      function done(words, loud) {
        form.classList.remove('is-timing');
        if (tapIdea) tapIdea.hidden = true;
        tapZone.classList.remove('is-stopper');
        btn.textContent = 'Start again';
        live.textContent = words;
        if (loud) D.toast(words);
      }
    }

    /* ---------- kg / lb helper for the lift band ---------- */
    function liftHelper(choiceBox) {
      let unitName = 'kg';
      const bodyIn = h('input', { class: 'k-input', id: 'sb-lift-body', type: 'text', inputmode: 'decimal', autocomplete: 'off' });
      const liftIn = h('input', { class: 'k-input', id: 'sb-lift-lift', type: 'text', inputmode: 'decimal', autocomplete: 'off' });
      const unitLabels = [];
      function unitField(id, label, input) {
        const u = h('span', { class: 'k-unit-label', 'aria-hidden': 'true' }, unitName);
        unitLabels.push(u);
        return h('label', { class: 'k-field', for: id }, [h('span', { class: 'k-label' }, label), h('span', { class: 'k-unit' }, [input, u])]);
      }
      const seg = h('div', { class: 'k-seg sb-seg', role: 'group', 'aria-label': 'Units' }, ['kg', 'lb'].map(function (u) {
        return h('button', { type: 'button', 'aria-pressed': u === unitName ? 'true' : 'false', onclick: function () {
          unitName = u;
          Array.prototype.forEach.call(seg.children, function (b) { b.setAttribute('aria-pressed', b.textContent === u ? 'true' : 'false'); });
          unitLabels.forEach(function (l) { l.textContent = u; });
          out.textContent = '';
        } }, u);
      }));
      const out = h('p', { class: 'sb-lift-out', role: 'status' });
      const go = h('button', { class: 'k-btn is-block', type: 'button' }, 'Pick my band');
      go.addEventListener('click', function () {
        const range = LIFT[unitName];
        const bw = Number(bodyIn.value.replace(',', '.'));
        const lf = Number(liftIn.value.replace(',', '.'));
        if (!(bw >= range.body[0] && bw <= range.body[1])) { out.textContent = 'Enter a bodyweight from ' + range.body[0] + ' to ' + range.body[1] + ' ' + unitName + '.'; out.className = 'sb-lift-out is-error'; return; }
        if (!(lf >= range.lift[0] && lf <= range.lift[1])) { out.textContent = 'Enter a lift from ' + range.lift[0] + ' to ' + range.lift[1] + ' ' + unitName + '.'; out.className = 'sb-lift-out is-error'; return; }
        const ratio = lf / bw;
        const band = LIFT.bands.filter(function (b) { return ratio < b[0]; })[0][1];
        const option = (opts.options || []).filter(function (o) { return o.id === band; })[0];
        setDraft({ option: band });
        out.className = 'sb-lift-out';
        out.textContent = 'That is ' + (Math.round(ratio * 100) / 100) + ' times your bodyweight: "' + (option ? option.label : band) + '" is picked.';
        choiceBox.sync(draft);
      });
      return h('details', { class: 'sb-lift' }, [
        h('summary', {}, 'Work it out from kg or lb'),
        h('div', { class: 'sb-lift-in' }, [
          seg,
          h('div', { class: 'k-pair' }, [unitField('sb-lift-body', 'Your bodyweight', bodyIn), unitField('sb-lift-lift', 'Your best lift', liftIn)]),
          go, out,
          h('p', { class: 'k-small' }, 'Only the band is kept. The weights you type are not saved.')
        ])
      ]);
    }

    function stopAll() {
      if (timer) timer.cancel();
      if (restTimer) restTimer.cancel();
      cleanups.forEach(function (fn) { fn(); });
    }

    refresh();
    return {
      el: form,
      focus: function () { prompt.focus({ preventScroll: true }); },
      destroy: stopAll
    };
  }

  // The lit scene's prop follows the stat (council decision 7); checks get the rack.
  function sceneProp(item) {
    const stat = (root.HavocStatBank.stats || []).filter(function (s) { return s.key === item.stat; })[0];
    return stat ? stat.prop : 'rack';
  }

  function hashSeed(text) {
    let n = 7;
    for (let i = 0; i < text.length; i += 1) n = (n * 31 + text.charCodeAt(i)) % 9973;
    return n;
  }

  root.HavocSBQuestion = Object.freeze({ render: render });
})(window);
