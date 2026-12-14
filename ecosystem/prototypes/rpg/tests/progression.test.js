// System 2 (Progression) on fixed inputs. Run: node --test ecosystem/prototypes/rpg/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { applyGain, levelFromRaw, rawForLevel, levelCost, weeklyGains, validTracks, acceptEvent, capItems } from '../js/progression/growth.js';
import { baselineFromSeed, buildCharacter, toSnapshot, rankFor } from '../js/progression/character.js';
import { dailyOptions, evaluateDaily, weeklyQuests, evaluateWeekly, seasonPath, questGrowth, claimQuest } from '../js/progression/quests.js';
import { eligibility, detectFlags, makeAppeal } from '../js/progression/eligibility.js';
import { startingProfile } from '../js/seed/starting-profile.js';
import { STAT_KEYS } from '../js/progression/config/stat-keys.js';

const sample = JSON.parse(readFileSync(fileURLToPath(new URL('../../../contracts/examples/assessment-result.example.json', import.meta.url)), 'utf8'));
const seed = startingProfile(sample);

const week = (over = {}) => ({
  weekStart: '2026-12-14', qualifyingWorkouts: 3, sets: 36, bigLiftSets: 10, bigLiftE1rmBest: null, bigLiftIndex: null,
  planDays: 3, planDaysDone: 3, restDays: 4, habitTicks: {}, saverUsed: false, onHoliday: false, kept: true, ...over,
});
const sum = (items, stat) => items.filter((i) => i.stat === stat).reduce((a, i) => a + i.raw, 0);

test('seed comes from the sample assessment and keeps its scores', () => {
  assert.equal(seed.schema, 'havoc.starting-profile/1');
  assert.equal(seed.stats.STR.score, sample.stats.STR.score);
  assert.equal(seed.selfReported, true);
});

test('a "low" answer check run is never the seed', () => {
  const low = { ...sample, assessmentId: 'sa_low_000001', completedAt: '2026-12-01T10:00:00Z', calibration: { flags: 4, level: 'low', reasons: [] } };
  assert.equal(startingProfile([low, sample]).assessmentId, sample.assessmentId);
  assert.equal(startingProfile([low]), null);
});

test('baseline: unrated stat starts at 35 and is not rated', () => {
  const s = { ...seed, stats: { ...seed.stats, LOG: { score: null, confidence: 'thin' } } };
  const b = baselineFromSeed(s);
  assert.equal(b.LOG.baseline, 35);
  assert.equal(b.LOG.rated, false);
  assert.equal(b.STR.baseline, 53);
});

test('progression refuses anything but a starting profile', () => {
  assert.throws(() => baselineFromSeed(sample));
});

test('diminishing returns: full at 0, half at 50, a third at 100, capped at 100', () => {
  assert.equal(applyGain(0, 1), 1);
  assert.equal(applyGain(50, 1), 50.5);
  assert.equal(applyGain(99.9, 5), 100);
  assert.equal(applyGain(60, 0), 60);
});

test('Level costs 2 + 0.1 n and Level 100 needs 693 raw growth', () => {
  assert.equal(levelCost(1), 2.1);
  assert.ok(Math.abs(rawForLevel(100) - 693) < 1e-9);
  assert.equal(levelFromRaw(0).level, 1);
  assert.equal(levelFromRaw(2.1).level, 2);
  assert.equal(levelFromRaw(693).level, 100);
  assert.equal(levelFromRaw(10000).level, 100);
});

test('Discipline: 80%+ of plan days pays 1.5 with one plain line', () => {
  const g = weeklyGains(week({ planDays: 4, planDaysDone: 4 }));
  const dis = g.find((i) => i.stat === 'DIS');
  assert.equal(dis.raw, 1.5);
  assert.equal(dis.line, '+1.5 Discipline: you trained 4 of your 4 planned days.');
  assert.equal(sum(weeklyGains(week({ planDays: 4, planDaysDone: 2 })), 'DIS'), 0.75);
  assert.equal(sum(weeklyGains(week({ planDays: 4, planDaysDone: 1 })), 'DIS'), 0);
});

test('habit stats need a track and 4+ ticked days; single ticks pay nothing', () => {
  const ticks = { mobility10: 4, puzzle15: 3 };
  assert.equal(sum(weeklyGains(week({ habitTicks: ticks }), [], ['mobility10', 'puzzle15']), 'MOB'), 1.5);
  assert.equal(sum(weeklyGains(week({ habitTicks: ticks }), [], ['mobility10', 'puzzle15']), 'LOG'), 0);
  assert.equal(sum(weeklyGains(week({ habitTicks: ticks }), [], []), 'MOB'), 0);
  const mob = weeklyGains(week({ habitTicks: ticks }), [], ['mobility10']).find((i) => i.stat === 'MOB');
  assert.equal(mob.source, 'self-ticked habit');
});

test('at most 3 habit tracks from the fixed list', () => {
  assert.throws(() => validTracks(['sleep', 'mobility10', 'balance10', 'cardio20']));
  assert.deepEqual([...validTracks(['sleep', 'freetext'])], ['sleep']);
});

test('Strength: best-beat pays 0.5 per 1%, jump cap 10%, typo ignored, weekly cap 2.5', () => {
  const hist = [week({ weekStart: '2026-12-07', bigLiftE1rmBest: 100 })];
  assert.equal(sum(weeklyGains(week({ bigLiftE1rmBest: 102 }), hist), 'STR'), 2.0); // 1.0 kept + 1.0
  assert.equal(sum(weeklyGains(week({ bigLiftE1rmBest: 130 }), hist), 'STR'), 2.5); // capped
  assert.equal(sum(weeklyGains(week({ bigLiftE1rmBest: 160 }), hist), 'STR'), 1.0); // typo, only the kept part
});

test('Grit: comeback week pays 2.0, run of 4 pays, weekly cap 2.0', () => {
  const missed = [week({ weekStart: '2026-11-30', qualifyingWorkouts: 0, kept: false })];
  assert.equal(sum(weeklyGains(week(), missed), 'GRT'), 2.0);
  const run3 = ['11-16', '11-23', '11-30'].map((d) => week({ weekStart: `2026-${d}` }));
  assert.equal(sum(weeklyGains(week(), run3), 'GRT'), 1.0);
  assert.equal(sum(weeklyGains(week({ saverUsed: true }), [...missed]), 'GRT'), 2.0);
});

test('Recovery rest week pays only with no more training days than the plan', () => {
  assert.equal(sum(weeklyGains(week({ restDays: 2, qualifyingWorkouts: 3, planDays: 3 })), 'REC'), 0.5);
  assert.equal(sum(weeklyGains(week({ restDays: 2, qualifyingWorkouts: 5, planDays: 3 })), 'REC'), 0);
});

test('a second workout on the same day never counts (more than 7 a week is refused)', () => {
  assert.throws(() => weeklyGains(week({ qualifyingWorkouts: 9 })));
});

test('caps trim without changing the original items', () => {
  const items = [{ stat: 'DIS', raw: 1.5, reason: 'x.' }, { stat: 'DIS', raw: 1.5, reason: 'y.' }];
  const out = capItems(items, 2);
  assert.equal(out[1].raw, 0.5);
  assert.equal(items[1].raw, 1.5);
});

test('real engines refuse simulated events; the prototype opts in', () => {
  const e = { schema: 'havoc.activity-event/1', verification: 'simulated', source: { system: 'mock' } };
  assert.equal(acceptEvent(e), false);
  assert.equal(acceptEvent(e, { allowSimulated: true }), true);
  assert.equal(acceptEvent({ schema: 'havoc.activity-event/1', verification: 'logged', source: { system: 'app' } }), true);
});

const ev = (data) => ({ schema: 'havoc.activity-event/1', eventId: `week_closed:u1:${data.weekStart}`, type: 'week_closed', userId: 'u1', day: data.weekStart, occurredAt: `${data.weekStart}T12:00:00Z`, source: { system: 'app', table: 'weekly_activity', ref: data.weekStart }, verification: 'logged', data });

test('character walk: values never drop, Level counts raw growth, month gain shown', () => {
  const events = ['2026-11-23', '2026-11-30', '2026-12-07'].map((d) => ev(week({ weekStart: d })));
  const c = buildCharacter({ userId: 'u1', seed, events, tracks: [], ranked: { rp: 612, placed: true }, season: { id: '2026', start: '2025-12-29' }, now: '2026-12-17T18:00:00Z', eligibilityInput: { accountAgeDays: 200, placed: true } });
  for (const k of STAT_KEYS) assert.ok(c.stats[k].value >= c.stats[k].baseline);
  assert.ok(c.totalRaw > 0);
  assert.equal(c.level, levelFromRaw(c.totalRaw).level);
  assert.ok(c.stats.DIS.monthGain > 0);
  assert.equal(c.rank, 'silver');
  assert.equal(c.stats.LOG.source, 'self-ticked habit');
});

test('same events always give the same character (replayable)', () => {
  const events = ['2026-11-30', '2026-12-07'].map((d) => ev(week({ weekStart: d })));
  const args = { userId: 'u1', seed, events, ranked: { rp: 100, placed: true }, now: '2026-12-17T18:00:00Z' };
  assert.deepEqual(toSnapshot(buildCharacter(args)), toSnapshot(buildCharacter(args)));
});

test('an unrated stat becomes rated after 4 weeks of evidence', () => {
  const s = { ...seed, stats: { ...seed.stats, DIS: { score: null, confidence: 'thin' } } };
  const three = ['2026-11-16', '2026-11-23', '2026-11-30'].map((d) => ev(week({ weekStart: d })));
  const four = [...three, ev(week({ weekStart: '2026-12-07' }))];
  const base = { userId: 'u1', seed: s, ranked: { rp: 0, placed: false }, now: '2026-12-17T00:00:00Z' };
  assert.equal(buildCharacter({ ...base, events: three }).stats.DIS.rated, false);
  assert.equal(buildCharacter({ ...base, events: four }).stats.DIS.rated, true);
});

test('rank comes from unchanged Ranked lines', () => {
  assert.equal(rankFor(0, false), 'unranked');
  assert.equal(rankFor(399, true), 'bronze');
  assert.equal(rankFor(400, true), 'silver');
  assert.equal(rankFor(4100, true), 'universal');
});

test('daily quests: 3 options, rest quest only on a rest day', () => {
  const train = dailyOptions('u1', '2026-12-17', false);
  const rest = dailyOptions('u1', '2026-12-18', true);
  assert.equal(train.length, 3);
  assert.equal(train.some((q) => q.rest), false);
  assert.equal(rest.filter((q) => q.rest).length, 1);
  assert.deepEqual(dailyOptions('u1', '2026-12-17', false), train);
});

test('quests check data, never a button', () => {
  const q = { id: 'd.rest', stat: 'REC', check: { kind: 'ticks', tasks: ['sleep', 'water'] } };
  assert.equal(evaluateDaily(q, { ticks: ['sleep'] }).done, false);
  assert.equal(evaluateDaily(q, { ticks: ['sleep', 'water'] }).done, true);
});

test('weekly quests never ask for more training days than the plan', () => {
  for (const day of ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']) {
    for (const q of weeklyQuests('u1', day, 1)) {
      if (q.check.kind === 'qualifyingDays' || q.check.kind === 'planDaysAll') assert.ok(q.check.min <= 1);
    }
  }
  const w = weeklyQuests('u1', '2026-12-14', 3);
  assert.equal(w.length, 3);
  assert.equal(evaluateWeekly({ check: { kind: 'weekSets', min: 30 } }, { sets: 31 }).done, true);
});

test('season path: 8 steps, one every 6 weeks', () => {
  const p = seasonPath('2027-01-04', '2027-02-18T18:00:00Z', 6);
  assert.equal(p.length, 8);
  assert.equal(p[0].open && p[0].done, true);
  assert.equal(p[1].open, true);
  assert.equal(p[1].done, false);
  assert.equal(p[2].open, false);
  assert.equal(p[1].opensOn, '2027-02-15');
});

test('quest growth is capped at 2.0 a week in total', () => {
  const done = [
    { id: 's1', stat: 'GRT', kind: 'season' }, { id: 'w1', stat: 'DIS', kind: 'weekly' },
    { id: 'w2', stat: 'END', kind: 'weekly' }, { id: 'w3', stat: 'REC', kind: 'weekly' },
  ];
  const g = questGrowth(done);
  assert.equal(Math.round(g.reduce((a, i) => a + i.raw, 0) * 10) / 10, 2.0);
});

test('claim plays once and only when done; the list is never changed in place', () => {
  const claimed = Object.freeze([]);
  assert.equal(claimQuest(claimed, 'q1', false).ok, false);
  const first = claimQuest(claimed, 'q1', true);
  assert.equal(first.ok, true);
  assert.equal(claimed.length, 0);
  assert.equal(claimQuest(first.claimed, 'q1', true).reason, 'already_claimed');
});

test('anti-cheat tiers: competitive needs 7 days and placement; a flag means Under review', () => {
  assert.equal(eligibility({ accountAgeDays: 3, placed: true }).competitive, false);
  assert.equal(eligibility({ accountAgeDays: 30, placed: true }).competitive, true);
  assert.equal(eligibility({ accountAgeDays: 30, placed: true }).valuable, false);
  assert.equal(eligibility({ accountAgeDays: 40, placed: true, adminReviewPassed: true }).valuable, true);
  const flagged = eligibility({ accountAgeDays: 90, placed: true, logs: { longestFastRun: 24 } });
  assert.equal(flagged.underReview, true);
  assert.equal(flagged.competitive, false);
  assert.equal(flagged.casual, true);
  assert.equal(eligibility({ accountAgeDays: 90, placed: true, logs: { longestFastRun: 24 }, cleanDaysSinceFlag: 28 }).underReview, false);
  assert.deepEqual([...detectFlags({ typoDrops4w: 3, setCapHits: 1, twinDays: 3 })], ['typo_drops', 'set_cap', 'twin_logs']);
});

test('appeal: preset reason, short note, answer within 7 days', () => {
  assert.equal(makeAppeal({ userId: 'u1', reason: 'nope', nowIso: '2027-02-18T18:00:00Z' }).ok, false);
  assert.equal(makeAppeal({ userId: 'u1', reason: 'other', note: 'x'.repeat(281), nowIso: '2027-02-18T18:00:00Z' }).ok, false);
  const a = makeAppeal({ userId: 'u1', reason: 'logged_late', note: ' all at once ', nowIso: '2027-02-18T18:00:00Z' });
  assert.equal(a.appeal.answerBy, '2027-02-25T18:00:00.000Z');
  assert.equal(a.appeal.note, 'all at once');
});
