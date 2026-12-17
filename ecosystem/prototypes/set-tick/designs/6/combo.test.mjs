/* node --test ecosystem/prototypes/set-tick/designs/6/ : the combo maths of design 6 (no DOM). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { comboFor, sparkCount, inkCss, glowCss, HEAT_FLOOR, HEAT_TOP, SPARKS_FULL, SPARKS_BASE } from './combo.js';

test('the combo counts the sets done, x1 to x3 on a card of 3', () => {
  assert.deepEqual([1, 2, 3].map((d) => comboFor(d, 3).label), ['x1', 'x2', 'x3']);
  assert.equal(comboFor(2, 3).combo, 2);
});

test('full only when every set of the exercise is done', () => {
  assert.equal(comboFor(2, 3).full, false);
  assert.equal(comboFor(3, 3).full, true);
  assert.equal(comboFor(3, 3).tag, 'FULL COMBO');
  assert.equal(comboFor(2, 3).tag, '');
  assert.equal(comboFor(1, 1).full, true, 'a card of one set is full at once');
});

test('the metal gets hotter as the combo grows', () => {
  const h = [1, 2, 3, 4, 5].map((d) => comboFor(d, 5).heat);
  h.slice(1).forEach((v, i) => assert.ok(v > h[i], 'heat ' + (i + 2) + ' is not hotter'));
  assert.equal(comboFor(1, 5).heat, HEAT_FLOOR);
  assert.ok(Math.abs(comboFor(4, 5).heat - HEAT_TOP) < 1e-9);
  assert.equal(comboFor(5, 5).heat, 1);
});

test('sparks grow with the combo and the full combo throws the most', () => {
  const s = [1, 2, 3].map((d) => comboFor(d, 3).sparks);
  assert.ok(s[0] >= SPARKS_BASE && s[0] < s[1] && s[1] < s[2]);
  assert.equal(s[2], SPARKS_FULL);
  assert.equal(comboFor(3, 3).rings, 2);
  assert.equal(comboFor(2, 3).rings, 1);
});

test('a slow phone gets fewer sparks, never a negative count', () => {
  const c = comboFor(3, 3);
  assert.ok(sparkCount(c, true) < sparkCount(c, false));
  assert.equal(sparkCount(c, false), SPARKS_FULL);
});

test('odd input is held in range', () => {
  assert.equal(comboFor(0, 3).combo, 0);
  assert.equal(comboFor(0, 3).heat, 0);
  assert.equal(comboFor(0, 3).full, false);
  assert.equal(comboFor(-4, 3).combo, 0);
  assert.equal(comboFor(9, 3).combo, 3, 'never more than the sets on the card');
  assert.equal(comboFor('2', '3').combo, 2);
  assert.equal(comboFor(NaN, undefined).of, 1);
  assert.equal(comboFor(2.7, 3).combo, 2);
});

test('the pop size steps 1 to 4 and stops', () => {
  assert.deepEqual([1, 2, 3, 4, 7].map((d) => comboFor(d, 8).size), [1, 2, 3, 4, 4]);
});

test('the result is frozen and the same input gives the same result', () => {
  const a = comboFor(2, 3);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.ink));
  assert.deepEqual(a, comboFor(2, 3));
});

test('a hotter combo has a whiter number and a stronger glow', () => {
  const cool = comboFor(1, 3);
  const hot = comboFor(3, 3);
  const sum = (c) => c.ink.reduce((x, y) => x + y, 0);
  assert.ok(sum(hot) > sum(cool));
  assert.ok(hot.glow > cool.glow);
  assert.match(inkCss(hot), /^rgb\(\d+, \d+, \d+\)$/);
  assert.match(glowCss(cool), /rgba\(255, 128, 34, 0\.\d+\)/);
});
