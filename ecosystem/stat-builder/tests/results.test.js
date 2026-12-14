// The words on the sheet: built from the result only, no banned claims.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bank, copy, results, NAMES, fixture, scoreFixture } = require('./helpers.js');

const scored = Object.fromEntries(NAMES.map((n) => [n, scoreFixture(fixture(n))]));

test('every fixture user gets a full sheet with no empty lines', () => {
  NAMES.forEach((name) => {
    const s = results.sheet(scored[name], bank, copy, null);
    assert.ok(s.className && s.classLine, name);
    assert.equal(s.rows.length, 10, name);
    assert.equal(s.heading, 'Your starting point');
    s.notes.forEach((n) => assert.ok(n.length > 10 && !n.includes('{'), name + ': ' + n));
    s.weaknesses.forEach((w) => {
      assert.equal(w.quests.length, 2, name + ' ' + w.key);
      w.quests.forEach((q) => assert.ok(q, name + ' ' + w.key));
    });
    assert.match(s.disclaimer, /Not a fitness or medical test/);
    assert.equal(s.breakdown.calibration, 'Starting scale, v1. Not yet checked against real users.');
  });
});

test('the sheet shows BODY and LIFE, with ? for a side that has too few stats', () => {
  assert.match(results.sheet(scored.average, bank, copy).sides, /^BODY 54 · LIFE 58$/);
  assert.match(results.sheet(scored.bodyna, bank, copy).sides, /^BODY \? · LIFE \d+$/);
});

test('observations fill in names and numbers', () => {
  const s = results.sheet(scored.office, bank, copy);
  assert.ok(s.notes.some((n) => /^Your Life side leads by \d+\./.test(n)), s.notes.join(' | '));
  const u = results.sheet(scored.bodyna, bank, copy);
  assert.ok(u.notes.includes('Strength has no score yet. It needs at least 2 answers that count.'));
  assert.ok(u.notes.every((n) => !/level/i.test(n)), 'notes never talk about levels');
});

test('the answer check line shows only when the level is not ok', () => {
  assert.equal(results.sheet(scored.average, bank, copy).checkLine, null);
  assert.match(results.sheet(scored.picker, bank, copy).checkLine, /trusted a little less/);
  assert.match(results.sheet(scored.contradictory, bank, copy).checkLine, /Retake when you can/);
  assert.equal(results.sheet(scored.contradictory, bank, copy).breakdown.flags.length, 5);
});

test('the breakdown names the scale used', () => {
  assert.equal(results.sheet(scored.average, bank, copy).breakdown.scale, 'One adult scale');
  assert.equal(results.sheet(scored.older, bank, copy).breakdown.scale, "Scaled for age 60-69, women's scale");
});

test('change since last run is shown as +N, ±0 or -N', () => {
  const s = results.sheet(scored.athlete, bank, copy, scored.average);
  const str = s.rows.find((r) => r.key === 'STR');
  assert.equal(str.change, '+' + (scored.athlete.stats.STR.score - scored.average.stats.STR.score));
  assert.equal(results.sheet(scored.average, bank, copy, scored.average).rows[0].change, '±0');
  assert.equal(s.heading, '2026-12-14');
});

test('Copy stats is plain text with scores and grades, never raw answers', () => {
  const text = results.copyText(scored.average, bank, copy);
  const lines = text.split('\n');
  assert.equal(lines[0], 'Machine / Ranger');
  assert.equal(lines[1], 'BODY 54 · LIFE 58');
  assert.equal(lines[2], 'STR 53 B');
  assert.equal(lines[lines.length - 1], 'Self-reported. havoc stat builder v1');
  assert.doesNotMatch(text, /ankles|p2_4|plank/i);
});

test('no sheet text uses a banned word', () => {
  NAMES.forEach((name) => {
    const text = JSON.stringify(results.sheet(scored[name], bank, copy)).toLowerCase();
    copy.banned.forEach((w) => assert.ok(!new RegExp('\\b' + w).test(text), name + ' says ' + w));
  });
});

// Review R9: the flags text matches what the flags did. One flag changes nothing.
test('the breakdown says what the flags did: nothing at one flag, less weight at two or more', () => {
  assert.equal(results.sheet(scored.average, bank, copy).breakdown.flagsEffect, null);
  const one = { ...scored.average, calibration: { flags: 1, level: 'ok', reasons: ['check.putoff'] } };
  assert.match(results.sheet(one, bank, copy).breakdown.flagsEffect, /changes nothing/);
  assert.match(results.sheet(scored.picker, bank, copy).breakdown.flagsEffect, /weigh a little less/);
  assert.match(results.sheet(scored.average, bank, copy).breakdown.points, /-33/);
});

// Review R4: the Logic line never claims more puzzles right than were right.
test('the Logic anchor line agrees with the puzzle marks, for all 243 ways to answer', () => {
  const engine = require('../engine.js');
  const config = require('../scoring-config.js');
  const puzzles = bank.items.filter((i) => i.kind === 'puzzle');
  const marks = ['right', 'wrong', 'dk'];
  for (let n = 0; n < 243; n += 1) {
    const items = {};
    let right = 0;
    let wrong = 0;
    puzzles.forEach((p, k) => {
      const m = marks[Math.floor(n / Math.pow(3, k)) % 3];
      if (m === 'right') right += 1;
      if (m === 'wrong') wrong += 1;
      items[p.id] = m === 'dk' ? { exit: 'dontknow' } : { option: p.options.find((o) => o.correct === (m === 'right')).id };
    });
    const r = engine.score(bank, config, { bankVersion: bank.version, items }, {}, { assessmentId: 'sa_logic_sweep', completedAt: '2026-12-14T12:00:00Z' });
    const line = results.anchorLine(copy, 'LOG', r.stats.LOG.score);
    if (line === copy.anchors.LOG[85]) assert.ok(right >= 4, line + ' at ' + right);
    if (line === copy.anchors.LOG[70]) assert.ok(right >= 3, line + ' at ' + right);
    if (line === copy.anchors.LOG[50]) assert.ok(right > wrong, line + ' at ' + right + '/' + wrong);
  }
});
