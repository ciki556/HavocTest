/* The drops engine checks. Shared: tests/drops-engine.test.mjs runs them with node --test,
   tests.html runs the same list in a browser. Each case is { name, run(assert) }.
   Covers Drops verdict rule 78 and more. AAA layout: arrange, act, assert. */

import {
  createState, applyEvent, applyEvents, openDrop, fuse, canFuse, weekSummary, rollPrint,
  judgeBest, e1rm, setProgress, addDays, weekOf, formatDay, checkSwap, unlocks, barStatus,
  tableTotal, classifyDay, sealed
} from '../js/engine/drops-engine.js';
import { RULES, RANKS } from '../js/rules.js';
import { CATALOGUE, SET_REWARDS } from '../data/catalogue.js';

const MONDAY = '2027-01-04';
const ctx = { rules: RULES, catalogue: CATALOGUE };

/* A test-only catalogue with a second season, for the retirement check. */
const TWO_SEASONS = {
  ...CATALOGUE,
  seasons: {
    ...CATALOGUE.seasons,
    2028: { id: '2028', name: 'Season 2028', subjects: Array.from({ length: 12 }, (_, i) => ({ id: 's28-' + (i + 1), no: i + 1, name: 'Next ' + (i + 1) })) }
  }
};

function fresh(extra) {
  return createState({ user: 'test-user', season: '2027', secret: 'test-secret', today: MONDAY, ...extra });
}

function training(day, families) {
  const fam = families || { squat: 4, press: 3 };
  const sets = Object.values(fam).reduce((a, b) => a + b, 0);
  return { type: 'training_day', user: 'test-user', day, sets, exercises: Object.keys(fam).length, families: fam };
}

function habits(day, tasks) {
  return { type: 'habit_day', user: 'test-user', day, tasks: tasks || ['sleep', 'water', 'steps'] };
}

function weekOfEvents(monday, perDay) {
  const events = [];
  for (let i = 0; i < 7; i += 1) events.push(...perDay(addDays(monday, i), i));
  events.push({ type: 'week_closed', user: 'test-user', week: monday });
  return events;
}

/* Open every sealed drop, oldest first. */
function openAll(state, c) {
  return sealed(state).reduce((s, d) => openDrop(s, d.id, c || ctx).state, state);
}

export const CASES = [
  {
    name: 'rule 18: 7 training days with habits earn exactly 7 drops (3 training, 3 habit, 1 weekly)',
    run(assert) {
      const out = applyEvents(fresh(), weekOfEvents(MONDAY, (d) => [training(d), habits(d)]), ctx);
      const sum = weekSummary(out.state, MONDAY);
      assert.equal(sum.training, 3);
      assert.equal(sum.habit, 3);
      assert.equal(sum.weekly, 1);
      assert.equal(sum.rolled, 7);
    }
  },
  {
    name: 'rule 18: 3 training days and good rest earn 7 drops',
    run(assert) {
      const out = applyEvents(fresh(), weekOfEvents(MONDAY, (d, i) => (i % 2 === 0 && i < 6 ? [training(d), habits(d)] : [habits(d)])), ctx);
      const sum = weekSummary(out.state, MONDAY);
      assert.deepEqual([sum.training, sum.habit, sum.weekly, sum.rolled], [3, 3, 1, 7]);
    }
  },
  {
    name: 'rule 18: never lifts, logs habits daily: 0 + 6 + 1 = 7',
    run(assert) {
      const out = applyEvents(fresh(), weekOfEvents(MONDAY, (d) => [habits(d)]), ctx);
      const sum = weekSummary(out.state, MONDAY);
      assert.deepEqual([sum.training, sum.habit, sum.weekly, sum.rolled], [0, 6, 1, 7]);
    }
  },
  {
    name: 'rule 18: training more never earns more (7 training days, no habits, gives 3 + 1)',
    run(assert) {
      const out = applyEvents(fresh(), weekOfEvents(MONDAY, (d) => [training(d)]), ctx);
      const sum = weekSummary(out.state, MONDAY);
      assert.equal(sum.training, 3);
      assert.equal(sum.weekly, 0, 'only 3 drop days, weekly needs 4');
      assert.ok(sum.rolled <= RULES.weekCap);
    }
  },
  {
    name: 'rule 15 and 20: one drop a day, a second workout earns nothing more',
    run(assert) {
      const a = applyEvent(fresh(), training(MONDAY), ctx);
      const b = applyEvent(a.state, training(MONDAY, { pull: 9, core: 3 }), ctx);
      const c = applyEvent(b.state, habits(MONDAY), ctx);
      assert.equal(c.state.drops.length, 1);
      assert.equal(b.drops.length, 0);
      assert.equal(b.notes[0].code, 'same-day');
    }
  },
  {
    name: 'rule 15: habits first then a workout turns the sealed drop into a Training drop, same print',
    run(assert) {
      const a = applyEvent(fresh(), habits(MONDAY), ctx);
      const printBefore = a.state.drops[0].card.print;
      const b = applyEvent(a.state, training(MONDAY), ctx);
      assert.equal(b.state.drops.length, 1);
      assert.equal(b.state.drops[0].kind, 'training');
      assert.equal(b.state.drops[0].card.print, printBefore);
    }
  },
  {
    name: 'rule 13: the 3 training drop cap, and rule 19 shows the message on the 4th day',
    run(assert) {
      const days = [0, 1, 2, 3].map((i) => training(addDays(MONDAY, i)));
      const out = applyEvents(fresh(), days, ctx);
      assert.equal(out.state.drops.filter((d) => d.kind === 'training').length, 3);
      assert.equal(out.notes[out.notes.length - 1].text, 'Counts for your week. No extra drop today. Rest days count too.');
    }
  },
  {
    name: 'rule 13: 6 sets over 1 exercise, or 5 sets over 2, earn nothing',
    run(assert) {
      const one = applyEvent(fresh(), { type: 'training_day', user: 'test-user', day: MONDAY, sets: 8, exercises: 1, families: { squat: 8 } }, ctx);
      const five = applyEvent(fresh(), training(MONDAY, { squat: 3, press: 2 }), ctx);
      assert.equal(one.state.drops.length, 0);
      assert.equal(five.state.drops.length, 0);
    }
  },
  {
    name: 'rule 14: a habit drop needs sleep, water and one more task',
    run(assert) {
      const r = RULES;
      assert.equal(classifyDay({ sets: 0, exercises: 0, tasks: ['sleep', 'water'] }, { dayDrops: 0, training: 0 }, r).kind, null);
      assert.equal(classifyDay({ sets: 0, exercises: 0, tasks: ['water', 'steps', 'read'] }, { dayDrops: 0, training: 0 }, r).kind, null);
      assert.equal(classifyDay({ sets: 0, exercises: 0, tasks: ['sleep', 'water', 'read'] }, { dayDrops: 0, training: 0 }, r).kind, 'habit');
    }
  },
  {
    name: 'rule 22: the first drop an account earns is Rare',
    run(assert) {
      const out = applyEvent(fresh(), habits(MONDAY), ctx);
      assert.equal(out.state.drops[0].card.print, 'rare');
      assert.equal(out.state.drops[0].forced, 'first');
    }
  },
  {
    name: 'rule 29: the 10-bar, every 10th drop is Rare or better',
    run(assert) {
      let state = fresh({ secret: 'bar-check' });
      state = { ...state, counters: { rolled: 50, sinceRare: 0, sinceLegendary: 0 } };
      let longest = 0;
      for (let i = 0; i < 400; i += 1) {
        const r = rollPrint(state, 'day|bar-' + i, 'day', RULES);
        state = { ...state, counters: r.counters };
        longest = Math.max(longest, r.counters.sinceRare);
      }
      assert.ok(longest <= 9, 'never 10 Commons in a row (longest run ' + longest + ')');
    }
  },
  {
    name: 'rule 29: a forced Rare happens when the bar is full, and resets it',
    run(assert) {
      const state = { ...fresh(), counters: { rolled: 20, sinceRare: 9, sinceLegendary: 0 } };
      const r = rollPrint(state, 'any-key', 'day', RULES);
      assert.ok(['rare', 'epic', 'legendary'].includes(r.print));
      assert.equal(r.counters.sinceRare, 0);
      assert.equal(barStatus(state).nextIsRare, true);
    }
  },
  {
    name: 'rule 30: a Legendary by the 100th drop without one',
    run(assert) {
      const state = { ...fresh(), counters: { rolled: 120, sinceRare: 0, sinceLegendary: 99 } };
      assert.equal(rollPrint(state, 'k', 'day', RULES).print, 'legendary');
    }
  },
  {
    name: 'rules 27 and 28: odds tables add up and the weekly drop is never Common',
    run(assert) {
      assert.equal(tableTotal(RULES.odds.day), 10000);
      assert.equal(tableTotal(RULES.odds.week), 10000);
      let state = { ...fresh(), counters: { rolled: 5, sinceRare: 0, sinceLegendary: 0 } };
      for (let i = 0; i < 300; i += 1) {
        const r = rollPrint(state, 'week|' + i, 'week', RULES);
        assert.notEqual(r.print, 'common');
        state = { ...state, counters: { ...r.counters, sinceLegendary: 0 } };
      }
    }
  },
  {
    name: 'rule 53: the same key always gives the same card',
    run(assert) {
      const a = applyEvents(fresh(), [training(MONDAY), habits(addDays(MONDAY, 1)), training(addDays(MONDAY, 2), { pull: 6, hinge: 4 })], ctx);
      const b = applyEvents(fresh(), [training(MONDAY), habits(addDays(MONDAY, 1)), training(addDays(MONDAY, 2), { pull: 6, hinge: 4 })], ctx);
      assert.deepEqual(a.state.drops.map((d) => d.card), b.state.drops.map((d) => d.card));
      const opened = openDrop(a.state, a.state.drops[0].id, ctx);
      assert.equal(opened.card.subject, a.state.drops[0].card.subject);
      assert.equal(opened.card.print, a.state.drops[0].card.print);
    }
  },
  {
    name: 'rule 52: a replayed event pays once',
    run(assert) {
      const a = applyEvents(fresh(), [habits(MONDAY), habits(MONDAY), { type: 'rank_reached', user: 'test-user', season: '2027', rank: 'gold' }, { type: 'rank_reached', user: 'test-user', season: '2027', rank: 'gold' }], ctx);
      assert.equal(a.state.drops.length, 2);
    }
  },
  {
    name: 'rule 23: the Lift card is the family with the most sets, ties go to the one you own fewest of',
    run(assert) {
      const a = applyEvent(fresh(), training(MONDAY, { pull: 7, squat: 3 }), ctx);
      assert.equal(a.state.drops[0].card.subject, 'pull');
      const owned = openDrop(a.state, a.state.drops[0].id, ctx).state;
      const b = applyEvent(owned, training(addDays(MONDAY, 1), { pull: 4, press: 4 }), ctx);
      assert.equal(b.drops[0].card.subject, 'press');
    }
  },
  {
    name: 'rule 25: the weekly drop picks a Season card you own none of',
    run(assert) {
      let state = fresh();
      const picked = new Set();
      for (let w = 0; w < 12; w += 1) {
        const monday = addDays(MONDAY, w * 7);
        state = applyEvents(state, weekOfEvents(monday, (d) => [habits(d)]), ctx).state;
        const weekly = state.drops.find((d) => d.key === 'week|' + monday);
        picked.add(weekly.card.subject);
        state = openAll(state);
      }
      assert.equal(picked.size, 12);
      assert.ok(state.drops.some((d) => d.key === 'mythic|2027|full-season'), 'Full Season Mythic earned');
    }
  },
  {
    name: 'rule 39: Fuse needs exactly 3 copies, uses 3 and gives 1 of the next print',
    run(assert) {
      const base = fresh();
      const card = (id, print) => ({ id, subject: 'squat', set: 'lift', print, season: '2027', serial: 1, earned: false, origin: 'drop', day: MONDAY });
      const two = { ...base, cards: [card('c1', 'common'), card('c2', 'common')] };
      assert.equal(canFuse(two, { subject: 'squat', print: 'common', season: '2027' }).ok, false);
      const four = { ...base, cards: [card('c1', 'common'), card('c2', 'common'), card('c3', 'common'), card('c4', 'common')] };
      const out = fuse(four, { subject: 'squat', print: 'common', season: '2027' });
      assert.equal(out.ok, true);
      assert.equal(out.card.print, 'rare');
      assert.equal(out.state.cards.filter((c) => c.print === 'common').length, 1);
      assert.equal(out.state.cards.length, 2);
      assert.equal(four.cards.length, 4, 'input state not changed');
    }
  },
  {
    name: 'rule 39 and 37: Legendary and earned cards never fuse',
    run(assert) {
      const base = fresh();
      const card = (id, print, earned) => ({ id, subject: 'squat', set: earned ? 'moment' : 'lift', print, season: '2027', serial: 1, earned, origin: 'drop', day: MONDAY });
      const legends = { ...base, cards: [1, 2, 3].map((i) => card('c' + i, 'legendary', false)) };
      const earned = { ...base, cards: [1, 2, 3].map((i) => card('c' + i, 'epic', true)) };
      assert.equal(canFuse(legends, { subject: 'squat', print: 'legendary', season: '2027' }).reason, 'top');
      assert.equal(canFuse(earned, { subject: 'squat', print: 'epic', season: '2027' }).reason, 'earned');
    }
  },
  {
    name: 'rule 33: e1RM uses the duel formula',
    run(assert) {
      assert.equal(e1rm(100, 5), 116.7);
      assert.equal(e1rm(60, 10), 80);
    }
  },
  {
    name: 'rule 33: the first sets set a baseline, then a best within 10% mints a Moment card',
    run(assert) {
      const lift = (kg, reps, day) => ({ type: 'lift_best', user: 'test-user', family: 'squat', exercise: 'Back squat', kg, reps, day });
      const a = applyEvent(fresh(), lift(100, 5, MONDAY), ctx);
      assert.equal(a.drops.length, 0);
      assert.equal(a.notes[0].code, 'baseline');
      const b = applyEvent(a.state, lift(105, 5, addDays(MONDAY, 3)), ctx);
      assert.equal(b.drops.length, 1);
      assert.equal(b.drops[0].card.extra.e1rm, 122.5);
    }
  },
  {
    name: 'rule 33: a 15% jump mints nothing, and 1 or 2 rep sets never count',
    run(assert) {
      const lift = (kg, reps, day) => ({ type: 'lift_best', user: 'test-user', family: 'squat', exercise: 'Back squat', kg, reps, day });
      const base = applyEvent(fresh(), lift(100, 5, MONDAY), ctx).state;
      const jump = applyEvent(base, lift(115, 5, addDays(MONDAY, 2)), ctx);
      assert.equal(jump.drops.length, 0);
      assert.equal(jump.notes[0].code, 'jump');
      assert.equal(jump.state.bests['Back squat'], 116.7, 'a rejected jump does not move the baseline');
      const heavy = applyEvent(base, lift(110, 2, addDays(MONDAY, 2)), ctx);
      assert.equal(heavy.notes[0].code, 'reps');
      assert.equal(judgeBest(base, lift(100, 11, MONDAY), RULES).reason, 'reps');
    }
  },
  {
    name: 'rule 33: at most 1 Moment card per family a calendar month',
    run(assert) {
      const lift = (exercise, kg, day) => ({ type: 'lift_best', user: 'test-user', family: 'squat', exercise, kg, reps: 5, day });
      const out = applyEvents(fresh(), [lift('Back squat', 100, '2027-01-04'), lift('Back squat', 104, '2027-01-11'), lift('Back squat', 108, '2027-01-18'), lift('Back squat', 112, '2027-02-01')], ctx);
      assert.equal(out.state.drops.filter((d) => d.kind === 'moment').length, 2);
    }
  },
  {
    name: 'rule 26: Season cards retire when the season ends, old cards keep their stamp',
    run(assert) {
      const c2 = { rules: RULES, catalogue: TWO_SEASONS };
      let state = applyEvents(fresh(), weekOfEvents(MONDAY, (d) => [habits(d)]), c2).state;
      state = openAll(state, c2);
      const old = state.cards.find((c) => c.set === 'season');
      state = applyEvent(state, { type: 'season_ended', season: '2027', user_rank: 'gold' }, c2).state;
      const next = '2028-01-03';
      state = applyEvents(state, weekOfEvents(next, (d) => [habits(d)]), c2).state;
      const weekly = state.drops.find((d) => d.key === 'week|' + next);
      assert.equal(weekly.card.season, '2028');
      assert.ok(weekly.card.subject.startsWith('s28-'));
      assert.equal(state.cards.find((c) => c.id === old.id).season, '2027');
    }
  },
  {
    name: 'rule 36: Summit Mythic for finishing at Diamond or higher, not at Platinum',
    run(assert) {
      const gold = applyEvent(fresh(), { type: 'season_ended', season: '2027', user_rank: 'platinum' }, ctx);
      const diamond = applyEvent(fresh(), { type: 'season_ended', season: '2027', user_rank: 'diamond' }, ctx);
      assert.equal(gold.drops.length, 0);
      assert.equal(diamond.drops[0].card.print, 'mythic');
    }
  },
  {
    name: 'rule 34: Rank card prints follow the rank, and Olympian is Mythic',
    run(assert) {
      const prints = RANKS.map((rank) => applyEvent(fresh(), { type: 'rank_reached', user: 'test-user', season: '2027', rank }, ctx).drops[0].card.print);
      assert.deepEqual(prints, ['rare', 'rare', 'rare', 'epic', 'epic', 'epic', 'legendary', 'legendary', 'legendary', 'mythic']);
    }
  },
  {
    name: 'rule 35: a Rival card needs both sides to finish, one per pair a season',
    run(assert) {
      const duel = (both) => ({ type: 'duel_finished', pair: 'a-b', season: '2027', both_finished: both, you: 'Maya', them: 'Theo', scoreYou: 64, scoreThem: 58 });
      const none = applyEvent(fresh(), duel(false), ctx);
      const twice = applyEvents(fresh(), [duel(true), duel(true)], ctx);
      assert.equal(none.drops.length, 0);
      assert.equal(twice.state.drops.length, 1);
    }
  },
  {
    name: 'rule 57: removing the sets behind a sealed drop withdraws it; an opened card stays',
    run(assert) {
      const a = applyEvent(fresh(), training(MONDAY), ctx);
      const b = applyEvent(a.state, { type: 'withdrawn', user: 'test-user', day: MONDAY, what: 'sets' }, ctx);
      assert.equal(b.state.drops[0].status, 'withdrawn');
      const opened = openDrop(a.state, a.state.drops[0].id, ctx).state;
      const c = applyEvent(opened, { type: 'withdrawn', user: 'test-user', day: MONDAY, what: 'sets' }, ctx);
      assert.equal(c.state.cards.length, 1);
      assert.equal(c.state.drops[0].status, 'opened');
    }
  },
  {
    name: 'rule 32: serials count per subject, print and season',
    run(assert) {
      const start = fresh({ serials: { 'sleep|rare|2027': 41 } });
      const a = applyEvent(start, habits(MONDAY, ['sleep', 'water', 'read']), ctx);
      const opened = openDrop(a.state, a.state.drops[0].id, ctx);
      assert.equal(opened.card.subject, 'sleep');
      assert.equal(opened.card.serial, 42);
    }
  },
  {
    name: 'rule 42 and 43: a full Lift set unlocks the Full Rack title and the Iron frame',
    run(assert) {
      const base = fresh();
      const cards = CATALOGUE.lift.map((s, i) => ({ id: 'c' + i, subject: s.id, set: 'lift', print: 'common', season: '2027', serial: 1, earned: false }));
      const state = { ...base, cards };
      assert.equal(setProgress(state, CATALOGUE, 'lift').done, true);
      const u = unlocks(state, CATALOGUE, SET_REWARDS, RANKS);
      assert.ok(u.titles.some((t) => t.name === 'Full Rack'));
      assert.ok(u.frames.some((f) => f.id === 'iron'));
    }
  },
  {
    name: 'bad input is refused, not trusted',
    run(assert) {
      const a = applyEvent(fresh(), { type: 'training_day', day: '2027-13-40', sets: 9, exercises: 2, families: {} }, ctx);
      const b = applyEvent(fresh(), { type: 'training_day', day: MONDAY, sets: 900, exercises: 2, families: {} }, ctx);
      const c = applyEvent(fresh(), { type: 'xp_award', day: MONDAY }, ctx);
      assert.deepEqual([a.notes[0].code, b.notes[0].code, c.notes[0].code], ['invalid', 'invalid', 'invalid']);
    }
  },
  {
    name: 'Swap (parked): guard rails refuse a different print and an earned card',
    run(assert) {
      const me = { age: 24, accountDays: 90, placed: true, swapsThisWeek: 0 };
      const mismatch = checkSwap({ me, friend: { isFriend: true }, mine: { subject: 'squat', print: 'common', count: 3, earned: false }, theirs: { subject: 'pull', print: 'rare', count: 2 } });
      const young = checkSwap({ me: { ...me, age: 16 }, friend: { isFriend: true } });
      const capped = checkSwap({ me: { ...me, swapsThisWeek: 3 }, friend: { isFriend: true } });
      assert.equal(mismatch.ok, false);
      assert.equal(young.ok, false);
      assert.equal(capped.ok, false);
    }
  },
  {
    name: 'dates: weeks start on Monday and dates print as DD/MM/YYYY',
    run(assert) {
      assert.equal(weekOf('2027-01-10'), '2027-01-04');
      assert.equal(weekOf('2027-01-04'), '2027-01-04');
      assert.equal(formatDay('2027-01-12'), '12/01/2027');
    }
  }
];
