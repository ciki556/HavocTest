/* Unit tests for stage/lib.js, stage/stats.js and the contract check in stage/registry.js
   (no browser needed). Run from the repo folder:
     node --test ecosystem/prototypes/set-tick/tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rng, hashSeed, range, pick, clamp, lerp, progress, ease, bezier, capDpr, MAX_DPR,
  wholeSecondsLeft, clockText, restFraction, createBag, liveBags, settled,
  setReducedOverride, isReduced, haptic, TICK_BUDGET_MS, END_BUDGET_MS
} from '../stage/lib.js';
import { summarize } from '../stage/stats.js';
import { checkDesign, HOOKS } from '../stage/registry.js';

const STEPS = 200;
const samples = (fn) => Array.from({ length: STEPS + 1 }, (_, i) => fn(i / STEPS));

test('rng gives the same numbers for the same seed and stays in [0, 1)', () => {
  const a = rng(42); const b = rng(42);
  const listA = Array.from({ length: 500 }, () => a());
  assert.deepEqual(listA, Array.from({ length: 500 }, () => b()));
  assert.ok(listA.every((v) => v >= 0 && v < 1));
  assert.notEqual(rng(1)(), rng(2)());
  assert.equal(rng(-1)(), rng(4294967295)());
});

test('hashSeed is stable and 32-bit', () => {
  assert.equal(hashSeed('1:3'), hashSeed('1:3'));
  assert.notEqual(hashSeed('1:3'), hashSeed('1:4'));
  const h = hashSeed('anything');
  assert.ok(Number.isInteger(h) && h >= 0 && h < 2 ** 32);
});

test('range and pick follow the rng', () => {
  const r = rng(3);
  for (let i = 0; i < 100; i += 1) { const v = range(r, 10, 20); assert.ok(v >= 10 && v < 20); }
  assert.equal(pick(() => 0.999999999, ['a', 'b', 'c']), 'c');
  assert.equal(pick(() => 0, ['a', 'b', 'c']), 'a');
});

test('clamp, lerp and progress', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(lerp(10, 20, 0.5), 15);
  assert.equal(progress(50, 100, 200), 0);
  assert.equal(progress(200, 100, 200), 0.5);
  assert.equal(progress(900, 100, 200), 1);
  assert.equal(progress(100, 100, 0), 1);
  assert.equal(progress(99, 100, 0), 0);
});

test('every easing curve starts at 0, ends at 1 and holds bad input', () => {
  Object.entries(ease).forEach(([name, fn]) => {
    assert.ok(Math.abs(fn(0)) < 1e-9, name + '(0)');
    assert.ok(Math.abs(fn(1) - 1) < 1e-9, name + '(1)');
    assert.equal(fn(-3), fn(0), name + ' below 0');
    assert.equal(fn(7), fn(1), name + ' above 1');
    assert.ok(Number.isFinite(fn(NaN)), name + '(NaN)');
    if (name !== 'outBack') assert.ok(samples(fn).every((v) => v >= -1e-9 && v <= 1 + 1e-9), name + ' stays in 0..1');
  });
  assert.ok(Math.max(...samples(ease.outBack)) > 1, 'outBack overshoots');
});

test('bezier matches its ends and the linear curve', () => {
  const lin = bezier(0, 0, 1, 1);
  [0, 0.25, 0.5, 0.9, 1].forEach((x) => assert.ok(Math.abs(lin(x) - x) < 1e-4));
  const expo = bezier(0.16, 1, 0.3, 1);
  assert.equal(expo(0), 0);
  assert.equal(expo(1), 1);
  assert.ok(expo(0.2) > 0.6, 'expo rushes early');
});

test('capDpr never goes over 2 or under 1', () => {
  assert.equal(capDpr(3), MAX_DPR);
  assert.equal(capDpr(2), 2);
  assert.equal(capDpr(0.5), 1);
  assert.equal(capDpr(1.5), 1.5);
});

test('the budgets are the agreed ones', () => {
  assert.equal(TICK_BUDGET_MS, 700);
  assert.ok(END_BUDGET_MS > 0 && END_BUDGET_MS <= 1000);
});

test('wholeSecondsLeft rounds up like the app clock', () => {
  assert.equal(wholeSecondsLeft(90), 90);
  assert.equal(wholeSecondsLeft(89.01), 90);
  assert.equal(wholeSecondsLeft(9.75), 10);
  assert.equal(wholeSecondsLeft(0.2), 1);
  assert.equal(wholeSecondsLeft(0), 0);
  assert.equal(wholeSecondsLeft(-4), 0);
  assert.equal(wholeSecondsLeft(NaN), 0);
});

test('clockText shows minutes and two-digit seconds', () => {
  assert.equal(clockText(90), '1:30');
  assert.equal(clockText(89.5), '1:30');
  assert.equal(clockText(89), '1:29');
  assert.equal(clockText(9), '0:09');
  assert.equal(clockText(0), '0:00');
  assert.equal(clockText(605), '10:05');
});

test('restFraction stays in 0..1 and treats a bad total as done', () => {
  assert.equal(restFraction(45, 90), 0.5);
  assert.equal(restFraction(120, 90), 1);
  assert.equal(restFraction(-1, 90), 0);
  assert.equal(restFraction(5, 0), 0);
  assert.equal(restFraction(5, NaN), 0);
});

test('a bag undoes everything newest first, once, and counts as live until released', () => {
  const before = liveBags();
  const bag = createBag();
  assert.equal(liveBags(), before + 1);
  const order = [];
  bag.add(() => order.push('a'));
  bag.add(() => order.push('b'));
  const target = { list: new Set(), addEventListener(t, fn) { this.list.add(fn); }, removeEventListener(t, fn) { this.list.delete(fn); } };
  bag.on(target, 'click', () => {});
  assert.equal(target.list.size, 1);
  bag.release();
  bag.release();
  assert.deepEqual(order, ['b', 'a']);
  assert.equal(target.list.size, 0);
  assert.equal(liveBags(), before);
  assert.equal(bag.released, true);
  bag.add(() => order.push('late'));
  assert.deepEqual(order, ['b', 'a', 'late'], 'a step added after release runs at once');
});

test('a bag keeps going when one cleanup step throws', () => {
  const bag = createBag();
  let ran = false;
  bag.add(() => { ran = true; });
  bag.add(() => { throw new Error('boom'); });
  const warn = console.warn; console.warn = () => {};
  try { bag.release(); } finally { console.warn = warn; }
  assert.equal(ran, true);
});

test('a bag timeout is cleared on release', async () => {
  const bag = createBag();
  let fired = false;
  bag.timeout(() => { fired = true; }, 20);
  bag.release();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(fired, false);
});

test('settled waits for finished and cancelled animations and never rejects', async () => {
  const ok = { finished: Promise.resolve() };
  const cancelled = { finished: Promise.reject(new Error('AbortError')) };
  await settled([ok, cancelled, null]);
  await settled();
});

test('the reduced-motion override acts like the system setting', () => {
  setReducedOverride(true);
  assert.equal(isReduced(), true);
  setReducedOverride(false);
  assert.equal(isReduced(), false);   // Node has no matchMedia: the system setting reads as off
});

test('haptic buzzes only where vibrate exists and ignores bad patterns', () => {
  const calls = [];
  const nav = { vibrate: (p) => { calls.push(p); return true; } };
  assert.equal(haptic(15, nav), true);
  assert.equal(haptic([10, 30, 10], nav), true);
  assert.equal(haptic(0, nav), false);
  assert.equal(haptic([], nav), false);
  assert.equal(haptic('x', nav), false);
  assert.deepEqual(calls, [15, [10, 30, 10]]);
  assert.equal(haptic(15, {}), false, 'iOS Safari: no vibrate, no error');
  assert.equal(haptic(15, null), false);
  assert.equal(haptic(15, { vibrate: () => { throw new Error('blocked'); } }), false);
});

test('summarize counts frames, long frames and the average', () => {
  const s = summarize([16.7, 16.7, 33.4, 16.7], 600);
  assert.equal(s.frames, 4);
  assert.equal(s.longFrames, 1);
  assert.equal(s.worstMs, 33.4);
  assert.equal(s.totalMs, 600);
  assert.ok(s.avgFps > 45 && s.avgFps < 50);
  assert.deepEqual(summarize([], 0), { frames: 0, avgFps: 0, worstMs: 0, longFrames: 0, totalMs: 0 });
});

test('checkDesign takes a full design and names what is missing', () => {
  const full = Object.fromEntries(HOOKS.map((k) => [k, () => {}]));
  const ok = checkDesign(3, { meta: { n: 3, name: 'x', idea: 'y' }, default: full });
  assert.equal(ok.meta.n, 3);
  assert.throws(() => checkDesign(3, { meta: { n: 2, name: 'x', idea: 'y' }, default: full }), /meta must be/);
  assert.throws(() => checkDesign(3, { meta: { n: 3, name: 'x', idea: 'y' } }), /export default/);
  const partial = Object.assign({}, full); delete partial.restEnd;
  assert.throws(() => checkDesign(3, { meta: { n: 3, name: 'x', idea: 'y' }, default: partial }), /missing restEnd/);
});
