/* HAVOC Stat Builder: the words on the character sheet (data only).
 * Anchors, quests, observations, short labels and plain-words lines.
 * Class names and lines live in bank.js (bank.classes) because the result carries them.
 * Source: ecosystem/docs/council/stats.md, decisions 9, 35, 36, 37, 38, 39, 44.
 * Classic script: sets globalThis.HavocStatCopy, and module.exports in Node. */
(function (root) {
  'use strict';

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(deepFreeze);
      Object.freeze(value);
    }
    return value;
  }

  const COPY = deepFreeze({
    version: '1.1.0',
    disclaimer: 'Self-reported starting stats. Not a fitness or medical test.',
    footer: 'Starting scale, v1. Not yet checked against real users.',
    copyFooter: 'Self-reported. havoc stat builder v1',
    firstRun: 'Your starting point',
    sides: { body: 'BODY', life: 'LIFE', unknown: '?' },

    // Decision 9: what a score means, in plain words. Keys are the score each line describes.
    anchors: {
      STR: { 30: 'Everyday lifting is sometimes hard.', 50: 'Handles daily loads. A few push-ups.', 70: 'Trains strength. 20+ push-ups or a lift near bodyweight.', 85: 'Very strong for your scale.' },
      END: { 30: 'Short efforts tire you fast.', 50: 'Moves most days. A 30-second plank.', 70: 'Regular cardio. 40+ minutes nonstop.', 85: 'Goes long and hard, an hour or more.' },
      MOB: { 30: 'Stiff. Reaching your shins is a stretch.', 50: 'Reaches your ankles. Squats with heels up.', 70: 'Touches the floor. Deep squat, heels down.', 85: 'Palms on the floor. Moves freely.' },
      AGI: { 30: 'Balance wobbles. Getting up from the floor needs help.', 50: 'Steady on one leg for a few seconds, eyes closed.', 70: 'Up from the floor with little help. Plays quick sports.', 85: 'Clean floor rise. 30 seconds balance, eyes closed.' },
      REC: { 30: 'Short sleep and little rest.', 50: 'Sleep is fine on some nights.', 70: 'Most nights 7+ hours. Rest days kept.', 85: 'Sleep and rest are a routine.' },
      DIS: { 30: 'Plans often slip.', 50: 'Plans hold about half the days.', 70: 'Most days go to plan. Habits last months.', 85: 'Almost every day goes to plan. Habits last a year.' },
      GRT: { 30: 'Setbacks often end things.', 50: 'Comes back after a break.', 70: 'Keeps going for months with no reward.', 85: 'Finishes hard things again and again.' },
      LOG: { 30: 'A few puzzles right, or none.', 50: 'More right than wrong.', 70: 'Most puzzles right.', 85: 'Nearly every puzzle right.' },
      CHA: { 30: 'Keeps to yourself. Groups go their own way.', 50: 'Talks to new people now and then.', 70: 'Starts conversations and gets groups moving.', 85: 'People follow your lead often.' },
      CRE: { 30: 'Ideas come slowly. You make little.', 50: 'Makes something now and then.', 70: 'Makes things often. Ideas come fast.', 85: 'Makes things constantly. People ask your eye.' }
    },

    // Decision 36: two quests per stat, no equipment. Ids are KEY.q1 and KEY.q2.
    quests: {
      'STR.q1': 'Push-up ladder: 3 days a week, as many sets of 3 as you can in 5 minutes. Knees are fine.',
      'STR.q2': '20 slow chair stands every day.',
      'END.q1': 'Walk or jog 20 minutes without stopping, 4 days a week.',
      'END.q2': 'Plank every day. Add 5 seconds each time.',
      'MOB.q1': '10 minutes of stretching after every workout or before bed.',
      'MOB.q2': 'Sit in a deep squat for 1 minute a day. Hold a door frame if you need to.',
      'AGI.q1': 'Brush your teeth standing on one leg. Switch legs each night.',
      'AGI.q2': 'Sit down on the floor and stand up 5 times a day. Use less help each week.',
      'REC.q1': 'Same bedtime, within 30 minutes, 5 nights a week.',
      'REC.q2': 'Put one full rest day in your week and keep it.',
      'DIS.q1': 'Pick one daily action under 20 minutes. Rule: never miss two days in a row.',
      'DIS.q2': 'Plan tomorrow the night before. Three tasks, no more.',
      'GRT.q1': "Pick one hard thing you've been putting off. 10 minutes of it every day.",
      'GRT.q2': 'Ask 3 people for honest feedback on something you made. Write down what repeats.',
      'LOG.q1': '15 minutes a day of chess, puzzles or maths problems.',
      'LOG.q2': 'Before any decision, write the options and the numbers down first.',
      'CHA.q1': 'Start 3 conversations with new people this week.',
      'CHA.q2': 'Record a 60-second explanation of something you know. Redo it 3 times.',
      'CRE.q1': 'Make one small thing every day for 14 days: a sketch, a recipe, a photo, or a list of 10 ideas.',
      'CRE.q2': 'Pick something you use every day. Write 5 ways to make it better.'
    },
    questNote: 'Run it for 30 days, then retake.',
    retakeNote: 'Retake every month or two to see what moved.',

    // Decision 37: {X} is a stat name, {side}/{other} a side name, {n} a number.
    observations: {
      claim_gap: 'Your trials for {X} came in under what you described, so the trials counted more.',
      body_leads: 'Your Body side leads by {n}. Your Life side has the most room to grow.',
      life_leads: 'Your Life side leads by {n}. Your Body side has the most room to grow.',
      str_mob: 'Strength leads Mobility by {n}. Ten minutes of stretching a day works on that gap.',
      rest_little: 'You show up a lot but rest little. Rest is part of training.',
      lift_little: 'You go long but lift little. Two short strength sessions a week would round you out.',
      follow_plan: 'You see the plan clearly. Following it is the next step.',
      unrated: '{X} has no score yet. It needs at least 2 answers that count.',
      start: 'This is where you start. Your stats grow as you train.'
    },

    // Decision 35: the answer check line, shown only when the level is not ok.
    checkLevel: {
      ok: null,
      mixed: "A few answers didn't line up, so the answers you described were trusted a little less.",
      low: "Some answers didn't line up. Retake when you can for a sharper sheet."
    },

    // The honesty flags in plain words, for "How this was worked out".
    flagWords: {
      'check.skip': 'You said you have never skipped a workout you meant to do.',
      'check.putoff': 'You said you never put anything off last month.',
      X1: 'Lots of workouts last month, but no habit has lasted past 2 weeks.',
      X2: 'An hour of hard cardio, but three floors of stairs need a stop.',
      X3: 'A long run, but under 10 minutes of hard breathing.',
      X4: 'No chair stands, but a near-clean rise from the floor.'
    },

    confidenceWords: { solid: 'solid', okay: 'okay', thin: 'thin' },
    kindWords: { puzzle: 'puzzle', trial: 'trial', fact: 'fact', situation: 'situation', self: 'feel' },
    exitWords: { na: 'Not possible for me', cant: "Can't do one yet", dontknow: "I don't know" },

    breakdown: {
      prior: 'Every stat starts from a small base of 35 (weight 0.5), so one or two answers cannot spike it.',
      gradeRule: 'S 85+, A 70+, B 50+, C 30+, D under 30. S needs a solid confidence and a clean answer check. A needs okay confidence or better.',
      confidenceRule: 'Confidence is how much of a stat you answered: solid 75%+, okay 50%+, thin under 50%. Fewer than 2 answers leaves it unrated.',
      pulled: 'more than 30 above your trials, so the extra counted half',
      claimGap: 'On Strength, Endurance, Mobility, Agility and Creativity, an answer more than 30 points above your trials keeps only half of the extra.',
      points: 'Most answers give 0 to 100 points. A wrong puzzle answer gives -33 and "I don\'t know" gives 0, so guessing does not pay.',
      flagsOne: 'One answer did not line up. On its own it changes nothing.',
      flagsSome: 'Nobody is perfect, and that is fine. These made described answers weigh a little less.',
      oneScale: 'One adult scale',
      notCalibrated: 'Starting scale, v1. Not yet checked against real users.'
    },

    // Short label per item, for "Change an answer" and the breakdown.
    labels: {
      'mob.toe': 'Toe reach', 'mob.shoulder': 'Shoulder reach', 'agi.balance': 'One-leg balance, eyes closed',
      'mob.squat': 'Deep squat hold', 'agi.floor': 'Floor sit and rise', 'str.chair': 'Chair stands in 30 s',
      'str.pushups': 'Push-ups', 'end.plank': 'Plank hold',
      'dis.planned': 'Planned days done', 'end.days': 'Days you move 20+ min', 'cha.new': 'New conversations',
      'log.seq': 'Number pattern', 'rec.sleep': 'Nights of 7+ hours', 'cre.made': 'Things you made',
      'str.pullups': 'Pull-ups in a row', 'grt.noreward': 'Longest work before payoff', 'mob.stretch': 'Stretch days a week',
      'dis.boring': 'Boring task due', 'agi.sport': 'Quick sports last month', 'log.syll': 'Running club puzzle',
      'cha.plan': 'Plan nobody picks up', 'rec.sore': 'Sore on a hard day', 'check.skip': 'Ever skipped a workout',
      'end.hard': 'Longest hard effort', 'grt.fail': 'After a failure', 'cre.burst': 'Bottle ideas in 60 s',
      'str.lift': 'Best squat or deadlift', 'dis.sessions': 'Workouts last 28 days', 'rec.rest': 'Rest days a week',
      'log.rate': 'Two taps puzzle', 'cha.groups': 'Things you organised', 'end.run': 'Farthest run',
      'grt.finished': 'Hard things finished', 'mob.stiff': 'Stiffness after sitting', 'cre.stuck': 'Stuck on a problem',
      'dis.habit': 'Longest habit', 'rec.bedtime': 'Same bedtime', 'log.pct': 'Plank percent puzzle',
      'str.carry': 'Groceries up the stairs', 'cha.explain': 'Times you taught someone', 'check.putoff': 'Put things off',
      'grt.hard': 'Hard things on purpose', 'end.stairs': 'Three floors of stairs', 'agi.trip': 'When you trip',
      'dis.noon': 'Plan falls apart at noon', 'cre.eye': 'Asked for your eye', 'rec.wake': 'After waking up',
      'log.cube': 'Painted cube puzzle', 'cha.upset': 'Friend is upset', 'grt.critic': 'Criticism of your work'
    },

    // Words the sheet must never use (decision 44). Tests scan this file and bank.js for them.
    banned: ['handicap', 'tested', 'verified', 'measured', 'accurate', 'validated', 'scientific', 'iq', 'percentile', 'body age', 'fitness age', 'lifespan', 'mortality', 'diagnos']
  });

  root.HavocStatCopy = COPY;
  if (typeof module !== 'undefined' && module.exports) module.exports = COPY;
})(typeof globalThis !== 'undefined' ? globalThis : this);
