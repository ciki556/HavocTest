// SIMULATED SERVER JOBS. Stands in for the server work that would run on Supabase:
// 1. Progression builds every character snapshot from the seed and the week_closed events.
// 2. Ecosystem reads those snapshots and the events, and settles 8 weeks of guild wars.
// Data flows one way: seed -> Progression -> snapshot -> Ecosystem. Nothing flows back.

import { SIM, GUILD_SPECS, LAUNCH_GUILDS, ME, ME_THIS_WEEK } from './mock-data.js';
import { buildCharacter, toSnapshot } from '../js/progression/character.js';
import { weeklyQuests, evaluateWeekly, questEvidence, seasonPath } from '../js/progression/quests.js';
import { warScore, compareScores, shadowScore, shadowResult, bandFor, pairBand, addResult } from '../js/ecosystem/wars.js';
import { objectiveMet } from '../js/ecosystem/guilds.js';

const DAY_MS = 86400000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysOld = (createdIso, atIso) => Math.floor((Date.parse(atIso) - Date.parse(createdIso)) / DAY_MS);
const LADDER = ['bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal'];
const LINES = [0, 400, 900, 1800, 2450, 3000, 3350, 3750, 4000];

function ranksReached(rp, placed) {
  if (!placed) return [];
  return LADDER.filter((_, i) => rp >= LINES[i]);
}

/** A generated person's seed, in the havoc.starting-profile/1 shape. */
export function seedFor(person) {
  return {
    schema: 'havoc.starting-profile/1', assessmentId: `sa_mock_${person.id}`, createdAt: '2026-12-10T12:00:00Z',
    bankVersion: '1.0.0', scoringVersion: '1.0.0', calibrated: false, selfReported: true, stats: person.seed,
  };
}

/** Alex's past quests, judged from the same closed weeks (rule 23: data, never a button). */
function meQuestsByWeek(events) {
  const out = {};
  const path = seasonPath(SIM.seasonStart, SIM.now, 99);
  const paid = new Set();
  let kept = 0;
  for (const e of events) {
    const w = e.data;
    const weekEnd = Date.parse(`${w.weekStart}T00:00:00Z`) + 7 * DAY_MS;
    if (w.weekStart >= SIM.seasonStart && w.kept) kept += 1;
    const steps = path
      .filter((s) => !paid.has(s.step) && kept >= s.keptWeeks && Date.parse(`${s.opensOn}T00:00:00Z`) < weekEnd)
      .map((s) => { paid.add(s.step); return { id: `season.${s.step}`, stat: s.stat, kind: 'season', title: `Season path step ${s.step}`, evidence: 'logged' }; });
    const weekly = weeklyQuests(ME.id, w.weekStart, ME.planDays)
      .filter((q) => evaluateWeekly(q, { ...w, liftBestBeaten: false }).done)
      .map((q) => ({ id: `${q.id}:${w.weekStart}`, stat: q.stat, kind: 'weekly', title: q.title, evidence: questEvidence(q) }));
    out[w.weekStart] = [...steps, ...weekly];
  }
  return out;
}

/** Progression job: one character (and its snapshot) per person. */
export function characterOf(person, events, opts = {}) {
  const ranked = { rp: person.rp, placed: person.placed, ranksReached: ranksReached(person.rp, person.placed) };
  return buildCharacter({
    userId: person.id,
    seed: opts.seed || seedFor(person),
    events,
    tracks: person.tracks,
    questsByWeek: opts.questsByWeek || {},
    ranked,
    season: { id: SIM.seasonId, start: SIM.seasonStart },
    eligibilityInput: {
      accountAgeDays: daysOld(person.accountCreated, SIM.now),
      placed: person.placed,
      logs: opts.logs || person.logs || {},
      adminReviewPassed: Boolean(person.adminReviewPassed),
    },
    titles: opts.titles || [],
    now: SIM.now,
    allowSimulated: true,
  });
}

export function meCharacter(seed, meEvents, viewAs) {
  const logs = viewAs === 'review' ? { longestFastRun: 24, typoDrops4w: 0 } : {};
  const me = { ...ME, adminReviewPassed: false, logs };
  const character = characterOf(me, meEvents, { seed, questsByWeek: meQuestsByWeek(meEvents), logs });
  const milestones = character.history.length
    ? [{ id: `level_up:${ME.id}:${SIM.seasonId}:${character.level}`, type: 'level_up', at: '2027-02-15T12:00:00Z', season: SIM.seasonId, value: character.level },
      { id: `rank_reached:${ME.id}:${SIM.seasonId}:silver`, type: 'rank_reached', at: '2027-02-03T19:02:00Z', season: SIM.seasonId, value: 'silver' },
      { id: `season_step:${ME.id}:${SIM.seasonId}:1`, type: 'season_step', at: '2027-01-25T12:00:00Z', season: SIM.seasonId, value: 1 }]
    : [];
  return { character, snapshot: toSnapshot(character, milestones) };
}

/** Starting guild state for a scenario. Roles: first is Leader, then officers. */
export function initialGuilds(scenario, rosters, peopleById) {
  const specs = scenario === 'launch' ? GUILD_SPECS.filter((g) => LAUNCH_GUILDS.includes(g.id)) : GUILD_SPECS;
  return specs.map((g, gi) => {
    const officers = g.size >= 10 ? 3 : g.size >= 6 ? 2 : 1;
    const members = rosters[g.id].map((userId, i) => ({
      userId,
      role: i === 0 ? 'leader' : i <= officers ? 'officer' : 'member',
      joinedOn: new Date(Date.parse(SIM.now) - (300 - i * 9 - gi * 3) * DAY_MS).toISOString(),
    })).filter((m) => peopleById[m.userId]);
    return {
      id: g.id, name: g.name, motto: g.motto, joinType: g.joinType,
      banner: { shape: g.shape, colour: g.colour }, country: g.country,
      createdOn: new Date(Date.parse(SIM.now) - (320 - gi * 11) * DAY_MS).toISOString(),
      warsOn: g.id !== 'g_tiny', optUp: g.id === 'g_dawn', members, requests: [], kicksThisWeek: 0,
      keptBefore: g.keptBefore, weeksKept: 0, weeksKeptTotal: g.keptBefore, record: { w: 0, d: 0, l: 0 },
      scores: [], opponents: [], wars: [], activity: [],
    };
  });
}

/** One member's war row for a closed week (from weekly_activity and the snapshot's eligibility). */
function rowFor(person, snapshot, weekIndex, eventsByUser) {
  const evs = eventsByUser[person.id] || [];
  const weekStart = SIM.historyWeeks[weekIndex];
  const e = evs.find((x) => x.data.weekStart === weekStart);
  const prior = evs.filter((x) => x.data.weekStart < weekStart).map((x) => x.data.bigLiftIndex).filter((v) => v > 0);
  const weekEnd = `${addDays(weekStart, 7)}T12:00:00Z`;
  const recentFlag = weekIndex >= SIM.historyWeeks.length - 2 && snapshot.eligibility.underReview;
  if (!e) return { userId: person.id, kept: false, excused: false, accountAgeDays: daysOld(person.accountCreated, weekEnd), flagged: recentFlag, index: null, weightedSets: 0, history: prior };
  return {
    userId: person.id,
    kept: e.data.kept,
    excused: e.data.onHoliday || e.data.saverUsed,
    excusedWhy: e.data.onHoliday ? 'On holiday' : 'Used a streak saver',
    accountAgeDays: daysOld(person.accountCreated, weekEnd),
    flagged: recentFlag,
    index: e.data.bigLiftIndex,
    weightedSets: e.data.bigLiftSets || 0,
    history: prior,
  };
}

const avg4 = (scores) => {
  const s = scores.filter((x) => typeof x === 'number').slice(-4);
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 50;
};

/** Ecosystem job: settle 8 closed weeks of wars, every Monday 12:00 UTC. Returns new guilds. */
export function settleHistory(guilds, peopleById, snapshots, eventsByUser) {
  let gs = guilds.map((g) => ({ ...g, scores: [], opponents: [], wars: [], record: { w: 0, d: 0, l: 0 }, weeksKept: 0, weeksKeptTotal: g.keptBefore }));
  SIM.historyWeeks.forEach((weekStart, wi) => {
    const results = gs.map((g) => {
      const rows = g.members.map((m) => rowFor(peopleById[m.userId], snapshots[m.userId], wi, eventsByUser));
      return { g, score: warScore(rows) };
    });
    const byId = Object.fromEntries(results.map((r) => [r.g.id, r]));
    const outcome = {};
    for (let band = 0; band < 3; band += 1) {
      const inBand = results.filter((r) => bandFor(r.score.counted, r.g.optUp) === band);
      const plan = pairBand(inBand.map((r) => ({ id: r.g.id, avg4: avg4(r.g.scores), recent: r.g.opponents, eligible: r.score.status !== 'sat_out', warsOn: r.g.warsOn })));
      for (const [a, b] of plan.pairs) {
        const res = compareScores(byId[a].score, byId[b].score);
        outcome[a] = { opponent: b, oppScore: byId[b].score, result: res === 'a' ? 'win' : res === 'b' ? 'loss' : 'draw', realPairing: true };
        outcome[b] = { opponent: a, oppScore: byId[a].score, result: res === 'b' ? 'win' : res === 'a' ? 'loss' : 'draw', realPairing: true };
      }
      for (const id of plan.shadows) {
        const shadow = shadowScore(byId[id].g.scores);
        const s = byId[id].score;
        outcome[id] = { opponent: 'shadow', oppScore: { status: 'scored', total: shadow }, result: s.status === 'void' ? 'loss' : shadowResult(s.total, shadow), realPairing: plan.realPairing };
      }
    }
    gs = gs.map((g) => {
      const { score } = byId[g.id];
      const o = outcome[g.id];
      const keptWeek = score.status === 'scored' && objectiveMet(score.kept, score.counted);
      const inSeason = weekStart >= SIM.seasonStart;
      const war = { id: `war:${g.id}:${weekStart}`, weekStart, score, opponent: o ? o.opponent : null, oppScore: o ? o.oppScore : null, result: o ? o.result : (g.warsOn ? 'sat_out' : 'off'), objective: keptWeek };
      return {
        ...g,
        scores: [...g.scores, score.status === 'scored' ? score.total : null],
        opponents: o && o.opponent !== 'shadow' ? [o.opponent, ...g.opponents] : g.opponents,
        wars: [war, ...g.wars],
        record: o ? addResult(g.record, o.result) : g.record,
        weeksKept: g.weeksKept + (keptWeek && inSeason ? 1 : 0),
        weeksKeptTotal: g.weeksKeptTotal + (keptWeek ? 1 : 0),
      };
    });
  });
  return gs;
}

/** The live week's war row for one member (Monday to now). */
export function liveRow(person, snapshot, guild, eventsByUser, meLive) {
  const evs = eventsByUser[person.id] || [];
  const prior = evs.map((x) => x.data.bigLiftIndex).filter((v) => v > 0);
  const member = guild.members.find((m) => m.userId === person.id);
  const settleAt = `${SIM.weekStart}T12:00:00Z`;
  const joinedThisWeek = Boolean(member) && Date.parse(member.joinedOn) > Date.parse(settleAt);
  const live = person.id === ME.id ? meLive : person.live;
  return {
    userId: person.id,
    kept: live.qualifyingSoFar >= 2,
    soFar: live.qualifyingSoFar,
    excused: live.excused,
    excusedWhy: live.excusedWhy,
    accountAgeDays: daysOld(person.accountCreated, settleAt),
    flagged: snapshot.eligibility.underReview,
    joinedThisWeek: Boolean(joinedThisWeek),
    index: live.lifted ? live.idx : null,
    weightedSets: live.lifted ? 6 : 0,
    history: prior,
    muted: person.muted,
  };
}

export function meLiveWeek() {
  const qualifying = ME_THIS_WEEK.days.filter((d) => d.sets >= 3).length;
  return { qualifyingSoFar: qualifying, excused: false, excusedWhy: null, idx: ME_THIS_WEEK.idx, lifted: true };
}
