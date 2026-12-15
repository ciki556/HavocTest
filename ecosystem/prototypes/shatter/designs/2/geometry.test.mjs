/* Design 2 geometry tests (no browser). Run: node --test ecosystem/prototypes/shatter/designs/2/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../stage/lib.js';
import { faultPath, halves, boltPath, makeSparks, sparksAt, createSparkSim, shakeKeys, shakeAt } from './geometry.js';

const RECT = Object.freeze({ left: 0, top: 0, width: 390, height: 844 });
const IMPACT = Object.freeze({ x: 120, y: 400 });
const build = (seed) => {
  const r = rng(seed);
  const fault = faultPath(r, RECT, IMPACT);
  const bolt = boltPath(r, { x: 300, y: -24 }, fault.origin, 5);
  const sparks = makeSparks(r, fault.pts, fault.origin, 200, 0.1);
  return { fault, bolt, sparks };
};

test('the same seed and impact give the same break', () => {
  assert.deepEqual(build(7), build(7));
});

test('a different seed gives a different break', () => {
  const a = build(7); const b = build(8);
  assert.notDeepEqual(a.fault.pts, b.fault.pts);
  assert.notDeepEqual(a.bolt.main, b.bolt.main);
});

test('the fault runs top to bottom through the impact and stays inside the screen', () => {
  const { fault } = build(3);
  assert.deepEqual(fault.pts[fault.mid], fault.origin);
  assert.ok(fault.pts[0].y < RECT.top && fault.pts[fault.pts.length - 1].y > RECT.height);
  assert.ok(fault.pts.every((p) => p.x >= RECT.width * 0.12 - 1e-9 && p.x <= RECT.width * 0.88 + 1e-9));
  const h = halves(fault.pts, RECT);
  assert.equal(h.left.length, fault.pts.length + 2);
});

test('the bolt ends on the impact', () => {
  const { bolt, fault } = build(5);
  assert.deepEqual(bolt.main[bolt.main.length - 1], fault.origin);
});

test('sparks fall, bounce on the floor and die', () => {
  const { sparks } = build(9);
  const floor = 840;
  const early = sparksAt(sparks, 100, floor);
  assert.ok(early.length > 100);
  assert.ok(sparksAt(sparks, 1000, floor).every((s) => s.y <= floor));
  assert.equal(sparksAt(sparks, 2000, floor).length, 0);
});

test('the shake starts and ends still', () => {
  const keys = shakeKeys(rng(1), 9, 10);
  assert.deepEqual(shakeAt(keys, 0), { x: 0, y: 0, s: 1 });
  assert.deepEqual(shakeAt(keys, 1), { x: 0, y: 0, s: 1 });
  assert.ok(Math.abs(shakeAt(keys, 0.15).x) > 0);
});

test('the frame-loop spark sim gives exactly the numbers sparksAt gives, whatever the frame times', () => {
  const { sparks } = build(11);
  const floor = 840;
  const sim = createSparkSim(sparks, floor);
  [0, 16.7, 40, 41, 123.4, 300, 777, 1200, 1600].forEach((ms) => {
    sim.advance(ms);
    const want = sparksAt(sparks, ms, floor);
    const got = [];
    for (let i = 0; i < sim.n; i += 1) if (sim.heat[i] >= 0) got.push({ x: sim.x[i], y: sim.y[i], heat: sim.heat[i] });
    assert.equal(got.length, want.length);
    got.forEach((g, i) => { assert.equal(g.x, want[i].x); assert.equal(g.y, want[i].y); assert.equal(g.heat, want[i].heat); });
  });
});
