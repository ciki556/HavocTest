// Tests for js/variants.js: reading the design picks from the address and storage.
//   node --test ecosystem/website/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  THINGS, DEFAULT_CHOICE, STORAGE_KEY, parseChoice, readChoices, writeSearch, loadStored, findThing,
} from '../js/variants.js';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
// Andrija's picks (2026-12-15). Everything else stays on design 1.
const PICKED = { conveyor: 2, 'ranked-climb': 2, 'more-in-app': 2, 'final-call': 3 };
const def = (key) => PICKED[key] ?? DEFAULT_CHOICE;

test('every thing defaults to the picked design', () => {
  const picks = readChoices('', null);
  for (const t of THINGS) assert.equal(picks[t.key], def(t.key), t.key);
  assert.equal(Object.keys(picks).length, THINGS.length);
});

test('the conveyor has 5 designs and every other thing has 3', () => {
  for (const t of THINGS) assert.equal(t.count, t.key === 'conveyor' ? 5 : 3, t.key);
});

test('the address picks a design per thing', () => {
  const picks = readChoices('?conveyor=3&ranked-climb=2&chapter=duels');
  assert.equal(picks.conveyor, 3);
  assert.equal(picks['ranked-climb'], 2);
  assert.equal(picks['duel-week'], 1);
});

test('wrong values fall back to the default', () => {
  const bad = ['0', '6', '-1', '2.5', 'two', '', ' ', '1e1', '03x', '999'];
  for (const value of bad) {
    assert.equal(readChoices('?conveyor=' + encodeURIComponent(value)).conveyor, 2, 'conveyor=' + value);
  }
  assert.equal(readChoices('?duel-week=4')['duel-week'], 1, 'only 3 duel designs');
  assert.equal(readChoices('?conveyor=5').conveyor, 5, 'the conveyor has a fifth');
});

test('parseChoice takes whole numbers in range only', () => {
  assert.equal(parseChoice('2', 3), 2);
  assert.equal(parseChoice(3, 3), 3);
  assert.equal(parseChoice(' 2 ', 3), 2);
  assert.equal(parseChoice('4', 3), null);
  assert.equal(parseChoice(null, 3), null);
  assert.equal(parseChoice(undefined, 3), null);
  assert.equal(parseChoice({}, 3), null);
  assert.equal(parseChoice(2.5, 3), null);
});

test('the address wins over storage, storage wins over the default', () => {
  const stored = { conveyor: 4, 'final-call': 3, 'more-in-app': 9 };
  const picks = readChoices('?conveyor=2', stored);
  assert.equal(picks.conveyor, 2);
  assert.equal(picks['final-call'], 3);
  assert.equal(picks['more-in-app'], 2, 'a stored wrong value is ignored');
  assert.equal(readChoices('', 'not an object').conveyor, 2);
});

test('writeSearch keeps other parameters and leaves defaults out', () => {
  const picks = { ...readChoices(''), conveyor: 3, 'streak-flames': 2 };
  const search = writeSearch('?chapter=duels&conveyor=5&rule-facts=2', picks);
  const params = new URLSearchParams(search);
  assert.equal(params.get('chapter'), 'duels');
  assert.equal(params.get('conveyor'), '3');
  assert.equal(params.get('streak-flames'), '2');
  assert.equal(params.has('rule-facts'), false, 'back to design 1: left out');
  assert.equal(writeSearch('', readChoices('')), '');
  assert.deepEqual(readChoices(search), readChoices(writeSearch(search, readChoices(search))), 'round trip');
});

test('loadStored survives broken or blocked storage', () => {
  const fake = (value) => ({ getItem: (k) => (k === STORAGE_KEY ? value : null) });
  assert.deepEqual(loadStored(fake('{"conveyor":2}')), { conveyor: 2 });
  assert.deepEqual(loadStored(fake('{broken')), {});
  assert.deepEqual(loadStored(fake('[1,2]')), {});
  assert.deepEqual(loadStored(null), {});
  assert.deepEqual(loadStored({ getItem() { throw new Error('blocked'); } }), {});
});

test('every design exists with index.js, style.css and preview.html, and its name matches', () => {
  for (const t of THINGS) {
    assert.ok(findThing(t.key) === t);
    for (let n = 1; n <= t.count; n++) {
      const dir = join(SITE, 'variants', t.key, String(n));
      for (const file of ['index.js', 'style.css', 'preview.html']) {
        assert.ok(existsSync(join(dir, file)), t.key + '/' + n + '/' + file);
      }
      const src = readFileSync(join(dir, 'index.js'), 'utf8');
      assert.match(src, /export function mount\(/, t.key + '/' + n + ' mount');
      const name = (src.match(/name:\s*'([^']+)'/) || [])[1];
      assert.equal(name, t.names[n - 1], t.key + '/' + n + ' name');
    }
  }
});

test('the page has a slot for every lower thing and the band', () => {
  const html = readFileSync(join(SITE, 'index.html'), 'utf8');
  for (const t of THINGS.filter((x) => x.where !== 'hero')) {
    assert.match(html, new RegExp('id="' + t.key + '"'), t.key);
  }
});

test('the design words never use banned claims', () => {
  for (const t of THINGS) {
    for (let n = 1; n <= t.count; n++) {
      // comments may name the banned words to warn against them; only the code counts
      const src = readFileSync(join(SITE, 'variants', t.key, String(n), 'index.js'), 'utf8')
        .split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
      assert.doesNotMatch(src, /handicap/i, t.key + '/' + n);
      assert.doesNotMatch(src, /cheat-proof/i, t.key + '/' + n);
    }
  }
});

test('a pick that equals the default is left out of the address', () => {
  const picks = { ...readChoices(''), conveyor: 1, 'final-call': 3 };
  const params = new URLSearchParams(writeSearch('', picks));
  assert.equal(params.get('conveyor'), '1', 'design 1 is not the conveyor default');
  assert.equal(params.has('final-call'), false);
});
