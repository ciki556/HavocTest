/* HAVOC drops engine (PROTOTYPE, ecosystem side, System 3). Pure functions, no DOM.

   Effort picks the card. Chance picks the print. The whole Drops verdict, rules 13 to 41,
   is in here, with the numbers in ../rules.js. Every function takes a state and returns a
   NEW state; nothing passed in is ever changed. Run the checks with:
       node --test ecosystem/prototypes/drops/tests/

   applyEvent(state, event, ctx)  -> { state, drops, notes }   one input event (rules.js header)
   openDrop(state, dropId, ctx)   -> { state, card, drops }    reveal a sealed drop
   fuse(state, query)             -> { ok, state, card }       3 copies into 1 of the next print
   ctx = { rules, catalogue }   both optional; tests pass their own. */

import { RULES, PRINTS, RANKS, printIndex } from '../rules.js';
import { isDay, weekOf, monthOf, addDays } from './dates.js';
import { unitFor, printFromTable } from './roll.js';
import {
  heldCount, nextSerial, setProgress, subjectsOf, seasonCatalogue, rankSubject
} from './collection.js';

export * from './collection.js';
export * from './dates.js';
export { unitFor, printFromTable, tableTotal } from './roll.js';
export { fromActivityEvents, fromSnapshot, toRewards, ACTIVITY_SCHEMA, SNAPSHOT_SCHEMA, REWARD_SCHEMA } from './contract.js';

const ROLLED_ORDER = Object.freeze(['common', 'rare', 'epic', 'legendary']);
const MAX_SETS_A_DAY = 300;   // the app's existing guard (rule 56)
const LIFT_FAMILIES = Object.freeze(['squat', 'hinge', 'press', 'pull', 'carry', 'core']);

/* ---------- state ---------- */

export function createState({ user, season, secret, today, serials }) {
  return {
    user: String(user), season: String(season), secret: String(secret), today: today || null,
    days: {}, drops: [], cards: [],
    counters: { sinceRare: 0, sinceLegendary: 0, rolled: 0 },
    serials: { ...(serials || {}) },
    bests: {}, moments: {}, seasonsEnded: {}, seq: 0
  };
}

function ctxOf(ctx) {
  return { rules: (ctx && ctx.rules) || RULES, catalogue: ctx && ctx.catalogue };
}

function note(code, text) {
  return { code, text };
}

/* ---------- input validation (never trust an event) ---------- */

function isCount(n, max) {
  return Number.isInteger(n) && n >= 0 && n <= max;
}

export function validateEvent(event) {
  if (!event || typeof event !== 'object') return 'Event must be an object.';
  const needsDay = ['training_day', 'habit_day', 'lift_best', 'withdrawn'];
  if (needsDay.includes(event.type) && !isDay(event.day)) return 'Event day must be YYYY-MM-DD.';
  switch (event.type) {
    case 'training_day': {
      if (!isCount(event.sets, MAX_SETS_A_DAY) || !isCount(event.exercises, MAX_SETS_A_DAY)) return 'Sets and exercises must be whole numbers from 0 to 300.';
      const fam = event.families || {};
      if (Object.keys(fam).some((k) => !LIFT_FAMILIES.includes(k) || !isCount(fam[k], MAX_SETS_A_DAY))) return 'Unknown lift family or bad set count.';
      return null;
    }
    case 'habit_day':
      return Array.isArray(event.tasks) && event.tasks.every((t) => typeof t === 'string') ? null : 'Tasks must be a list of task ids.';
    case 'lift_best':
      if (!LIFT_FAMILIES.includes(event.family) || typeof event.exercise !== 'string') return 'Unknown family or exercise.';
      if (!(event.kg > 0 && event.kg < 1000) || !Number.isInteger(event.reps) || event.reps < 1 || event.reps > 100) return 'Bad kg or reps.';
      return null;
    case 'rank_reached':
      return RANKS.includes(event.rank) ? null : 'Unknown rank.';
    case 'duel_finished':
      return typeof event.pair === 'string' && event.pair ? null : 'Duel needs a pair id.';
    case 'season_ended':
      return event.season ? null : 'Season needed.';
    case 'week_closed':
      return isDay(event.week) && weekOf(event.week) === event.week ? null : 'Week must be its Monday.';
    case 'withdrawn':
      return null;
    default:
      return 'Unknown event type.';
  }
}

/* ---------- the day (rules 13 to 20) ---------- */

export function trainingQualifies(rec, rules) {
  const r = (rules || RULES).training;
  return Boolean(rec) && rec.sets >= r.minSets && rec.exercises >= r.minExercises;
}

export function habitQualifies(rec, rules) {
  const r = (rules || RULES).habit;
  if (!rec || !rec.tasks) return false;
  const tasks = new Set(rec.tasks);
  const extras = [...tasks].filter((t) => !r.required.includes(t)).length;
  return r.required.every((t) => tasks.has(t)) && extras >= r.extra;
}

function liveDayDrops(state, week, exceptDay) {
  return state.drops.filter((d) => d.source === 'day' && d.week === week && d.status !== 'withdrawn' && d.day !== exceptDay);
}

export function weekSummary(state, week) {
  const days = liveDayDrops(state, week, null);
  const weekly = state.drops.filter((d) => d.source === 'week' && d.week === week && d.status !== 'withdrawn').length;
  const training = days.filter((d) => d.kind === 'training').length;
  return { week, training, habit: days.length - training, dayDrops: days.length, weekly, rolled: days.length + weekly };
}

/* What kind of drop a day earns, given the rest of its week. Pure (rule 15, 16, 19). */
export function classifyDay(rec, others, rules) {
  const r = rules || RULES;
  const trains = trainingQualifies(rec, r);
  const habits = habitQualifies(rec, r);
  if (others.dayDrops >= r.dayDropsPerWeek) return { kind: null, capped: trains || habits, trains, habits };
  if (trains && others.training < r.training.maxPerWeek) return { kind: 'training', trains, habits };
  if (habits) return { kind: 'habit', trains, habits, trainingCapped: trains };
  return { kind: null, capped: trains, trains, habits };
}

function mergeDay(old, event) {
  const base = old || { sets: 0, exercises: 0, families: {}, tasks: [] };
  if (event.type === 'training_day') {
    const families = { ...base.families };
    for (const [k, v] of Object.entries(event.families || {})) families[k] = (families[k] || 0) + v;
    return { ...base, sets: Math.min(MAX_SETS_A_DAY, base.sets + event.sets), exercises: base.exercises + event.exercises, families };
  }
  if (event.type === 'habit_day') return { ...base, tasks: [...new Set([...base.tasks, ...event.tasks])] };
  if (event.type === 'withdrawn') {
    const kind = event.what || 'all';
    return {
      sets: kind === 'tasks' ? base.sets : 0,
      exercises: kind === 'tasks' ? base.exercises : 0,
      families: kind === 'tasks' ? base.families : {},
      tasks: kind === 'sets' ? base.tasks : []
    };
  }
  return base;
}

/* ---------- which card (rules 23 to 25): effort picks the card ---------- */

function fewestHeld(state, ids) {
  return ids.reduce((best, id) => (best === null || heldCount(state, id) < heldCount(state, best) ? id : best), null);
}

export function pickLiftSubject(state, families) {
  const entries = LIFT_FAMILIES.map((f) => [f, (families && families[f]) || 0]);
  const top = Math.max(...entries.map(([, n]) => n));
  if (top <= 0) return fewestHeld(state, LIFT_FAMILIES);
  return fewestHeld(state, entries.filter(([, n]) => n === top).map(([f]) => f));
}

export function pickHabitSubject(state, tasks, catalogue) {
  const known = catalogue.habit.map((h) => h.id);
  const logged = known.filter((id) => tasks.includes(id));
  return fewestHeld(state, logged.length ? logged : known);
}

export function pickSeasonSubject(state, catalogue, season) {
  const subjects = subjectsOf(catalogue, 'season', season).map((s) => s.id);
  if (!subjects.length) return null;
  const missing = subjects.filter((id) => heldCount(state, id) === 0);
  return fewestHeld(state, missing.length ? missing : subjects);
}

/* ---------- which print (rules 22, 27 to 30): chance picks the print ---------- */

export function rollPrint(state, key, table, rules) {
  const r = rules || RULES;
  const unit = unitFor(state.secret, state.user + '|' + key);
  let print = printFromTable(r.odds[table], unit, ROLLED_ORDER);
  let forced = null;
  if (state.counters.rolled === 0) { print = r.firstDropPrint; forced = 'first'; }
  if (printIndex(print) < printIndex(r.bar.atLeast) && state.counters.sinceRare >= r.bar.every - 1) { print = r.bar.atLeast; forced = 'bar'; }
  if (print !== 'legendary' && state.counters.sinceLegendary >= r.legendaryBy - 1) { print = 'legendary'; forced = 'guarantee'; }
  const counters = {
    rolled: state.counters.rolled + 1,
    sinceRare: printIndex(print) >= printIndex(r.bar.atLeast) ? 0 : state.counters.sinceRare + 1,
    sinceLegendary: print === 'legendary' ? 0 : state.counters.sinceLegendary + 1
  };
  return { print, forced, unit, counters };
}

export function barStatus(state, rules) {
  const r = rules || RULES;
  return { count: state.counters.sinceRare, every: r.bar.every, nextIsRare: state.counters.sinceRare >= r.bar.every - 1 };
}

/* ---------- drops ---------- */

function addDrop(state, fields) {
  const seq = state.seq + 1;
  const drop = { id: 'd' + seq, status: 'sealed', openedOn: null, ...fields };
  return { state: { ...state, seq, drops: [...state.drops, drop] }, drop };
}

function findByKey(state, key) {
  return state.drops.find((d) => d.key === key) || null;
}

function dayCard(state, kind, day, rec, catalogue) {
  if (kind === 'training') {
    const subject = pickLiftSubject(state, rec.families);
    return { subject, set: 'lift', why: { type: 'training', day, sets: (rec.families || {})[subject] || 0, total: rec.sets } };
  }
  const subject = pickHabitSubject(state, rec.tasks, catalogue);
  return { subject, set: 'habit', why: { type: 'habit', day, tasks: rec.tasks } };
}

function evaluateDay(state, day, rules, catalogue) {
  const key = 'day|' + day;
  const existing = findByKey(state, key);
  const rec = state.days[day];
  if (existing && existing.status === 'opened') return { state, drops: [], notes: [note('kept', 'Today\'s drop is already open. Changes to the day do not change it.')] };
  const week = weekOf(day);
  const verdict = classifyDay(rec, weekSummary({ ...state, drops: state.drops.filter((d) => d.key !== key) }, week), rules);

  if (!verdict.kind) {
    const notes = verdict.capped
      ? [note('capped', 'Counts for your week. No extra drop today. Rest days count too.')]
      : [note('none', 'No drop yet today. A workout of 6 sets over 2 exercises, or sleep, water and one more task, earns one.')];
    if (existing && existing.status === 'sealed') {
      const drops = state.drops.map((d) => (d.id === existing.id ? { ...d, status: 'withdrawn' } : d));
      return { state: { ...state, drops }, drops: [], notes: [note('withdrawn', 'The sets or tasks behind today\'s sealed drop were removed, so it was withdrawn.')] };
    }
    return { state, drops: [], notes };
  }

  const card = dayCard(state, verdict.kind, day, rec, catalogue);
  const trainNote = verdict.trainingCapped ? [note('capped', 'Counts for your week. No extra drop today. Rest days count too. Your habits earned today\'s drop.')] : [];
  if (existing) {
    const same = existing.kind === verdict.kind && existing.status === 'sealed';
    if (same) return { state, drops: [], notes: [note('same-day', 'One drop a day. This one is already in your Vault.'), ...trainNote] };
    const drops = state.drops.map((d) => (d.id === existing.id ? { ...d, status: 'sealed', kind: verdict.kind, card: { ...d.card, ...card } } : d));
    const changed = drops.find((d) => d.id === existing.id);
    const text = existing.status === 'withdrawn'
      ? 'Today\'s drop is back in your Vault. Same print as before.'
      : 'Today\'s sealed drop is now a ' + verdict.kind + ' drop. Same print.';
    return { state: { ...state, drops }, drops: [changed], notes: [note(existing.status === 'withdrawn' ? 'restored' : 'changed', text)] };
  }

  const roll = rollPrint(state, key, 'day', rules);
  const made = addDrop({ ...state, counters: roll.counters }, {
    key, source: 'day', kind: verdict.kind, rolled: true, day, week, season: state.season,
    forced: roll.forced, card: { ...card, print: roll.print, season: state.season }
  });
  const withMythic = checkEverPresent(made.state, rules, day);
  return { state: withMythic.state, drops: [made.drop, ...withMythic.drops], notes: [note('earned', '1 drop in your Vault'), ...trainNote] };
}

function checkEverPresent(state, rules, day) {
  const days = state.drops.filter((d) => d.source === 'day' && d.season === state.season && d.status !== 'withdrawn').length;
  if (days < rules.mythic.everPresentDays) return { state, drops: [] };
  return earnCard(state, 'mythic|' + state.season + '|ever-present', { kind: 'mythic', day, card: mythicCard('ever-present', state.season, { days }) });
}

function mythicCard(id, season, why) {
  return { subject: 'mythic-' + id, set: 'mythic', print: 'mythic', season, why: { type: 'mythic', id, ...why } };
}

/* An earned card arrives sealed too, so it gets a reveal, but it is never random and never
   counts toward the bar, the 7-a-week cap or the odds (rules 33 to 37). One per key. */
function earnCard(state, key, { kind, day, card, extra }) {
  if (findByKey(state, key)) return { state, drops: [], duplicate: true };
  const made = addDrop(state, {
    key, source: key.split('|')[0], kind, rolled: false, day: day || state.today,
    week: day ? weekOf(day) : null, season: card.season || state.season,
    forced: null, card: { season: state.season, ...card, extra: extra || null }
  });
  return { state: made.state, drops: [made.drop] };
}

/* ---------- events ---------- */

function onDay(state, event, { rules, catalogue }) {
  const days = { ...state.days, [event.day]: mergeDay(state.days[event.day], event) };
  return evaluateDay({ ...state, days }, event.day, rules, catalogue);
}

function onWeekClosed(state, event, { rules, catalogue }) {
  const key = 'week|' + event.week;
  if (findByKey(state, key)) return { state, drops: [], notes: [note('replay', 'This week was already closed.')] };
  const sum = weekSummary(state, event.week);
  if (sum.dayDrops < rules.weekly.minDropDays) return { state, drops: [], notes: [note('no-weekly', sum.dayDrops + ' drop days this week. 4 earn the weekly drop.')] };
  if (sum.rolled >= rules.weekCap) return { state, drops: [], notes: [note('cap', 'This week already has 7 drops.')] };
  if (state.seasonsEnded[state.season]) return { state, drops: [], notes: [note('season-over', 'The season is over. No new Season cards.')] };
  const subject = pickSeasonSubject(state, catalogue, state.season);
  if (!subject) return { state, drops: [], notes: [note('no-season', 'No Season cards for this season.')] };
  const roll = rollPrint(state, key, 'week', rules);
  const made = addDrop({ ...state, counters: roll.counters }, {
    key, source: 'week', kind: 'weekly', rolled: true, day: addDays(event.week, 6), week: event.week, season: state.season,
    forced: roll.forced, card: { subject, set: 'season', print: roll.print, season: state.season, why: { type: 'weekly', week: event.week, dropDays: sum.dayDrops } }
  });
  return { state: made.state, drops: [made.drop], notes: [note('weekly', sum.dayDrops + ' drop days. Weekly drop in your Vault.')] };
}

function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function e1rm(kg, reps) {
  return Math.round(kg * (1 + reps / 30) * 10) / 10;
}

/* Moment cards (rule 33). */
export function judgeBest(state, event, rules) {
  const r = (rules || RULES).moment;
  const value = e1rm(event.kg, event.reps);
  if (event.reps < r.minReps || event.reps > r.maxReps) return { mint: false, value, reason: 'reps', text: 'Only sets of 3 to 10 reps count for a Moment card.' };
  const old = state.bests[event.exercise];
  if (old === undefined) return { mint: false, value, reason: 'baseline', setBest: true, text: 'First sets of this exercise set your baseline. No card yet.' };
  if (value <= old) return { mint: false, value, reason: 'not-best', text: 'Not above your best of ' + old + ' kg.' };
  if (value > old * (1 + r.maxJump)) return { mint: false, value, reason: 'jump', text: 'More than 10% above your best of ' + old + ' kg. No card (typo guard).' };
  const monthKey = event.family + '|' + monthOf(event.day);
  if ((state.moments[monthKey] || 0) >= r.perFamilyPerMonth) return { mint: false, value, reason: 'month', setBest: true, text: 'New best saved. One Moment card per lift family a month.' };
  return { mint: true, value, monthKey, setBest: true, text: 'New best. Moment card minted.' };
}

function onLiftBest(state, event, { rules }) {
  const verdict = judgeBest(state, event, rules);
  const bests = verdict.setBest ? { ...state.bests, [event.exercise]: verdict.value } : state.bests;
  const base = { ...state, bests };
  if (!verdict.mint) return { state: base, drops: [], notes: [note(verdict.reason, verdict.text)] };
  const moments = { ...base.moments, [verdict.monthKey]: (base.moments[verdict.monthKey] || 0) + 1 };
  const extra = { exercise: event.exercise, family: event.family, kg: event.kg, reps: event.reps, e1rm: verdict.value, day: event.day };
  const got = earnCard({ ...base, moments }, 'moment|' + event.exercise + '|' + event.day, {
    kind: 'moment', day: event.day, extra,
    card: { subject: 'moment-' + slug(event.exercise) + '-' + event.day, set: 'moment', print: rules.momentPrint, why: { type: 'moment', day: event.day } }
  });
  return { state: got.state, drops: got.drops, notes: [note('moment', verdict.text)] };
}

function onRank(state, event, { rules }) {
  const season = String(event.season || state.season);
  const got = earnCard(state, 'rank|' + season + '|' + event.rank, {
    kind: 'rank', day: event.day || state.today,
    card: { subject: rankSubject(event.rank), set: event.rank === 'olympian' ? 'mythic' : 'rank', print: rules.rankPrint[event.rank], season, why: { type: 'rank', rank: event.rank } }
  });
  if (got.duplicate) return { state, drops: [], notes: [note('replay', 'You already have this Rank card for the season.')] };
  return { state: got.state, drops: got.drops, notes: [note('rank', 'Rank card earned.')] };
}

function onDuel(state, event, { rules }) {
  if (!event.both_finished) return { state, drops: [], notes: [note('one-sided', 'No Rival card. Both sides need 2 or more workouts.')] };
  const season = String(event.season || state.season);
  const got = earnCard(state, 'rival|' + event.pair + '|' + season, {
    kind: 'rival', day: event.day || state.today,
    extra: { you: event.you, them: event.them, scoreYou: event.scoreYou, scoreThem: event.scoreThem },
    card: { subject: 'rival-' + event.pair, set: 'rival', print: rules.rivalPrint, season, why: { type: 'rival', pair: event.pair } }
  });
  if (got.duplicate) return { state, drops: [], notes: [note('replay', 'One Rival card per friend a season. You have this one.')] };
  return { state: got.state, drops: got.drops, notes: [note('rival', 'Rival card earned.')] };
}

function onSeasonEnded(state, event, { rules }) {
  const season = String(event.season);
  let next = { ...state, seasonsEnded: { ...state.seasonsEnded, [season]: true } };
  let drops = [];
  if (RANKS.indexOf(event.user_rank) >= RANKS.indexOf(rules.mythic.summitFrom)) {
    const got = earnCard(next, 'mythic|' + season + '|summit', { kind: 'mythic', card: mythicCard('summit', season, { rank: event.user_rank }) });
    next = got.state;
    drops = got.drops;
  }
  if (state.season === season) next = { ...next, season: String(Number(season) + 1) };
  return { state: next, drops, notes: [note('season', 'Season ' + season + ' ended. Its Season cards are retired and keep their stamp.')] };
}

const HANDLERS = {
  training_day: onDay, habit_day: onDay, withdrawn: onDay,
  week_closed: onWeekClosed, lift_best: onLiftBest,
  rank_reached: onRank, duel_finished: onDuel, season_ended: onSeasonEnded
};

export function applyEvent(state, event, ctx) {
  const problem = validateEvent(event);
  if (problem) return { state, drops: [], notes: [note('invalid', problem)] };
  const c = ctxOf(ctx);
  if (!c.catalogue) throw new Error('applyEvent needs ctx.catalogue');
  return HANDLERS[event.type](state, event, c);
}

export function applyEvents(state, events, ctx) {
  return events.reduce((acc, ev) => {
    const out = applyEvent(acc.state, ev, ctx);
    return { state: out.state, drops: [...acc.drops, ...out.drops], notes: [...acc.notes, ...out.notes] };
  }, { state, drops: [], notes: [] });
}

/* ---------- opening (rules 53, 32) ---------- */

export function openDrop(state, dropId, ctx) {
  const c = ctxOf(ctx);
  const drop = state.drops.find((d) => d.id === dropId);
  if (!drop || drop.status !== 'sealed') return { state, card: null, drops: [], error: 'This drop is not sealed.' };
  const { serial, serials } = nextSerial(state.serials, drop.card.subject, drop.card.print, drop.card.season);
  const seq = state.seq + 1;
  const card = {
    id: 'c' + seq, dropId: drop.id, subject: drop.card.subject, set: drop.card.set, print: drop.card.print,
    season: drop.card.season, serial, earned: !drop.rolled, origin: 'drop', day: drop.day,
    why: drop.card.why, extra: drop.card.extra || null, source: drop.kind
  };
  const opened = state.today || drop.day;
  const next = {
    ...state, seq, serials, cards: [...state.cards, card],
    drops: state.drops.map((d) => (d.id === drop.id ? { ...d, status: 'opened', openedOn: opened, cardId: card.id } : d))
  };
  const full = checkFullSeason(next, card, c);
  return { state: full.state, card, drops: full.drops };
}

function checkFullSeason(state, card, { catalogue }) {
  if (card.set !== 'season' || !catalogue || !seasonCatalogue(catalogue, card.season)) return { state, drops: [] };
  if (!setProgress(state, catalogue, 'season', card.season).done) return { state, drops: [] };
  return earnCard(state, 'mythic|' + card.season + '|full-season', { kind: 'mythic', day: card.day, card: mythicCard('full-season', card.season, {}) });
}

/* ---------- reading helpers for the UI ---------- */

export function sealed(state) {
  return state.drops.filter((d) => d.status === 'sealed');
}

export function history(state) {
  return [...state.drops].sort((a, b) => (b.day || '').localeCompare(a.day || '') || Number(b.id.slice(1)) - Number(a.id.slice(1)));
}

export function oddsAsPercent(table) {
  return ROLLED_ORDER.map((p) => ({ print: p, percent: (table[p] || 0) / 100 }));
}

export { PRINTS, LIFT_FAMILIES };
