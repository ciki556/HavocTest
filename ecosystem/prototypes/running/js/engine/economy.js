// How running sessions count in the HAVOC economy, with the rules as designed and the Council's
// changes. Pure, no DOM. The starting profile is MADE UP (FAKE_PROFILE).
//
// Rules used (running-ideas.md 0.3 and 0.4, Council v2 decisions 9 to 12, rpg rules):
// - at most 60 active minutes a day count toward any reward
// - a day with a 20+ active-minute session is a `cardio20` day; 4 such days in a week keep the
//   END habit (+1.0 raw growth), inside the END weekly cap of 2.0
// - "Beat a ghost twice this week" is a weekly quest: +0.5 END, inside the quest cap of 2.0
// - Level comes from raw growth only: Level n to n+1 costs 2 + 0.1 x n
// - a 20+ active-minute day is a drop day; it shares the Training drop limit (3 a week)
// - a 20+ active-minute session counts as one workout for the kept week, at most 2 a week
//   (mock decision 9; the app needs Andrija's yes)
// - phone steps pay NO RP
// - bosses (The Strider, idea 4, not built): 1 active minute = 1 hit, on the daily curve of
//   bosses.md 4.1 (hits 1 to 40 full, 41 to 120 at half, so at most 80 volume hits) plus the
//   Rally hit (10): one daily cap of 90 for every evidence kind (Council decision 13)

export const ECONOMY_RULES = Object.freeze({
  dailyActiveCap: 60,
  cardioMinActive: 20,
  habitDays: 4,
  endHabit: 1.0,
  endCap: 2.0,
  ghostQuestWins: 2,
  ghostQuestGrowth: 0.5,
  questCap: 2.0,
  levelCostBase: 2,
  levelCostStep: 0.1,
  dropMinActive: 20,
  trainingDropsPerWeek: 3,
  keptWeekWorkouts: 2,
  keptWeekRunsMax: 2,
  rpPerSession: 0,
  bossHitsPerActiveMinute: 1,
  bossFullHits: 40,
  bossHalfUntil: 120,
  bossVolumeMax: 80,
  bossRallyHit: 10,
  bossDailyCap: 90,
});

// MADE UP: the person using the mock. Nothing here comes from a real account.
export const FAKE_PROFILE = Object.freeze({
  name: 'You (sample)',
  level: 12,
  levelProgress: 1.1,        // raw growth already inside Level 12
  endGrowthLogged: 0.5,      // END growth from logged workouts this week
  questGrowthOther: 0.5,     // growth from other quests this week
  workoutsThisWeek: 1,       // logged workouts with 3+ sets this week
  trainingDropsThisWeek: 1,  // Training drops already earned this week from workouts
  bossHitsToday: 0,          // raw volume hits from other evidence today (push-ups, squats)
  bossRallyToday: false,     // the Rally hit (10) is not taken today
  rp: 1840,
});

const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Monday 00:00 local of the week that holds ms. */
export function weekStart(ms) {
  const d = new Date(startOfDay(ms));
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return d.getTime();
}

const dayKey = (ms) => startOfDay(ms);

/** Active minutes per day after the daily cap. sessions: [{ startedAt, activeMinutes }]. */
export function cappedDays(sessions, rules = ECONOMY_RULES) {
  const days = new Map();
  sessions.forEach((s) => {
    const k = dayKey(s.startedAt);
    const prev = days.get(k) || { raw: 0, best: 0 };
    days.set(k, { raw: prev.raw + s.activeMinutes, best: Math.max(prev.best, s.activeMinutes) });
  });
  return new Map([...days].map(([k, v]) => [k, Object.freeze({ ...v, counted: Math.min(rules.dailyActiveCap, v.raw) })]));
}

/** Level and progress after adding raw growth. */
export function levelAfter(level, progress, growth, rules = ECONOMY_RULES) {
  let lv = level;
  let left = progress + growth;
  let cost = rules.levelCostBase + rules.levelCostStep * lv;
  while (left >= cost) { left -= cost; lv += 1; cost = rules.levelCostBase + rules.levelCostStep * lv; }
  return Object.freeze({ level: lv, progress: Math.round(left * 100) / 100, cost: Math.round(cost * 100) / 100 });
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * How many raw hits in a day reach the boss (bosses.md 4.1): 1 to 40 full, 41 to 120 at half,
 * nothing after. The same curve for every evidence kind. Plus the Rally hit, inside the cap of 90.
 */
export function bossCounted(rawHits, rally = false, rules = ECONOMY_RULES) {
  const raw = Math.max(0, rawHits);
  const full = Math.min(rules.bossFullHits, raw);
  const half = Math.max(0, Math.min(raw, rules.bossHalfUntil) - rules.bossFullHits) * 0.5;
  const volume = Math.min(rules.bossVolumeMax, Math.floor(full + half));
  return Math.min(rules.bossDailyCap, volume + (rally ? rules.bossRallyHit : 0));
}

/** The week so far, and today, for the screens. sessions carry { startedAt, activeMinutes, ghostWon }. */
export function weekLedger(sessions, now, profile = FAKE_PROFILE, rules = ECONOMY_RULES) {
  const from = weekStart(now);
  const week = sessions.filter((s) => s.startedAt >= from && s.startedAt <= now);
  const days = cappedDays(week, rules);
  const cardioDays = [...days.values()].filter((d) => d.best >= rules.cardioMinActive).length;
  const habit = cardioDays >= rules.habitDays ? rules.endHabit : 0;
  const ghostWins = week.filter((s) => s.ghostWon).length;
  const questRoom = Math.max(0, rules.questCap - profile.questGrowthOther);
  const quest = ghostWins >= rules.ghostQuestWins ? Math.min(questRoom, rules.ghostQuestGrowth) : 0;
  const endRoom = Math.max(0, rules.endCap - profile.endGrowthLogged);
  const endFromRunning = Math.min(endRoom, habit + quest);
  const dropDays = [...days.values()].filter((d) => d.best >= rules.dropMinActive).length;
  const dropRoom = Math.max(0, rules.trainingDropsPerWeek - profile.trainingDropsThisWeek);
  const runWorkouts = Math.min(rules.keptWeekRunsMax, week.filter((s) => s.activeMinutes >= rules.cardioMinActive).length);
  const today = days.get(dayKey(now)) || { raw: 0, counted: 0, best: 0 };
  const otherHits = bossCounted(profile.bossHitsToday, profile.bossRallyToday, rules);
  const runHits = today.counted * rules.bossHitsPerActiveMinute;
  const bossFromRuns = bossCounted(profile.bossHitsToday + runHits, profile.bossRallyToday, rules) - otherHits;
  return Object.freeze({
    sessions: week.length,
    activeMinutes: [...days.values()].reduce((s, d) => s + d.counted, 0),
    today: Object.freeze({ raw: today.raw, counted: today.counted, cap: rules.dailyActiveCap }),
    cardioDays, habitDays: rules.habitDays, habitKept: habit > 0,
    ghostWins, questDone: quest > 0, questGoal: rules.ghostQuestWins,
    endGrowth: round1(endFromRunning), endCap: rules.endCap, endUsedByLogs: profile.endGrowthLogged,
    level: levelAfter(profile.level, profile.levelProgress, endFromRunning, rules),
    drops: Math.min(dropDays, dropRoom), dropDays, dropRoom,
    keptWeek: Object.freeze({ workouts: profile.workoutsThisWeek, runs: runWorkouts, needed: rules.keptWeekWorkouts,
      kept: profile.workoutsThisWeek + runWorkouts >= rules.keptWeekWorkouts }),
    rp: rules.rpPerSession,
    bossHitsToday: bossFromRuns, bossCap: rules.bossDailyCap,
  });
}

/** What ONE session adds, given the sessions before it (for the summary screen). */
export function sessionGain(before, session, now, profile = FAKE_PROFILE, rules = ECONOMY_RULES) {
  const a = weekLedger(before, now, profile, rules);
  const b = weekLedger([...before, session], now, profile, rules);
  return Object.freeze({
    countedMinutes: b.today.counted - a.today.counted,
    capped: session.activeMinutes > b.today.counted - a.today.counted,
    cardioDay: b.cardioDays > a.cardioDays,
    endGrowth: round1(b.endGrowth - a.endGrowth),
    drop: b.drops > a.drops,
    keptWeekRun: b.keptWeek.runs > a.keptWeek.runs,
    keptWeekNow: b.keptWeek.kept && !a.keptWeek.kept,
    bossHits: b.bossHitsToday - a.bossHitsToday,
    levelUp: b.level.level > a.level.level,
    rp: 0,
    before: a, after: b,
  });
}
