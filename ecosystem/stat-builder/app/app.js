/* HAVOC Stat Builder screens: the flow (start -> setup -> 50 screens -> gate -> reveal -> sheet).
 * It holds no scoring. It calls the core only:
 *   HavocStatRun     next, back, change an answer, open items, score
 *   HavocStatResults the sheet's words
 *   HavocStatAdapter storage on this phone, the starting profile, the completed event
 * Nothing here tells the person how far along they are: no counter, no bar, no percent, and the
 * page title, the URL and the console stay the same on every screen. */
(function (root) {
  'use strict';

  const bank = root.HavocStatBank;
  const config = root.HavocStatConfig;
  const copy = root.HavocStatCopy;
  const Run = root.HavocStatRun;
  const Results = root.HavocStatResults;
  const Adapter = root.HavocStatAdapter;
  const D = root.HavocSBDom;
  const S = root.HavocSBScreens;
  const Q = root.HavocSBQuestion;
  const Sheet = root.HavocSBSheet;
  const Share = root.HavocSBShare;
  const UI = root.HavocUI;
  const HM = root.HM;

  const LOGO = 'assets/havoc-logo.png';
  const FORGE_STEP_MS = 650;
  const RADAR_MS = 2600;
  const SEED_MAX = 2147483647;

  const main = document.getElementById('main');
  const app = {
    adapter: null,
    storageOk: true,
    run: null,
    trialsFirst: false,
    screen: null,       // { destroy() } of the screen on show
    payload: null       // the last assessment.completed event, as the app would receive it
  };

  /* ---------- storage, made safe ---------- */
  function makeAdapter() {
    let storage = null;
    try {
      const probe = 'havoc.statbuilder.probe';
      root.localStorage.setItem(probe, '1');
      root.localStorage.removeItem(probe);
      storage = root.localStorage;
    } catch (err) {
      app.storageOk = false;
      storage = Adapter.memoryStorage();
    }
    const adapter = Adapter.createStandalone({ storage: storage });
    adapter.on(Adapter.EVENT_COMPLETED, function (payload) { app.payload = payload; });
    return adapter;
  }

  function warnStorage() {
    if (app.warned) return;
    app.warned = true;
    D.toast('This browser is not saving. Your answers last until you close the page.');
  }

  function saveRun() {
    try { app.adapter.saveProgress(app.run); } catch (err) { warnStorage(); }
  }

  // A paused run must match this bank exactly, or it is dropped.
  function usable(state) {
    if (!state || state.bankVersion !== bank.version || !Array.isArray(state.order)) return false;
    const all = bank.trialsOrder.concat(bank.order);
    if (state.order.length !== all.length) return false;
    if (state.order.slice().sort().join() !== all.slice().sort().join()) return false;
    if (!Number.isInteger(state.index) || state.index < 0 || state.index > state.order.length) return false;
    return Boolean(state.answers && typeof state.answers === 'object' && state.optionOrder);
  }

  function loadPaused() {
    let state = null;
    try { state = app.adapter.loadProgress(bank.version); } catch (err) { state = null; }
    if (state && !usable(state)) { app.adapter.clearProgress(bank.version); return null; }
    return state;
  }

  /* ---------- showing a screen ---------- */
  function mount(el, opts) {
    const o = opts || {};
    if (app.screen && app.screen.destroy) app.screen.destroy();
    app.screen = o.screen || null;
    D.clear(main);
    main.appendChild(el);
    document.body.setAttribute('data-screen', o.name || '');
    root.scrollTo(0, 0);
    if (UI && UI.paintScenes) UI.paintScenes(main);
    if (HM && !o.still) HM.play('screen-transitions', main, { dir: o.dir === 'back' ? 'back' : 'forward' });
    const focus = o.focus || main.querySelector('[data-st-title]');
    if (focus) setTimeout(function () { focus.focus({ preventScroll: true }); }, 0);
  }

  /* ---------- start and setup ---------- */
  function showStart(dir) {
    const paused = loadPaused();
    const runs = app.adapter.listRuns();
    mount(S.start({
      resume: Boolean(paused),
      trialsFirst: app.trialsFirst,
      lastRun: runs[0] || null,
      onStart: function (trialsFirst) { app.trialsFirst = trialsFirst; showSetup(); },
      onResume: function () { app.run = paused; next('forward', true); },
      onFresh: function () { app.adapter.clearProgress(bank.version); app.run = null; showStart(); },
      onLastSheet: function () { const r = app.adapter.listRuns(); showSheet(r[0], r[1] || null, false); },
      onHistory: showHistory
    }), { name: 'start', dir: dir });
  }

  // Only Setup choices this scoring version knows; anything else on the device means "Don't scale".
  function knownContext() {
    const c = app.adapter.getContext();
    return {
      ageBand: Object.prototype.hasOwnProperty.call(config.ageBands, c.ageBand) ? c.ageBand : 'none',
      bodyScale: Object.prototype.hasOwnProperty.call(config.bodyScale, c.bodyScale) ? c.bodyScale : 'none'
    };
  }

  function showSetup() {
    const bands = Object.keys(config.ageBands).filter(function (k) { return k !== 'none'; });
    mount(S.setup({
      context: knownContext(),
      ageBands: bands,
      onBack: function () { showStart('back'); },
      onContinue: function (ctx) {
        try { app.adapter.setContext(ctx); } catch (err) { warnStorage(); }
        app.run = Run.createAssessment(bank, { trialsFirst: app.trialsFirst, seed: 1 + Math.floor(Math.random() * SEED_MAX) });
        saveRun();
        next('forward', false);
      }
    }), { name: 'setup' });
  }

  /* ---------- the run ---------- */
  function itemById(id) { return bank.items.filter(function (i) { return i.id === id; })[0]; }

  // Goes to whatever comes now: the gate, the trials note, or a question.
  function next(dir, resumed) {
    if (Run.isAtGate(app.run)) { showGate(dir); return; }
    const id = Run.currentId(app.run);
    const firstTrial = id === bank.trialsOrder[0];
    if (firstTrial && dir === 'forward' && !resumed && !app.run.returnToGate) { showTrialsIntro(); return; }
    showQuestion(dir);
  }

  function pause() {
    saveRun();
    D.toast('Paused. Your answers are saved on this phone.');
    showStart('back');
  }

  function goBack() {
    if (app.run.index === 0) { showSetup(); return; }
    app.run = Run.back(app.run);
    saveRun();
    showQuestion('back');
  }

  function showTrialsIntro() {
    mount(S.trialsIntro({
      interstitial: bank.interstitial,
      onPause: pause,
      onBack: goBack,
      onGo: function () { showQuestion('forward'); }
    }), { name: 'trials' });
  }

  function showQuestion(dir) {
    const id = Run.currentId(app.run);
    const item = itemById(id);
    const q = Q.render({
      item: item,
      options: item.answerType === 'option' ? Run.optionsFor(bank, app.run, id) : [],
      draft: app.run.answers[id] || null,
      check: function (draft) {
        const problem = Run.check(bank, id, draft);
        const fraction = problem && draft && typeof draft.value === 'number' && !Number.isInteger(draft.value);
        return fraction ? 'Whole numbers only. ' + problem + '.' : problem;
      },
      canBack: true,
      onBack: goBack,
      onNext: function (draft) {
        try {
          app.run = Run.answer(bank, app.run, draft);
        } catch (err) {
          D.toast(err.message);
          return;
        }
        saveRun();
        next('forward', false);
      }
    });
    const page = D.h('div', { class: 'sb-screen sb-question' }, [
      S.topBar({ over: true, actions: [{ icon: 'x', label: 'Pause and leave', onClick: pause }] }),
      q.el
    ]);
    mount(page, { name: 'question', dir: dir, screen: q, focus: q.el.querySelector('.sb-q-prompt') });
  }

  /* ---------- the review gate ---------- */
  function answerWords(item, a) {
    if (!a) return 'No answer yet';
    if (a.exit !== undefined) {
      const x = (item.exits || []).filter(function (e) { return e.id === a.exit; })[0];
      return x ? x.label : a.exit;
    }
    if (item.answerType === 'number') {
      const v = (item.variants || []).filter(function (x) { return x.id === a.variant; })[0];
      return a.value + ' ' + item.input.unit + (v ? ', ' + v.label.toLowerCase() : '');
    }
    const o = item.options.filter(function (x) { return x.id === a.option; })[0];
    return o ? o.label : '';
  }

  function showGate(dir) {
    mount(S.gate({
      onPause: pause,
      onBack: function () { app.run = Run.back(app.run); saveRun(); showQuestion('back'); },
      onChange: openChangeList,
      onLock: lockIn
    }), { name: 'gate', dir: dir });
  }

  function openChangeList() {
    const open = Run.open(bank, app.run);
    const rows = app.run.order.map(function (id) {
      return { id: id, label: copy.labels[id] || id, answer: answerWords(itemById(id), app.run.answers[id]), open: open.indexOf(id) !== -1 };
    });
    S.changeList(document.getElementById('sb-change-list'), rows, function (id) {
      UI.closeSheet('sb-change');
      app.run = Run.goTo(app.run, id);
      saveRun();
      setTimeout(function () { showQuestion('forward'); }, D.reduced() ? 0 : 280);
    });
    UI.openSheet('sb-change');
  }

  function lockIn() {
    const open = Run.open(bank, app.run);
    if (open.length) {
      app.run = Run.goTo(app.run, open[0]);
      D.toast('One answer is still open. Answer it, then lock in.');
      showQuestion('forward');
      return;
    }
    const previous = app.adapter.listRuns()[0] || null;
    let result = null;
    try {
      result = Run.score(bank, config, app.run, knownContext(), {
        assessmentId: app.adapter.newAssessmentId(),
        completedAt: new Date().toISOString()
      });
    } catch (err) {
      D.toast('Your sheet could not be drawn: ' + err.message);
      return;
    }
    try { app.adapter.saveRun(result); } catch (err) { warnStorage(); app.payload = { event: Adapter.EVENT_COMPLETED, result: result, startingProfile: null }; }
    try { app.adapter.clearProgress(bank.version); } catch (err) { warnStorage(); }
    app.run = null;
    reveal(result, previous);
  }

  /* ---------- the reveal ---------- */
  function reveal(result, previous) {
    const lines = ['Reading your answers', 'Weighing the trials', 'Checking they line up', 'Drawing your web'];
    const said = D.h('p', { class: 'sb-forge-line', 'aria-live': 'polite' }, lines[0]);
    const rows = bank.stats.map(function (s) { return { key: s.key, name: s.name, score: result.stats[s.key].score }; });
    const radar = root.HavocSBRadar.create(rows, {});
    const skipHint = D.h('p', { class: 'sb-forge-skip' }, 'Tap to skip');
    const stage = D.h('div', { class: 'sb-screen sb-forge', role: 'region', 'aria-label': 'Your character is being drawn' }, [
      D.h('img', { class: 'sb-forge-logo', src: LOGO, alt: 'HAVOC', width: 56, height: 56 }),
      D.h('h1', { class: 'sb-forge-title', tabindex: '-1', 'data-st-title': '' }, 'Your character'),
      said,
      D.h('div', { class: 'sb-forge-web' }, [radar.el]),
      skipHint
    ]);
    let skipped = false;
    let landed = false;
    function land() {
      if (landed) return;
      landed = true;
      radar.finish();
      crack(result, previous, stage);
    }
    stage.addEventListener('pointerdown', function () { skipped = true; land(); });
    stage.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); skipped = true; land(); } });
    mount(stage, { name: 'reveal', still: true });

    if (D.reduced()) { land(); return; }
    let i = 0;
    const talk = setInterval(function () {
      i += 1;
      if (skipped || i >= lines.length) { clearInterval(talk); return; }
      said.textContent = lines[i];
    }, FORGE_STEP_MS);
    D.wait(FORGE_STEP_MS).then(function () {
      if (skipped) return null;
      stage.classList.add('is-drawing');
      return radar.play(RADAR_MS);
    }).then(function () { if (!skipped) return D.wait(380); return null; }).then(land);
  }

  function crack(result, previous, stage) {
    const done = function () { showSheet(result, previous, true); };
    if (!HM || !HM.get('crack')) { done(); return; }
    const web = stage.querySelector('.sb-forge-web');
    const r = web ? web.getBoundingClientRect() : null;
    HM.play('crack', document.body, {
      kind: 'rank',
      kicker: 'Your class',
      title: result.class.name,
      value: '',
      line: result.class.line,
      logo: LOGO,
      seed: 50,
      impact: r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null,
      onShare: function () { shareCard(result); },
      onClose: done
    });
  }

  /* ---------- the sheet ---------- */
  function showSheet(result, previous, isLive) {
    if (!result) { showStart(); return; }
    const sheet = Results.sheet(result, bank, copy, previous);
    const payload = app.payload && app.payload.result.assessmentId === result.assessmentId
      ? app.payload
      : { event: Adapter.EVENT_COMPLETED, result: result, startingProfile: app.adapter.startingProfile() };
    const view = {
      result: result, sheet: sheet, previous: previous, payload: payload,
      prior: config.prior, footer: copy.footer, retakeNote: copy.retakeNote,
      adapterKind: 'Standalone, saved on this phone (' + app.adapter.kind + ')',
      adapterMissing: Adapter.checkShape(app.adapter),
      actions: {
        share: function () { shareCard(result); },
        how: function () { openHow(view); },
        copyStats: function () { copyOut(Results.copyText(result, bank, copy), 'Stats copied.'); },
        copyJson: function () { copyOut(JSON.stringify(result, null, 2), 'JSON copied.'); },
        downloadJson: function () {
          D.download(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }), 'havoc-stats-' + result.completedAt.slice(0, 10) + '.json');
          D.toast('JSON saved to this device.');
        },
        history: showHistory,
        retake: function () { app.run = null; showStart(); },
        close: function () { showStart('back'); }
      }
    };
    const out = Sheet.render(view);
    mount(out.el, { name: 'sheet', still: isLive });
    if (isLive) {
      out.radar.play(1400);
      Array.prototype.forEach.call(out.el.querySelectorAll('[data-count]'), function (n) {
        const to = Number(n.getAttribute('data-count'));
        if (Number.isFinite(to) && HM) HM.countUp(n, 0, to, 900);
      });
    } else {
      out.radar.finish();
    }
  }

  function openHow(view) {
    const body = document.getElementById('sb-how-body');
    D.clear(body);
    body.appendChild(Sheet.howBody(view));
    UI.openSheet('sb-how');
  }

  function copyOut(text, done) {
    D.copyText(text).then(function (ok) { D.toast(ok ? done : 'Copy did not work here. Try Download instead.'); });
  }

  function shareCard(result) {
    const date = UI ? UI.date(result.completedAt, true) : result.completedAt.slice(0, 10);
    Share.save(result, bank, date).then(function () { D.toast('Card saved to this device.'); }, function (err) { D.toast(err.message); });
  }

  /* ---------- history ---------- */
  function showHistory() {
    const runs = app.adapter.listRuns();
    if (!runs.length) { D.toast('No sheets yet. Lock one in first.'); return; }
    mount(S.history({
      runs: runs,
      statKeys: bank.stats.map(function (s) { return s.key; }),
      note: copy.retakeNote,
      onOpen: function (i) { showSheet(runs[i], runs[i + 1] || null, false); },
      onBack: function () { showStart('back'); },
      onClear: function () {
        UI.confirm({ title: 'Clear history?', body: 'Every saved sheet on this phone is removed. This cannot be undone.', confirm: 'Clear', cancel: 'Keep', danger: true })
          .then(function (yes) {
            if (!yes) return;
            app.adapter.clearRuns();
            D.toast('History cleared.');
            showStart('back');
          });
      }
    }), { name: 'history' });
  }

  /* ---------- boot ---------- */
  function boot() {
    app.adapter = makeAdapter();
    Array.prototype.forEach.call(document.querySelectorAll('[data-k-close]'), function (b) { b.appendChild(D.icon('x')); });
    if (!app.storageOk) warnStorage();
    showStart();
  }

  // For checks in a test browser only: read-only views, no way to change a score.
  root.HavocSBApp = Object.freeze({
    state: function () { return app.run; },
    lastPayload: function () { return app.payload; }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
