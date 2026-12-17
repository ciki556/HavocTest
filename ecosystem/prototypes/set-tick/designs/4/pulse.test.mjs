/* Design 4, Pulse: the pure parts (the heartbeat shape, the breath words, the last-seconds plan).
   node --test ecosystem/prototypes/set-tick/designs/4/ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ecgAt } from './ecg.js';
import { breathWord, cueWord, beatPlan, BEATS_AT, CYCLE_MS, INHALE_MS, SNAP_AT, GUIDE_CYCLES } from './breath.js';

test('the heartbeat line peaks at 1 on the R spike and is flat far from it', () => {
  assert.equal(ecgAt(0.16, 0.16), 1);
  assert.equal(ecgAt(0.9, 0.16), 0);
  assert.equal(ecgAt(0, 0.5), 0);
});

test('the heartbeat line dips below the line after the spike (S) and stays between -0.4 and 1', () => {
  assert.ok(ecgAt(0.16 + 0.022, 0.16) < -0.3);
  for (let u = 0; u <= 1; u += 0.001) {
    const y = ecgAt(u, 0.16);
    assert.ok(y >= -0.4 && y <= 1, 'u ' + u + ' gave ' + y);
  }
});

test('the breath is 4 s in, then 6 s out, and repeats', () => {
  assert.equal(INHALE_MS, 4000);
  assert.equal(CYCLE_MS, 10000);
  assert.equal(breathWord(0), 'in');
  assert.equal(breathWord(3.9), 'in');
  assert.equal(breathWord(4.1), 'out');
  assert.equal(breathWord(9.9), 'out');
  assert.equal(breathWord(10.1), 'in');
  assert.equal(breathWord(-5), 'in');
});

test('the beats in the last seconds come closer each time', () => {
  const gaps = BEATS_AT.slice(1).map((at, i) => BEATS_AT[i] - at);
  gaps.slice(1).forEach((g, i) => assert.ok(g < gaps[i], 'gap ' + (i + 1) + ' is not shorter'));
});

test('beatPlan keeps only the beats still to come, in ms from now, and the snap', () => {
  const plan = beatPlan(3.3);
  assert.equal(plan.beats.length, BEATS_AT.length);
  assert.equal(plan.beats[0].ms, 300);
  assert.equal(plan.snap, Math.round((3.3 - SNAP_AT) * 1000));
  const late = beatPlan(0.3);
  assert.deepEqual(late.beats.map((b) => b.k), [5]);
  assert.equal(beatPlan(0.05).snap, -1);
});

test('the words guide only the first breaths, then the ring breathes on its own', () => {
  const guideS = GUIDE_CYCLES * CYCLE_MS / 1000;
  assert.equal(cueWord(0), 'in');
  assert.equal(cueWord(5), 'out');
  assert.equal(cueWord(guideS - 0.1), 'out');
  assert.equal(cueWord(guideS), '');
  assert.equal(cueWord(85), '');
});
