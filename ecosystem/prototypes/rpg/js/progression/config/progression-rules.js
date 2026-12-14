// System 2 (Progression): every number the Progression engine uses (RPG verdict sections B, C, D, H).
// Plain data. The engine reads it; nothing else writes it.

export const RULES_VERSION = '1.0.0';

export const CORE = Object.freeze({
  qualifyingSets: 3,          // rule 7: a training day with 3+ logged sets
  keptWeekWorkouts: 2,        // rule 8: 2+ qualifying workouts in your local Mon-Sun
  workoutsPerDayCounted: 1,   // rule 9
});

export const STAT_VALUES = Object.freeze({
  max: 100,                   // rule 14
  unratedStart: 35,           // rule 12
  unratedEvidenceWeeks: 4,    // rule 12: "?" until 4 weeks with evidence
  diminishingDivisor: 50,     // rule 15: gain x 1 / (1 + value / 50)
});

export const LEVEL = Object.freeze({
  max: 100,                   // rule 16
  costBase: 2,                // Level n to n+1 costs 2 + 0.1 x n raw growth
  costStep: 0.1,
});

// Rule 18: at most 3 habit tracks, from this fixed list only. "task" is the daily_task key.
export const HABITS = Object.freeze([
  { task: 'sleep', stat: 'REC', label: 'Sleep 7+ hours' },
  { task: 'mobility10', stat: 'MOB', label: '10 minutes of mobility' },
  { task: 'balance10', stat: 'AGI', label: '10 minutes of balance or skill work' },
  { task: 'cardio20', stat: 'END', label: '20 minutes of cardio' },
  { task: 'puzzle15', stat: 'LOG', label: '15 minutes of puzzles, chess or maths' },
  { task: 'talk_new', stat: 'CHA', label: 'Talk to someone new, or call a friend' },
  { task: 'make15', stat: 'CRE', label: 'Make or sketch something for 15 minutes' },
].map(Object.freeze));

export const HABIT_RULES = Object.freeze({
  maxTracks: 3,
  keptHabitWeekDays: 4,       // ticked on 4 or more of the 7 days
});

// Rule 19: weekly raw gains per stat, with a weekly cap per stat.
export const WEEKLY = Object.freeze({
  STR: Object.freeze({ cap: 2.5, keptWithBigLifts: 1.0, bigLiftSets: 6, perPercentBest: 0.5, bestWindowWeeks: 8, jumpCap: 0.10, typoRatio: 1.5 }),
  END: Object.freeze({ cap: 2.0, volume: 1.0, volumeSets: 30, volumeDays: 2, habit: 1.0 }),
  MOB: Object.freeze({ cap: 1.5, habit: 1.5 }),
  AGI: Object.freeze({ cap: 1.5, habit: 1.5 }),
  REC: Object.freeze({ cap: 1.5, habit: 1.0, restWeek: 0.5 }),
  DIS: Object.freeze({ cap: 1.5, high: 1.5, highShare: 0.8, mid: 0.75, midShare: 0.5 }),
  GRT: Object.freeze({ cap: 2.0, comeback: 2.0, saverKept: 1.0, runStep: 1.0, runEvery: 4 }),
  LOG: Object.freeze({ cap: 1.0, habit: 1.0 }),
  CHA: Object.freeze({ cap: 1.0, habit: 1.0 }),
  CRE: Object.freeze({ cap: 1.0, habit: 1.0 }),
});

// Section D: quests (personal, Progression). Checked only from logged and ticked data.
export const QUESTS = Object.freeze({
  dailyOptions: 3,
  dailyPay: 0.2,
  weeklyCount: 3,
  weeklyPay: 0.5,
  seasonSteps: 8,
  seasonStepWeeks: 6,
  seasonStepPay: 1.0,
  weeklyCap: 2.0,             // rule 27: all quest growth, per week, on top of rule 19
});

// Daily quest pool. "check" names a test the engine runs on the day's logged/ticked data.
export const DAILY_POOL = Object.freeze([
  { id: 'd.biglift', stat: 'STR', title: 'Log 3 sets of a big lift', check: { kind: 'bigLiftSets', min: 3 }, rest: false },
  { id: 'd.volume', stat: 'END', title: 'Log a workout of 12+ sets', check: { kind: 'sets', min: 12 }, rest: false },
  { id: 'd.planday', stat: 'DIS', title: 'Train on a plan day', check: { kind: 'plannedWorkout' }, rest: false },
  { id: 'd.mobility', stat: 'MOB', title: 'Tick 10 minutes of mobility', check: { kind: 'tick', task: 'mobility10' }, rest: false },
  { id: 'd.balance', stat: 'AGI', title: 'Tick balance or skill work', check: { kind: 'tick', task: 'balance10' }, rest: false },
  { id: 'd.puzzle', stat: 'LOG', title: 'Tick 15 minutes of puzzles', check: { kind: 'tick', task: 'puzzle15' }, rest: false },
  { id: 'd.talk', stat: 'CHA', title: 'Talk to someone new, or call a friend', check: { kind: 'tick', task: 'talk_new' }, rest: false },
  { id: 'd.make', stat: 'CRE', title: 'Make or sketch something', check: { kind: 'tick', task: 'make15' }, rest: false },
  { id: 'd.rest', stat: 'REC', title: 'Tick sleep and water', check: { kind: 'ticks', tasks: ['sleep', 'water'] }, rest: true },
  { id: 'd.restmob', stat: 'MOB', title: 'Rest day: 10 minutes of mobility', check: { kind: 'tick', task: 'mobility10' }, rest: true },
].map(Object.freeze));

// Weekly pool. "days" asks are clamped to your plan days (rule 25: never more than your plan).
export const WEEKLY_POOL = Object.freeze([
  { id: 'w.keep', stat: 'GRT', title: 'Keep your week', check: { kind: 'qualifyingDays', min: 2 } },
  { id: 'w.plan', stat: 'DIS', title: 'Train every plan day', check: { kind: 'planDaysAll' } },
  { id: 'w.sets', stat: 'END', title: 'Log 30 sets this week', check: { kind: 'weekSets', min: 30 } },
  { id: 'w.sleep', stat: 'REC', title: 'Tick sleep on 4 days', check: { kind: 'weekTicks', task: 'sleep', min: 4 } },
  { id: 'w.best', stat: 'STR', title: 'Beat a big-lift best', check: { kind: 'liftBest' } },
  { id: 'w.rest', stat: 'REC', title: 'Take a full rest day', check: { kind: 'restDays', min: 1 } },
].map(Object.freeze));

// Season path: step k opens 6 weeks after step k-1 and needs this many kept weeks this season.
export const SEASON_PATH = Object.freeze([
  { step: 1, stat: 'GRT', keptWeeks: 3 },
  { step: 2, stat: 'DIS', keptWeeks: 7 },
  { step: 3, stat: 'END', keptWeeks: 12 },
  { step: 4, stat: 'REC', keptWeeks: 17 },
  { step: 5, stat: 'STR', keptWeeks: 22 },
  { step: 6, stat: 'MOB', keptWeeks: 27 },
  { step: 7, stat: 'GRT', keptWeeks: 32 },
  { step: 8, stat: 'DIS', keptWeeks: 38, title: 'season_path.step8' },
].map(Object.freeze));

// Ranked is unchanged (supabase/ranked-migration.sql ranked_rules()). Read only, for display.
export const RANKED_LADDER = Object.freeze({
  ladder: Object.freeze(['bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal']),
  lines: Object.freeze([0, 400, 900, 1800, 2450, 3000, 3350, 3750, 4000]),
});

// Section H: anti-cheat tiers. Flags come from logs only.
export const ELIGIBILITY = Object.freeze({
  competitiveAccountDays: 7,
  valuableAccountDays: 30,
  flags: Object.freeze({
    typoDrops: 3, typoWindowWeeks: 4,   // 3 typo drops in 4 weeks
    setCapHits: 1,                      // the 300-set cap hit
    fastRunSets: 20, fastGapSeconds: 15, // 20+ sets in a row under 15 s apart
    twinDays: 3,                        // same exercises, kg and reps as a guildmate on 3+ days
  }),
  clearAfterCleanDays: 28,
  appealAnswerDays: 7,
});
