/* Entitlements: what you own, what you may wear, and where. Pure functions, no DOM.
   Nothing here changes what it is given: every change returns a new object.

   Two records, one inventory (cosmetics.md section 9, Council decision 23):
     grants        earned items, written only by the server (issuer 'server'). Only these can
                   carry the Earned mark.
     entitlements  bought items (source 'mock-shop' in this prototype). They can never set the
                   Earned mark, whatever fields they carry.
   Premium items are not records: they come with the subscription.
   Council decision 22: trial users may PREVIEW Premium looks, but not wear them in public. */

import { SLOTS, EARNED_ONLY_SLOTS, RULES, SIZE_PARTS } from './rules.js';

/* The parts a loadout holds: the five slots plus the nameplate colour (inside the Name slot). */
export const PARTS = Object.freeze([...SLOTS, 'plate']);
export const AUDIENCE = Object.freeze({ self: 'self', public: 'public' });

export function itemById(catalogue, id) {
  return catalogue.items.find((i) => i.id === id) || null;
}

function activeGrant(state, itemId) {
  return (state.grants || []).find((g) => g.itemId === itemId && g.issuer === 'server' && g.status !== 'removed') || null;
}

function activeEntitlement(state, itemId) {
  return (state.entitlements || []).find((e) => e.itemId === itemId && e.status === 'active') || null;
}

/* The Earned mark: an earned item, backed by an active server grant. Nothing else. */
export function hasEarnedMark(item, grant) {
  return Boolean(item && item.acquire === 'earned' && grant && grant.issuer === 'server' && grant.status === 'active');
}

/* One owned item, or null. via: starter | earned | shop | premium. */
export function ownedEntry(state, catalogue, itemId) {
  const item = itemById(catalogue, itemId);
  if (!item) return null;
  if (item.acquire === 'starter') return { item, via: 'starter', earnedMark: false, record: null, held: false };
  if (item.acquire === 'earned') {
    const g = activeGrant(state, itemId);
    if (!g) return null;
    return { item, via: 'earned', earnedMark: hasEarnedMark(item, g), record: g, held: g.status === 'held' };
  }
  if (item.acquire === 'shop') {
    const e = activeEntitlement(state, itemId);
    return e ? { item, via: 'shop', earnedMark: false, record: e, held: false } : null;
  }
  if (item.acquire === 'premium') {
    const p = (state.account && state.account.premium) || 'none';
    return p === 'active' || p === 'trial' ? { item, via: 'premium', earnedMark: false, record: null, held: false, trial: p === 'trial' } : null;
  }
  return null;
}

/* Everything you own, in catalogue order. */
export function inventory(state, catalogue) {
  return catalogue.items.map((i) => ownedEntry(state, catalogue, i.id)).filter(Boolean);
}

export function owns(state, catalogue, itemId) {
  return ownedEntry(state, catalogue, itemId) !== null;
}

/* May this item be worn? audience 'self' = your own view and try-on, 'public' = what others see. */
export function canWear(state, catalogue, itemId, audience) {
  const item = itemById(catalogue, itemId);
  if (!item) return { ok: false, reason: 'unknown' };
  const entry = ownedEntry(state, catalogue, itemId);
  if (!entry) return { ok: false, reason: lockedReason(item) };
  if (audience === AUDIENCE.public && entry.trial) return { ok: false, reason: 'trial-preview' };
  if (audience === AUDIENCE.public && entry.held) return { ok: false, reason: 'under-review' };
  return { ok: true, reason: null };
}

function lockedReason(item) {
  if (item.acquire === 'shop') return 'not-bought';
  if (item.acquire === 'premium') return 'needs-premium';
  return 'not-earned';
}

/* Put an item in a part (or null for the default). Returns { ok, loadout, reason }. */
export function equip(state, catalogue, part, itemId) {
  if (!PARTS.includes(part)) return { ok: false, loadout: state.loadout, reason: 'unknown-part' };
  if (itemId === null) return { ok: true, loadout: { ...state.loadout, [part]: null }, reason: null };
  const item = itemById(catalogue, itemId);
  if (!item) return { ok: false, loadout: state.loadout, reason: 'unknown' };
  if (item.slot !== part) return { ok: false, loadout: state.loadout, reason: 'wrong-slot' };
  const wear = canWear(state, catalogue, itemId, AUDIENCE.self);
  if (!wear.ok) return { ok: false, loadout: state.loadout, reason: wear.reason };
  return { ok: true, loadout: { ...state.loadout, [part]: itemId }, reason: null };
}

/* Pin or unpin a badge. At most RULES.badgePins, earned only. Returns { ok, pins, reason }. */
export function togglePin(state, catalogue, badgeId) {
  const pins = state.pins || [];
  if (pins.includes(badgeId)) return { ok: true, pins: pins.filter((p) => p !== badgeId), reason: null };
  const item = itemById(catalogue, badgeId);
  if (!item || item.slot !== 'badge') return { ok: false, pins, reason: 'not-a-badge' };
  if (!owns(state, catalogue, badgeId)) return { ok: false, pins, reason: 'not-earned' };
  if (pins.length >= RULES.badgePins) return { ok: false, pins, reason: 'pins-full' };
  return { ok: true, pins: [...pins, badgeId], reason: null };
}

/* What actually shows. Anything that cannot be worn for this audience falls back to the
   default, and is listed in `hidden` with the reason (so the screen can say why). */
export function resolveLoadout(state, catalogue, audience, defaults) {
  const out = {};
  const hidden = [];
  for (const part of PARTS) {
    const want = state.loadout ? state.loadout[part] : null;
    if (!want) { out[part] = defaults[part] || null; continue; }
    const wear = canWear(state, catalogue, want, audience);
    if (wear.ok) out[part] = want;
    else { out[part] = defaults[part] || null; hidden.push({ part, itemId: want, reason: wear.reason }); }
  }
  const pins = (state.pins || []).filter((p) => canWear(state, catalogue, p, audience).ok).slice(0, RULES.badgePins);
  return { loadout: out, pins, hidden };
}

/* The parts a size may draw; every other part is emptied. Unknown sizes draw like 'tiny'. */
export function partsForSize(loadout, size) {
  const keep = SIZE_PARTS[size] || SIZE_PARTS.tiny;
  return PARTS.reduce((out, part) => ({ ...out, [part]: keep.includes(part) ? (loadout[part] || null) : null }), {});
}

/* Try-on: the loadout with one or more items swapped in, owned or not. Never saved. */
export function tryOn(loadout, catalogue, itemIds) {
  return itemIds.reduce((acc, id) => {
    const item = itemById(catalogue, id);
    return item && PARTS.includes(item.slot) ? { ...acc, [item.slot]: id } : acc;
  }, { ...loadout });
}

/* Earned-only parts never take paid items. Used by the catalogue check and the tests. */
export function isEarnedOnlySlot(slot) {
  return EARNED_ONLY_SLOTS.includes(slot) || slot === 'plate';
}

/* Where an item came from, in plain words, for the detail sheet. Others never see a price. */
export function originLine(entry, audience) {
  if (!entry) return 'Not yours yet.';
  if (entry.via === 'starter') return 'Starter look. Everyone has it.';
  if (entry.via === 'premium') return entry.trial ? 'Premium. Trial: preview only.' : 'Premium.';
  if (entry.via === 'shop') return audience === AUDIENCE.public ? 'From the shop.' : 'From the shop (simulated purchase).';
  if (entry.held) return 'Under review. Ask for a review if this is wrong.';
  return (entry.record.source && entry.record.source.line) || 'Earned.';
}
