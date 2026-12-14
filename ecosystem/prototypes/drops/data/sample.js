/* Maya's sample season (SAMPLE DATA). Nothing here is typed by hand: ten weeks of made-up
   activity are fed through the real prototype engine, so the Vault, the history and the
   collection always agree with the rules. Season 2027 starts on Monday 04/01/2027. */

import { createState, applyEvents, openDrop, addDays, sealed } from '../js/engine/drops-engine.js';
import { hash32 } from '../js/engine/roll.js';
import { RULES, PRINTS } from '../js/rules.js';
import { CATALOGUE } from './catalogue.js';
import { ME } from './people.js';

export const SEASON_START = '2027-01-04';
export const TODAY = '2027-03-17';          // a Wednesday in week 11
export const SECRET = 'prototype-secret-not-real';
const ctx = { rules: RULES, catalogue: CATALOGUE };

/* Day plans. T = training (families), H = habits, R = rest with nothing logged. */
const LEG = { squat: 6, hinge: 3, core: 2 };
const UPPER = { press: 5, pull: 4 };
const FULL = { squat: 5, pull: 3, carry: 3 };
const BACK = { hinge: 6, pull: 4 };
const ARMS = { core: 5, press: 3 };
const LOAD = { carry: 5, squat: 3 };
const PULLDAY = { pull: 6, press: 3 };

const EXTRAS = ['steps', 'meals', 'stretch'];

/* Each week: seven entries, Monday first. [training families or null, habits on?] */
const WEEKS = [
  [[LEG, 1], [null, 0], [UPPER, 0], [null, 1], [FULL, 0], [null, 0], [null, 1]],
  [[LEG, 0], [UPPER, 1], [null, 0], [BACK, 0], [null, 1], [null, 0], [null, 0]],
  [[LEG, 0], [null, 1], [UPPER, 0], [null, 0], [ARMS, 1], [null, 0], [null, 1]],
  [[null, 0], [LEG, 0], [null, 0], [UPPER, 1], [null, 1], [FULL, 0], [null, 0]],
  [[LEG, 0], [null, 0], [BACK, 1], [null, 1], [LOAD, 0], [null, 0], [null, 1]],
  [[null, 0], [null, 1], [LEG, 0], [null, 0], [UPPER, 0], [null, 0], [null, 0]],   // a sick week
  [[LEG, 1], [UPPER, 0], [null, 1], [FULL, 0], [null, 0], [null, 0], [null, 1]],
  [[LEG, 0], [null, 1], [ARMS, 0], [null, 0], [BACK, 1], [null, 0], [null, 0]],
  [[LEG, 0], [PULLDAY, 0], [null, 1], [LOAD, 0], [null, 0], [null, 1], [null, 0]],
  [[null, 0], [LEG, 1], [null, 0], [UPPER, 0], [null, 1], [FULL, 0], [null, 1]]
];

function dayEvents(day, plan, n) {
  const [families, habits] = plan;
  const events = [];
  if (families) {
    const sets = Object.values(families).reduce((a, b) => a + b, 0);
    events.push({ type: 'training_day', user: ME.id, day, sets, exercises: Object.keys(families).length, families });
  }
  if (habits) {
    events.push({ type: 'habit_day', user: ME.id, day, tasks: ['sleep', 'water', EXTRAS[n % EXTRAS.length]] });
  }
  return events;
}

const BESTS = [
  { day: '2027-01-04', exercise: 'Back squat', family: 'squat', kg: 100, reps: 5 },
  { day: '2027-01-06', exercise: 'Bench press', family: 'press', kg: 55, reps: 6 },
  { day: '2027-02-08', exercise: 'Back squat', family: 'squat', kg: 105, reps: 5 },
  { day: '2027-02-17', exercise: 'Bench press', family: 'press', kg: 57.5, reps: 6 },
  { day: '2027-03-08', exercise: 'Back squat', family: 'squat', kg: 107.5, reps: 5 }
];

const MILESTONES = [
  { at: '2027-01-17', event: { type: 'rank_reached', user: ME.id, season: '2027', rank: 'bronze', day: '2027-01-17' } },
  { at: '2027-02-02', event: { type: 'rank_reached', user: ME.id, season: '2027', rank: 'silver', day: '2027-02-02' } },
  { at: '2027-02-21', event: { type: 'duel_finished', pair: 'maya-theo', season: '2027', both_finished: true, you: 'Maya', them: 'Theo', scoreYou: 64, scoreThem: 58, day: '2027-02-21' } },
  { at: '2027-03-01', event: { type: 'rank_reached', user: ME.id, season: '2027', rank: 'gold', day: '2027-03-01' } }
];

function allEvents() {
  const events = [];
  WEEKS.forEach((week, w) => {
    const monday = addDays(SEASON_START, w * 7);
    week.forEach((plan, i) => {
      const day = addDays(monday, i);
      events.push(...dayEvents(day, plan, w * 7 + i));
      BESTS.filter((b) => b.day === day).forEach((b) => events.push({ type: 'lift_best', user: ME.id, ...b }));
      MILESTONES.filter((m) => m.at === day).forEach((m) => events.push(m.event));
    });
    events.push({ type: 'week_closed', user: ME.id, week: monday });
  });
  /* This week so far: Monday trained, Tuesday rested with habits. */
  const monday = addDays(SEASON_START, WEEKS.length * 7);
  events.push(...dayEvents(monday, [LEG, 1], 1));
  events.push(...dayEvents(addDays(monday, 1), [null, 1], 2));
  return events;
}

/* Made-up counts of each print already printed by other members, so serials look real. */
function startingSerials() {
  const span = { common: 2400, rare: 700, epic: 160, legendary: 30, mythic: 6 };
  const subjects = [...CATALOGUE.lift, ...CATALOGUE.habit, ...CATALOGUE.seasons[2027].subjects].map((s) => s.id);
  const out = {};
  for (const subject of subjects) {
    for (const print of PRINTS.slice(0, 4)) {
      out[subject + '|' + print + '|2027'] = hash32(subject + print) % span[print];
    }
  }
  for (const [rank, print] of Object.entries(RULES.rankPrint)) {
    out['rank-' + rank + '|' + print + '|2027'] = hash32(rank) % span[print];
  }
  return out;
}

/* Drops Maya has not opened yet: last week's weekly drop and this week's two. */
const KEEP_SEALED = 3;

export function buildSample() {
  let state = createState({ user: ME.id, season: '2027', secret: SECRET, today: SEASON_START, serials: startingSerials() });
  state = applyEvents(state, allEvents(), ctx).state;
  const toOpen = sealed(state).slice(0, -KEEP_SEALED);
  for (const drop of toOpen) {
    state = openDrop({ ...state, today: drop.day }, drop.id, ctx).state;
  }
  return { ...state, today: TODAY };
}
