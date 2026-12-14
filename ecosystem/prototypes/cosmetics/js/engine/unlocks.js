/* Earned unlocks from a boss event (THE TITAN). Pure functions, no DOM.
   Council boss decisions used here:
     - titles, frames and backgrounds need 3 days with at least one counted move
     - an adapted move typed in counts, so ability never blocks a reward
     - the camera is a fun mode: it gives a 'camera-counted' mark and its own earned look,
       never more hits, rewards or board access
     - Rest-day Rally taps count toward the shared card print, not toward these looks
     - one evidence vocabulary (Council decision 2): logged, sensor, camera, self-entered
     - flagged reps are "counted for you" (decision 15): a look reached only with flagged days
       arrives held (you see it, others do not, no Earned mark) and turns active once the
       clean days are enough
   Tiers count days you showed up, never how many reps you did.
   In the real app the server writes these grants. Here a mock "server" function does. */

import { RULES } from './rules.js';

export const MOVE_KINDS = Object.freeze(['camera', 'self-entered', 'logged', 'sensor', 'rally']);
const COUNTED_KINDS = Object.freeze(['camera', 'self-entered', 'logged', 'sensor']);

export const TITAN = Object.freeze({
  ref: 'titan-2027', name: 'THE TITAN',
  tiers: Object.freeze([
    { days: 1, items: ['name-stencil', 'badge-first-titan-day'] },
    { days: RULES.lookDaysNeeded, items: ['bg-titan-2027', 'frame-titan-2027'], big: true }
  ]),
  onDefeat: Object.freeze({ days: RULES.lookDaysNeeded, items: ['title-titan-breaker-2027', 'fx-ember'] }),
  cameraLook: 'name-lens'
});

/* A move counts when it is a counted kind with at least one rep or minute. Flagged moves
   still count for you; cleanDays() leaves them out. */
export function isCountedMove(entry) {
  return Boolean(entry && COUNTED_KINDS.includes(entry.kind) && Number(entry.amount) > 0);
}

function daysOf(entries, keep) {
  return [...new Set((entries || []).filter((e) => isCountedMove(e) && keep(e)).map((e) => e.date))].sort();
}

/* Days with at least one counted move. The size of the move does not matter. */
export function countedDays(entries) {
  return daysOf(entries, () => true);
}

/* The same days, without flagged moves. Only these make a grant active. */
export function cleanDays(entries) {
  return daysOf(entries, (e) => e.flagged !== true);
}

export function cameraDays(entries) {
  return daysOf(entries, (e) => e.kind === 'camera');
}

/* Which items the event has earned so far, the line each grant carries, and whether it is
   held (reached only with flagged days). */
export function earnedFromEvent(event, entries, defeated) {
  const days = countedDays(entries).length;
  const clean = cleanDays(entries).length;
  const out = [];
  const add = (id, big, need, line) => out.push({ itemId: id, big, held: clean < need, line });
  for (const tier of event.tiers) {
    if (days >= tier.days) tier.items.forEach((id) => add(id, Boolean(tier.big), tier.days, 'Earned: took part on ' + tier.days + (tier.days === 1 ? ' day' : ' days') + ' of ' + event.name));
  }
  if (defeated && days >= event.onDefeat.days) {
    event.onDefeat.items.forEach((id) => add(id, true, event.onDefeat.days, 'Earned: ' + event.name + ' defeated, you took part on ' + days + ' days'));
  }
  const cam = cameraDays(entries);
  if (cam.length > 0) {
    const camClean = daysOf(entries, (e) => e.kind === 'camera' && e.flagged !== true).length;
    out.push({ itemId: event.cameraLook, big: false, held: camClean === 0, line: 'Earned: a camera-counted day in ' + event.name + '. A look only' });
  }
  return out;
}

/* The mock server: new grants for items not granted before, and held grants made active once
   the clean days are enough. Deterministic ids, so running it twice gives nothing new.
   Returns { grants, fresh } where fresh is what just arrived (new or newly active). */
export function serverGrant(state, event, entries, defeated, now) {
  const earned = earnedFromEvent(event, entries, defeated);
  const byItem = new Map(earned.map((e) => [e.itemId, e]));
  const old = state.grants || [];
  const have = new Set(old.map((g) => g.itemId));
  const cleared = [];
  const kept = old.map((g) => {
    const e = byItem.get(g.itemId);
    if (g.status !== 'held' || !e || e.held || !g.source || g.source.ref !== event.ref) return g;
    const next = { ...g, status: 'active', at: now };
    cleared.push(next);
    return next;
  });
  const added = earned
    .filter((e) => !have.has(e.itemId))
    .map((e) => ({
      id: 'g-' + event.ref + '-' + e.itemId, itemId: e.itemId, issuer: 'server', status: e.held ? 'held' : 'active', at: now, big: e.big,
      source: { type: 'boss_event', ref: event.ref, line: e.line }
    }));
  return { grants: [...kept, ...added], fresh: [...cleared, ...added] };
}

/* What the next tier needs, for the progress line. null when every tier is done. */
export function nextTier(event, entries) {
  const days = countedDays(entries).length;
  const tier = event.tiers.find((t) => days < t.days);
  return tier ? { days: tier.days, left: tier.days - days, items: tier.items } : null;
}
