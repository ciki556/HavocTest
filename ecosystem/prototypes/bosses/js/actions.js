// What the buttons do: send a set, tap "Resting today", poll the fake community, end the event.
// The engine does the maths; this only moves state in and out of the store.

import * as store from './store.js';
import { applySet, applyRest, phaseFor } from './engine/hits.js';
import { tick, addPending, settlePending, lostShare } from './engine/community.js';
import { FEED_NAMES } from '../data/fake.js';

export const currentPhase = (s = store.get()) => phaseFor(lostShare(s.community));

function toShared(s, credited) {
  // Under review: counts for you, the shared bar waits (bosses.md 5.2).
  return s.standing === 'flagged' ? s.community : addPending(s.community, credited);
}

// kind: camera | logged | self. mark: what the set shows as ("Camera-counted", "Typed in"...).
export function sendSet({ move, amount, kind, details = null }) {
  let result = null;
  store.update((s) => {
    const phase = currentPhase(s);
    const date = store.today(s);
    const out = applySet(s.me, { date, move, amount, kind, phase, abilities: s.community.abilities, standing: s.standing });
    result = out.result;
    const entry = { at: Date.now(), date, move, amount, kind, credited: out.result.credited, details };
    return { ...s, me: out.me, community: toShared(s, out.result.credited), log: [entry, ...s.log].slice(0, 40), lastSet: { ...entry, result: out.result } };
  });
  return result;
}

export function restToday() {
  let result = null;
  store.update((s) => {
    const out = applyRest(s.me, { date: store.today(s), phase: currentPhase(s), abilities: s.community.abilities });
    result = out.result;
    if (!out.result.credited && out.result.notes.length) return s;
    const entry = { at: Date.now(), date: store.today(s), move: 'rest', amount: 0, kind: 'rest', credited: out.result.credited };
    return { ...s, me: out.me, community: toShared(s, out.result.credited), log: [entry, ...s.log].slice(0, 40) };
  });
  return result;
}

// Every 10 s: the fake server adds up the crowd and your pending hits.
export function poll() {
  let landed = 0;
  store.update((s) => {
    if (s.ended) return s;
    const ticked = tick(s.community, { now: Date.now(), rng: Math.random, names: FEED_NAMES, dayIndex: store.dayIndex(s) });
    const settled = settlePending(ticked.state);
    landed = settled.landed;
    if (!ticked.steps && !landed) return s;
    const next = { ...s, community: settled.state };
    return lostShare(next.community) >= 1 ? { ...next, ended: { share: 1, at: Date.now() } } : next;
  });
  return landed;
}

export function endEvent(share) {
  store.update((s) => {
    const health = s.community.health;
    const lost = Math.round(health * share);
    return { ...s, community: { ...s.community, lost, pending: 0 }, ended: { share, at: Date.now() } };
  });
}

export function setLost(share) {
  store.update((s) => ({ ...s, ended: null, community: { ...s.community, lost: Math.round(s.community.health * share), pending: 0 } }));
}

export function shiftDay(n) {
  store.update((s) => ({ ...s, dayShift: Math.max(0, Math.min(6, s.dayShift + n)) }));
}

export function setStanding(standing) {
  store.update((s) => ({ ...s, standing }));
}

export function markSeen(phaseId) {
  store.update((s) => (s.seenPhase === phaseId ? s : { ...s, seenPhase: phaseId }));
}
