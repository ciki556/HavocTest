// System 2 (Progression): weekly growth, diminishing returns and Level. Pure functions, no DOM.
// Input is havoc.activity-event/1 "week_closed" events (the weekly_activity row).

import { STAT_KEYS, statName } from './config/stat-keys.js';
import { CORE, STAT_VALUES, LEVEL, HABITS, HABIT_RULES, WEEKLY } from './config/progression-rules.js';

export const round1 = (n) => Math.round(n * 10) / 10;
const fmt = (n) => (Number.isInteger(round1(n)) ? round1(n).toFixed(1) : String(round1(n)));

/** Refuse anything a real engine must refuse. Prototype callers pass allowSimulated. */
export function acceptEvent(event, { allowSimulated = false } = {}) {
  if (!event || event.schema !== 'havoc.activity-event/1') return false;
  if (event.verification === 'simulated' || event.source?.system === 'mock') return allowSimulated;
  return event.verification === 'logged' || event.verification === 'ticked';
}

/** Rule 15: each raw gain counts 1 / (1 + value / 50). Value is capped at 100 and never drops. */
export function applyGain(value, raw) {
  if (!(raw > 0)) return value;
  const factor = 1 / (1 + value / STAT_VALUES.diminishingDivisor);
  return Math.min(STAT_VALUES.max, value + raw * factor);
}

/** Rule 16: Level from raw growth (before diminishing returns). */
export function levelCost(n) {
  return LEVEL.costBase + LEVEL.costStep * n;
}

export function levelFromRaw(totalRaw) {
  let level = 1;
  let left = Math.max(0, totalRaw);
  while (level < LEVEL.max && left >= levelCost(level) - 1e-9) {
    left -= levelCost(level);
    level += 1;
  }
  const progress = level >= LEVEL.max ? 1 : Math.min(1, Math.max(0, left / levelCost(level)));
  return { level, progress, toNext: level >= LEVEL.max ? 0 : levelCost(level) - left };
}

export function rawForLevel(level) {
  let total = 0;
  for (let n = 1; n < level; n += 1) total += levelCost(n);
  return total;
}

function habitFor(task) {
  return HABITS.find((h) => h.task === task) || null;
}

/** A kept habit week: the habit is one of your tracks and ticked on 4+ of 7 days. */
export function keptHabitWeek(week, task, tracks) {
  if (!tracks.includes(task)) return false;
  return (week.habitTicks?.[task] || 0) >= HABIT_RULES.keptHabitWeekDays;
}

/** Rule 18: at most 3 tracks, fixed list only. Returns a clean, frozen list. */
export function validTracks(tracks) {
  const unique = [...new Set(tracks || [])].filter((t) => habitFor(t));
  if (unique.length > HABIT_RULES.maxTracks) throw new Error(`At most ${HABIT_RULES.maxTracks} habit tracks`);
  return Object.freeze(unique);
}

/** Strength's best-beat part: +0.5 per 1% over the 8-week best, jump cap 10%, typo rule. */
function strengthBest(week, history) {
  const rule = WEEKLY.STR;
  const now = week.bigLiftE1rmBest;
  const prior = history.slice(-rule.bestWindowWeeks).map((w) => w.bigLiftE1rmBest).filter((v) => v > 0);
  if (!(now > 0) || prior.length === 0) return null;
  const best = Math.max(...prior);
  const ratio = now / best;
  if (ratio >= rule.typoRatio) return { typo: true };
  if (ratio <= 1) return null;
  const share = Math.min(ratio - 1, rule.jumpCap);
  const percent = Math.floor(share * 100 + 1e-9);
  if (percent < 1) return null;
  return { raw: percent * rule.perPercentBest, percent };
}

/** Kept run before this week. Holiday weeks neither break nor extend the run. */
function runBefore(history) {
  let run = 0;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const w = history[i];
    if (w.onHoliday) continue;
    if (!w.kept) break;
    run += 1;
  }
  return run;
}

function lastCountedWeek(history) {
  for (let i = history.length - 1; i >= 0; i -= 1) if (!history[i].onHoliday) return history[i];
  return null;
}

function item(stat, raw, reason, source) {
  return { stat, raw, reason, source, line: `+${fmt(raw)} ${statName(stat)}: ${reason}` };
}

/** Rule 19, uncapped candidates for one stat. */
function candidates(stat, week, history, tracks) {
  const r = WEEKLY[stat];
  const out = [];
  const habitStat = (task, pay, label) => {
    if (keptHabitWeek(week, task, tracks)) out.push(item(stat, pay, `you ticked ${label} on ${week.habitTicks[task]} of 7 days.`, 'self-ticked habit'));
  };
  switch (stat) {
    case 'STR': {
      if (week.kept && (week.bigLiftSets || 0) >= r.bigLiftSets) out.push(item(stat, r.keptWithBigLifts, `a kept week with ${week.bigLiftSets} sets of big lifts.`, 'logged'));
      const best = strengthBest(week, history);
      if (best && !best.typo) out.push(item(stat, best.raw, `your best big lift beat your 8-week best by ${best.percent}%.`, 'logged'));
      break;
    }
    case 'END':
      if (week.sets >= r.volumeSets && week.qualifyingWorkouts >= r.volumeDays) out.push(item(stat, r.volume, `${week.sets} sets across ${week.qualifyingWorkouts} days.`, 'logged'));
      habitStat('cardio20', r.habit, '20 minutes of cardio');
      break;
    case 'MOB': habitStat('mobility10', r.habit, 'mobility'); break;
    case 'AGI': habitStat('balance10', r.habit, 'balance or skill work'); break;
    case 'REC':
      habitStat('sleep', r.habit, 'sleep 7+ hours');
      if (week.restDays >= 1 && week.qualifyingWorkouts <= week.planDays) out.push(item(stat, r.restWeek, `${week.restDays} full rest days and no more training than your plan.`, 'logged'));
      break;
    case 'DIS': {
      if (!(week.planDays > 0)) break;
      const share = week.planDaysDone / week.planDays;
      const said = `you trained ${week.planDaysDone} of your ${week.planDays} planned days.`;
      if (share >= r.highShare) out.push(item(stat, r.high, said, 'logged'));
      else if (share >= r.midShare) out.push(item(stat, r.mid, said, 'logged'));
      break;
    }
    case 'GRT': {
      if (!week.kept) break;
      const last = lastCountedWeek(history);
      if (last && !last.kept) out.push(item(stat, r.comeback, 'a kept week right after a missed one.', 'logged'));
      if (week.saverUsed) out.push(item(stat, r.saverKept, 'you kept the week with a saver in it.', 'logged'));
      const run = runBefore(history) + 1;
      if (run % r.runEvery === 0) out.push(item(stat, r.runStep, `your run of kept weeks reached ${run}.`, 'logged'));
      break;
    }
    case 'LOG': habitStat('puzzle15', r.habit, 'puzzles, chess or maths'); break;
    case 'CHA': habitStat('talk_new', r.habit, 'talking to someone new'); break;
    case 'CRE': habitStat('make15', r.habit, 'making something'); break;
    default: break;
  }
  return out;
}

/** Trim a list of gains so their sum fits the cap. Returns new objects only. */
export function capItems(items, cap) {
  let left = cap;
  const out = [];
  for (const it of items) {
    if (left <= 1e-9) break;
    const raw = Math.min(it.raw, left);
    left -= raw;
    out.push(raw === it.raw ? it : { ...it, raw, line: `+${fmt(raw)} ${statName(it.stat)}: ${it.reason} (weekly cap)` });
  }
  return out;
}

/**
 * Rule 19 for one week. history = the earlier week_closed data objects, oldest first.
 * Returns the capped raw gains, each with one plain line (rule 21).
 */
export function weeklyGains(week, history = [], tracks = []) {
  const clean = validTracks(tracks);
  if (week.qualifyingWorkouts > 7) throw new Error('Only one workout a day counts');
  const isKept = week.qualifyingWorkouts >= CORE.keptWeekWorkouts;
  const w = { ...week, kept: isKept };
  return STAT_KEYS.flatMap((stat) => capItems(candidates(stat, w, history, clean), WEEKLY[stat].cap));
}

/** True when the week's big-lift best tripped the typo rule (feeds anti-cheat counts). */
export function isTypoWeek(week, history) {
  const best = strengthBest(week, history);
  return Boolean(best && best.typo);
}
