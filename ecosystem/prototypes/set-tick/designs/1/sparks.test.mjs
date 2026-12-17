/* node --test ecosystem/prototypes/set-tick/designs/1/ : the spark maths of design 1 (no DOM). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEAT_RAMP, LOOKS, heatColor, makeSparks, sparkAt } from './sparks.js';

test('heatColor gives white-hot at 1 and dull red at 0', () => {
  assert.deepEqual(heatColor(1), [...HEAT_RAMP[0]]);
  assert.deepEqual(heatColor(0), [...HEAT_RAMP[HEAT_RAMP.length - 1]]);
});

test('heatColor holds odd input inside the ramp', () => {
  assert.deepEqual(heatColor(5), heatColor(1));
  assert.deepEqual(heatColor(-2), heatColor(0));
  assert.deepEqual(heatColor(NaN), heatColor(0));
});

test('makeSparks gives the same burst for the same seed and a new one for another', () => {
  const a = makeSparks(7, LOOKS.fan);
  assert.deepEqual(a, makeSparks(7, LOOKS.fan));
  assert.notDeepEqual(a, makeSparks(8, LOOKS.fan));
  assert.equal(a.length, LOOKS.fan.count);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a[0]));
});

test('makeSparks takes a changed count and never a negative one', () => {
  assert.equal(makeSparks(1, Object.assign({}, LOOKS.fan, { count: 5.4 })).length, 5);
  assert.equal(makeSparks(1, Object.assign({}, LOOKS.fan, { count: -3 })).length, 0);
});

test('a strike fan goes up first, a ring goes all round', () => {
  makeSparks(3, LOOKS.fan).forEach((s) => assert.ok(s.vy < 0, 'every fan spark starts upwards'));
  const ring = makeSparks(3, LOOKS.ring);
  assert.ok(ring.some((s) => s.vy > 0) && ring.some((s) => s.vy < 0) && ring.some((s) => s.vx > 0) && ring.some((s) => s.vx < 0));
});

test('sparkAt starts at the centre and every spark stays inside its canvas', () => {
  Object.values(LOOKS).forEach((look) => {
    makeSparks(11, look).forEach((s) => {
      const start = sparkAt(s, 0, look);
      assert.ok(Math.abs(start.x) < 1e-9 && Math.abs(start.y) < 1e-9);
      for (let t = 0; t <= s.life; t += 0.02) {
        const p = sparkAt(s, t, look);
        assert.ok(Math.abs(s.ox + p.x) < look.box / 2 && Math.abs(s.oy + p.y) < look.box / 2, look.mode + ' spark left the canvas at ' + t.toFixed(2) + ' s');
      }
    });
  });
});

test('sparks leave from the rim (look.r0 out), not all from one point', () => {
  Object.values(LOOKS).forEach((look) => {
    makeSparks(5, look).forEach((s) => {
      assert.ok(Math.abs(Math.hypot(s.ox / (look.rimX || 1), s.oy) - look.r0) < 1e-9, look.mode + ' spark does not start on the rim');
    });
  });
});

test('gravity pulls a fan spark back down', () => {
  const look = LOOKS.fan;
  const s = { vx: 0, vy: -300, life: 1, size: 1, heat: 1 };
  const early = sparkAt(s, 0.08, look).y;
  const late = sparkAt(s, 0.6, look).y;
  assert.ok(early < 0 && late > early);
});
