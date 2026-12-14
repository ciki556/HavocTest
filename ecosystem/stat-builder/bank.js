/* HAVOC Stat Builder: the question bank (data only).
 * 50 screens: 48 scored items + 2 checks. Item ids never change.
 * Any change to wording, options or points bumps BANK.version.
 * Source: ecosystem/docs/council/stats.md, FINAL DECISIONS B and C.
 * Classic script: sets globalThis.HavocStatBank, and module.exports in Node. */
(function (root) {
  'use strict';

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(deepFreeze);
      Object.freeze(value);
    }
    return value;
  }

  // [id, label, points] or [id, label, points, extra]
  function scale(rows) {
    return rows.map(function (r) {
      return Object.assign({ id: r[0], label: r[1], points: r[2] }, r[3] || {});
    });
  }
  // Options that carry a number (scored through anchors): [id, label, value]
  function valued(rows) {
    return rows.map(function (r) { return { id: r[0], label: r[1], value: r[2] }; });
  }
  // Puzzle options: [id, label, correct?]
  function puzzle(rows) {
    return rows.map(function (r) { return { id: r[0], label: r[1], correct: r[2] === true }; });
  }
  function anchors(pairs) {
    return pairs.map(function (p) { return { at: p[0], points: p[1] }; });
  }

  const NA = { id: 'na', label: 'Not possible for me' };
  const CANT = { id: 'cant', label: "Can't do one yet" };
  const DONT_KNOW = { id: 'dontknow', label: "I don't know" };
  function na(label) { return { id: 'na', label: label }; }

  const HURT = 'Stop if anything hurts.';
  const PUZZLE_HELP = 'No calculator, no searching. First instinct counts.';
  const COUNT_HELP = 'A rough count is fine. Go with your best guess.';

  const STATS = [
    { key: 'STR', name: 'Strength', fullName: 'Strength', domain: 'body', className: 'Juggernaut', prop: 'floorbar' },
    { key: 'END', name: 'Endurance', fullName: 'Endurance (muscle, heart and lungs)', domain: 'body', className: 'Ranger', prop: 'kettlebells' },
    { key: 'MOB', name: 'Mobility', fullName: 'Mobility (joints and flexibility)', domain: 'body', className: 'Monk', prop: 'mat' },
    { key: 'AGI', name: 'Agility', fullName: 'Agility (balance, coordination, quickness)', domain: 'body', className: 'Striker', prop: 'pullup' },
    { key: 'REC', name: 'Recovery', fullName: 'Recovery (sleep and rest)', domain: 'body', className: 'Phoenix', prop: 'bench' },
    { key: 'DIS', name: 'Discipline', fullName: 'Discipline', domain: 'life', className: 'Machine', prop: 'rack' },
    { key: 'GRT', name: 'Grit', fullName: 'Grit', domain: 'life', className: 'Tank', prop: 'plates' },
    { key: 'LOG', name: 'Logic', fullName: 'Logic', domain: 'life', className: 'Strategist', prop: 'dumbbells' },
    { key: 'CHA', name: 'Charisma', fullName: 'Charisma', domain: 'life', className: 'Captain', prop: 'benchpress' },
    { key: 'CRE', name: 'Creativity', fullName: 'Creativity', domain: 'life', className: 'Idea Smith', prop: 'curls' }
  ];

  // The result must carry the class name and line, and score() takes only
  // (bank, config, answers, context, meta), so the class words live here.
  const CLASSES = {
    STR: { name: 'Juggernaut', line: 'Moves heavy things. Strength leads.' },
    END: { name: 'Ranger', line: 'Goes long. Keeps going when others stop.' },
    MOB: { name: 'Monk', line: 'Moves freely. Joints go where you ask.' },
    AGI: { name: 'Striker', line: 'Quick and steady on your feet.' },
    REC: { name: 'Phoenix', line: 'Bounces back. Rests well, returns ready.' },
    DIS: { name: 'Machine', line: 'Shows up. Does what was planned.' },
    GRT: { name: 'Tank', line: 'Takes the hit and keeps going.' },
    LOG: { name: 'Strategist', line: 'Thinks it through. Patterns come easily.' },
    CHA: { name: 'Captain', line: 'People listen, and people follow.' },
    CRE: { name: 'Idea Smith', line: 'Makes things. Ideas come fast.' },
    vanguard: { name: 'Vanguard', line: 'Even build. No weak side, no single lead yet.' },
    unwritten: { name: 'Unwritten', line: 'Not enough answers to name a class yet.' }
  };

  const INTERSTITIAL = {
    id: 'trials.intro',
    title: 'TRIALS',
    body: 'A chair and 2 metres (6 feet) of clear floor. Stop if anything hurts. This is not a medical test.'
  };

  // answerType: 'option' (pick one) or 'number' (typed, counted or timed).
  // format: how the screen reads (choice, range, frequency, experience, self,
  //         situational, puzzle, timed, count).
  // pairs: contradiction rules this item takes part in (see scoring-config.js).
  const ITEMS = [
    // ---------- Trials block (fixed order T1-T8) ----------
    {
      id: 'mob.toe', stat: 'MOB', kind: 'trial', format: 'choice', answerType: 'option',
      prompt: 'Stand with your feet together and legs straight. Reach down slowly. How far do you get?',
      help: 'Go slowly, no bouncing. ' + HURT,
      options: scale([
        ['knees', 'Knees or above', 10], ['shins', 'Shins', 35], ['ankles', 'Ankles', 60],
        ['fingertips', 'Fingertips touch the floor', 85], ['palms', 'Palms flat on the floor', 100]
      ]),
      exits: [NA]
    },
    {
      id: 'mob.shoulder', stat: 'MOB', kind: 'trial', format: 'choice', answerType: 'option',
      prompt: 'Reach one hand over your shoulder and the other up your back. Try to touch fingers. Feel it, don\'t look. Do both sides; pick your harder side.',
      help: 'Reach gently. No pulling. ' + HURT,
      options: scale([
        ['gap_big', 'Gap bigger than a hand', 15], ['gap_small', 'Gap smaller than a hand', 45],
        ['touch', 'Fingertips touch', 75], ['overlap', 'Fingers overlap', 100]
      ]),
      exits: [NA]
    },
    {
      id: 'agi.balance', stat: 'AGI', kind: 'trial', format: 'timed', answerType: 'number',
      prompt: 'Stand near a wall. One leg, arms crossed, eyes closed. Stop when your foot touches down or your eyes open. Harder leg counts.',
      help: 'Stand within arm\'s reach of a wall or a counter, with clear floor around you. ' + HURT,
      input: { min: 0, max: 30, step: 1, unit: 's' },
      timer: { mode: 'stopwatch', beepEvery: 5, stopAt: 30, label: 'Start timer' },
      anchors: anchors([[0, 0], [3, 15], [5, 30], [10, 55], [20, 80], [30, 100]]),
      scale: 'age',
      exits: [CANT, NA]
    },
    {
      id: 'mob.squat', stat: 'MOB', kind: 'trial', format: 'choice', answerType: 'option',
      prompt: 'Squat as low as you can, feet flat, and hold for 30 seconds.',
      help: 'Hold on to something steady if you need to. ' + HURT,
      options: scale([
        ['cant_low', "Can't get low", 10], ['heels_lift', 'Low, but heels lift', 30],
        ['holding', 'Heels down, holding on to something', 55], ['under_30', 'Heels down, no help, under 30 s', 75],
        ['full_30', 'Heels down, no help, the full 30 s', 100]
      ]),
      exits: [NA]
    },
    {
      id: 'agi.floor', stat: 'AGI', kind: 'trial', format: 'count', answerType: 'option',
      prompt: 'Sit down on the floor cross-legged, then stand back up. Try not to use your hands, knees or arms. How many times did something help?',
      help: 'Only try this if you can get up from the floor on your own. Clear space around you first. ' + HURT,
      options: scale([
        ['couldnt', "Couldn't do it", 0], ['helps_4', '4 or more', 30], ['helps_2_3', '2-3', 55],
        ['helps_1', '1', 75], ['none_wobble', 'None, with a wobble', 90], ['none_clean', 'None, clean', 100]
      ]),
      pairs: ['X4'],
      exits: [NA]
    },
    {
      id: 'str.chair', stat: 'STR', kind: 'trial', format: 'timed', answerType: 'number',
      prompt: 'Sit on a chair, arms crossed. Stand up fully and sit back down as many times as you can in 30 seconds.',
      help: 'Use a steady chair against a wall. ' + HURT,
      input: { min: 0, max: 60, step: 1, unit: 'reps' },
      timer: { mode: 'countdown', seconds: 30, label: 'Start 30 s' },
      anchors: anchors([[0, 0], [8, 20], [12, 45], [15, 60], [18, 75], [22, 90], [26, 100]]),
      scale: 'age', pairs: ['X4'],
      exits: [CANT, NA]
    },
    {
      id: 'str.pushups', stat: 'STR', kind: 'trial', format: 'count', answerType: 'number',
      prompt: 'As many push-ups as you can with good form. Knees on the floor is fine; say which.',
      help: 'Body in a straight line, chest close to the floor. Knee push-ups count half. ' + HURT,
      input: { min: 0, max: 200, step: 1, unit: 'reps' },
      variants: [{ id: 'full', label: 'Full' }, { id: 'knees', label: 'Knees' }],
      anchors: anchors([[0, 0], [1, 15], [5, 30], [10, 45], [20, 65], [30, 80], [40, 90], [50, 100]]),
      scale: 'strength',
      exits: [CANT, NA]
    },
    {
      id: 'end.plank', stat: 'END', kind: 'trial', format: 'timed', answerType: 'number',
      prompt: 'Rest a minute first. Then hold a forearm plank, body straight, as long as you can.',
      help: 'Put the phone on the floor and tap the big number to stop. ' + HURT,
      input: { min: 0, max: 900, step: 1, unit: 's' },
      rest: { seconds: 60, skippable: true },
      timer: { mode: 'stopwatch', tapToStop: true, label: 'Start timer' },
      anchors: anchors([[0, 0], [15, 15], [30, 35], [60, 60], [90, 75], [120, 85], [180, 95], [240, 100]]),
      scale: 'age',
      exits: [CANT, NA]
    },

    // ---------- The other 42 (fixed order) ----------
    {
      id: 'dis.planned', stat: 'DIS', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In the last 14 days, on how many days did you do what you planned for that day?',
      help: COUNT_HELP,
      options: scale([['d0_2', '0-2', 10], ['d3_5', '3-5', 30], ['d6_8', '6-8', 55], ['d9_11', '9-11', 75], ['d12_14', '12-14', 100]])
    },
    {
      id: 'end.days', stat: 'END', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In a normal week, on how many days do you move for 20 minutes or more without stopping? Walking counts.',
      help: COUNT_HELP,
      options: scale([['d0', '0', 5], ['d1', '1', 25], ['d2', '2', 45], ['d3_4', '3-4', 70], ['d5_6', '5-6', 90], ['d7', '7', 100]]),
      exits: [NA]
    },
    {
      id: 'cha.new', stat: 'CHA', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 14 days, how many conversations did you start with someone new?',
      help: COUNT_HELP,
      options: scale([['c0', '0', 10], ['c1', '1', 35], ['c2_3', '2-3', 60], ['c4_6', '4-6', 80], ['c7', '7+', 100]])
    },
    {
      id: 'log.seq', stat: 'LOG', kind: 'puzzle', format: 'puzzle', answerType: 'option',
      prompt: 'What comes next? 3, 5, 9, 17, 33, ...',
      help: PUZZLE_HELP, shuffle: true,
      options: puzzle([['o49', '49'], ['o57', '57'], ['o65', '65', true], ['o66', '66']]),
      exits: [DONT_KNOW]
    },
    {
      id: 'rec.sleep', stat: 'REC', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In the last 7 nights, on how many did you sleep 7 hours or more?',
      help: COUNT_HELP,
      options: scale([['n0_1', '0-1', 10], ['n2_3', '2-3', 35], ['n4_5', '4-5', 60], ['n6', '6', 85], ['n7', '7', 100]])
    },
    {
      id: 'cre.made', stat: 'CRE', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 3 months, how many things did you make from scratch? Anything counts: a drawing, a song, a recipe, a video, code, a build, an outfit.',
      help: COUNT_HELP,
      options: scale([['m0', '0', 10], ['m1_2', '1-2', 40], ['m3_5', '3-5', 65], ['m6_9', '6-9', 85], ['m10', '10+', 100]])
    },
    {
      id: 'str.pullups', stat: 'STR', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'The most pull-ups or chin-ups you can do in a row right now?',
      help: 'Count only full reps, chin over the bar.',
      options: valued([['p0', '0', 0], ['p1', '1', 1], ['p2_4', '2-4', 3], ['p5_8', '5-8', 6], ['p9_12', '9-12', 10], ['p13', '13+', 15]]),
      anchors: anchors([[0, 5], [1, 40], [3, 60], [6, 78], [10, 90], [15, 100]]),
      scale: 'strength',
      exits: [na('Nothing to hang from, or not possible for me')]
    },
    {
      id: 'grt.noreward', stat: 'GRT', kind: 'fact', format: 'experience', answerType: 'option',
      prompt: 'The longest you kept working on something before it paid off in any way:',
      help: 'Think of anything: a skill, a job, a project, training.',
      options: scale([['days', 'A few days', 15], ['weeks', 'A few weeks', 35], ['m1_6', '1-6 months', 60], ['m6_12', '6-12 months', 80], ['y1', 'Over a year', 100]])
    },
    {
      id: 'mob.stretch', stat: 'MOB', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In a normal week, on how many days do you stretch or do mobility work for 10 minutes or more?',
      help: COUNT_HELP,
      options: scale([['d0', '0', 10], ['d1', '1', 35], ['d2_3', '2-3', 60], ['d4_5', '4-5', 85], ['d6_7', '6-7', 100]]),
      exits: [NA]
    },
    {
      id: 'dis.boring', stat: 'DIS', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: 'A boring but important task is due in two weeks. What do you actually do?',
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['wait', "Leave it until it's urgent", 15], ['slide', 'Start it early, then let it slide', 35], ['big_push', 'Do it all in one push near the end', 55], ['split_up', 'Do a first small piece this week', 85]])
    },
    {
      id: 'agi.sport', stat: 'AGI', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In the last month, how many times did you play a sport or game with sprinting, jumping or quick changes of direction?',
      help: COUNT_HELP,
      options: scale([['t0', '0', 10], ['t1_2', '1-2', 35], ['t3_5', '3-5', 60], ['t6_11', '6-11', 85], ['t12', '12+', 100]]),
      exits: [NA]
    },
    {
      id: 'log.syll', stat: 'LOG', kind: 'puzzle', format: 'puzzle', answerType: 'option',
      prompt: 'No one in the running club is lazy. Some swimmers are lazy. What must be true?',
      help: PUZZLE_HELP, shuffle: true,
      options: puzzle([
        ['some_not_club', 'Some swimmers are not in the running club', true], ['no_swimmers', 'No swimmers are in the running club'],
        ['some_runners_swim', 'Some runners are swimmers'], ['lazy_swim', 'Everyone who is lazy swims']
      ]),
      exits: [DONT_KNOW]
    },
    {
      id: 'cha.plan', stat: 'CHA', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: 'You suggest a plan to a group and nobody picks it up. You:',
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['drop_it', 'Drop it and go with their plan', 30], ['louder', 'Repeat it until someone listens', 25], ['ask_each', 'Ask what they want, then adjust', 85], ['alone', 'Do your plan on your own instead', 40]])
    },
    {
      id: 'rec.sore', stat: 'REC', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: "You're sore and tired, and a hard session is planned for today. You:",
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['full_anyway', 'Do it at full effort anyway', 30], ['skip_bad', 'Skip it, then feel guilty', 35], ['skip_rest', 'Skip it and rest all day', 65], ['easy_version', 'Go easy, or move it a day', 85]])
    },
    {
      id: 'check.skip', stat: null, kind: 'check', format: 'experience', answerType: 'option',
      prompt: "Have you ever skipped a workout or exercise you meant to do, just because you didn't feel like it?",
      help: 'There is no wrong answer here.',
      options: [
        { id: 'never', label: 'Never' }, { id: 'once_twice', label: 'Once or twice' },
        { id: 'many', label: 'Many times' }, { id: 'no_plans', label: "I've never planned workouts" }
      ]
    },
    {
      id: 'end.hard', stat: 'END', kind: 'fact', format: 'experience', answerType: 'option',
      prompt: 'In the last 3 months, the longest you kept going while breathing too hard to sing (running, cycling, swimming, dancing, a sport):',
      help: 'One go, without a long stop.',
      options: scale([['none', 'Not at all', 5], ['u10', 'Under 10 minutes', 25], ['m10_19', '10-19 minutes', 45], ['m20_39', '20-39 minutes', 65], ['m40_59', '40-59 minutes', 85], ['m60', '60 minutes or more', 100]]),
      pairs: ['X2', 'X3'],
      exits: [NA]
    },
    {
      id: 'grt.fail', stat: 'GRT', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: 'Something you worked on failed: rejected, lost, a bad result. You usually:',
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['quit', 'Stop doing that thing for good', 15], ['long_break', 'Take a long break from it', 35], ['feel_bad_retry', 'Feel bad, then try again', 65], ['work_out_why', 'Work out why, then retry', 85]])
    },
    {
      id: 'cre.burst', stat: 'CRE', kind: 'trial', format: 'count', answerType: 'number',
      prompt: 'Uses for an empty plastic bottle. Say each one out loud and tap once per idea. 60 seconds.',
      help: 'Any idea counts, even silly ones. You can also set the number by hand.',
      input: { min: 0, max: 40, step: 1, unit: 'ideas' },
      timer: { mode: 'countdown', seconds: 60, counter: true, label: 'Start 60 s' },
      anchors: anchors([[0, 0], [3, 25], [6, 50], [9, 70], [12, 85], [15, 100]]),
      exits: [na("Can't do this now")]
    },
    {
      id: 'str.lift', stat: 'STR', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'Your best squat or deadlift in the last 3 months, one clean rep, compared with your bodyweight:',
      help: 'Bar plus plates, compared with what you weigh. A best guess is fine.',
      options: valued([['under_half', 'Under half', 0.4], ['half_bw', 'Half to bodyweight', 0.75], ['bw1_1_5', '1 to 1.5 times', 1.25], ['bw1_5_2', '1.5 to 2 times', 1.75], ['bw2', '2 times or more', 2.1]]),
      anchors: anchors([[0.4, 30], [0.75, 50], [1.25, 70], [1.75, 88], [2.1, 100]]),
      scale: 'strength',
      exits: [na("I don't lift weights")]
    },
    {
      id: 'dis.sessions', stat: 'DIS', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 28 days, how many workouts did you do on purpose? 20 minutes or more, any kind.',
      help: COUNT_HELP,
      options: scale([['s0', '0', 5], ['s1_3', '1-3', 25], ['s4_7', '4-7', 50], ['s8_11', '8-11', 70], ['s12_15', '12-15', 85], ['s16', '16+', 100]]),
      pairs: ['X1'],
      exits: [na("Training isn't possible for me right now")]
    },
    {
      id: 'rec.rest', stat: 'REC', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'Do you train hard? If you do, how many full rest or easy days do you take in a normal week?',
      help: 'If you do not train hard, pick the answer under the list.',
      options: scale([['r0', '0', 20], ['r1', '1', 60], ['r2_3', '2-3', 100], ['r4', '4 or more', 80]]),
      exits: [na("I don't train hard yet")]
    },
    {
      id: 'log.rate', stat: 'LOG', kind: 'puzzle', format: 'puzzle', answerType: 'option',
      prompt: 'One tap fills a tank in 6 hours. A second tap fills it in 3 hours. With both open, how long does it take?',
      help: PUZZLE_HELP, shuffle: true,
      options: puzzle([['h2', '2 hours', true], ['h4_5', '4.5 hours'], ['h3', '3 hours'], ['h1_5', '1.5 hours']]),
      exits: [DONT_KNOW]
    },
    {
      id: 'cha.groups', stat: 'CHA', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 3 months, how many times did you organise something for a group (a game, a trip, a training session, an event) that people came to?',
      help: COUNT_HELP,
      options: scale([['g0', '0', 10], ['g1', '1', 45], ['g2_3', '2-3', 70], ['g4', '4+', 100]])
    },
    {
      id: 'end.run', stat: 'END', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'The farthest you ran or jogged without stopping in the last 3 months:',
      help: 'Treadmill counts. A best guess is fine.',
      options: scale([['none', "I haven't run", 10], ['u1', 'Under 1 km, 0.6 mi', 25], ['k1_3', '1-3 km, 0.6-2 mi', 45], ['k3_5', '3-5 km, 2-3 mi', 65], ['k5_10', '5-10 km, 3-6 mi', 85], ['k10', 'Over 10 km, 6 mi', 100]]),
      pairs: ['X3'],
      exits: [na("Running isn't possible for me")]
    },
    {
      id: 'grt.finished', stat: 'GRT', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 12 months, how many times did you finish something hard that you could easily have quit?',
      help: COUNT_HELP,
      options: scale([['never', 'Never', 15], ['once', 'Once', 50], ['t2_3', '2-3 times', 75], ['t4', '4 or more', 100]])
    },
    {
      id: 'mob.stiff', stat: 'MOB', kind: 'self', format: 'self', answerType: 'option',
      prompt: 'After sitting for an hour, how do your hips and back feel when you stand up?',
      help: 'Think of a normal day.',
      options: scale([['very_stiff', 'Very stiff', 15], ['bit_stiff', 'A bit stiff', 35], ['mostly_fine', 'Mostly fine', 55], ['loose', 'Loose', 70]]),
      exits: [NA]
    },
    {
      id: 'cre.stuck', stat: 'CRE', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: "You're stuck on a problem and your usual way isn't working. You:",
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['same_way', 'Keep pushing the same way, harder', 20], ['ask_answer', 'Ask someone for the answer', 40], ['leave_it', 'Leave it and hope it sorts out', 15], ['new_angle', 'Come at it from a new angle', 85]])
    },
    {
      id: 'dis.habit', stat: 'DIS', kind: 'fact', format: 'experience', answerType: 'option',
      prompt: 'Your longest-running habit ever (training, study, practice, any daily routine) lasted:',
      help: 'Count it until the first long break.',
      options: scale([['u2w', 'Under 2 weeks', 10], ['w2_8', '2-8 weeks', 35], ['m2_6', '2-6 months', 60], ['m6_12', '6-12 months', 80], ['y1', 'Over a year', 100]]),
      pairs: ['X1']
    },
    {
      id: 'rec.bedtime', stat: 'REC', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In the last 7 days, on how many days did you go to bed within the same hour?',
      help: COUNT_HELP,
      options: scale([['b0_2', '0-2', 15], ['b3_4', '3-4', 45], ['b5_6', '5-6', 75], ['b7', '7', 100]])
    },
    {
      id: 'log.pct', stat: 'LOG', kind: 'puzzle', format: 'puzzle', answerType: 'option',
      prompt: 'A plank goes from 40 seconds to 50 seconds. By what percent did it grow?',
      help: PUZZLE_HELP, shuffle: true,
      options: puzzle([['p10', '10%'], ['p20', '20%'], ['p25', '25%', true], ['p50', '50%']]),
      exits: [DONT_KNOW]
    },
    {
      id: 'str.carry', stat: 'STR', kind: 'self', format: 'self', answerType: 'option',
      prompt: 'Carrying a heavy bag of groceries up a flight of stairs is:',
      help: 'Think of a normal day.',
      options: scale([['very_hard', 'Very hard', 15], ['hard', 'Hard', 35], ['fine', 'Fine', 55], ['easy', 'Easy', 70]]),
      exits: [NA]
    },
    {
      id: 'cha.explain', stat: 'CHA', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 3 months, how many times did you teach someone something (a game, a recipe, an exercise, a skill) and they could then do it?',
      help: COUNT_HELP,
      options: scale([['e0', '0', 10], ['e1_2', '1-2', 45], ['e3_5', '3-5', 75], ['e6', '6+', 100]])
    },
    {
      id: 'check.putoff', stat: null, kind: 'check', format: 'frequency', answerType: 'option',
      prompt: 'In the last month, did you put off something you knew you should do?',
      help: 'There is no wrong answer here.',
      options: [{ id: 'never', label: 'Never' }, { id: 'once_twice', label: 'Once or twice' }, { id: 'often', label: 'Often' }]
    },
    {
      id: 'grt.hard', stat: 'GRT', kind: 'fact', format: 'range', answerType: 'option',
      prompt: 'In the last 3 months, how many times did you do something hard on purpose that nobody asked you to (a long run or hike, a tough talk, a new class)?',
      help: COUNT_HELP,
      options: scale([['h0', '0', 10], ['h1_2', '1-2', 40], ['h3_5', '3-5', 65], ['h6_10', '6-10', 85], ['h11', '11+', 100]])
    },
    {
      id: 'end.stairs', stat: 'END', kind: 'self', format: 'self', answerType: 'option',
      prompt: 'Walking up three floors of stairs at a normal pace, your breathing:',
      help: 'Think of a normal day.',
      options: scale([['stop', 'I have to stop on the way', 10], ['out_of_breath', 'Out of breath at the top', 30], ['harder_fine', 'A bit harder, but fine', 55], ['barely', 'I barely notice', 70]]),
      pairs: ['X2'],
      exits: [NA]
    },
    {
      id: 'agi.trip', stat: 'AGI', kind: 'self', format: 'self', answerType: 'option',
      prompt: 'When you trip on a step or on uneven ground, you usually:',
      help: 'Think of the last few times.',
      options: scale([['fall', 'Fall', 10], ['stumble', 'Stumble a lot before I catch myself', 30], ['catch_quick', 'Catch myself quickly', 55], ['barely', 'Barely break stride', 70]]),
      exits: [NA]
    },
    {
      id: 'dis.noon', stat: 'DIS', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: 'Your plan for the day falls apart at noon. You:',
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['write_off', 'Write off the rest of the day', 15], ['double_tomorrow', 'Promise to do double tomorrow', 35], ['tonight', 'Do all of it tonight, even late', 60], ['short_version', 'Do just the key part, shorter', 85]])
    },
    {
      id: 'cre.eye', stat: 'CRE', kind: 'fact', format: 'frequency', answerType: 'option',
      prompt: 'In the last 3 months, how many times did someone ask you to pick, fix or judge how something looks (a photo, an outfit, a room, a design)?',
      help: COUNT_HELP,
      options: scale([['never', 'Never', 15], ['once', 'Once', 40], ['few', '2-3 times', 70], ['often', '4 or more times', 100]])
    },
    {
      id: 'rec.wake', stat: 'REC', kind: 'self', format: 'self', answerType: 'option',
      prompt: '30 minutes after waking up, you usually feel:',
      help: 'Think of a normal week.',
      options: scale([['exhausted', 'Exhausted', 10], ['groggy', 'Groggy', 30], ['okay', 'Okay', 55], ['fresh', 'Fresh', 70]])
    },
    {
      id: 'log.cube', stat: 'LOG', kind: 'puzzle', format: 'puzzle', answerType: 'option',
      prompt: 'A cube is painted on every side, then cut into 27 equal small cubes. How many small cubes have paint on exactly one side?',
      help: PUZZLE_HELP, shuffle: true,
      options: puzzle([['c6', '6', true], ['c8', '8'], ['c9', '9'], ['c12', '12']]),
      exits: [DONT_KNOW]
    },
    {
      id: 'cha.upset', stat: 'CHA', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: 'A friend is upset by something you said. You:',
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['wait', 'Wait for it to blow over', 30], ['explain_right', 'Explain why you were right', 20], ['ask_hurt', 'Ask what hurt, own that part', 85], ['apologise_all', 'Say sorry for all of it, fast', 45]])
    },
    {
      id: 'grt.critic', stat: 'GRT', kind: 'situation', format: 'situational', answerType: 'option',
      prompt: 'Someone criticises your work. You:',
      help: 'Pick what you really do, not what you wish you did.', shuffle: true,
      options: scale([['ruins', 'It ruins my day', 15], ['ignore', 'I brush it off', 30], ['take_useful', "I keep what's useful", 70], ['ask_more', 'I ask them for more', 85]])
    }
  ];

  const TRIALS_ORDER = ['mob.toe', 'mob.shoulder', 'agi.balance', 'mob.squat', 'agi.floor', 'str.chair', 'str.pushups', 'end.plank'];
  const ORDER = ITEMS.map(function (i) { return i.id; }).filter(function (id) { return TRIALS_ORDER.indexOf(id) === -1; });

  const BANK = deepFreeze({
    version: '1.1.0',
    locale: 'en',
    stats: STATS,
    classes: CLASSES,
    interstitial: INTERSTITIAL,
    trialsOrder: TRIALS_ORDER,
    order: ORDER,
    items: ITEMS
  });

  root.HavocStatBank = BANK;
  if (typeof module !== 'undefined' && module.exports) module.exports = BANK;
})(typeof globalThis !== 'undefined' ? globalThis : this);
