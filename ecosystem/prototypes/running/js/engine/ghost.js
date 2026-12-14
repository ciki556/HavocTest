// Ghost Run (Council top 1): race your own past self. Own ghosts only. Pure, no DOM.
// The bar is "ahead" or "behind" in ACTIVE MINUTES, never in pace, so walkers and runners
// race the same way. A win pays nothing by itself; it counts toward a capped weekly quest.

import { SESSION_RULES, activeCurve, activeAt, summarize } from './session.js';

export const GHOST_RULES = Object.freeze({
  minGhostActiveMinutes: 3,   // a session this short is not offered as a ghost
  finishShare: 0.9,           // you must last 90% of the ghost's time to finish the race
  passMarginS: 5,             // the cue sounds once you are this far ahead or behind
});

/** My active seconds right now, counting the slot in progress if I am on the rhythm. */
export function liveActiveSeconds(slots, elapsedMs, rules = SESSION_RULES) {
  const done = Math.floor(elapsedMs / rules.slotMs);
  const curve = activeCurve(slots.slice(0, done), rules);
  const base = curve.length ? curve[curve.length - 1] : 0;
  const into = elapsedMs - done * rules.slotMs;
  const stepsNow = slots[done] || 0;
  const onRhythm = into > 0 && stepsNow >= rules.activeStepsPerSlot * (into / rules.slotMs) * 0.9;
  return base + (onRhythm ? into / 1000 : 0);
}

/** The ghosts you can race, from your own saved sessions. Newest, best and first. */
export function ghostChoices(history) {
  const usable = history
    .map((s) => ({ s, sum: summarize(s, []) }))
    .filter((g) => g.sum.activeMinutes >= GHOST_RULES.minGhostActiveMinutes)
    .sort((a, b) => b.s.startedAt - a.s.startedAt);
  if (usable.length === 0) return [];
  const best = [...usable].sort((a, b) => b.sum.activeMinutes - a.sum.activeMinutes || a.s.startedAt - b.s.startedAt)[0];
  const first = usable[usable.length - 1];
  const picks = [
    { key: 'last', label: 'Your last session', g: usable[0] },
    { key: 'best', label: 'Your best session', g: best },
    { key: 'first', label: 'Your first session', g: first },
  ];
  const seen = new Set();
  return picks.filter((p) => !seen.has(p.g.s.id) && seen.add(p.g.s.id)).map((p) => Object.freeze({
    key: p.key, label: p.label, sessionId: p.g.s.id, startedAt: p.g.s.startedAt,
    activeMinutes: p.g.sum.activeMinutes, durationMs: p.g.s.durationMs, curve: activeCurve(p.g.s.slots),
  }));
}

/** Where the race is now. gapS > 0 means you are ahead by that many active seconds. */
export function raceState(ghost, slots, elapsedMs) {
  const t = Math.min(elapsedMs, ghost.durationMs);
  const mine = liveActiveSeconds(slots, t);
  const theirs = activeAt(ghost.curve, t);
  const gapS = mine - theirs;
  return Object.freeze({
    mineS: mine, ghostS: theirs, gapS, side: gapS > GHOST_RULES.passMarginS ? 'ahead' : gapS < -GHOST_RULES.passMarginS ? 'behind' : 'level',
    ghostDone: elapsedMs >= ghost.durationMs, progress: ghost.durationMs > 0 ? Math.min(1, elapsedMs / ghost.durationMs) : 1,
  });
}

/** The result when the session ends. Kind words, never red warnings. */
export function raceResult(ghost, slots, durationMs) {
  const finished = durationMs >= ghost.durationMs * GHOST_RULES.finishShare;
  const state = raceState(ghost, slots, Math.min(durationMs, ghost.durationMs));
  // Inside the pass margin it is a draw: a 2-second lead is not a win.
  const won = finished && state.gapS > GHOST_RULES.passMarginS;
  const tied = finished && Math.abs(state.gapS) <= GHOST_RULES.passMarginS;
  const minutes = Math.abs(state.gapS) / 60;
  return Object.freeze({ finished, won, tied, gapMinutes: Math.round(minutes * 10) / 10, gapS: state.gapS });
}

/** A side change since the last check: 'passed', 'caught' or null (for the sound cue). */
export function sideChange(before, now) {
  if (!before || before === now || now === 'level') return null;
  return now === 'ahead' ? 'passed' : 'caught';
}
