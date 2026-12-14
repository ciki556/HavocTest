/* HAVOC Stat Builder: the host adapter (the simulated app interface).
 *
 * Every adapter, standalone or in the app, has the same five core functions
 * (Stats decision 42): getContext, saveRun, listRuns, clearRuns, startingProfile.
 * It also keeps a paused run, makes ids, and tells listeners when a run is saved.
 *
 * The standalone one uses localStorage on this phone. In the app, the same functions are
 * rewritten to use the signed-in user's own rows (see PORTING.md). Nothing else changes.
 *
 * An adapter never awards XP, RP, levels, ranks, loot or rewards, and writes nothing
 * to any board. It only stores the user's own results and hands out the starting profile.
 *
 * Classic script: sets globalThis.HavocStatAdapter, and module.exports in Node. */
(function (root) {
  'use strict';

  const KEYS = Object.freeze({
    history: 'havoc.statbuilder.history',
    context: 'havoc.statbuilder.context',
    runPrefix: 'havoc.statbuilder.run.v'
  });
  const MAX_RUNS = 24;
  const STAT_KEYS = ['STR', 'END', 'MOB', 'AGI', 'REC', 'DIS', 'GRT', 'LOG', 'CHA', 'CRE'];
  const EVENT_COMPLETED = 'assessment.completed';

  // What every HAVOC adapter must implement. checkShape() tests an object against it.
  const SHAPE = Object.freeze({
    getContext: '() -> { ageBand, bodyScale }  the Setup choices, "none" when not set',
    setContext: '(context) -> context  stores the Setup choices for next time',
    saveRun: '(result) -> result  stores one havoc.stat-assessment/1 result, emits assessment.completed',
    listRuns: '() -> [result]  newest first, at most 24',
    clearRuns: '() -> void  removes the history (the screen asks first)',
    startingProfile: '() -> havoc.starting-profile/1 | null  first saved run whose answer check is not low',
    saveProgress: '(state) -> void  the paused run, keyed by bank version',
    loadProgress: '(bankVersion) -> state | null  a run saved under another bank version is dropped',
    clearProgress: '(bankVersion) -> void',
    newAssessmentId: '() -> string  8 to 64 characters',
    on: '(event, fn) -> off()  only "assessment.completed"'
  });

  function checkShape(adapter) {
    return Object.keys(SHAPE).filter(function (name) { return typeof adapter[name] !== 'function'; });
  }

  function memoryStorage() {
    const data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; },
      key: function (i) { return Object.keys(data)[i] === undefined ? null : Object.keys(data)[i]; },
      get length() { return Object.keys(data).length; }
    };
  }

  function readJson(storage, key, fallback) {
    try {
      const raw = storage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (err) {
      // A broken saved value is treated as missing; the screen starts fresh.
      return fallback;
    }
  }

  function checkResult(result) {
    if (!result || result.schema !== 'havoc.stat-assessment/1') throw new Error('Not a havoc.stat-assessment/1 result.');
    if (result.selfReported !== true) throw new Error('A result must say selfReported: true.');
    if (typeof result.assessmentId !== 'string') throw new Error('A result needs an assessmentId.');
  }

  function isObject(x) { return Boolean(x) && typeof x === 'object' && !Array.isArray(x); }

  // A saved entry is shown only if it has everything a sheet needs; anything else was
  // damaged on the device and is skipped rather than crashing the start screen.
  function isSavedResult(r) {
    if (!isObject(r) || r.schema !== 'havoc.stat-assessment/1' || typeof r.assessmentId !== 'string') return false;
    if (typeof r.completedAt !== 'string' || !isObject(r.stats) || !isObject(r.calibration) || !isObject(r.class)) return false;
    return STAT_KEYS.every(function (k) { return isObject(r.stats[k]); });
  }

  function word(x) { return typeof x === 'string' && x ? x : 'none'; }

  // The seed Progression may take (contract: character-seed.schema.json). No XP, no Level.
  function toStartingProfile(result) {
    const stats = {};
    STAT_KEYS.forEach(function (k) {
      stats[k] = { score: result.stats[k].score, confidence: result.stats[k].confidence };
    });
    return {
      schema: 'havoc.starting-profile/1',
      assessmentId: result.assessmentId,
      createdAt: result.completedAt,
      bankVersion: result.bankVersion,
      scoringVersion: result.scoringVersion,
      calibrated: result.calibrated,
      selfReported: true,
      stats: stats
    };
  }

  function pickStartingRun(runsNewestFirst) {
    const oldestFirst = runsNewestFirst.slice().reverse();
    return oldestFirst.filter(function (r) { return r.calibration.level !== 'low'; })[0] || null;
  }

  // options: { storage, now: () => Date, random: () => number }
  // The clock and random number come in from outside so tests can fix them.
  function createStandalone(options) {
    const opts = options || {};
    const storage = opts.storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
    const now = opts.now || function () { return new Date(); };
    const random = opts.random || Math.random;
    const listeners = [];

    function listRuns() {
      const runs = readJson(storage, KEYS.history, []);
      return Array.isArray(runs) ? runs.filter(isSavedResult) : [];
    }

    function emit(event, payload) {
      listeners.filter(function (l) { return l.event === event; }).forEach(function (l) {
        try { l.fn(payload); } catch (err) {
          if (typeof console !== 'undefined') console.error('assessment.completed listener failed', err);
        }
      });
    }

    function startingProfile() {
      const run = pickStartingRun(listRuns());
      return run ? toStartingProfile(run) : null;
    }

    function progressKey(bankVersion) { return KEYS.runPrefix + bankVersion; }

    function dropOtherVersions(bankVersion) {
      if (typeof storage.key !== 'function') return;
      const keys = [];
      for (let i = 0; i < storage.length; i += 1) keys.push(storage.key(i));
      keys.filter(function (k) { return k && k.indexOf(KEYS.runPrefix) === 0 && k !== progressKey(bankVersion); })
        .forEach(function (k) { storage.removeItem(k); });
    }

    return Object.freeze({
      kind: 'standalone',
      getContext: function () {
        const c = readJson(storage, KEYS.context, {});
        return isObject(c) ? { ageBand: word(c.ageBand), bodyScale: word(c.bodyScale) } : { ageBand: 'none', bodyScale: 'none' };
      },
      setContext: function (context) {
        const c = { ageBand: (context && context.ageBand) || 'none', bodyScale: (context && context.bodyScale) || 'none' };
        storage.setItem(KEYS.context, JSON.stringify(c));
        return c;
      },
      saveRun: function (result) {
        checkResult(result);
        const runs = [result].concat(listRuns().filter(function (r) { return r.assessmentId !== result.assessmentId; }));
        storage.setItem(KEYS.history, JSON.stringify(runs.slice(0, MAX_RUNS)));
        emit(EVENT_COMPLETED, { event: EVENT_COMPLETED, result: result, startingProfile: startingProfile() });
        return result;
      },
      listRuns: listRuns,
      clearRuns: function () { storage.removeItem(KEYS.history); },
      startingProfile: startingProfile,
      saveProgress: function (state) { storage.setItem(progressKey(state.bankVersion), JSON.stringify(state)); },
      loadProgress: function (bankVersion) {
        dropOtherVersions(bankVersion);
        const state = readJson(storage, progressKey(bankVersion), null);
        return state && state.bankVersion === bankVersion ? state : null;
      },
      clearProgress: function (bankVersion) { storage.removeItem(progressKey(bankVersion)); },
      newAssessmentId: function () {
        const day = now().toISOString().slice(0, 10);
        const tail = Math.floor(random() * 0xffffffff).toString(16).padStart(8, '0');
        return 'sa_' + day + '_' + tail;
      },
      on: function (event, fn) {
        if (event !== EVENT_COMPLETED) throw new Error('Only "' + EVENT_COMPLETED + '" is emitted.');
        const entry = { event: event, fn: fn };
        listeners.push(entry);
        return function off() {
          const i = listeners.indexOf(entry);
          if (i !== -1) listeners.splice(i, 1);
        };
      }
    });
  }

  const ADAPTER = Object.freeze({
    SHAPE: SHAPE,
    KEYS: KEYS,
    MAX_RUNS: MAX_RUNS,
    EVENT_COMPLETED: EVENT_COMPLETED,
    checkShape: checkShape,
    createStandalone: createStandalone,
    memoryStorage: memoryStorage,
    toStartingProfile: toStartingProfile
  });

  root.HavocStatAdapter = ADAPTER;
  if (typeof module !== 'undefined' && module.exports) module.exports = ADAPTER;
})(typeof globalThis !== 'undefined' ? globalThis : this);
