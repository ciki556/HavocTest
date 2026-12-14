/* Shop rules (MOCK): earned-only items cannot be bought, the server sets the price,
   webhook-style idempotent grants, refunds, chargebacks, the Archive, catalogue checks. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE } from '../data/items.js';
import { startState, TODAY } from '../data/sample.js';
import { canBuy, buy, quote, refund, chargeback, listShop, shelfOf, offer, checkCatalogue, nextRefundDate, archivedOn, offerName } from '../js/engine/shop.js';
import { owns, ownedEntry } from '../js/engine/entitlements.js';

const base = () => startState();
const ok = { now: TODAY, adultConfirmed: true };

test('earned-only items, starter items and Premium items cannot be bought', () => {
  for (const id of ['title-lift', 'title-titan-breaker-2027', 'bg-titan-2027', 'plate-gold', 'badge-first-workout', 'fx-ember', 'banner-olympian']) {
    assert.equal(canBuy(base(), CATALOGUE, id).reason, 'earned-only', id);
  }
  assert.equal(canBuy(base(), CATALOGUE, 'frame-plain').reason, 'free');
  assert.equal(canBuy(base(), CATALOGUE, 'frame-brass').reason, 'premium-only');
  assert.equal(canBuy(base(), CATALOGUE, 'nothing').reason, 'not-for-sale');
});

test('buying an earned item through buy() fails and changes nothing', () => {
  const s = base();
  const r = buy(s, CATALOGUE, 'bg-titan-2027', { ...ok, ref: 'evt_1' });
  assert.equal(r.ok, false);
  assert.equal(r.state, s);
  assert.equal(owns(r.state, CATALOGUE, 'bg-titan-2027'), false);
});

test('a simulated purchase grants the item as "shop", never as earned', () => {
  const r = buy(base(), CATALOGUE, 'bg-night-shift', { ...ok, ref: 'evt_2' });
  assert.equal(r.ok, true);
  const e = ownedEntry(r.state, CATALOGUE, 'bg-night-shift');
  assert.equal(e.via, 'shop');
  assert.equal(e.earnedMark, false);
});

test('the same payment event twice grants once (keyed on the event id)', () => {
  const a = buy(base(), CATALOGUE, 'col-night-shift', { ...ok, ref: 'evt_3' });
  const b = buy(a.state, CATALOGUE, 'col-night-shift', { ...ok, ref: 'evt_3' });
  assert.equal(b.reason, 'duplicate');
  assert.equal(b.state.entitlements.length, a.state.entitlements.length);
  assert.equal(b.state.purchases.length, 1);
});

test('the price comes from the catalogue; a client price is ignored', () => {
  const r = buy(base(), CATALOGUE, 'bg-night-shift', { ...ok, ref: 'evt_4', clientPriceCents: 1 });
  assert.equal(r.cents, 299);
});

test('a collection never costs more than the missing items one by one', () => {
  const one = buy(base(), CATALOGUE, 'bg-paper-route', { ...ok, ref: 'evt_5' }).state;
  const two = buy(one, CATALOGUE, 'frame-paper-route', { ...ok, ref: 'evt_6' }).state;
  const q = quote(two, CATALOGUE, 'col-paper-route');
  assert.equal(q.cents, 299);
  assert.deepEqual(q.grants, ['name-cutout']);
  assert.equal(q.alreadyOwned, 2);
});

test('you cannot buy what you already own', () => {
  const s = buy(base(), CATALOGUE, 'col-night-shift', { ...ok, ref: 'evt_7' }).state;
  assert.equal(canBuy(s, CATALOGUE, 'col-night-shift').reason, 'owned');
  assert.equal(canBuy(s, CATALOGUE, 'name-offset').reason, 'owned');
});

test('the 18+ confirmation is needed (open decision, mock only)', () => {
  assert.equal(buy(base(), CATALOGUE, 'bg-night-shift', { now: TODAY, ref: 'evt_8' }).reason, 'needs-adult');
});

test('one no-questions refund per 90 days, and refunded items leave the profile', () => {
  let s = buy(base(), CATALOGUE, 'bg-night-shift', { ...ok, ref: 'evt_9' }).state;
  s = { ...s, loadout: { ...s.loadout, background: 'bg-night-shift' } };
  s = buy(s, CATALOGUE, 'name-offset', { ...ok, ref: 'evt_10' }).state;
  const r1 = refund(s, 'evt_9', TODAY);
  assert.equal(r1.ok, true);
  assert.equal(r1.state.loadout.background, null);
  assert.equal(owns(r1.state, CATALOGUE, 'bg-night-shift'), false);
  const r2 = refund(r1.state, 'evt_10', TODAY);
  assert.equal(r2.reason, 'refund-used');
  assert.equal(r2.next, '2027-06-15');
  assert.equal(nextRefundDate(r1.state, '2027-06-15'), null);
  assert.equal(refund(r1.state, 'evt_10', '2027-06-15').ok, true);
});

test('a chargeback revokes the items and pauses purchases', () => {
  const s = buy(base(), CATALOGUE, 'col-night-shift', { ...ok, ref: 'evt_11' }).state;
  const r = chargeback(s, 'evt_11', TODAY);
  assert.equal(owns(r.state, CATALOGUE, 'frame-night-shift'), false);
  assert.equal(r.state.account.purchasesPaused, true);
  assert.equal(canBuy(r.state, CATALOGUE, 'bg-paper-route').reason, 'paused');
});

test('the shop has no end dates: last year moves to the Archive and stays buyable', () => {
  const list = listShop(CATALOGUE, TODAY);
  assert.ok(list.shop.some((o) => o.id === 'col-night-shift'));
  assert.ok(list.archive.some((o) => o.id === 'col-concrete-2026'));
  assert.equal(canBuy(base(), CATALOGUE, 'col-concrete-2026').ok, true);
  assert.equal(archivedOn(offer(CATALOGUE, 'col-night-shift')), '2028-01-04');
  assert.equal(shelfOf(offer(CATALOGUE, 'col-night-shift'), '2028-01-04'), 'archive');
  for (const o of [...list.shop, ...list.archive]) assert.equal('endsAt' in o, false);
});

test('the catalogue keeps every rule (no effects, earned-only slots unpaid, minimum price)', () => {
  assert.deepEqual(checkCatalogue(CATALOGUE), []);
});

test('the catalogue check catches a sold title, a cheap single and a stat item', () => {
  const bad = {
    items: [...CATALOGUE.items,
      { id: 'title-bought', slot: 'title', name: 'x', family: 'studio', acquire: 'shop', since: '2027-01-01', price: 299 },
      { id: 'bg-cheap', slot: 'background', name: 'x', family: 'studio', acquire: 'shop', since: '2027-01-01', price: 149 },
      { id: 'fx-strong', slot: 'effect', name: 'x', family: 'studio', acquire: 'shop', since: '2027-01-01', price: 299, stats: { STR: 1 } }],
    collections: CATALOGUE.collections
  };
  const p = checkCatalogue(bad).join('\n');
  assert.match(p, /title-bought: earned-only slot is paid/);
  assert.match(p, /bg-cheap: single price under the minimum/);
  assert.match(p, /fx-strong: has a game effect/);
});

test('a chargeback after a refund cannot reset the 90-day refund window', () => {
  let s = buy(base(), CATALOGUE, 'bg-night-shift', { ...ok, ref: 'evt_20' }).state;
  s = buy(s, CATALOGUE, 'name-offset', { ...ok, ref: 'evt_21' }).state;
  s = refund(s, 'evt_20', TODAY).state;
  s = chargeback(s, 'evt_20', TODAY).state;
  assert.equal(s.account.purchasesPaused, true);
  assert.equal(refund(s, 'evt_21', TODAY).reason, 'refund-used');
  assert.equal(chargeback(s, 'evt_20', TODAY).reason, 'already-revoked');
});

test('a collection buy splits its price over the rows without losing a cent', () => {
  const r = buy(base(), CATALOGUE, 'col-night-shift', { ...ok, ref: 'evt_22' });
  const rows = r.state.entitlements.filter((e) => e.groupRef === 'evt_22');
  assert.equal(rows.length, 4);
  assert.equal(rows.reduce((sum, e) => sum + e.cents, 0), r.cents);
  assert.equal(r.cents, 699);
});

test('a refunded look can be bought again, as a new purchase', () => {
  let s = buy(base(), CATALOGUE, 'bg-night-shift', { ...ok, ref: 'evt_23' }).state;
  s = refund(s, 'evt_23', TODAY).state;
  assert.equal(canBuy(s, CATALOGUE, 'bg-night-shift').ok, true);
  const again = buy(s, CATALOGUE, 'bg-night-shift', { ...ok, ref: 'evt_24' });
  assert.equal(owns(again.state, CATALOGUE, 'bg-night-shift'), true);
  assert.equal(again.state.purchases.length, 2);
});

test('buying never changes the state it was given', () => {
  const s = base();
  const before = JSON.stringify(s);
  buy(s, CATALOGUE, 'col-night-shift', { ...ok, ref: 'evt_25' });
  assert.equal(JSON.stringify(s), before);
});

test('offer names are what people see, not ids', () => {
  assert.equal(offerName(CATALOGUE, 'col-night-shift'), 'Night Shift 2027');
  assert.equal(offerName(CATALOGUE, 'bg-paper-route'), 'Paper Route');
});
