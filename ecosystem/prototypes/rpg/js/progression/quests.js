// System 2 (Progression): personal quests. Pure functions, no DOM.
// Quests are checked only from logged and ticked data, never from a "done" button (rule 23).

import { statName } from './config/stat-keys.js';
import { QUESTS, DAILY_POOL, WEEKLY_POOL, SEASON_PATH } from './config/progression-rules.js';
import { capItems } from './growth.js';

const DAY_MS = 86400000;

/** Small deterministic hash so the same user and day always get the same options. */
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickDistinct(pool, count, seed) {
  const ranked = pool.map((q, i) => ({ q, k: hash(`${seed}:${q.id}:${i}`) }));
  return ranked.sort((a, b) => a.k - b.k).slice(0, count).map((r) => r.q);
}

/** Rule 24: pick 1 of 3. On a plan rest day one option is a rest quest; rest quests only then. */
export function dailyOptions(userId, day, isRestDay) {
  const seed = `${userId}:${day}`;
  const normal = DAILY_POOL.filter((q) => !q.rest);
  if (!isRestDay) return pickDistinct(normal, QUESTS.dailyOptions, seed);
  const rest = pickDistinct(DAILY_POOL.filter((q) => q.rest), 1, seed);
  const easy = normal.filter((q) => q.check.kind === 'tick');
  return [...rest, ...pickDistinct(easy, QUESTS.dailyOptions - 1, seed)];
}

/** Daily check against the day's data: { sets, bigLiftSets, planned, ticks: [task] }. */
export function evaluateDaily(quest, dayData) {
  const d = { sets: 0, bigLiftSets: 0, planned: false, ticks: [], ...dayData };
  const c = quest.check;
  switch (c.kind) {
    case 'bigLiftSets': return { done: d.bigLiftSets >= c.min, have: Math.min(d.bigLiftSets, c.min), need: c.min };
    case 'sets': return { done: d.sets >= c.min, have: Math.min(d.sets, c.min), need: c.min };
    case 'plannedWorkout': { const ok = d.planned && d.sets >= 3; return { done: ok, have: ok ? 1 : 0, need: 1 }; }
    case 'tick': { const ok = d.ticks.includes(c.task); return { done: ok, have: ok ? 1 : 0, need: 1 }; }
    case 'ticks': {
      const have = c.tasks.filter((t) => d.ticks.includes(t)).length;
      return { done: have === c.tasks.length, have, need: c.tasks.length };
    }
    default: return { done: false, have: 0, need: 1 };
  }
}

/** Rule 25: 3 weekly quests set on Monday. No quest asks for more training days than the plan. */
export function weeklyQuests(userId, weekStart, planDays) {
  const usable = WEEKLY_POOL.filter((q) => !(q.check.kind === 'planDaysAll' && planDays < 1));
  return pickDistinct(usable, QUESTS.weeklyCount, `${userId}:${weekStart}`).map((q) => {
    if (q.check.kind === 'qualifyingDays') {
      const min = Math.min(q.check.min, Math.max(1, planDays));
      return { ...q, check: { ...q.check, min } };
    }
    if (q.check.kind === 'planDaysAll') return { ...q, title: `Train all ${planDays} plan days`, check: { kind: 'planDaysAll', min: planDays } };
    return q;
  });
}

/** Weekly check against the week so far (same shape as week_closed data, plus liftBestBeaten). */
export function evaluateWeekly(quest, week) {
  const c = quest.check;
  const w = { qualifyingWorkouts: 0, sets: 0, planDaysDone: 0, restDays: 0, habitTicks: {}, liftBestBeaten: false, ...week };
  const count = (have, need) => ({ done: have >= need, have: Math.min(have, need), need });
  switch (c.kind) {
    case 'qualifyingDays': return count(w.qualifyingWorkouts, c.min);
    case 'planDaysAll': return count(w.planDaysDone, c.min);
    case 'weekSets': return count(w.sets, c.min);
    case 'weekTicks': return count(w.habitTicks[c.task] || 0, c.min);
    case 'restDays': return count(w.restDays, c.min);
    case 'liftBest': return count(w.liftBestBeaten ? 1 : 0, 1);
    default: return count(0, 1);
  }
}

/** Rule 26: 8 steps, a new one opens every 6 weeks from the season start. */
export function seasonPath(seasonStart, now, keptWeeks, claimed = []) {
  const start = Date.parse(`${seasonStart}T00:00:00Z`);
  return SEASON_PATH.map((s) => {
    const opensAt = start + (s.step - 1) * QUESTS.seasonStepWeeks * 7 * DAY_MS;
    const open = Date.parse(now) >= opensAt;
    const done = open && keptWeeks >= s.keptWeeks;
    const opensOn = new Date(opensAt).toISOString().slice(0, 10);
    return { ...s, opensOn, open, done, claimed: claimed.includes(`season.${s.step}`), have: Math.min(keptWeeks, s.keptWeeks), need: s.keptWeeks };
  });
}

/**
 * Rule 27: all quest growth in one week is capped at +2.0, on top of rule 19.
 * completed = [{ id, stat, kind: 'daily'|'weekly'|'season', evidence: 'logged'|'self-ticked habit' }]
 */
export function questGrowth(completed) {
  const pay = { daily: QUESTS.dailyPay, weekly: QUESTS.weeklyPay, season: QUESTS.seasonStepPay };
  const items = completed.map((q) => ({
    stat: q.stat, raw: pay[q.kind], source: q.evidence || 'logged', ref: q.id,
    reason: `${q.kind} quest "${q.title || q.id}".`,
    line: `+${pay[q.kind].toFixed(1)} ${statName(q.stat)}: ${q.kind} quest "${q.title || q.id}".`,
  }));
  return capItems(items, QUESTS.weeklyCap);
}

/**
 * Rule 28: "Claim" only plays the reward moment, once. A quest that is not done cannot be
 * claimed. Missing a claim loses nothing (it is paid at the end of the week anyway).
 * Returns a new claimed list, never changes the one it got.
 */
export function claimQuest(claimed, questId, isDone) {
  if (!isDone) return { ok: false, reason: 'not_done', claimed };
  if (claimed.includes(questId)) return { ok: false, reason: 'already_claimed', claimed };
  return { ok: true, reason: null, claimed: Object.freeze([...claimed, questId]) };
}

/** Which kind of evidence a quest check reads: ticks are self-ticked, the rest is logged. */
export function questEvidence(quest) {
  const k = quest.check?.kind;
  return k === 'tick' || k === 'ticks' || k === 'weekTicks' ? 'self-ticked habit' : 'logged';
}

export function questPay(kind) {
  return { daily: QUESTS.dailyPay, weekly: QUESTS.weeklyPay, season: QUESTS.seasonStepPay }[kind];
}
