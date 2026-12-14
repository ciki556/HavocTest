// Every boss number in one place (bosses.md, with the Council changes in council/v2-ecosystem.md).
// Pure data. The real app would read the same shape from a server function `boss_rules()`.

export const BOSS_RULES = Object.freeze({
  // Health = round to 2 significant figures (160 x fighters x D). Council decision 13.
  sharePerFighter: 160,
  difficulty: 0.9,
  expectedFighters: 40,          // the test group (made-up number)
  eventDays: 7,

  // The daily curve (bosses.md 4.1): 40 hits at full, then 80 at half, so at most 80 volume hits.
  fullHits: 40,
  halfHits: 80,
  halfWeight: 0.5,
  // One daily cap for every evidence kind, Rally included (Council decision 13).
  dailyCap: 90,
  volumeDaysPerEvent: 5,

  rally: 10,
  shieldWallRally: 15,          // bosses.md 2.6: Shield Wall makes Rally 15 for the rest of the event
  restTapsWithoutPlan: 2,
  // New accounts (under 7 days): volume counts up to 40 a day (bosses.md 5.2), Rally on top.
  // Council decision 15: "First week: your part is smaller while we get to know you."
  newAccountVolumeCap: 40,
  // An adapted move typed in ("a move I can do") counts for showing up and for looks
  // (Council decision 14). This many reps does the day's first objective.
  adaptedRepsToShowUp: 15,

  // Hit values (bosses.md section 1; the step unit is now the active minute).
  hitsPerRep: 1,
  plankSecondsPerHit: 5,
  hitsPerActiveMinute: 1,

  // Phases by share of health lost. weak = the move that hits harder (x1.5).
  phases: Object.freeze([
    { id: 1, name: 'Stone Skin', from: 0, to: 0.30, weak: 'pushup', line: 'The Titan walks. Every push-up cracks its chest.' },
    { id: 2, name: 'Rooted', from: 0.30, to: 0.60, weak: 'squat', line: 'It plants its feet. Only the ground shakes it.' },
    { id: 3, name: 'Iron Guard', from: 0.60, to: 0.85, weak: 'plank', line: 'It raises its arms and holds still. Stillness beats stillness.' },
    { id: 4, name: 'Last Stand', from: 0.85, to: 1.01, weak: null, line: 'It falls to one knee. Showing up counts double.' }
  ]),
  weakness: 1.5,
  lastStandRally: 2,

  // Community notches on the health bar (share of health lost).
  notches: Object.freeze([
    { at: 0.10, name: 'First Crack' },
    { at: 0.25, name: 'Shaken' },
    { at: 0.40, name: 'Repelled' },
    { at: 0.70, name: 'Wounded' },
    { at: 1.00, name: 'Defeated' }
  ]),
  tiers: Object.freeze([
    { id: 0, at: 0, name: 'Held', print: 'Common' },
    { id: 1, at: 0.40, name: 'Repelled', print: 'Rare' },
    { id: 2, at: 0.70, name: 'Wounded', print: 'Epic' },
    { id: 3, at: 1.00, name: 'Defeated', print: 'Legendary' }
  ]),

  // Days needed. Rest taps count for showing up; looks need a counted move (typed counts).
  daysForCardPrint: 3,
  daysForLooks: 3,
  longWeekDays: 5,
  fairShare: 160,

  // Stumble (bosses.md 7.4, Council: reads fighters joined, not hits).
  stumbleAfterDay: 2,
  stumbleBelowShare: 0.75,

  // Boards (Council): rank days shown up, never hits; only linked accounts 7+ days old.
  boardMinAccountDays: 7,
  pollSeconds: 10,

  // Camera (research-pose.md 2.2, 2.3, 3.2): starting values, to be tuned on real people.
  camera: Object.freeze({
    minFps: 12,
    slowFpsSeconds: 3,
    minRepMs: { pushup: 500, squat: 700 },
    avgRepMs: { pushup: 600, squat: 800 },
    maxRepsPerSet: 200,
    maxSetMinutes: 10
  })
});

export const MOVES = Object.freeze({
  squat: { id: 'squat', name: 'Squat', unit: 'reps' },
  pushup: { id: 'pushup', name: 'Push-up', unit: 'reps' },
  plank: { id: 'plank', name: 'Plank', unit: 'seconds' },
  adapted: { id: 'adapted', name: 'A move I can do', unit: 'reps' }
});

export const KINDS = Object.freeze({
  camera: 'Camera-counted',
  logged: 'Logged',
  self: 'Typed in',
  simulated: 'Simulated'
});
