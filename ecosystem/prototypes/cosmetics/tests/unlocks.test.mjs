/* Earned unlocks from THE TITAN: days shown up, not reps; adapted moves count; Rally taps and
   flagged reps do not; the camera gives a look only; the mock server never grants twice. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TITAN, countedDays, cleanDays, earnedFromEvent, serverGrant, nextTier, isCountedMove } from '../js/engine/unlocks.js';
import { startState } from '../data/sample.js';
import { CATALOGUE } from '../data/items.js';
import { ownedEntry, canWear } from '../js/engine/entitlements.js';

const day = (date, kind, amount, extra) => ({ date, kind, amount, ...(extra || {}) });

test('a day counts with one counted move, whatever its size', () => {
  assert.deepEqual(countedDays([day('2027-03-01', 'self-entered', 1), day('2027-03-01', 'logged', 200), day('2027-03-02', 'camera', 3)]), ['2027-03-01', '2027-03-02']);
});

test('an adapted move typed in counts', () => {
  assert.equal(isCountedMove(day('2027-03-01', 'self-entered', 8, { adapted: true })), true);
});

test('Rally taps alone do not count toward looks', () => {
  assert.equal(countedDays([day('2027-03-01', 'rally', 1), day('2027-03-02', 'rally', 1)]).length, 0);
});

test('active minutes from the phone (sensor) count as a move, like every other kind', () => {
  assert.equal(isCountedMove(day('2027-03-01', 'sensor', 20)), true);
  assert.equal(isCountedMove(day('2027-03-01', 'typed', 20)), false, 'old kind name is not in the vocabulary');
});

test('flagged moves count for you, but the look stays held until the clean days are enough', () => {
  const entries = [day('2027-03-01', 'self-entered', 5), day('2027-03-02', 'self-entered', 5), day('2027-03-03', 'camera', 10, { flagged: true })];
  assert.equal(countedDays(entries).length, 3);
  assert.equal(cleanDays(entries).length, 2);
  const bg = earnedFromEvent(TITAN, entries, false).find((e) => e.itemId === 'bg-titan-2027');
  assert.equal(bg.held, true);
  assert.equal(earnedFromEvent(TITAN, entries, false).find((e) => e.itemId === 'name-stencil').held, false);
});

test('a held look is yours, hidden from others, and turns active with one more clean day', () => {
  const s = startState();
  const flagged = [...s.titan.entries, day('2027-03-17', 'camera', 10, { flagged: true })];
  const a = serverGrant(s, TITAN, flagged, false, '2027-03-17');
  const s1 = { ...s, grants: a.grants };
  assert.equal(a.fresh.find((g) => g.itemId === 'bg-titan-2027').status, 'held');
  assert.equal(canWear(s1, CATALOGUE, 'bg-titan-2027', 'self').ok, true);
  assert.equal(canWear(s1, CATALOGUE, 'bg-titan-2027', 'public').reason, 'under-review');
  assert.equal(ownedEntry(s1, CATALOGUE, 'bg-titan-2027').earnedMark, false);
  const b = serverGrant(s1, TITAN, [...flagged, day('2027-03-18', 'self-entered', 5)], false, '2027-03-18');
  const s2 = { ...s1, grants: b.grants };
  assert.ok(b.fresh.some((g) => g.itemId === 'bg-titan-2027' && g.status === 'active'));
  assert.equal(ownedEntry(s2, CATALOGUE, 'bg-titan-2027').earnedMark, true);
  assert.equal(b.grants.filter((g) => g.itemId === 'bg-titan-2027').length, 1, 'upgraded, not granted twice');
});

test('the frame and background need 3 days; day 1 gives the name style', () => {
  const two = [day('2027-03-01', 'self-entered', 5), day('2027-03-02', 'self-entered', 5)];
  const ids2 = earnedFromEvent(TITAN, two, false).map((e) => e.itemId);
  assert.ok(ids2.includes('name-stencil'));
  assert.equal(ids2.includes('bg-titan-2027'), false);
  const ids3 = earnedFromEvent(TITAN, [...two, day('2027-03-03', 'logged', 1)], false).map((e) => e.itemId);
  assert.ok(ids3.includes('bg-titan-2027') && ids3.includes('frame-titan-2027'));
});

test('a huge single day never skips the 3-day rule', () => {
  const ids = earnedFromEvent(TITAN, [day('2027-03-01', 'logged', 5000)], true).map((e) => e.itemId);
  assert.equal(ids.includes('bg-titan-2027'), false);
  assert.equal(ids.includes('title-titan-breaker-2027'), false);
});

test('the defeat title needs the boss defeated and 3 days', () => {
  const three = ['01', '02', '03'].map((d) => day('2027-03-' + d, 'self-entered', 2));
  assert.equal(earnedFromEvent(TITAN, three, false).some((e) => e.itemId === 'title-titan-breaker-2027'), false);
  assert.equal(earnedFromEvent(TITAN, three, true).some((e) => e.itemId === 'title-titan-breaker-2027'), true);
});

test('the camera gives its own look only, the same tiers as typing', () => {
  const typed = earnedFromEvent(TITAN, [day('2027-03-01', 'self-entered', 5)], false).map((e) => e.itemId);
  const cam = earnedFromEvent(TITAN, [day('2027-03-01', 'camera', 5)], false).map((e) => e.itemId);
  assert.deepEqual(cam.filter((id) => id !== TITAN.cameraLook), typed);
  assert.ok(cam.includes('name-lens'));
});

test('the mock server grants once, with the Earned mark, and never twice', () => {
  const s = startState();
  const entries = [...s.titan.entries, day('2027-03-17', 'self-entered', 10)];
  const a = serverGrant(s, TITAN, entries, false, '2027-03-17');
  assert.ok(a.fresh.some((g) => g.itemId === 'bg-titan-2027' && g.big));
  const next = { ...s, grants: a.grants };
  assert.equal(ownedEntry(next, CATALOGUE, 'bg-titan-2027').earnedMark, true);
  assert.equal(serverGrant(next, TITAN, entries, false, '2027-03-17').fresh.length, 0);
});

test('next tier says how many days are left', () => {
  assert.deepEqual(nextTier(TITAN, [day('2027-03-01', 'self-entered', 1)]).left, 2);
  assert.equal(nextTier(TITAN, ['01', '02', '03'].map((d) => day('2027-03-' + d, 'self-entered', 1))), null);
});
