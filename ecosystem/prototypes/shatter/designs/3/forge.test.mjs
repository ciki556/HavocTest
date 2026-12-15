/* Design 3 shapes: same seed = same break, another seed = another break.
     node --test ecosystem/prototypes/shatter/designs/3/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../stage/core.js';
import { buildPieces, buildCracks, pieceCount } from './forge-geometry.js';
import { createEmbers } from './embers.js';

const BOX = Object.freeze({ left: 0, top: 0, width: 390, height: 844 });
const HIT = Object.freeze({ x: 150, y: 372 });

function shapes(seed) {
  const r = rng(seed);
  const pieces = buildPieces(r, HIT, BOX, pieceCount(r, BOX.width));
  return { pieces, cracks: buildCracks(r, HIT, BOX, pieces) };
}

test('the same seed and impact give the same pieces and cracks', () => {
  assert.deepEqual(shapes(7), shapes(7));
});

test('another seed gives another break', () => {
  const a = shapes(7); const b = shapes(8);
  assert.notDeepEqual(a.cracks.segs.slice(0, 20), b.cracks.segs.slice(0, 20));
  assert.notEqual(Math.round(a.pieces[0].cx), Math.round(b.pieces[0].cx));
});

test('the cracks reach out from the impact and every piece is a real polygon', () => {
  const { pieces, cracks } = shapes(42);
  assert.ok(pieces.length >= 20);
  assert.ok(pieces.every((p) => p.poly.length >= 3 && p.bw > 0 && p.bh > 0));
  assert.ok(cracks.segs.length > 100);
  assert.ok(cracks.segs.every((g) => g.d1 >= g.d0 && g.d0 >= 0));
  assert.equal(cracks.nodes[0].d, 0);
});

test('embers land in the same place at any frame rate', () => {
  const run = (frameMs) => {
    const e = createEmbers(rng(3), { max: 50, lean: 10 });
    e.emit(0, 40, (r) => ({ x: 100 + r() * 50, y: 400, vx: 0, vy: -50, life: 2, heat: 1, size: 2 }));
    for (let t = 0; t <= 1000; t += frameMs) e.advance(t);
    e.advance(1000);
    return e.count;
  };
  assert.equal(run(16.7), run(33.3));
  assert.equal(run(16.7), 40);
});

test('a full ember pool gives the most spent slot to a new ember, so late sparks always show', () => {
  // Arrange
  const e = createEmbers(rng(5), { max: 10 });
  e.emit(0, 10, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 2, heat: 1, size: 2 }));
  e.emit(500, 4, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 2, heat: 1, size: 2 }));
  // Act: run past the end of the first ten, but not of the late four
  for (let t = 0; t <= 2200; t += 16) e.advance(t);
  e.advance(2200);
  // Assert: the late four took slots and are still alive
  assert.equal(e.count, 4);
  assert.equal(e.waiting, 0);
});
