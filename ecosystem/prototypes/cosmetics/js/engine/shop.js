/* The shop (MOCK ONLY). Pure functions, no DOM, no network, no payment call.
   Council decision 19: Premium is the only paid thing for now; this tests interest only.
   Council decision 23, rules for later, which this mock already follows:
     - grants come only from the payment webhook, keyed on the event id   -> buy() is idempotent on ref
     - the server sets the price                                           -> quote() ignores the client
     - one no-questions refund per 90 days                                 -> refund()
     - a chargeback revokes the item and pauses purchases                  -> chargeback()
     - gifting stays cut, the Earned mark is server-only                   -> nothing here can grant one
   No countdowns, no end dates: an item only ever moves to the Archive and stays buyable. */

import { RULES } from './rules.js';
import { itemById, owns, isEarnedOnlySlot, PARTS } from './entitlements.js';

const DAY_MS = 86400000;

export function daysBetween(fromIso, toIso) {
  return Math.floor((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / DAY_MS);
}

export function addDaysIso(iso, n) {
  return new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
}

/* An offer is one shop item or one collection. Returns null for anything not sold. */
export function offer(catalogue, offerId) {
  const col = catalogue.collections.find((c) => c.id === offerId);
  if (col) return { id: col.id, kind: 'collection', name: col.name, since: col.since, listPrice: col.price, items: col.items };
  const item = itemById(catalogue, offerId);
  if (!item || item.acquire !== 'shop') return null;
  return { id: item.id, kind: 'single', name: item.name, since: item.since, listPrice: item.price, items: [item.id], slot: item.slot };
}

/* 'shop' while in its first year, then 'archive'. Never an end date, never "last chance". */
export function shelfOf(offerObj, today) {
  return daysBetween(offerObj.since, today) >= RULES.archiveAfterDays ? 'archive' : 'shop';
}

export function archivedOn(offerObj) {
  return addDaysIso(offerObj.since, RULES.archiveAfterDays);
}

/* Everything sold, split into this year's shelf and the Archive. Collections first. */
export function listShop(catalogue, today) {
  const all = [
    ...catalogue.collections.map((c) => offer(catalogue, c.id)),
    ...catalogue.items.filter((i) => i.acquire === 'shop').map((i) => offer(catalogue, i.id))
  ];
  return {
    shop: all.filter((o) => shelfOf(o, today) === 'shop'),
    archive: all.filter((o) => shelfOf(o, today) === 'archive')
  };
}

/* The price, set from the catalogue (the server's side). A collection never costs more than
   the items you do not own yet bought one by one. What the client sends is ignored. */
export function quote(state, catalogue, offerId) {
  const o = offer(catalogue, offerId);
  if (!o) return null;
  const missing = o.items.filter((id) => !owns(state, catalogue, id));
  const singles = missing.reduce((sum, id) => sum + itemById(catalogue, id).price, 0);
  const cents = o.kind === 'collection' ? Math.min(o.listPrice, singles) : o.listPrice;
  return { offerId: o.id, cents, currency: RULES.currency, grants: missing, alreadyOwned: o.items.length - missing.length };
}

/* Can this be bought? Earned, starter and Premium items are never for sale. */
export function canBuy(state, catalogue, offerId) {
  const item = itemById(catalogue, offerId);
  if (item && item.acquire !== 'shop') return { ok: false, reason: item.acquire === 'premium' ? 'premium-only' : item.acquire === 'starter' ? 'free' : 'earned-only' };
  const o = offer(catalogue, offerId);
  if (!o) return { ok: false, reason: 'not-for-sale' };
  if (state.account && state.account.purchasesPaused) return { ok: false, reason: 'paused' };
  const q = quote(state, catalogue, offerId);
  if (q.grants.length === 0) return { ok: false, reason: 'owned' };
  return { ok: true, reason: null };
}

/* A simulated purchase, as the webhook would grant it. ref = the payment event id.
   The same ref twice changes nothing (no double grant). Returns { ok, state, reason, cents }. */
export function buy(state, catalogue, offerId, { ref, now, adultConfirmed }) {
  if (!ref) return { ok: false, state, reason: 'no-ref', cents: 0 };
  if ((state.entitlements || []).some((e) => e.groupRef === ref)) return { ok: true, state, reason: 'duplicate', cents: 0 };
  const check = canBuy(state, catalogue, offerId);
  if (!check.ok) return { ok: false, state, reason: check.reason, cents: 0 };
  if (!adultConfirmed) return { ok: false, state, reason: 'needs-adult', cents: 0 };
  const q = quote(state, catalogue, offerId);
  const share = Math.floor(q.cents / q.grants.length);
  const rows = q.grants.map((itemId, i) => ({
    ref: ref + ':' + itemId, groupRef: ref, offerId, itemId, source: 'mock-shop', status: 'active', at: now,
    cents: i === 0 ? q.cents - share * (q.grants.length - 1) : share
  }));
  const purchase = { ref, offerId, cents: q.cents, currency: q.currency, at: now, status: 'active' };
  return {
    ok: true, reason: null, cents: q.cents,
    state: { ...state, entitlements: [...(state.entitlements || []), ...rows], purchases: [...(state.purchases || []), purchase] }
  };
}

/* When the next no-questions refund is allowed (null = now). Every refund counts, also one
   that later became a chargeback, so a chargeback cannot reset the 90 days. */
export function nextRefundDate(state, today) {
  const done = (state.purchases || []).filter((p) => p.refundedAt).map((p) => p.refundedAt).sort();
  const last = done[done.length - 1];
  if (!last) return null;
  const next = addDaysIso(last, RULES.refundEveryDays);
  return daysBetween(today, next) > 0 ? next : null;
}

function settle(state, ref, status, extra) {
  const entitlements = state.entitlements.map((e) => (e.groupRef === ref ? { ...e, status } : e));
  const purchases = state.purchases.map((p) => (p.ref === ref ? { ...p, status, ...extra } : p));
  const lost = new Set(state.entitlements.filter((e) => e.groupRef === ref).map((e) => e.itemId));
  const loadout = PARTS.reduce((l, part) => (lost.has(l[part]) ? { ...l, [part]: null } : l), { ...state.loadout });
  return { ...state, entitlements, purchases, loadout };
}

/* One refund, no questions, every 90 days. The items leave the profile; history keeps a line. */
export function refund(state, ref, today) {
  const p = (state.purchases || []).find((x) => x.ref === ref);
  if (!p) return { ok: false, state, reason: 'unknown' };
  if (p.status !== 'active') return { ok: false, state, reason: 'not-active' };
  const next = nextRefundDate(state, today);
  if (next) return { ok: false, state, reason: 'refund-used', next };
  return { ok: true, state: settle(state, ref, 'refunded', { refundedAt: today }), reason: null };
}

/* A chargeback: the items are revoked and purchases pause until someone looks at it.
   A chargeback on a refunded purchase still pauses purchases (money asked back twice). */
export function chargeback(state, ref, today) {
  const p = (state.purchases || []).find((x) => x.ref === ref);
  if (!p) return { ok: false, state, reason: 'unknown' };
  if (p.status === 'revoked') return { ok: false, state, reason: 'already-revoked' };
  const next = settle(state, ref, 'revoked', { revokedAt: today });
  return { ok: true, state: { ...next, account: { ...next.account, purchasesPaused: true } }, reason: null };
}

/* Catalogue rules the build must keep. Returns a list of problems (empty = fine). */
export function checkCatalogue(catalogue) {
  const problems = [];
  const seen = new Set();
  for (const i of catalogue.items) {
    if (seen.has(i.id)) problems.push(i.id + ': duplicate id');
    seen.add(i.id);
    if (i.stats || i.effects || i.rp || i.odds) problems.push(i.id + ': has a game effect');
    if (isEarnedOnlySlot(i.slot) && (i.acquire === 'shop' || i.acquire === 'premium')) problems.push(i.id + ': earned-only slot is paid');
    if (i.acquire === 'shop') {
      if (!i.since) problems.push(i.id + ': no "in the shop since" date');
      if (!(i.price >= RULES.minSinglePriceCents)) problems.push(i.id + ': single price under the minimum');
      if (i.family !== 'studio') problems.push(i.id + ': paid art must be Studio');
    }
    if (i.acquire === 'earned' && i.family !== 'floodlight') problems.push(i.id + ': earned art must be Floodlight');
  }
  for (const c of catalogue.collections) {
    const sum = c.items.reduce((s, id) => s + ((itemById(catalogue, id) || {}).price || 0), 0);
    if (c.price > sum) problems.push(c.id + ': collection costs more than its parts');
    if (c.items.some((id) => (itemById(catalogue, id) || {}).acquire !== 'shop')) problems.push(c.id + ': holds an item that is not sold');
  }
  return problems;
}

/* The name people see for an offer id (collections and single items). */
export function offerName(catalogue, offerId) {
  const o = offer(catalogue, offerId);
  return o ? o.name : String(offerId);
}

export function money(cents) {
  return '$' + (cents / 100).toFixed(2);
}
