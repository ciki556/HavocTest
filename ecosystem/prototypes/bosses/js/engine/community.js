// The fake community: made-up fighters who slowly wear the boss down while the page is open.
// Pure, no DOM. In the real app the server adds up insert-only contributions with a timer job,
// and the client polls the health every 10 s (Council decision 14). This copies that rhythm.

import { BOSS_RULES as R } from './rules.js';
import { healthFor, stumble } from './hits.js';

const MAX_CATCH_UP = 60;          // after a long break, at most 10 minutes of fake fighting
const COMMUNITY_FLOOR = 0.02;     // the fake crowd leaves the last 2% for real hands
const TODAY_GOAL = 30;            // "30 fighters show up today"

export function createCommunity({ now, rng, startShare = 0.22 }) {
  const health = healthFor(R.expectedFighters);
  return {
    health,
    lost: Math.round(health * startShare),
    joined: 27,
    shownToday: 14 + Math.floor(rng() * 4),
    todayGoal: TODAY_GOAL,
    feed: [],
    lastTick: now,
    stumbled: false,
    abilities: { shatter: false, shieldWall: false, manyHands: false },
    pending: 0
  };
}

// Runs every whole 10 s step since the last tick. Returns { state, steps, hit }.
export function tick(state, { now, rng, names, dayIndex = 0 }) {
  const steps = Math.min(MAX_CATCH_UP, Math.floor((now - state.lastTick) / (R.pollSeconds * 1000)));
  if (steps <= 0) return { state, steps: 0, hit: 0 };
  let lost = state.lost, joined = state.joined, shown = state.shownToday;
  const feed = [...state.feed];
  const floor = Math.floor(state.health * (1 - COMMUNITY_FLOOR));
  let hit = 0;
  for (let i = 0; i < steps; i += 1) {
    const damage = Math.floor(rng() * 6);       // 0 to 5 hits from the crowd every 10 s
    const room = Math.max(0, floor - lost);
    const d = Math.min(room, damage);
    lost += d; hit += d;
    if (d > 0 && names.length) {
      const who = names[Math.floor(rng() * names.length)];
      feed.unshift({ name: who.name, guild: who.guild, hits: d, at: state.lastTick + (i + 1) * R.pollSeconds * 1000 });
    }
    if (rng() < 0.08 && joined < 38) joined += 1;
    if (rng() < 0.15 && shown < 36) shown += 1;
  }
  const abilities = { ...state.abilities };
  if (shown >= state.todayGoal) abilities.shatter = true;
  if (shown / Math.max(1, joined) >= 0.6 && joined >= 20) abilities.shieldWall = abilities.shieldWall || shown >= 33;
  let next = {
    ...state, lost, joined, shownToday: shown, abilities,
    feed: feed.slice(0, 8),
    lastTick: state.lastTick + steps * R.pollSeconds * 1000
  };
  const cut = stumble({ health: next.health, lost: next.lost, joined: next.joined, dayIndex, stumbled: next.stumbled });
  if (cut) next = { ...next, health: cut.health, stumbled: true };
  return { state: next, steps, hit };
}

// Your own sent hits. They show as "pending" until the next poll adds them to the shared bar.
export function addPending(state, hits) {
  return { ...state, pending: state.pending + Math.max(0, hits) };
}

export function settlePending(state) {
  if (!state.pending) return { state, landed: 0 };
  const landed = Math.min(state.pending, state.health - state.lost);
  return { state: { ...state, lost: state.lost + landed, pending: 0 }, landed };
}

export const lostShare = (state) => (state.health ? Math.min(1, state.lost / state.health) : 0);
export const left = (state) => Math.max(0, state.health - state.lost);
