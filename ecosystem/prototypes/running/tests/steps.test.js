// Step counter checks: synthetic accelerometer traces in, counts within tolerance out.
// Run from the BroteinSite folder: node --test ecosystem/prototypes/running/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTrace, createMotionStream } from '../js/engine/traces.js';
import { countTrace, createStepState, stepSample, cadenceOf, statusOf, STEP_RULES } from '../js/engine/steps.js';

const SEEDS = [1, 2, 3, 4, 5, 6];
const within = (got, want, share) => Math.abs(got - want) <= want * share;

for (const [kind, seconds, share] of [['walk', 120, 0.05], ['slowWalk', 120, 0.08], ['run', 120, 0.05]]) {
  test(`counts a ${kind} within ${share * 100}% on every seed`, () => {
    SEEDS.forEach((seed) => {
      // Arrange
      const { samples, truth } = generateTrace(kind, seconds, seed);
      // Act
      const st = countTrace(samples);
      // Assert
      assert.ok(within(st.steps, truth, share), `${kind} seed ${seed}: counted ${st.steps}, real ${truth}`);
    });
  });
}

test('the cadence of a run reads close to the real 165 a minute', () => {
  const st = countTrace(generateTrace('run', 60, 3).samples);
  assert.ok(Math.abs(cadenceOf(st) - 165) <= 10, `cadence ${cadenceOf(st)}`);
});

test('shaking the phone by hand is rejected', () => {
  SEEDS.forEach((seed) => {
    const st = countTrace(generateTrace('shake', 120, seed).samples);
    assert.ok(st.steps <= 10, `shake seed ${seed}: counted ${st.steps}`);
    assert.ok(st.rejected.shake > 0, 'the shake is named as the reason');
  });
});

test('the screen keeps saying "shaking" while the shake goes on', () => {
  SEEDS.forEach((seed) => {
    // Arrange: a shake that is still going on at the end of the trace
    const { samples } = generateTrace('shake', 30, seed);
    // Act
    const st = countTrace(samples);
    // Assert
    assert.equal(statusOf(st), 'shake', `shake seed ${seed}: status ${statusOf(st)}`);
  });
});

test('sitting in a car is rejected', () => {
  SEEDS.forEach((seed) => {
    const st = countTrace(generateTrace('car', 300, seed).samples);
    assert.ok(st.steps <= 10, `car seed ${seed}: counted ${st.steps} in 5 minutes`);
  });
});

test('a phone lying still counts nothing', () => {
  assert.equal(countTrace(generateTrace('still', 120, 1).samples).steps, 0);
});

test('a rhythm too even for too long (a machine) stops counting and says why', () => {
  const { samples, truth } = generateTrace('machine', 120, 2);
  const st = countTrace(samples);
  assert.ok(st.steps <= STEP_RULES.evenWindow + STEP_RULES.warmupSteps, `machine counted ${st.steps} of ${truth}`);
  assert.equal(st.status, 'too_even');
  assert.ok(st.held > truth * 0.7, 'the rest are held, not counted');
});

test('walking, then a shake, then walking again: only the walking counts', () => {
  const stream = createMotionStream({ kind: 'walk', seed: 9 });
  const walk1 = stream.take(60000);
  const truth1 = stream.truth();
  stream.setKind('shake');
  const shake = stream.take(20000);
  const truthShake = stream.truth();
  stream.setKind('walk');
  const walk2 = stream.take(60000);
  const truth = stream.truth();
  const st = countTrace([...walk1, ...shake, ...walk2]);
  assert.ok(truthShake - truth1 <= 1, 'the made-up person takes no steps while shaking');
  assert.ok(within(st.steps, truth, 0.08), `counted ${st.steps}, real ${truth}`);
});

test('the first few steps wait for a steady rhythm, then all of them count', () => {
  const samples = generateTrace('walk', 30, 4).samples;
  let st = createStepState();
  let firstJump = 0;
  for (const s of samples) {
    const r = stepSample(st, s);
    if (r.newSteps > 0 && firstJump === 0) firstJump = r.newSteps;
    st = r.state;
  }
  assert.equal(firstJump, STEP_RULES.warmupSteps);
});

test('bad samples are ignored and the state is never changed in place', () => {
  const st = createStepState();
  const r = stepSample(st, { t: 0, x: NaN, y: 1, z: 1 });
  assert.equal(r.state, st);
  const r2 = stepSample(st, { t: 10, x: 0, y: -9.8, z: 0 });
  assert.notEqual(r2.state, st);
  assert.equal(st.started, false);
  assert.ok(Object.isFrozen(r2.state));
});

test('a hole in the samples (screen locked) restarts the filters but keeps the steps', () => {
  const a = countTrace(generateTrace('walk', 30, 5).samples);
  const later = generateTrace('walk', 30, 6).samples.map((s) => ({ ...s, t: s.t + 120000 }));
  const b = later.reduce((st, s) => stepSample(st, s).state, a);
  assert.ok(b.steps > a.steps + 40, `before ${a.steps}, after ${b.steps}`);
});
