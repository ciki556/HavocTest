/* Tests for design 1's web (no browser needed). From the repo folder:
     node --test ecosystem/prototypes/shatter/designs/1/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeb, clipToRect } from './geometry.js';

const PHONE = Object.freeze({ left: 0, top: 0, width: 390, height: 844 });
const COLUMN = Object.freeze({ left: 525, top: 0, width: 390, height: 900 });
const AREA_SLACK = 0.98;      // the cells cover the screen except the small crushed core

const totalArea = (web) => web.cells.reduce((s, c) => s + c.area, 0);
const fingerprint = (web) => web.cells.map((c) => c.pts.map((p) => p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' ')).join('|');

test('the same seed and impact give the same web', () => {
  const a = buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed: 7 });
  const b = buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed: 7 });
  assert.equal(fingerprint(a), fingerprint(b));
  assert.deepEqual(a.edges.map((e) => e.t0), b.edges.map((e) => e.t0));
});

test('a different seed gives a visibly different web', () => {
  const a = buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed: 7 });
  const b = buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed: 8 });
  assert.notEqual(fingerprint(a), fingerprint(b));
  const rays = (w) => w.edges.filter((e) => e.ray && e.band === 0).length;
  const sizes = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => rays(buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed })));
  assert.ok(new Set(sizes).size > 1, 'the ray count changes with the seed');
});

test('the shards tile the screen with no gaps and stay inside it', () => {
  [[PHONE, { x: 200, y: 520 }], [PHONE, { x: 12, y: 830 }], [COLUMN, { x: 720, y: 300 }]].forEach(([rect, impact]) => {
    const web = buildWeb({ rect, impact, seed: 3 });
    const area = totalArea(web);
    assert.ok(area > rect.width * rect.height * AREA_SLACK, 'covered ' + area);
    assert.ok(area <= rect.width * rect.height + 1, 'no overlap ' + area);
    web.cells.forEach((c) => c.pts.forEach((p) => {
      assert.ok(p.x >= rect.left - 1e-6 && p.x <= rect.left + rect.width + 1e-6);
      assert.ok(p.y >= rect.top - 1e-6 && p.y <= rect.top + rect.height + 1e-6);
    }));
  });
});

test('a web has a fair number of shards and every crack opens in the spread', () => {
  const web = buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed: 11 });
  assert.ok(web.cells.length >= 30 && web.cells.length <= 110, 'cells ' + web.cells.length);
  web.edges.forEach((e) => assert.ok(e.t0 >= 0 && e.t0 + 0.14 <= 1, 't0 ' + e.t0));
  const slow = buildWeb({ rect: PHONE, impact: { x: 200, y: 520 }, seed: 11, slow: true });
  assert.ok(slow.cells.length <= web.cells.length + 5);
});

test('clipToRect cuts a square that sticks out', () => {
  const out = clipToRect([{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }], { left: 0, top: 0, width: 100, height: 100 });
  const xs = out.map((p) => p.x); const ys = out.map((p) => p.y);
  assert.equal(Math.min(...xs), 0); assert.equal(Math.min(...ys), 0);
  assert.equal(Math.max(...xs), 10); assert.equal(Math.max(...ys), 10);
});
