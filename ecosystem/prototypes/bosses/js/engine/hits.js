// Boss maths: health, phases, the daily curve and cap, Rally, objectives, milestones, tiers.
// Pure, no DOM, never changes its inputs (returns new objects).

import { BOSS_RULES as R } from './rules.js';

export function roundNice(n) {
  if (!(n > 0)) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

export const healthFor = (fighters, rules = R) => roundNice(rules.sharePerFighter * fighters * rules.difficulty);

export function phaseFor(lostShare, rules = R) {
  const s = Math.max(0, lostShare);
  return rules.phases.find((p) => s >= p.from && s < p.to) || rules.phases[rules.phases.length - 1];
}

export function tierFor(lostShare, rules = R) {
  return [...rules.tiers].reverse().find((t) => lostShare >= t.at - 1e-9) || rules.tiers[0];
}

// How much a move hits in this phase. Shatter (a community ability) makes the weakness x2.
export function multiplier(phase, move, abilities = {}) {
  if (!phase.weak || phase.weak !== move) return 1;
  return abilities.shatter ? 2 : R.weakness;
}

// Reps for squats and push-ups; seconds for the plank (1 hit per 5 s).
export function rawHits(move, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  return move === 'plank' ? Math.floor(n / R.plankSecondsPerHit) : n * R.hitsPerRep;
}

// The daily curve: 40 at full, the next 80 at half. At most 80 volume hits a day.
export function curve(raw, rules = R) {
  const r = Math.max(0, raw);
  return Math.min(r, rules.fullHits) + Math.min(Math.max(r - rules.fullHits, 0), rules.halfHits) * rules.halfWeight;
}

export const emptyDay = () => ({ raw: 0, rally: 0, rest: false, moves: { squat: 0, pushup: 0, plank: 0, adapted: 0 }, kinds: { camera: 0, logged: 0, self: 0 }, logged: 0, volumeCap: null });

// volumeCap is set on a day when a new account (under 7 days) adds to it.
const volumeOf = (day) => Math.min(curve(day.raw), day.volumeCap ?? Infinity);
export const dayTotal = (day) => Math.min(volumeOf(day) + day.rally, R.dailyCap);
const moveCount = (d, move) => (d.moves && d.moves[move]) || 0;

// Today's three objectives (bosses.md 2.4). Doing any one means you showed up.
// The first objective can always be done with an adapted move, so ability never blocks Rally.
export function objectivesFor(phase) {
  const rest = { id: 'rest', text: 'Rest day: tap "Resting today"', done: (d) => d.rest };
  const m = moveCount;
  const adapted = (d) => m(d, 'adapted') >= R.adaptedRepsToShowUp;
  const orOwn = ` (or ${R.adaptedRepsToShowUp} of a move you can do)`;
  const list = {
    1: [{ id: 'a', text: `20 push-ups${orOwn}`, done: (d) => m(d, 'pushup') >= 20 || adapted(d) },
      { id: 'b', text: 'Log a workout set', done: (d) => d.logged > 0 }],
    2: [{ id: 'a', text: `25 squats${orOwn}`, done: (d) => m(d, 'squat') >= 25 || adapted(d) },
      { id: 'b', text: 'A 30 s plank and 10 squats', done: (d) => m(d, 'plank') >= 30 && m(d, 'squat') >= 10 }],
    3: [{ id: 'a', text: `60 s of plank in total${orOwn}`, done: (d) => m(d, 'plank') >= 60 || adapted(d) },
      { id: 'b', text: 'Log a workout set', done: (d) => d.logged > 0 }],
    4: [{ id: 'a', text: 'Any 15 reps, any move', done: (d) => m(d, 'squat') + m(d, 'pushup') + m(d, 'adapted') >= 15 },
      { id: 'b', text: 'A 30 s plank', done: (d) => m(d, 'plank') >= 30 }]
  };
  return [...list[phase.id], rest];
}

const volumeDays = (me, except) => Object.entries(me.days).filter(([k, d]) => k !== except && d.raw > 0).length;
const restDays = (me) => Object.values(me.days).filter((d) => d.rest).length;

export function rallyFor(phase, abilities = {}) {
  return (abilities.shieldWall ? R.shieldWallRally : R.rally) * (phase.id === 4 ? R.lastStandRally : 1);
}

function withRally(day, phase, abilities) {
  if (day.rally > 0 || !objectivesFor(phase).some((o) => o.done(day))) return day;
  return { ...day, rally: rallyFor(phase, abilities) };
}

// Adds one set. kind: camera | logged | self. amount: reps, or seconds for the plank.
// standing 'new' (account under 7 days) caps the day's volume at 40.
// Returns { me, result } where result says what reached the boss and why.
export function applySet(me, { date, move, amount, kind, phase, abilities = {}, standing = 'counted' }) {
  const stored = me.days[date] || emptyDay();
  const before = standing === 'new' && stored.volumeCap == null ? { ...stored, volumeCap: R.newAccountVolumeCap } : stored;
  const raw = rawHits(move, amount);
  const mult = multiplier(phase, move, abilities);
  const weighted = Math.round(raw * mult);
  const notes = [];
  const daysFull = before.raw === 0 && weighted > 0 && volumeDays(me, date) >= R.volumeDaysPerEvent;
  if (daysFull) notes.push('days-full');

  const moves = { ...before.moves, [move]: moveCount(before, move) + Math.max(0, Math.floor(Number(amount) || 0)) };
  const kinds = { ...before.kinds };
  let day = { ...before, moves, kinds, raw: daysFull ? before.raw : before.raw + weighted, logged: before.logged + (kind === 'logged' ? 1 : 0) };
  day = withRally(day, phase, abilities);
  const credited = dayTotal(day) - dayTotal(stored);
  const rallyAdded = day.rally - before.rally;
  kinds[kind] = (kinds[kind] || 0) + Math.max(0, credited - rallyAdded);

  const fullLeftBefore = Math.max(0, R.fullHits - before.raw);
  const over = daysFull ? weighted : Math.max(0, weighted - fullLeftBefore);
  if (day.raw >= R.fullHits + R.halfHits) notes.push('part-done');
  else if (day.raw >= R.fullHits) notes.push('full-done');
  if (dayTotal(day) >= R.dailyCap) notes.push('cap');
  if (day.volumeCap != null && curve(day.raw) > day.volumeCap) notes.push('new-cap');

  const next = { ...me, days: { ...me.days, [date]: day } };
  return { me: next, result: { move, kind, amount, raw, mult, weighted, credited, rallyAdded, over, notes, day: dayTotal(day) } };
}

// The rest-day tap. Counts as showing up (and for the card print), never as a move.
export function applyRest(me, { date, phase, hasPlanRest = false, abilities = {} }) {
  const before = me.days[date] || emptyDay();
  if (before.rest) return { me, result: { credited: 0, notes: ['already'] } };
  if (!hasPlanRest && restDays(me) >= R.restTapsWithoutPlan) return { me, result: { credited: 0, notes: ['no-rest-left'] } };
  const day = withRally({ ...before, rest: true }, phase, abilities);
  const credited = dayTotal(day) - dayTotal(before);
  return { me: { ...me, days: { ...me.days, [date]: day } }, result: { credited, rallyAdded: day.rally - before.rally, notes: [] } };
}

export const restLeft = (me) => Math.max(0, R.restTapsWithoutPlan - restDays(me));

export function totals(me) {
  const days = Object.values(me.days);
  const sum = (f) => days.reduce((s, d) => s + f(d), 0);
  const moveKeys = ['squat', 'pushup', 'plank', 'adapted'];
  const moved = (d) => moveKeys.some((k) => moveCount(d, k) > 0);
  return {
    hits: sum(dayTotal),
    shownUp: days.filter((d) => d.rally > 0).length,
    moved: days.filter(moved).length,
    moves: Object.fromEntries(moveKeys.map((k) => [k, sum((d) => moveCount(d, k))])),
    adaptedDays: days.filter((d) => moveCount(d, 'adapted') > 0).length,
    kinds: { camera: sum((d) => d.kinds.camera), logged: sum((d) => d.kinds.logged), self: sum((d) => d.kinds.self) },
    volumeDays: days.filter((d) => d.raw > 0).length
  };
}

export function milestones(me) {
  const t = totals(me);
  return [
    { id: 'first', name: 'First Strike', needs: '1 counted hit', done: t.kinds.camera + t.kinds.logged + t.kinds.self > 0, reward: 'Event card "Titan: First Strike"' },
    { id: 'shoulder', name: 'Shoulder to Shoulder', needs: `Showed up on ${R.daysForCardPrint} days (rest days count)`, done: t.shownUp >= R.daysForCardPrint, reward: 'The event card in the print the community reaches' },
    // A title, so it also needs 3 days with a counted move (Council decision 14).
    { id: 'fair', name: 'Fair Share', needs: `${R.fairShare} hits, with a move on ${R.daysForLooks} days`, done: t.hits >= R.fairShare && t.moved >= R.daysForLooks, reward: 'Title "Stood Against the Titan"' },
    // Equal path: your own move on 3 days counts, so ability never blocks the card.
    { id: 'three', name: 'All Three', needs: `Squats, push-ups and a plank, or a move you can do on ${R.daysForLooks} days`, done: (t.moves.squat > 0 && t.moves.pushup > 0 && t.moves.plank > 0) || t.adaptedDays >= R.daysForLooks, reward: 'Event card "Titan: Three Moves"' },
    { id: 'long', name: 'The Long Week', needs: `Showed up on ${R.longWeekDays} days (rest days count)`, done: t.shownUp >= R.longWeekDays, reward: 'Nameplate effect "Stone Dust"' }
  ];
}

// What you would get if the event ended now. Looks need 3 days with a counted move.
export function rewardsFor(me, lostShare) {
  const t = totals(me);
  const tier = tierFor(lostShare);
  const cardPrint = t.shownUp >= R.daysForCardPrint ? tier.print : 'Common';
  const looksOpen = t.moved >= R.daysForLooks;
  const looks = [
    { id: 'frame', name: "Frame \"Titan's Shadow\"", tier: 1 },
    { id: 'bg', name: 'Background "Cracked Stone"', tier: 2 },
    { id: 'banner', name: "Banner piece \"Titan's Fall\"", tier: 3 },
    { id: 'title', name: 'Title "Titanbreaker"', tier: 3 }
  ].map((l) => ({ ...l, secured: tier.id >= l.tier, yours: looksOpen && tier.id >= l.tier }));
  return { tier, cardPrint, looksOpen, looks, shownUp: t.shownUp, moved: t.moved, joined: t.hits > 0 || t.shownUp > 0 };
}

// bosses.md 7.4, Council: after day 2, if fewer than 75% of the expected fighters joined,
// health is cut once to match the people who joined. Never raised.
export function stumble({ health, lost, joined, dayIndex, stumbled }, rules = R) {
  if (stumbled || dayIndex < rules.stumbleAfterDay) return null;
  if (joined >= rules.expectedFighters * rules.stumbleBelowShare) return null;
  const cut = healthFor(joined, rules);
  if (cut >= health || cut <= lost) return null;
  return { health: cut };
}

// Guild race (bosses.md 8.1): 50 for showing up, 50 for the part. Averages, not totals.
export function guildScore(members, rules = R) {
  const counted = members.filter((m) => m.counted !== false);
  if (!counted.length) return 0;
  const showed = counted.filter((m) => m.days >= 3).length / counted.length;
  const part = counted.reduce((s, m) => s + Math.min(m.hits, rules.fairShare) / rules.fairShare, 0) / counted.length;
  return Math.round(50 * showed + 50 * part);
}

export function rematchHealth(nextHealth, lostShare) {
  return roundNice(Math.max(0.3 * nextHealth, nextHealth * (1 - lostShare)));
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// "27 reps -> 40 hits, 5 over your full part" for the summary screen ("0 over" is left out).
export function setLine(result) {
  const unit = result.move === 'plank' ? `${result.amount} s` : plural(result.amount, 'rep');
  const hits = plural(result.credited, 'hit');
  if (result.notes && result.notes.includes('new-cap')) return `${unit} → ${hits}. First week: your part is smaller while we get to know you.`;
  const weak = result.mult > 1 ? ` (x${result.mult} weakness)` : '';
  const over = result.over > 0 ? `, ${result.over} over your full part` : '';
  return `${unit}${weak} → ${hits}${over}`;
}
