// Run from the repo root: node --test ecosystem/prototypes/bosses/tests/
// The rep counter on synthetic landmark streams (js/engine/synth.js). No camera, no DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countReps, createRepCounter } from '../js/engine/reps.js';
import { script, READY, FEET } from '../js/engine/synth.js';

const full = (ms = 1800) => ({ do: 'rep', depth: 1, ms });
const half = (ms = 1600) => ({ do: 'rep', depth: 0.5, ms });
const types = (events, type) => events.filter((e) => e.type === type);

for (const move of ['squat', 'pushup']) {
  test(`${move}: five full reps count five`, () => {
    const frames = script(move, [READY, full(), full(), full(), full(), full(), READY]);
    const { events, summary } = countReps(frames, move);
    assert.equal(summary.counted, 5);
    assert.equal(types(events, 'rep').length, 5);
    assert.equal(summary.notCounted, 0);
    assert.ok(summary.avgQuality >= 80, 'clean synthetic reps score high');
  });

  test(`${move}: half reps are not counted and say "go lower"`, () => {
    const frames = script(move, [READY, full(), half(), half(), full(), READY]);
    const { events, summary } = countReps(frames, move);
    assert.equal(summary.counted, 2);
    assert.equal(summary.rejected.shallow, 2);
    const rejected = types(events, 'rejected');
    assert.ok(rejected.every((e) => e.message === 'Not counted: go lower'));
    assert.ok(types(events, 'hint').some((e) => e.hint === 'go-lower'));
  });

  test(`${move}: reps that are too fast are not counted`, () => {
    const frames = script(move, [READY, full(1800), full(350), full(300), full(1800), READY]);
    const { summary } = countReps(frames, move);
    assert.equal(summary.counted, 2);
    assert.equal(summary.rejected['too-fast'], 2);
  });

  test(`${move}: jitter while still never counts a rep`, () => {
    const frames = script(move, [{ do: 'idle', ms: 8000 }], { noise: 0.012, seed: 3 });
    const { summary } = countReps(frames, move);
    assert.equal(summary.counted, 0);
    assert.equal(summary.notCounted, 0);
  });

  test(`${move}: jitter during real reps still counts them`, () => {
    const frames = script(move, [READY, full(), full(), full(), READY], { noise: 0.006, seed: 11 });
    const { summary } = countReps(frames, move);
    assert.equal(summary.counted, 3);
  });

  test(`${move}: missing landmarks pause counting and throw away the rep in progress`, () => {
    const hidden = move === 'squat' ? FEET : [25, 26];
    const frames = script(move, [READY, full(), { do: 'rep', depth: 1, ms: 1800, hide: hidden }, full(), READY]);
    const { events, summary } = countReps(frames, move);
    assert.equal(summary.counted, 2);
    assert.ok(types(events, 'status').some((e) => e.status === 'not-in-view'));
    assert.equal(types(events, 'status').at(-1).status, 'ok', 'it finds the body again');
  });

  test(`${move}: no body at all says "Looking for you"`, () => {
    const frames = script(move, [{ do: 'gap', ms: 1500 }]);
    const c = createRepCounter(move);
    frames.forEach((f) => c.push(f));
    assert.equal(c.snapshot().status, 'search');
    assert.equal(c.snapshot().message, 'Looking for you…');
  });

  test(`${move}: two people in the frame pause counting`, () => {
    const frames = script(move, [READY, full(), { do: 'rep', depth: 1, ms: 1800, second: true }, READY]);
    const { events, summary } = countReps(frames, move);
    assert.equal(summary.counted, 1);
    assert.ok(types(events, 'status').some((e) => e.message === 'One person in the frame, please'));
  });

  test(`${move}: low light pauses counting`, () => {
    const frames = script(move, [READY, { do: 'rep', depth: 1, ms: 1800, dark: true }, READY]);
    const { events, summary } = countReps(frames, move);
    assert.equal(summary.counted, 0);
    assert.ok(types(events, 'status').some((e) => e.message === 'Find more light'));
  });
}

test('push-up: knee push-ups count the same', () => {
  const frames = script('pushup', [READY, { do: 'rep', depth: 1, ms: 1800, knees: true }, { do: 'rep', depth: 1, ms: 1800, knees: true }, READY]);
  assert.equal(countReps(frames, 'pushup').summary.counted, 2);
});

test('push-up: sagging hips are not counted ("keep your body straight")', () => {
  const frames = script('pushup', [READY, { do: 'rep', depth: 1, ms: 1800, sag: 0.09 }, READY]);
  const { summary, events } = countReps(frames, 'pushup');
  assert.equal(summary.counted, 0);
  assert.equal(summary.rejected.form, 1);
  assert.equal(types(events, 'rejected')[0].message, 'Not counted: keep your body straight');
});

test('push-up: waving an arm while standing is not a push-up', () => {
  const frames = script('pushup', [{ do: 'stand', ms: 800 }, { do: 'wave', ms: 1500 }, { do: 'wave', ms: 1500 }]);
  assert.equal(countReps(frames, 'pushup').summary.counted, 0);
});

test('a rep needs the top position first (starting at the bottom does not count)', () => {
  const frames = script('squat', [{ do: 'rep', depth: 1, ms: 1800 }]).slice(27);
  assert.equal(countReps(frames, 'squat').summary.counted, 0);
});

test('a slow phone (12 fps) still counts steady reps', () => {
  const frames = script('squat', [READY, full(2000), full(2000), full(2000), READY], { fps: 12 });
  assert.equal(countReps(frames, 'squat').summary.counted, 3);
});

test('every counted rep has a quality score from 0 to 100 and its time', () => {
  const frames = script('squat', [READY, full(), full(), READY], { noise: 0.004 });
  for (const e of types(countReps(frames, 'squat').events, 'rep')) {
    assert.ok(e.quality >= 0 && e.quality <= 100);
    assert.ok(e.ms >= 700);
  }
});

test('the average speed check flags a set of very quick (but each allowed) reps', () => {
  const quick = Array.from({ length: 6 }, () => full(680));
  const frames = script('pushup', [READY, ...quick, READY]);
  const { summary } = countReps(frames, 'pushup');
  assert.equal(summary.counted, 6);
  assert.ok(summary.flags.includes('fast-average'));
});

test('too-even timing is a soft flag only (reps still count)', () => {
  const same = Array.from({ length: 9 }, () => full(1500));
  const { summary } = countReps(script('squat', [READY, ...same, READY]), 'squat');
  assert.equal(summary.counted, 9);
  assert.ok(summary.flags.includes('too-even'));
});

test('a set stops counting at 200 reps', () => {
  const frames = script('squat', [READY, ...Array.from({ length: 4 }, () => full(1200))]);
  const { summary, events } = countReps(frames, 'squat', { maxReps: 3 });
  assert.equal(summary.counted, 3);
  assert.equal(types(events, 'set-full').length, 1);
});

test('frames with no time are ignored', () => {
  const c = createRepCounter('squat');
  assert.deepEqual(c.push({ poses: [] }), []);
  assert.deepEqual(c.push(null), []);
});

test('unknown moves are refused', () => {
  assert.throws(() => createRepCounter('burpee'), /Unknown move/);
});

test('plank: time runs only in good form and pauses with a reason', () => {
  const frames = script('plank', [{ do: 'idle', ms: 6000 }, { do: 'idle', sag: 0.07, ms: 2000 }, { do: 'idle', ms: 5000 }]);
  const { events, summary } = countReps(frames, 'plank');
  const pause = events.find((e) => e.type === 'hold' && e.state === 'pause');
  assert.equal(pause.message, 'Lift your hips a bit');
  assert.ok(events.some((e) => e.type === 'hold' && e.state === 'resume'));
  assert.ok(summary.holdMs > 10500 && summary.holdMs < 12000, `hold ${summary.holdMs}`);
  assert.equal(types(events, 'hold-hit').at(-1).hits, 2);
});

test('plank: hips too high says "lower your hips"', () => {
  const frames = script('plank', [{ do: 'idle', ms: 2000 }, { do: 'idle', sag: -0.08, ms: 1500 }]);
  const pause = countReps(frames, 'plank').events.find((e) => e.type === 'hold' && e.state === 'pause');
  assert.equal(pause.reason, 'hips-high');
});

test('plank: standing up is not a plank', () => {
  const frames = script('plank', [{ do: 'stand', ms: 6000 }]);
  assert.equal(countReps(frames, 'plank').summary.holdMs, 0);
});

test('plank: a short wobble under half a second does not stop the clock', () => {
  const frames = script('plank', [{ do: 'idle', ms: 3000 }, { do: 'idle', sag: 0.07, ms: 300 }, { do: 'idle', ms: 3000 }]);
  const { events, summary } = countReps(frames, 'plank');
  assert.ok(!events.some((e) => e.type === 'hold' && e.state === 'pause'));
  assert.ok(summary.holdMs > 6000);
});

test('3D world points are used for angles when given', () => {
  const frames = script('squat', [READY, full(), READY]).map((f) => ({ ...f, world: f.poses }));
  assert.equal(countReps(frames, 'squat').summary.counted, 1);
});

test('plank: a long hole in the frames (tab hidden) adds no hold time', () => {
  const frames = script('plank', [{ do: 'idle', ms: 3000 }]);
  const last = frames.at(-1);
  const after = script('plank', [{ do: 'idle', ms: 1000 }]).map((f) => ({ ...f, t: f.t + last.t + 5000 }));
  const before = countReps(frames, 'plank').summary.holdMs;
  const both = countReps([...frames, ...after], 'plank').summary.holdMs;
  assert.ok(both - before <= 1100, `added ${both - before} ms after a 5 s hole`);
});
