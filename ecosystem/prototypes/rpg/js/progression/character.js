// System 2 (Progression): the character walk and the snapshot it publishes.
// Reads: a havoc.starting-profile/1 seed (never the raw assessment) and havoc.activity-event/1
// week_closed events. Writes: havoc.character-snapshot/1. Pure, no DOM, no clock of its own.

import { STATS, STAT_KEYS, HABIT_ONLY_STATS } from './config/stat-keys.js';
import { RULES_VERSION, STAT_VALUES, RANKED_LADDER } from './config/progression-rules.js';
import { acceptEvent, applyGain, levelFromRaw, weeklyGains, isTypoWeek, round1 } from './growth.js';
import { questGrowth } from './quests.js';
import { eligibility } from './eligibility.js';

const DEFAULT_SOURCE = Object.freeze({
  STR: 'logged', END: 'mixed', MOB: 'self-ticked habit', AGI: 'self-ticked habit', REC: 'mixed',
  DIS: 'logged', GRT: 'logged', LOG: 'self-ticked habit', CHA: 'self-ticked habit', CRE: 'self-ticked habit',
});

/** Rule 11 + 12: the frozen baseline. A null score starts at 35 and is not rated yet. */
export function baselineFromSeed(seed) {
  if (!seed || seed.schema !== 'havoc.starting-profile/1') throw new Error('Progression reads only havoc.starting-profile/1');
  if (seed.selfReported !== true) throw new Error('Seed must say selfReported: true');
  const out = {};
  for (const key of STAT_KEYS) {
    const s = seed.stats?.[key];
    if (!s) throw new Error(`Seed is missing ${key}`);
    const rated = Number.isInteger(s.score);
    out[key] = Object.freeze({ baseline: rated ? s.score : STAT_VALUES.unratedStart, rated, confidence: s.confidence });
  }
  return Object.freeze(out);
}

/** Ranked is unchanged: the rank comes from RP and the existing lines, once placed. */
export function rankFor(rp, placed) {
  if (!placed) return 'unranked';
  const { ladder, lines } = RANKED_LADDER;
  let key = ladder[0];
  lines.forEach((line, i) => { if (rp >= line) key = ladder[i]; });
  return key;
}

function sundayOf(weekStart) {
  return new Date(Date.parse(`${weekStart}T00:00:00Z`) + 6 * 86400000).toISOString().slice(0, 10);
}

function sourceOf(key, sources) {
  if (HABIT_ONLY_STATS.includes(key)) return 'self-ticked habit';
  if (sources.size === 0) return DEFAULT_SOURCE[key];
  if (sources.size > 1) return 'mixed';
  return [...sources][0];
}

/**
 * The walk. Same inputs always give the same character (replayable, like ranked_walk()).
 * input = { userId, seed, events, tracks, questsByWeek: { weekStart: [completed quest] },
 *           ranked: { rp, placed, ranksReached }, season: { id, start }, eligibilityInput,
 *           now (ISO), allowSimulated }
 */
export function buildCharacter(input) {
  const base = baselineFromSeed(input.seed);
  const weeks = (input.events || [])
    .filter((e) => e.type === 'week_closed' && e.userId === input.userId && acceptEvent(e, { allowSimulated: input.allowSimulated }))
    .map((e) => e.data)
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  const value = Object.fromEntries(STAT_KEYS.map((k) => [k, base[k].baseline]));
  const evidence = Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));
  const sources = Object.fromEntries(STAT_KEYS.map((k) => [k, new Set()]));
  const monthKey = String(input.now).slice(0, 7);
  const month = Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));
  const history = [];
  let totalRaw = 0;
  let typoWeeks = 0;

  weeks.forEach((week, i) => {
    const before = weeks.slice(0, i);
    if (isTypoWeek(week, before)) typoWeeks += 1;
    const items = [...weeklyGains(week, before, input.tracks || []), ...questGrowth(input.questsByWeek?.[week.weekStart] || [])];
    const touched = new Set();
    const applied = items.map((it) => {
      const from = value[it.stat];
      value[it.stat] = applyGain(from, it.raw);
      totalRaw += it.raw;
      touched.add(it.stat);
      sources[it.stat].add(it.source);
      const got = value[it.stat] - from;
      if (sundayOf(week.weekStart).slice(0, 7) === monthKey) month[it.stat] += got;
      return Object.freeze({ ...it, applied: got });
    });
    touched.forEach((k) => { evidence[k] += 1; });
    history.push(Object.freeze({ weekStart: week.weekStart, kept: week.qualifyingWorkouts >= 2, onHoliday: week.onHoliday, items: Object.freeze(applied) }));
  });

  const stats = {};
  for (const s of STATS) {
    const k = s.key;
    stats[k] = Object.freeze({
      key: k, name: s.name, domain: s.domain,
      baseline: base[k].baseline,
      value: round1(value[k]),
      monthGain: round1(month[k]),
      source: sourceOf(k, sources[k]),
      rated: base[k].rated || evidence[k] >= STAT_VALUES.unratedEvidenceWeeks,
      evidenceWeeks: evidence[k],
    });
  }
  const lvl = levelFromRaw(totalRaw);
  const seasonStart = input.season?.start || '0000-01-01';
  const keptWeeksSeason = history.filter((h) => h.kept && h.weekStart >= seasonStart).length;
  const ranked = { rp: 0, placed: false, ranksReached: [], ...input.ranked };
  const elig = eligibility({ ...input.eligibilityInput, logs: { typoDrops4w: typoWeeks, ...(input.eligibilityInput?.logs || {}) } });

  return Object.freeze({
    userId: input.userId,
    stats: Object.freeze(stats),
    totalRaw: round1(totalRaw),
    level: lvl.level,
    levelProgress: lvl.progress,
    toNext: round1(lvl.toNext),
    history: Object.freeze(history),
    keptWeeksSeason,
    rank: rankFor(ranked.rp, ranked.placed),
    ranked,
    eligibility: elig,
    titles: Object.freeze([...(input.titles || [])]),
    season: input.season,
    now: input.now,
  });
}

/** The contract Ecosystem reads: havoc.character-snapshot/1. No pace, body data or loadout. */
export function toSnapshot(character, milestones = []) {
  const stats = {};
  for (const k of STAT_KEYS) {
    const s = character.stats[k];
    stats[k] = { baseline: s.baseline, value: s.value, monthGain: s.monthGain, source: s.source, rated: s.rated };
  }
  const placed = Boolean(character.ranked.placed);
  return {
    schema: 'havoc.character-snapshot/1',
    rulesVersion: RULES_VERSION,
    userId: character.userId,
    snapshotAt: character.now,
    level: character.level,
    levelProgress: Math.round(character.levelProgress * 100) / 100,
    stats,
    rank: { key: character.rank, placed },
    rp: Math.max(0, Math.round(character.ranked.rp)),
    season: {
      id: character.season?.id || 'pre',
      keptWeeks: character.keptWeeksSeason,
      ranksReached: [...(character.ranked.ranksReached || [])],
      finalRank: null,
    },
    titles: [...character.titles],
    milestones: milestones.map((m) => ({ ...m })),
    eligibility: {
      casual: character.eligibility.casual,
      competitive: character.eligibility.competitive,
      valuable: character.eligibility.valuable,
      underReview: character.eligibility.underReview,
    },
  };
}
