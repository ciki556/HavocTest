// One run through the 50 screens: order, back, change an answer, shuffles, lock in.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bank, config, run, fixture, META, NO_SCALE } = require('./helpers.js');

const answers = fixture('average').answers.items;

function playThrough(state) {
  let s = state;
  while (!run.isAtGate(s)) s = run.answer(bank, s, answers[run.currentId(s)]);
  return s;
}

test('trials at the end is the default; trials first puts the 8 trials before item 1', () => {
  const last = run.createAssessment(bank);
  assert.deepEqual(last.order.slice(-8), bank.trialsOrder);
  const first = run.createAssessment(bank, { trialsFirst: true });
  assert.deepEqual(first.order.slice(0, 8), bank.trialsOrder);
  assert.equal(first.order.length, 50);
});

test('answering all 50 screens reaches the gate and scores the same as the engine', () => {
  const s = playThrough(run.createAssessment(bank, { seed: 7 }));
  assert.equal(run.isAtGate(s), true);
  assert.deepEqual(run.open(bank, s), []);
  const r = run.score(bank, config, s, NO_SCALE, META);
  assert.equal(r.class.name, 'Machine / Ranger');
});

test('Back always works and keeps answers; states are never changed in place', () => {
  const s0 = run.createAssessment(bank);
  const s1 = run.answer(bank, s0, answers[run.currentId(s0)]);
  const s2 = run.back(s1);
  assert.equal(s0.index, 0);
  assert.equal(s1.index, 1);
  assert.equal(s2.index, 0);
  assert.deepEqual(s2.answers, s1.answers);
  assert.ok(Object.isFrozen(s1) && Object.isFrozen(s1.answers));
  assert.equal(run.back(s0).index, 0);
});

test('a bad answer is refused with the screen message and Next stays off', () => {
  let s = run.createAssessment(bank, { trialsFirst: true });
  while (run.currentId(s) !== 'str.pushups') s = run.answer(bank, s, answers[run.currentId(s)]);
  assert.throws(() => run.answer(bank, s, { value: 500 }), /Enter 0 to 200/);
  assert.throws(() => run.answer(bank, s, {}), /Enter 0 to 200/);
  assert.equal(run.check(bank, 'str.pushups', { value: 12, variant: 'full' }), null);
});

test('"Change an answer" jumps to one screen and Next returns to the gate', () => {
  const done = playThrough(run.createAssessment(bank));
  const jumped = run.goTo(done, 'log.pct');
  assert.equal(run.currentId(jumped), 'log.pct');
  const back = run.answer(bank, jumped, { option: 'p25' });
  assert.equal(run.isAtGate(back), true);
  assert.deepEqual(back.answers['log.pct'], { option: 'p25' });
});

test('Lock in refuses while any screen is open', () => {
  const s0 = run.createAssessment(bank);
  assert.throws(() => run.score(bank, config, s0, NO_SCALE, META), /Still open/);
  assert.equal(run.open(bank, s0)[0], s0.order[0]);
});

test('puzzle and situation options are shuffled once per run from the seed; scales never', () => {
  const a = run.createAssessment(bank, { seed: 42 });
  const b = run.createAssessment(bank, { seed: 42 });
  const c = run.createAssessment(bank, { seed: 99 });
  assert.deepEqual(a.optionOrder, b.optionOrder);
  assert.notDeepEqual(a.optionOrder, c.optionOrder);
  const shuffledIds = Object.keys(a.optionOrder).sort();
  assert.deepEqual(shuffledIds, bank.items.filter((i) => i.shuffle).map((i) => i.id).sort());
  const toe = run.optionsFor(bank, a, 'mob.toe').map((o) => o.id);
  assert.deepEqual(toe, ['knees', 'shins', 'ankles', 'fingertips', 'palms']);
  const seq = run.optionsFor(bank, a, 'log.seq').map((o) => o.id).sort();
  assert.deepEqual(seq, ['o49', 'o57', 'o65', 'o66']);
});
