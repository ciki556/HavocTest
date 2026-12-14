/* Entitlement rules: what you own, equip rules, the Earned mark, trial preview.
   Run from the BroteinSite folder: node --test ecosystem/prototypes/cosmetics/tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, DEFAULTS } from '../data/items.js';
import { startState, LOOKS, lookState } from '../data/sample.js';
import {
  ownedEntry, inventory, owns, canWear, equip, togglePin, resolveLoadout, tryOn, hasEarnedMark, itemById, partsForSize
} from '../js/engine/entitlements.js';
import { SLOTS } from '../js/engine/rules.js';

const base = () => startState();

test('starter items are owned by everyone and carry no Earned mark', () => {
  const s = { ...base(), grants: [] };
  const e = ownedEntry(s, CATALOGUE, 'frame-plain');
  assert.equal(e.via, 'starter');
  assert.equal(e.earnedMark, false);
});

test('drops unlocks arrive as server grants with the Earned mark', () => {
  const s = base();
  for (const id of ['frame-iron', 'title-lift', 'plate-gold', 'bg-iron']) {
    const e = ownedEntry(s, CATALOGUE, id);
    assert.ok(e, id + ' should be owned');
    assert.equal(e.via, 'earned');
    assert.equal(e.earnedMark, true);
  }
});

test('an earned item without a grant is not owned', () => {
  assert.equal(owns(base(), CATALOGUE, 'bg-titan-2027'), false);
  assert.equal(canWear(base(), CATALOGUE, 'bg-titan-2027', 'self').reason, 'not-earned');
});

test('a bought item never gets the Earned mark, even with forged fields', () => {
  const s = { ...base(), entitlements: [{ ref: 'x:1', groupRef: 'x', itemId: 'bg-night-shift', status: 'active', issuer: 'server', earned: true }] };
  const e = ownedEntry(s, CATALOGUE, 'bg-night-shift');
  assert.equal(e.via, 'shop');
  assert.equal(e.earnedMark, false);
});

test('a grant for a shop item does not make it owned or earned', () => {
  const s = { ...base(), grants: [{ id: 'g', itemId: 'bg-night-shift', issuer: 'server', status: 'active' }] };
  assert.equal(owns(s, CATALOGUE, 'bg-night-shift'), false);
});

test('a grant that did not come from the server gives nothing', () => {
  const s = { ...base(), grants: [{ id: 'g', itemId: 'bg-titan-2027', issuer: 'client', status: 'active' }] };
  assert.equal(owns(s, CATALOGUE, 'bg-titan-2027'), false);
  assert.equal(hasEarnedMark(itemById(CATALOGUE, 'bg-titan-2027'), { issuer: 'client', status: 'active' }), false);
});

test('a held grant is owned, shown to you, hidden from others, with no Earned mark', () => {
  const s = { ...base(), grants: [{ id: 'g', itemId: 'fx-sweep', issuer: 'server', status: 'held' }] };
  const e = ownedEntry(s, CATALOGUE, 'fx-sweep');
  assert.equal(e.earnedMark, false);
  assert.equal(canWear(s, CATALOGUE, 'fx-sweep', 'self').ok, true);
  assert.equal(canWear(s, CATALOGUE, 'fx-sweep', 'public').reason, 'under-review');
});

test('equip puts an owned item in its own slot and returns a new loadout', () => {
  const s = base();
  const before = JSON.stringify(s.loadout);
  const r = equip(s, CATALOGUE, 'background', 'bg-starter-night');
  assert.equal(r.ok, true);
  assert.equal(r.loadout.background, 'bg-starter-night');
  assert.equal(JSON.stringify(s.loadout), before, 'the given state is not changed');
});

test('equip refuses the wrong slot, unknown items and items you do not own', () => {
  const s = base();
  assert.equal(equip(s, CATALOGUE, 'frame', 'bg-iron').reason, 'wrong-slot');
  assert.equal(equip(s, CATALOGUE, 'frame', 'frame-nope').reason, 'unknown');
  assert.equal(equip(s, CATALOGUE, 'background', 'bg-night-shift').reason, 'not-bought');
  assert.equal(equip(s, CATALOGUE, 'frame', 'frame-brass').reason, 'needs-premium');
  assert.equal(equip(s, CATALOGUE, 'cape', 'bg-iron').reason, 'unknown-part');
});

test('one effect at a time: equipping a second effect replaces the first', () => {
  const s = { ...base(), account: { premium: 'active' } };
  const a = equip(s, CATALOGUE, 'effect', 'fx-pulse');
  assert.equal(a.loadout.effect, 'fx-pulse');
  assert.equal(Object.values(a.loadout).filter((id) => id && itemById(CATALOGUE, id).slot === 'effect').length, 1);
});

test('trial users can try Premium looks on, but others never see them', () => {
  const s = { ...base(), account: { premium: 'trial' } };
  const r = equip(s, CATALOGUE, 'frame', 'frame-brass');
  assert.equal(r.ok, true, 'preview on your own profile');
  const pub = resolveLoadout({ ...s, loadout: r.loadout }, CATALOGUE, 'public', DEFAULTS);
  assert.equal(pub.loadout.frame, DEFAULTS.frame);
  assert.deepEqual(pub.hidden.map((h) => h.reason), ['trial-preview']);
});

test('a paying Premium member shows Premium looks in public', () => {
  const s = { ...base(), account: { premium: 'active' }, loadout: { ...base().loadout, frame: 'frame-brass' } };
  assert.equal(resolveLoadout(s, CATALOGUE, 'public', DEFAULTS).loadout.frame, 'frame-brass');
});

test('a stored loadout with something not owned falls back to the default', () => {
  const s = { ...base(), loadout: { ...base().loadout, background: 'bg-night-shift', title: 'title-titan-breaker-2027' } };
  const r = resolveLoadout(s, CATALOGUE, 'self', DEFAULTS);
  assert.equal(r.loadout.background, DEFAULTS.background);
  assert.equal(r.loadout.title, null);
  assert.equal(r.hidden.length, 2);
});

test('badges: earned only, at most 3 pinned', () => {
  const s = { ...base(), pins: [] };
  let pins = [];
  for (const id of ['badge-first-workout', 'badge-ten-workouts', 'badge-rest-logged']) pins = togglePin({ ...s, pins }, CATALOGUE, id).pins;
  assert.equal(pins.length, 3);
  assert.equal(togglePin({ ...s, pins }, CATALOGUE, 'badge-four-weeks').reason, 'pins-full');
  assert.equal(togglePin({ ...s, pins: [], grants: s.grants.filter((g) => g.itemId !== 'badge-first-titan-day') }, CATALOGUE, 'badge-first-titan-day').reason, 'not-earned');
  assert.equal(togglePin({ ...s, pins: [] }, CATALOGUE, 'bg-iron').reason, 'not-a-badge');
  assert.equal(togglePin({ ...s, pins }, CATALOGUE, 'badge-ten-workouts').pins.length, 2);
});

test('try-on swaps items in without saving or checking ownership', () => {
  const s = base();
  const l = tryOn(s.loadout, CATALOGUE, ['bg-night-shift', 'name-offset']);
  assert.equal(l.background, 'bg-night-shift');
  assert.equal(l.nameStyle, 'name-offset');
  assert.equal(s.loadout.background, 'bg-iron');
});

test('the v1 loadout has exactly five slots', () => {
  assert.deepEqual(SLOTS, ['background', 'frame', 'title', 'nameStyle', 'effect']);
});

test('every gallery look is fully wearable in public (nothing hidden)', () => {
  for (const look of LOOKS) {
    const r = resolveLoadout(lookState(look), CATALOGUE, 'public', DEFAULTS);
    assert.deepEqual(r.hidden, [], look.id);
  }
});

test('the sample inventory has earned, starter and no shop items to begin with', () => {
  const inv = inventory(base(), CATALOGUE);
  assert.ok(inv.some((e) => e.via === 'earned'));
  assert.ok(inv.some((e) => e.via === 'starter'));
  assert.equal(inv.filter((e) => e.via === 'shop').length, 0);
});

test('nothing vanishes from the public profile when a trial ends', () => {
  const trial = { ...base(), account: { premium: 'trial' } };
  const worn = { ...trial, loadout: equip(trial, CATALOGUE, 'frame', 'frame-brass').loadout };
  const ended = { ...worn, account: { premium: 'none' } };
  const during = resolveLoadout(worn, CATALOGUE, 'public', DEFAULTS);
  const after = resolveLoadout(ended, CATALOGUE, 'public', DEFAULTS);
  assert.deepEqual(after.loadout, during.loadout);
  assert.deepEqual(after.pins, during.pins);
});

test('boards (tiny) show only the frame and the name colour; no paid name style', () => {
  const l = { background: 'bg-night-shift', frame: 'frame-night-shift', title: 'title-lift', nameStyle: 'name-offset', effect: 'fx-offset-shift', plate: 'plate-gold' };
  const tiny = partsForSize(l, 'tiny');
  assert.deepEqual(Object.entries(tiny).filter(([, v]) => v).map(([k]) => k).sort(), ['frame', 'plate']);
  const row = partsForSize(l, 'row');
  assert.equal(row.background, null);
  assert.equal(row.nameStyle, 'name-offset');
  assert.deepEqual(partsForSize(l, 'full'), l);
  assert.equal(partsForSize(l, 'giant').nameStyle, null, 'an unknown size draws as plain as a board');
});

test('a Premium look stops showing anywhere once Premium ends', () => {
  const s = { ...base(), account: { premium: 'none' }, loadout: { ...base().loadout, frame: 'frame-brass' } };
  assert.equal(resolveLoadout(s, CATALOGUE, 'self', DEFAULTS).loadout.frame, DEFAULTS.frame);
});
