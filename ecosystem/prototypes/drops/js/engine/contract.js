/* The drops engine's door to the shared contracts (ecosystem/contracts/).

   Drops is System 3. It imports no other engine. It only reads two contracts and writes one:
     in:  havoc.activity-event/1      (the app's activity layer)
     in:  havoc.character-snapshot/1  (Progression; only its milestones are read)
     out: havoc.ecosystem-reward/1    (what Drops grants)
   Everything here is a pure function. Nothing it is given is changed.

   A real engine refuses simulated data (ARCHITECTURE.md section 10). The prototype passes
   { prototype: true } so its mock events are accepted. */

import { isDay } from './dates.js';
import { RULES, RANKS } from '../rules.js';

export const ACTIVITY_SCHEMA = 'havoc.activity-event/1';
export const SNAPSHOT_SCHEMA = 'havoc.character-snapshot/1';
export const REWARD_SCHEMA = 'havoc.ecosystem-reward/1';

const DROP_FAMILIES = Object.freeze(['squat', 'hinge', 'press', 'pull', 'carry', 'core']);
const NOT_READ = Object.freeze(['rest_day', 'streak_day', 'saver_used', 'holiday_day']);
const WITHDRAWN_WHAT = Object.freeze({ sets_removed_same_day: 'sets', task_unticked_same_day: 'tasks', admin_correction: 'all' });
const MOCK_HOUR = 'T12:00:00Z';   // MOCK CHOICE: the prototype has no clock, so rewards are stamped at noon UTC

function isObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function refuseReason(ev, prototype) {
  if (!isObject(ev)) return 'not an object';
  if (ev.schema !== ACTIVITY_SCHEMA) return 'wrong schema';
  if (typeof ev.eventId !== 'string' || !ev.eventId) return 'no eventId';
  if (typeof ev.userId !== 'string' || !ev.userId) return 'no userId';
  if (!isDay(ev.day)) return 'bad day';
  if (!isObject(ev.data) || !isObject(ev.source)) return 'no data or source';
  const simulated = ev.verification === 'simulated' || ev.source.system === 'mock';
  if (simulated && !prototype) return 'simulated data refused';
  return null;
}

function familiesOf(families) {
  return Object.fromEntries(Object.entries(isObject(families) ? families : {}).filter(([k]) => DROP_FAMILIES.includes(k)));
}

function translate(ev, names) {
  const d = ev.data;
  const base = { user: ev.userId, day: ev.day };
  switch (ev.type) {
    case 'workout_done':
      return { ...base, type: 'training_day', sets: d.sets, exercises: d.exercises, families: familiesOf(d.families) };
    case 'habit_done':
      return typeof d.task === 'string' ? { ...base, type: 'habit_day', tasks: [d.task] } : null;
    case 'lift_best':
      return DROP_FAMILIES.includes(d.family)
        ? { ...base, type: 'lift_best', family: d.family, exercise: d.exercise, kg: d.kg, reps: d.reps }
        : null;
    case 'duel_finished':
      return {
        ...base, type: 'duel_finished', pair: d.duelId, season: d.season, both_finished: d.bothFinished === true,
        you: names[ev.userId] || 'You', them: names[d.opponentId] || 'Rival',
        scoreYou: d.score ?? null, scoreThem: d.opponentScore ?? null
      };
    case 'week_closed':
      return { user: ev.userId, type: 'week_closed', week: d.weekStart };
    case 'withdrawn':
      return { ...base, type: 'withdrawn', what: WITHDRAWN_WHAT[d.reason] || 'all' };
    default:
      return null;
  }
}

/* havoc.activity-event/1 list -> the engine's own input events, in order.
   A replayed eventId counts once. Returns { events, skipped: [{ eventId, reason }] }. */
export function fromActivityEvents(list, { prototype = false, names = {} } = {}) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).reduce((acc, ev) => {
    const id = isObject(ev) ? ev.eventId : undefined;
    const refused = refuseReason(ev, prototype);
    if (refused) return { ...acc, skipped: [...acc.skipped, { eventId: id, reason: refused }] };
    if (seen.has(id)) return { ...acc, skipped: [...acc.skipped, { eventId: id, reason: 'replay' }] };
    seen.add(id);
    if (NOT_READ.includes(ev.type)) return { ...acc, skipped: [...acc.skipped, { eventId: id, reason: 'not read by drops' }] };
    const out = translate(ev, names);
    if (!out) return { ...acc, skipped: [...acc.skipped, { eventId: id, reason: 'not usable' }] };
    const last = acc.events[acc.events.length - 1];
    if (out.type === 'habit_day' && last && last.type === 'habit_day' && last.user === out.user && last.day === out.day) {
      /* Habits ticked one after another on the same day reach the engine as one habit day. */
      return { ...acc, events: [...acc.events.slice(0, -1), { ...last, tasks: [...new Set([...last.tasks, ...out.tasks])] }] };
    }
    return { ...acc, events: [...acc.events, out] };
  }, { events: [], skipped: [] });
}

/* havoc.character-snapshot/1 -> rank_reached and season_ended events from its milestones.
   Level, stats and everything else in the snapshot are ignored on purpose. */
export function fromSnapshot(snapshot) {
  if (!isObject(snapshot) || snapshot.schema !== SNAPSHOT_SCHEMA || !Array.isArray(snapshot.milestones)) return { events: [], skipped: [] };
  const finalRank = isObject(snapshot.rank) ? snapshot.rank.key : null;
  return snapshot.milestones.reduce((acc, m) => {
    if (!isObject(m) || typeof m.id !== 'string') return acc;
    const day = typeof m.at === 'string' && isDay(m.at.slice(0, 10)) ? m.at.slice(0, 10) : null;
    if (m.type === 'rank_reached' && RANKS.includes(m.value)) {
      return { ...acc, events: [...acc.events, { type: 'rank_reached', user: snapshot.userId, season: m.season, rank: m.value, day }] };
    }
    if (m.type === 'season_ended' && m.season) {
      const rank = RANKS.includes(m.value) ? m.value : finalRank;
      return { ...acc, events: [...acc.events, { type: 'season_ended', user: snapshot.userId, season: m.season, user_rank: rank }] };
    }
    return { ...acc, skipped: [...acc.skipped, { eventId: m.id, reason: 'not read by drops' }] };
  }, { events: [], skipped: [] });
}

/* ---------- out: havoc.ecosystem-reward/1 ---------- */

const SOURCE_OF_KIND = Object.freeze({
  training: 'training_drop', habit: 'habit_drop', weekly: 'weekly_drop',
  moment: 'moment', rank: 'rank_card', rival: 'rival_card', mythic: 'mythic'
});
const STYLE_KEY = Object.freeze({ floodlight: 'floodlight', spec: 'spec_sheet', spec_sheet: 'spec_sheet', twoink: 'two_ink', two_ink: 'two_ink' });

function stamp(day) {
  return (isDay(day) ? day : '1970-01-01') + MOCK_HOUR;
}

function rewardBase(userId, kind, type, ref, day) {
  return {
    schema: REWARD_SCHEMA, rulesVersion: RULES.contractVersion,
    rewardId: kind + ':' + userId + ':' + type + ':' + ref, userId, guildId: null, kind,
    grantedAt: stamp(day), source: { type, ref }, cosmetic: true, effects: [], transferable: false
  };
}

function dropSourceType(drop) {
  return SOURCE_OF_KIND[drop.kind] || 'mock';
}

function cardSource(card, dropsById) {
  if (card.origin === 'fuse') return { type: 'fuse', ref: 'fuse-' + card.id };
  const drop = dropsById.get(card.dropId);
  if (drop) return { type: dropSourceType(drop), ref: drop.key };
  return { type: 'mock', ref: card.origin + '-' + card.id };
}

function factsOf(card) {
  const extra = isObject(card.extra) ? card.extra : {};
  return Object.fromEntries(Object.entries(extra).filter(([, v]) => typeof v === 'string' || typeof v === 'number'));
}

function cardReward(card, userId, style, dropsById) {
  const src = cardSource(card, dropsById);
  return {
    ...rewardBase(userId, 'card', src.type, src.ref, card.day),
    card: {
      set: card.set, subject: card.subject, print: card.print, serial: card.serial,
      season: card.season || null, style,
      fusable: !card.earned && card.print !== 'legendary' && card.print !== 'mythic',
      fusedFrom: card.origin === 'fuse' && card.why ? card.why.count + ' ' + card.why.from : null,
      facts: factsOf(card)
    }
  };
}

function dropReward(drop, userId) {
  const type = dropSourceType(drop);
  return {
    ...rewardBase(userId, 'drop', type, drop.key, drop.day),
    drop: {
      dropType: drop.kind === 'training' || drop.kind === 'habit' || drop.kind === 'weekly' ? drop.kind : 'weekly',
      opened: drop.status === 'opened', withdrawn: drop.status === 'withdrawn',
      cardRewardId: 'card:' + userId + ':' + type + ':' + drop.key
    }
  };
}

/* The engine state -> havoc.ecosystem-reward/1 list: one per rolled drop, one per held card.
   Earned cards (Moment, Rank, Rival, Mythic) are rewards of kind 'card' only. */
export function toRewards(state, { style = 'floodlight' } = {}) {
  const userId = state.user;
  const styleKey = STYLE_KEY[style] || 'floodlight';
  const dropsById = new Map(state.drops.map((d) => [d.id, d]));
  const drops = state.drops.filter((d) => d.rolled).map((d) => dropReward(d, userId));
  const cards = state.cards.map((c) => cardReward(c, userId, styleKey, dropsById));
  return [...drops, ...cards];
}
