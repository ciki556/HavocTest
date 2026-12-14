/* HAVOC Drop System: the numbers (PROTOTYPE, simulated data only).

   This file mirrors the server's future drop_rules() JSON (Drops verdict, rule 54).
   Every number the engine uses lives here. Nothing else in the prototype types a number
   that changes what a member earns.

   Where Drops lives: System 3 (Ecosystem). It READS activity and progression. It never
   writes to workouts, sets, tasks, RP, rank, streak, duels or XP (rules 8 to 10), and it
   never reads Stat Builder answers or scores (rule 9).

   Input events, read-only contract (rule 11). The engine accepts exactly these:
     training_day  {user, day, sets, exercises, families}     from set_logs + calendar_logs
                   families: { squat: 4, press: 5, ... } sets per family that day
     habit_day     {user, day, tasks}                          from daily_task_awards
                   tasks: ['sleep', 'water', 'steps']
     lift_best     {user, family, exercise, kg, reps, day}     e1RM is worked out here
     rank_reached  {user, season, rank}
     duel_finished {pair, season, both_finished, you, them, scoreYou, scoreThem}
                   (you/them/score are display extras the mockup needs for the card face)
     season_ended  {season, user_rank}
     week_closed   {user, week}            the weekly_activity row (contract activity-event/1)
     withdrawn     {user, day}             the sets or tasks behind a day were removed (rule 57)
   Week = Monday to Sunday on the member's own day (rule 12). Days are 'YYYY-MM-DD'.

   Mock choices that the verdict does not fix are marked MOCK CHOICE. */

export const PRINTS = Object.freeze(['common', 'rare', 'epic', 'legendary', 'mythic']);

export const PRINT_INFO = Object.freeze({
  common:    { word: 'Common',    code: 'C', notches: 1 },
  rare:      { word: 'Rare',      code: 'R', notches: 2 },
  epic:      { word: 'Epic',      code: 'E', notches: 3 },
  legendary: { word: 'Legendary', code: 'L', notches: 4 },
  mythic:    { word: 'Mythic',    code: 'M', notches: 5 }
});

export const RULES = Object.freeze({
  version: 'drops-rules/1 (prototype)',
  contractVersion: '1.0.0',   // rulesVersion written into havoc.ecosystem-reward/1

  /* C. earning */
  training: Object.freeze({ minSets: 6, minExercises: 2, maxPerWeek: 3 }),          // 13
  habit: Object.freeze({ required: Object.freeze(['sleep', 'water']), extra: 1 }),   // 14
  dayDropsPerWeek: 6,                                                                // 16
  weekly: Object.freeze({ minDropDays: 4 }),                                         // 17
  weekCap: 7,                                                                        // 18
  firstDropPrint: 'rare',                                                            // 22

  /* E. odds, as whole-number weights out of 10000 so the maths is exact */
  odds: Object.freeze({
    day: Object.freeze({ common: 7200, rare: 2100, epic: 600, legendary: 100 }),     // 27
    week: Object.freeze({ common: 0, rare: 7800, epic: 1800, legendary: 400 })       // 28
  }),
  bar: Object.freeze({ every: 10, atLeast: 'rare' }),                                // 29
  legendaryBy: 100,                                                                  // 30

  /* F. earned cards */
  moment: Object.freeze({ minReps: 3, maxReps: 10, maxJump: 0.10, perFamilyPerMonth: 1 }), // 33
  rankPrint: Object.freeze({                                                         // 34
    bronze: 'rare', silver: 'rare', gold: 'rare',
    platinum: 'epic', emerald: 'epic', diamond: 'epic',
    master: 'legendary', grandmaster: 'legendary', universal: 'legendary',
    olympian: 'mythic'
  }),
  momentPrint: 'epic',   // MOCK CHOICE: the verdict gives Moment cards no print; one is needed on the face
  rivalPrint: 'rare',    // MOCK CHOICE: same for Rival cards
  mythic: Object.freeze({ everPresentDays: 150, summitFrom: 'diamond' }),           // 36

  /* G. fuse */
  fuse: Object.freeze({ copies: 3, ladder: Object.freeze(['common', 'rare', 'epic', 'legendary']) }), // 39

  /* Swap: PARKED, mock only (rule 75.7) */
  swap: Object.freeze({
    prints: Object.freeze(['common', 'rare']), minAge: 18, minAccountDays: 30,
    perWeek: 3, needsPlacement: true
  })
});

export const RANKS = Object.freeze([
  'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond',
  'master', 'grandmaster', 'universal', 'olympian'
]);

/* The Rank set is Bronze to Universal (rule 42); Olympian is a Mythic on its own. */
export const RANK_SET = Object.freeze(RANKS.slice(0, 9));

export function printIndex(print) {
  return PRINTS.indexOf(print);
}
