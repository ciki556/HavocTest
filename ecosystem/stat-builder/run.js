/* HAVOC Stat Builder: one run through the 50 screens, as plain data.
 * Every function returns a new state; nothing is changed in place.
 * No DOM and no storage, so the screens and the tests share the same flow.
 *
 *   const s0 = HavocStatRun.createAssessment(bank, { trialsFirst: false, seed: 12345 });
 *   const s1 = HavocStatRun.answer(bank, s0, { option: 'd9_11' });   // saves and moves on
 *   const s2 = HavocStatRun.back(s1);                               // answers are kept
 *   const result = HavocStatRun.score(bank, config, s9, context, meta);
 *
 * Classic script: sets globalThis.HavocStatRun, and module.exports in Node.
 * Needs HavocStatEngine (engine.js) loaded first in the browser. */
(function (root) {
  'use strict';

  const Engine = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.HavocStatEngine;

  // Small seeded random (mulberry32), so a run's option order can be rebuilt from its seed.
  function seeded(seed) {
    let t = seed >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(list, rand) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function findItem(bank, id) {
    const item = bank.items.filter(function (i) { return i.id === id; })[0];
    if (!item) throw new Error('No item ' + id);
    return item;
  }

  // Puzzle and situation options are shuffled once per run; ordered scales never are.
  function createAssessment(bank, options) {
    const opts = options || {};
    const seed = Number.isInteger(opts.seed) ? opts.seed : 1;
    const rand = seeded(seed);
    const order = opts.trialsFirst ? bank.trialsOrder.concat(bank.order) : bank.order.concat(bank.trialsOrder);
    const optionOrder = {};
    bank.items.forEach(function (item) {
      if (item.shuffle) optionOrder[item.id] = shuffled(item.options.map(function (o) { return o.id; }), rand);
    });
    return Object.freeze({
      bankVersion: bank.version,
      trialsFirst: Boolean(opts.trialsFirst),
      seed: seed,
      order: Object.freeze(order),
      optionOrder: Object.freeze(optionOrder),
      index: 0,
      returnToGate: false,
      answers: Object.freeze({})
    });
  }

  function currentId(state) {
    return state.index < state.order.length ? state.order[state.index] : null;
  }

  function isAtGate(state) {
    return state.index >= state.order.length;
  }

  // The options in the order this run shows them.
  function optionsFor(bank, state, id) {
    const item = findItem(bank, id);
    const order = state.optionOrder[id];
    if (!order) return item.options || [];
    return order.map(function (oid) { return item.options.filter(function (o) { return o.id === oid; })[0]; });
  }

  function check(bank, id, response) {
    return Engine.checkAnswer(findItem(bank, id), response);
  }

  function withState(state, changes) {
    return Object.freeze(Object.assign({}, state, changes));
  }

  // Saves the answer for the current screen and moves on (or back to the gate after
  // "Change an answer"). Throws with the screen message if the answer is not usable.
  function answer(bank, state, response) {
    const id = currentId(state);
    if (id === null) throw new Error('The run is finished. Use the review gate.');
    const problem = check(bank, id, response);
    if (problem) throw new Error(problem);
    const answers = Object.freeze(Object.assign({}, state.answers, { [id]: Object.freeze(Object.assign({}, response)) }));
    const index = state.returnToGate ? state.order.length : state.index + 1;
    return withState(state, { answers: answers, index: index, returnToGate: false });
  }

  function back(state) {
    return withState(state, { index: Math.max(0, state.index - 1), returnToGate: false });
  }

  // "Change an answer": jump to one screen; Next then returns to the gate.
  function goTo(state, id) {
    const index = state.order.indexOf(id);
    if (index === -1) throw new Error('No item ' + id);
    return withState(state, { index: index, returnToGate: isAtGate(state) || state.returnToGate });
  }

  function toAnswers(state) {
    return { bankVersion: state.bankVersion, items: state.answers };
  }

  // Item ids still open, in the order this run shows them.
  function open(bank, state) {
    const missing = Engine.validate(bank, toAnswers(state));
    return state.order.filter(function (id) { return missing.indexOf(id) !== -1; });
  }

  // "Lock in". Refuses while anything is open.
  function score(bank, config, state, context, meta) {
    const missing = open(bank, state);
    if (missing.length) throw new Error('Still open: ' + missing[0]);
    return Engine.score(bank, config, toAnswers(state), context, meta);
  }

  const RUN = Object.freeze({
    createAssessment: createAssessment,
    answer: answer,
    back: back,
    goTo: goTo,
    currentId: currentId,
    isAtGate: isAtGate,
    optionsFor: optionsFor,
    check: check,
    open: open,
    toAnswers: toAnswers,
    score: score
  });

  root.HavocStatRun = RUN;
  if (typeof module !== 'undefined' && module.exports) module.exports = RUN;
})(typeof globalThis !== 'undefined' ? globalThis : this);
