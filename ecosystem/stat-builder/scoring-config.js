/* HAVOC Stat Builder: every scoring number (data only).
 * Any change to a number here bumps CONFIG.version.
 * Source: ecosystem/docs/council/stats.md, FINAL DECISIONS D.
 * Classic script: sets globalThis.HavocStatConfig, and module.exports in Node. */
(function (root) {
  'use strict';

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(deepFreeze);
      Object.freeze(value);
    }
    return value;
  }

  const CONFIG = deepFreeze({
    version: '1.1.0',
    calibrated: false,
    schema: 'havoc.stat-assessment/1',
    disclaimer: 'Self-reported starting stats. Not a fitness or medical test.',

    // Decision 10: weight and ceiling per answer kind. check items are never scored.
    kinds: {
      puzzle: { weight: 1.5, ceiling: 100 },
      trial: { weight: 1.2, ceiling: 100 },
      fact: { weight: 1.0, ceiling: 100 },
      situation: { weight: 0.8, ceiling: 85 },
      self: { weight: 0.5, ceiling: 70 }
    },
    floorPoints: 0,

    // Decision 14: puzzles. A random guesser on 4 options averages (100 - 3 x 33) / 4 = 0.25.
    puzzle: { right: 100, wrong: -33, dontKnow: 0 },

    // Decision 14 (T7): knee push-ups count half.
    variantFactor: { full: 1, knees: 0.5 },

    // Decision 17: optional scale factors, numbers copied from the app's duel_rules().
    ageBands: {
      '16-29': 25, '30-39': 35, '40-49': 45, '50-59': 55, '60-69': 65, '70+': 75, none: null
    },
    age: { from: 40, perYear: 0.008, floor: 0.5 },
    bodyScale: { women: 0.62, men: 1, none: 1 },

    // Decision 18, smoothed in review (docs/council/stats-review.md, R1): on these stats, the part
    // of any non-trial answer that sits more than `margin` above the trial mean counts at `pull`.
    // Continuous and never lowers a stat when an answer gets better.
    claimGap: { stats: ['STR', 'END', 'MOB', 'AGI', 'CRE'], margin: 30, pull: 0.5 },

    // Decision 19: honesty flags. Each rule that is true is one flag. Six rules, but X2 and X3
    // both read end.hard and can never be true together, so at most 5 fire at once.
    flags: [
      { id: 'check.skip', all: [{ item: 'check.skip', options: ['never'] }] },
      { id: 'check.putoff', all: [{ item: 'check.putoff', options: ['never'] }] },
      { id: 'X1', all: [{ item: 'dis.sessions', options: ['s16'] }, { item: 'dis.habit', options: ['u2w'] }] },
      { id: 'X2', all: [{ item: 'end.hard', options: ['m60'] }, { item: 'end.stairs', options: ['stop'] }] },
      { id: 'X3', all: [{ item: 'end.run', options: ['k5_10', 'k10'] }, { item: 'end.hard', options: ['none', 'u10'] }] },
      { id: 'X4', all: [{ item: 'str.chair', value: 0 }, { item: 'agi.floor', options: ['helps_1', 'none_wobble', 'none_clean'] }] }
    ],

    // Decision 20: answer check level, and how much counted answers are trusted at each.
    calibration: {
      mixedAt: 2,
      lowAt: 3,
      dampen: 0.75,
      dampenKinds: ['fact', 'situation', 'self']
    },

    // Decision 21: the prior that stops a stat built on one or two answers from spiking.
    prior: { points: 35, weight: 0.5 },

    // Decision 22: confidence per stat.
    confidence: { solid: 0.75, okay: 0.5, minAnswered: 2 },

    // Decision 23: grades, highest first. A grade whose rule fails drops to the next one.
    grades: [
      { grade: 'S', min: 85, needsConfidence: ['solid'], needsLevel: ['ok'] },
      { grade: 'A', min: 70, needsConfidence: ['solid', 'okay'] },
      { grade: 'B', min: 50 },
      { grade: 'C', min: 30 },
      { grade: 'D', min: 0 }
    ],
    unratedGrade: '?',

    // Decision 24: Body, Life, Overall.
    sides: { minRated: 3, thinWeight: 0.5 },

    // Decision 25: class.
    classRules: { minEligible: 2, vanguardMinEligible: 6, vanguardSpread: 12, eligibleConfidence: ['solid', 'okay'] },

    // Decision 35 and 36: strengths, weak spots, quests.
    profile: { strengths: 2, weaknesses: 3, questsPerStat: 2 },

    // Decision 37: observations, checked in this order; first 3 true are kept.
    observations: {
      max: 3,
      sideGap: 15,
      strMobGap: 25,
      high: 70,
      low: 45,
      order: ['claim_gap', 'side_lead', 'str_mob', 'rest_little', 'lift_little', 'follow_plan', 'unrated', 'start']
    }
  });

  root.HavocStatConfig = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
