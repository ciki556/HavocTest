// The live session glue (js/run.js): the clock stops while motion stops (screen locked).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, HOLE_MS } from '../js/run.js';
import { createMotionStream } from '../js/engine/traces.js';

const newRun = () => createRun({ id: 't', mode: 'free', source: 'simulated', gps: false, history: [] });

test('a hole in the motion data (phone locked) is left out of the session time', () => {
  // Arrange: 60 s of walking, a 5-minute hole, 60 s more
  const run = newRun();
  const stream = createMotionStream({ kind: 'walk', seed: 3 });
  const first = stream.take(60000);
  const second = stream.take(60000).map((s) => ({ ...s, t: s.t + 300000 }));
  // Act
  [...first, ...second].forEach(run.onSample);
  const snap = run.snapshot();
  // Assert
  assert.ok(snap.elapsedMs < 121000 && snap.elapsedMs > 118000, `time ${snap.elapsedMs} ms`);
  assert.equal(snap.debug.holes, 1);
  assert.ok(snap.steps > 180, `steps ${snap.steps}`);
});

test('pause and resume leave the paused time out, and samples while paused are ignored', () => {
  const run = newRun();
  const stream = createMotionStream({ kind: 'walk', seed: 4 });
  stream.take(30000).forEach(run.onSample);
  const stepsAtPause = run.snapshot().steps;
  run.pause();
  stream.take(30000).forEach(run.onSample);
  assert.equal(run.snapshot().steps, stepsAtPause, 'nothing counts while paused');
  run.resume();
  stream.take(30000).forEach(run.onSample);
  const snap = run.snapshot();
  assert.ok(snap.elapsedMs < 61000, `time ${snap.elapsedMs} ms`);
  assert.ok(HOLE_MS >= 1000);
});

test('the saved session is a frozen copy with the time and steps in 10-second slots', () => {
  const run = newRun();
  createMotionStream({ kind: 'walk', seed: 5 }).take(45000).forEach(run.onSample);
  const session = run.session();
  assert.ok(Object.isFrozen(session));
  assert.equal(session.source, 'simulated');
  assert.equal(session.slots.length, 5);
});
