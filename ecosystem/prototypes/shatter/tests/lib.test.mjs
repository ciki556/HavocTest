/* Unit tests for stage/lib.js (no browser needed). Run from the repo folder:
     node --test ecosystem/prototypes/shatter/tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rng, hashSeed, range, pick, clamp, lerp, progress, ease, bezier,
  words, WORDS, KINDS, capDpr, MAX_DPR, createBag, liveBags
} from '../stage/lib.js';
import { summarize } from '../stage/stats.js';

const STEPS = 200;
const samples = (fn) => Array.from({ length: STEPS + 1 }, (_, i) => fn(i / STEPS));

test('rng gives the same numbers for the same seed', () => {
  const a = rng(42); const b = rng(42);
  const listA = Array.from({ length: 50 }, () => a());
  const listB = Array.from({ length: 50 }, () => b());
  assert.deepEqual(listA, listB);
});

test('rng gives different numbers for different seeds', () => {
  const a = rng(1)(); const b = rng(2)();
  assert.notEqual(a, b);
});

test('rng stays inside [0, 1) and spreads out', () => {
  const r = rng(7);
  const values = Array.from({ length: 5000 }, () => r());
  assert.ok(values.every((v) => v >= 0 && v < 1));
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  assert.ok(Math.abs(mean - 0.5) < 0.03, 'mean ' + mean);
});

test('rng treats seeds as 32-bit unsigned', () => {
  assert.equal(rng(-1)(), rng(4294967295)());
});

test('hashSeed is stable and 32-bit', () => {
  assert.equal(hashSeed('pb:195:500'), hashSeed('pb:195:500'));
  assert.notEqual(hashSeed('pb'), hashSeed('rank'));
  const h = hashSeed('anything');
  assert.ok(Number.isInteger(h) && h >= 0 && h < 2 ** 32);
});

test('range and pick follow the rng', () => {
  const r = rng(3);
  for (let i = 0; i < 100; i += 1) {
    const v = range(r, 10, 20);
    assert.ok(v >= 10 && v < 20);
  }
  const list = ['a', 'b', 'c'];
  assert.ok(list.includes(pick(rng(9), list)));
  assert.equal(pick(() => 0.999999999, list), 'c');
});

test('clamp, lerp and progress', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(lerp(10, 20, 0.5), 15);
  assert.equal(progress(50, 100, 200), 0);
  assert.equal(progress(200, 100, 200), 0.5);
  assert.equal(progress(400, 100, 200), 1);
  assert.equal(progress(100, 100, 0), 1);
});

test('every easing curve starts at 0 and ends at 1', () => {
  Object.entries(ease).forEach(([name, fn]) => {
    assert.ok(Math.abs(fn(0)) < 1e-9, name + '(0) = ' + fn(0));
    assert.ok(Math.abs(fn(1) - 1) < 1e-9, name + '(1) = ' + fn(1));
  });
});

test('easing curves stay inside 0..1 (outBack may overshoot a little)', () => {
  Object.entries(ease).forEach(([name, fn]) => {
    const values = samples(fn);
    const max = name === 'outBack' ? 1.11 : 1 + 1e-9;
    assert.ok(values.every((v) => v >= -1e-9 && v <= max), name + ' left its bounds');
  });
});

test('easing curves hold input outside 0..1 and survive junk', () => {
  Object.entries(ease).forEach(([name, fn]) => {
    assert.equal(fn(-3), fn(0), name);
    assert.equal(fn(7), fn(1), name);
    assert.ok(Number.isFinite(fn(NaN)), name + '(NaN)');
  });
});

test('easing curves other than outBack never go backwards', () => {
  Object.entries(ease).filter(([n]) => n !== 'outBack').forEach(([name, fn]) => {
    const values = samples(fn);
    for (let i = 1; i < values.length; i += 1) assert.ok(values[i] >= values[i - 1] - 1e-12, name + ' at ' + i);
  });
});

test('bezier matches the CSS curves at the ends and in the middle', () => {
  const lin = bezier(0, 0, 1, 1);
  assert.ok(Math.abs(lin(0.3) - 0.3) < 1e-4);
  const cssEase = bezier(0.25, 0.1, 0.25, 1);       // CSS "ease"
  assert.equal(cssEase(0), 0);
  assert.equal(cssEase(1), 1);
  assert.ok(Math.abs(cssEase(0.5) - 0.8024) < 2e-3, 'ease(0.5) = ' + cssEase(0.5));
  const slam = bezier(0.55, 0, 0.9, 0.4);
  const values = samples(slam);
  assert.ok(values.every((v) => v >= 0 && v <= 1));
  for (let i = 1; i < values.length; i += 1) assert.ok(values[i] >= values[i - 1] - 1e-9);
});

test('words: defaults per kind, the page wins, unknown kind falls back to pb', () => {
  assert.deepEqual(KINDS, ['pb', 'rank', 'duel']);
  const pb = words('pb');
  assert.equal(pb.kicker, 'New personal best');
  assert.equal(pb.title, 'Bench press');
  assert.equal(pb.value, '75 kg x 8');
  assert.equal(words('rank').title, 'Gold');
  assert.equal(words('rank').value, '900 RP');
  assert.equal(words('duel').value, '384 v 311');
  assert.equal(words('duel').title, 'vs Sam');
  assert.equal(words('pb', { title: 'Squat', value: 0 }).title, 'Squat');
  assert.equal(words('pb', { value: 0 }).value, '0');
  assert.equal(words('nope').kind, 'pb');
  assert.ok(Object.isFrozen(WORDS.pb));
});

test('no card words use the banned word', () => {
  Object.values(WORDS).forEach((w) => Object.values(w).forEach((text) => assert.ok(!/handicap/i.test(text))));
});

test('capDpr never goes above 2 or below 1', () => {
  assert.equal(capDpr(3), MAX_DPR);
  assert.equal(capDpr(1.5), 1.5);
  assert.equal(capDpr(0.5), 1);
});

test('a bag undoes everything once, newest first, and counts as live until released', () => {
  const start = liveBags();
  const bag = createBag();
  assert.equal(liveBags(), start + 1);
  const order = [];
  bag.add(() => order.push('a'));
  bag.add(() => order.push('b'));
  const listeners = new Set();
  const fakeTarget = {
    addEventListener: (t, fn) => listeners.add(fn),
    removeEventListener: (t, fn) => listeners.delete(fn)
  };
  bag.on(fakeTarget, 'x', () => {});
  assert.equal(listeners.size, 1);
  bag.release();
  bag.release();
  assert.deepEqual(order, ['b', 'a']);
  assert.equal(listeners.size, 0);
  assert.equal(liveBags(), start);
  let late = false;
  bag.add(() => { late = true; });
  assert.ok(late, 'a step added after release runs at once');
});

test('the meter summary', () => {
  const s = summarize([16, 17, 16, 40], 2100.4);
  assert.equal(s.frames, 4);
  assert.equal(s.worstMs, 40);
  assert.equal(s.longFrames, 1);
  assert.equal(s.totalMs, 2100);
  assert.equal(s.avgFps, Math.round(4000 / 89));
  assert.equal(summarize([], 0).avgFps, 0);
});
