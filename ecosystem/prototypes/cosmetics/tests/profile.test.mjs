/* The card renderer (js/profile.js) returns HTML strings, so it runs in Node too.
   These checks guard the board rule and that names are escaped. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE } from '../data/items.js';
import { profileCard, fmtDate } from '../js/profile.js';

const loadout = { background: 'bg-night-shift', frame: 'frame-night-shift', title: 'title-lift', nameStyle: 'name-offset', effect: 'fx-offset-shift', plate: 'plate-gold' };
const view = (person) => ({ person, loadout, pins: [], entryOf: () => null });
const maya = { name: 'Maya', handle: '@maya', rank: 'gold', initial: 'M' };

test('the board row draws no name style, background, title or effect', () => {
  const html = profileCard(CATALOGUE, view(maya), { size: 'tiny', pos: 2 });
  assert.doesNotMatch(html, /ns-offset/);
  assert.doesNotMatch(html, /bg-studio|fx-|pf-title/);
  assert.match(html, /frame-night-shift/);
});

test('the full card draws every part', () => {
  const html = profileCard(CATALOGUE, view(maya), { size: 'full' });
  assert.match(html, /ns-offset/);
  assert.match(html, /fx-shift/);
});

test('names are escaped', () => {
  const html = profileCard(CATALOGUE, view({ ...maya, name: '<img src=x onerror=alert(1)>' }), { size: 'row' });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img/);
});

test('dates show as DD/MM/YYYY', () => {
  assert.equal(fmtDate('2027-03-17'), '17/03/2027');
  assert.equal(fmtDate(''), '');
});
