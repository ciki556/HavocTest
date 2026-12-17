/* node --test ecosystem/prototypes/set-tick/designs/2/ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../stage/lib.js';
import { edgeRoute, routeLength, pointAt, arcPoints, boltPoints, seamRoute, chargeOf, chargeOffset, crackleD, COIL_C } from './geo.js';

const box = { left: 0, top: 0, width: 340, height: 64 };
const btn = { left: 282, top: 8, width: 48, height: 48 };

test('edge route starts in the check and ends at the row left end, on the chosen edge', () => {
  const r = edgeRoute(box, btn, 'bottom');
  assert.deepEqual([r[0].x, r[0].y], [306, 32]);
  assert.equal(r[2].x, 3);
  assert.equal(r[1].y, 61);
  assert.equal(edgeRoute(box, btn, 'top')[2].y, 3);
});

test('pointAt walks the route and holds at both ends', () => {
  const r = edgeRoute(box, btn, 'bottom');
  const len = routeLength(r);
  assert.ok(len > 300);
  assert.deepEqual([pointAt(r, -5).x, pointAt(r, -5).y], [r[0].x, r[0].y]);
  const end = pointAt(r, len + 50);
  assert.ok(Math.abs(end.x - 3) < 1e-9 && Math.abs(end.y - 61) < 1e-9);
});

test('arc points keep both ends on the route and stay within amp of it', () => {
  const r = edgeRoute(box, btn, 'bottom');
  const pts = arcPoints(r, 60, 200, rng(3), 3);
  assert.ok(pts.length > 10);
  pts.slice(1, -1).forEach((p) => assert.ok(Math.abs(p.y - 61) <= 3.0001));
  assert.deepEqual(arcPoints(r, 50, 50.5, rng(1), 3), []);
});

test('bolt goes from a to b, and the same seed gives the same bolt', () => {
  const a = { x: 0, y: 40 }; const b = { x: 300, y: 30 };
  const one = boltPoints(rng(9), a, b);
  assert.deepEqual(one[0], a);
  assert.deepEqual(one[one.length - 1], b);
  assert.deepEqual(boltPoints(rng(9), a, b), one);
});

test('the coil is empty at the start of the rest and full when it runs out', () => {
  assert.equal(chargeOf(90, 90), 0);
  assert.equal(chargeOf(0, 90), 1);
  assert.equal(chargeOf(45, 90), 0.5);
  assert.equal(chargeOf(5, 0), 1);
  assert.equal(chargeOffset(90, 90), COIL_C);
  assert.equal(chargeOffset(0, 90), 0);
  assert.equal(chargeOf(120, 90), 0);
});

test('crackle is a 5-point path starting on the coil edge', () => {
  const d = crackleD(0, rng(2));
  assert.match(d, /^M0\.00 -10\.50( L-?\d+\.\d+ -?\d+\.\d+){4}$/);
});

test('the end bolt runs along the top seam and lands on the left side of Tick', () => {
  const tick = { left: 275, top: 12, width: 100, height: 52 };
  const r = seamRoute(tick, 4);
  assert.deepEqual([r[0].x, r[0].y], [0, 4]);
  assert.deepEqual([r[1].x, r[1].y], [265, 4]);
  assert.deepEqual([r[2].x, r[2].y], [277, 38]);
  const pts = arcPoints(r, 0, routeLength(r) * 0.8, rng(5), 2.5);
  pts.filter((p) => p.x < 260).forEach((p) => assert.ok(p.y <= 6.5001 && p.y >= 1.4999));
});
