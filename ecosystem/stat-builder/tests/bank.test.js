// The question bank: exactly 50 screens, the council's split, every option scorable.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, bank, config, copy } = require('./helpers.js');

const KEYS = ['STR', 'END', 'MOB', 'AGI', 'REC', 'DIS', 'GRT', 'LOG', 'CHA', 'CRE'];
const FORMATS = ['choice', 'range', 'frequency', 'experience', 'self', 'situational', 'count', 'timed', 'puzzle'];
const scored = bank.items.filter((i) => i.kind !== 'check');
const domainOf = (key) => bank.stats.find((s) => s.key === key).domain;

test('the bank has exactly 50 screens: 48 scored items and 2 checks', () => {
  assert.equal(bank.items.length, 50);
  assert.equal(scored.length, 48);
  assert.deepEqual(bank.items.filter((i) => i.kind === 'check').map((i) => i.id), ['check.skip', 'check.putoff']);
});

test('item ids are unique and match the result schema pattern', () => {
  const ids = bank.items.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, /^[a-z]+\.[a-z]+$/));
});

test('versions are set and the bank is frozen', () => {
  assert.equal(bank.version, '1.1.0');
  assert.equal(config.version, '1.1.0');
  assert.equal(config.calibrated, false);
  assert.ok(Object.isFrozen(bank) && Object.isFrozen(bank.items[0]) && Object.isFrozen(bank.items[0].options));
});

test('the ten stats are in radar order with five body and five life', () => {
  assert.deepEqual(bank.stats.map((s) => s.key), KEYS);
  assert.equal(bank.stats.filter((s) => s.domain === 'body').length, 5);
});

test('the split by stat and kind matches the council table (decision 11)', () => {
  const table = {
    STR: { trial: 2, fact: 2, self: 1 }, END: { trial: 1, fact: 3, self: 1 }, MOB: { trial: 3, fact: 1, self: 1 },
    AGI: { trial: 2, fact: 1, self: 1 }, REC: { fact: 3, situation: 1, self: 1 }, DIS: { fact: 3, situation: 2 },
    GRT: { fact: 3, situation: 2 }, LOG: { puzzle: 5 }, CHA: { fact: 3, situation: 2 }, CRE: { trial: 1, fact: 2, situation: 1 }
  };
  KEYS.forEach((key) => {
    const counts = {};
    scored.filter((i) => i.stat === key).forEach((i) => { counts[i.kind] = (counts[i.kind] || 0) + 1; });
    assert.deepEqual(counts, table[key], key);
  });
  assert.equal(scored.filter((i) => domainOf(i.stat) === 'body').length, 24);
  assert.equal(scored.filter((i) => domainOf(i.stat) === 'life').length, 24);
});

test('every stat has at least 4 items, so it can be rated even with a skip', () => {
  KEYS.forEach((key) => assert.ok(scored.filter((i) => i.stat === key).length >= 4, key));
});

test('the life side has no self-ratings (decision 11)', () => {
  assert.equal(scored.filter((i) => domainOf(i.stat) === 'life' && i.kind === 'self').length, 0);
});

test('run order: 8 trials in a fixed block, 42 others, no two neighbours share a stat', () => {
  assert.deepEqual(bank.trialsOrder, ['mob.toe', 'mob.shoulder', 'agi.balance', 'mob.squat', 'agi.floor', 'str.chair', 'str.pushups', 'end.plank']);
  assert.equal(bank.order.length, 42);
  assert.equal(new Set(bank.order.concat(bank.trialsOrder)).size, 50);
  const statOf = (id) => bank.items.find((i) => i.id === id).stat || id;
  for (let i = 1; i < bank.order.length; i += 1) {
    assert.notEqual(statOf(bank.order[i]), statOf(bank.order[i - 1]), bank.order[i]);
  }
});

test('every item has a prompt, a help line, a known format and a short label', () => {
  bank.items.forEach((i) => {
    assert.ok(i.prompt.length > 10, i.id);
    assert.ok(typeof i.help === 'string' && i.help.length > 5, i.id);
    assert.ok(FORMATS.includes(i.format), i.id + ' ' + i.format);
    assert.ok(copy.labels[i.id], 'label for ' + i.id);
  });
  assert.equal(Object.keys(copy.labels).length, 50);
});

test('every option is scorable and within its kind ceiling', () => {
  scored.filter((i) => i.answerType === 'option').forEach((i) => {
    const ceiling = config.kinds[i.kind].ceiling;
    assert.ok(i.options.length >= 4, i.id);
    assert.equal(new Set(i.options.map((o) => o.id)).size, i.options.length, i.id);
    if (i.kind === 'puzzle') {
      assert.equal(i.options.filter((o) => o.correct).length, 1, i.id);
    } else if (i.anchors) {
      i.options.forEach((o) => assert.equal(typeof o.value, 'number', i.id + ' ' + o.id));
    } else {
      i.options.forEach((o) => assert.ok(o.points >= 0 && o.points <= ceiling, i.id + ' ' + o.id));
    }
  });
});

test('number items have a range, rising anchors, and a timer or counter where the council asked', () => {
  const numbers = scored.filter((i) => i.answerType === 'number');
  assert.deepEqual(numbers.map((i) => i.id).sort(), ['agi.balance', 'cre.burst', 'end.plank', 'str.chair', 'str.pushups']);
  numbers.forEach((i) => {
    assert.ok(i.input.min === 0 && i.input.max > 0, i.id);
    assert.ok(i.timer || i.variants, i.id);
  });
  scored.filter((i) => i.anchors).forEach((i) => {
    for (let k = 1; k < i.anchors.length; k += 1) {
      assert.ok(i.anchors[k].at > i.anchors[k - 1].at, i.id);
      assert.ok(i.anchors[k].points >= i.anchors[k - 1].points, i.id);
    }
    assert.equal(i.anchors[i.anchors.length - 1].points, 100, i.id);
  });
});

test('exits follow decision 13: N/A on body trials, "Can\'t do one yet" on number trials, "I don\'t know" on puzzles', () => {
  const exits = (i) => (i.exits || []).map((e) => e.id);
  scored.filter((i) => i.kind === 'trial' && domainOf(i.stat) === 'body').forEach((i) => assert.ok(exits(i).includes('na'), i.id));
  scored.filter((i) => i.kind === 'trial' && domainOf(i.stat) === 'body' && i.answerType === 'number')
    .forEach((i) => assert.ok(exits(i).includes('cant'), i.id));
  scored.filter((i) => i.kind === 'puzzle').forEach((i) => assert.deepEqual(exits(i), ['dontknow'], i.id));
  // Review R6: dis.sessions (the one training item on the Life side) has N/A for people who cannot train.
  scored.filter((i) => domainOf(i.stat) === 'life' && i.kind !== 'trial' && i.kind !== 'puzzle')
    .forEach((i) => assert.deepEqual(exits(i), i.id === 'dis.sessions' ? ['na'] : [], i.id));
  scored.forEach((i) => exits(i).forEach((e) => assert.ok(['na', 'cant', 'dontknow'].includes(e), i.id)));
  scored.filter((i) => domainOf(i.stat) === 'body' && i.kind === 'self' && i.id !== 'rec.wake')
    .forEach((i) => assert.ok(exits(i).includes('na'), i.id));
});

test('only puzzle and situation options are shuffled; ordered scales never are', () => {
  bank.items.forEach((i) => assert.equal(Boolean(i.shuffle), i.kind === 'puzzle' || i.kind === 'situation', i.id));
});

test('trial screens say "Stop if anything hurts"; puzzles say no calculator', () => {
  scored.filter((i) => i.kind === 'trial' && domainOf(i.stat) === 'body').forEach((i) => assert.match(i.help, /Stop if anything hurts/, i.id));
  scored.filter((i) => i.kind === 'puzzle').forEach((i) => assert.match(i.help, /No calculator/, i.id));
  assert.match(bank.interstitial.body, /not a medical test/);
  assert.doesNotMatch(bank.interstitial.body, /\d+ trials/);
});

test('bank and copy never use the banned words or an email address (decision 44)', () => {
  const words = copy.banned;
  ['bank.js', 'results-copy.js', 'results.js'].forEach((file) => {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/banned: \[[^\]]*\]/, '').toLowerCase();
    words.forEach((w) => assert.ok(!new RegExp('\\b' + w).test(text), file + ' uses "' + w + '"'));
    assert.doesNotMatch(text, /[a-z0-9._-]+@[a-z0-9-]+\.[a-z]/, file + ' has an email address');
  });
});

// Review R3: a test-wise user who always picks the longest option must not find the best one.
test('in every situation, the best option is never the longest one', () => {
  scored.filter((i) => i.kind === 'situation').forEach((i) => {
    const best = i.options.slice().sort((a, b) => b.points - a.points)[0];
    const longer = i.options.filter((o) => o !== best && o.label.length >= best.label.length);
    assert.ok(longer.length > 0, i.id + ': "' + best.label + '" is the longest option');
  });
});

// Review R5 and R8: the two items in contradiction rule X3 ask about the same window, and the
// riskier trials carry their safety line.
test('contradiction pairs share a time window; floor and balance trials carry safety lines', () => {
  const byId = Object.fromEntries(bank.items.map((i) => [i.id, i]));
  ['end.hard', 'end.run'].forEach((id) => assert.match(byId[id].prompt, /last 3 months/, id));
  assert.match(byId['agi.floor'].help, /get up from the floor on your own/);
  assert.match(byId['agi.balance'].help, /arm's reach of a wall/);
  assert.match(bank.interstitial.body, /6 feet/);
});
