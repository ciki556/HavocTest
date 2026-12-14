/* Try it (rule 76): simulate days so the rules can be seen working. Every button builds the
   shared contract shapes (havoc.activity-event/1, or a havoc.character-snapshot/1 milestone for a
   rank), marked simulated, and passes them through the engine's contract door (engine/contract.js)
   exactly as the app would. All simulated. */

import { esc, reducedMotion } from '../ui.js';
import { applyEvent, fromActivityEvents, fromSnapshot, ACTIVITY_SCHEMA, SNAPSHOT_SCHEMA, addDays, weekOf, weekdayIndex, weekDays, weekSummary, formatDay, dayName, e1rm } from '../engine/drops-engine.js';
import { RANKS } from '../rules.js';
import { RANK_NAMES } from '../../data/catalogue.js';
import { ME, FRIENDS } from '../../data/people.js';

const PLANS = [{ squat: 6, hinge: 3, core: 2 }, { press: 5, pull: 4 }, { pull: 6, carry: 3 }, { hinge: 5, press: 3 }];
const EXTRAS = ['read', 'steps', 'stretch', 'meals'];
const EXERCISE = 'Bench press';   // its last Moment was in February, so March can mint one
const REPS = 5;
const RP_PER_WORKOUT = 8;   // shown in the finish line only; Progression pays RP, not drops

let log = [];
let turn = 0;
let eventSeq = 0;
const NAMES = Object.freeze(Object.fromEntries([ME, ...FRIENDS].map((p) => [p.id, p.name])));

function say(text) { log = [text, ...log].slice(0, 8); }

function send(app, event) {
  const out = applyEvent(app.engine(), event, app.ctx);
  app.setEngine(out.state);
  out.notes.forEach((n) => say(dayName(event.day || app.engine().today) + ' ' + formatDay(event.day || app.engine().today) + ': ' + n.text));
  return out;
}

function today(app) { return app.engine().today; }

/* One simulated havoc.activity-event/1. */
function activity(app, type, data, extra) {
  eventSeq += 1;
  const day = today(app);
  const ref = day + ':' + eventSeq;
  return {
    schema: ACTIVITY_SCHEMA, eventId: type + ':' + ME.id + ':' + ref, type, userId: ME.id, day,
    occurredAt: day + 'T12:00:00Z', source: { system: 'mock', table: 'mock', ref },
    verification: 'simulated', data, ...(extra || {})
  };
}

function sendAll(app, events) {
  return events.reduce((acc, ev) => {
    const out = send(app, ev);
    return { state: out.state, drops: [...acc.drops, ...out.drops], notes: [...acc.notes, ...out.notes] };
  }, { state: app.engine(), drops: [], notes: [] });
}

function sendActivity(app, list) {
  return sendAll(app, fromActivityEvents(list, { prototype: true, names: NAMES }).events);
}

function closeWeekIfSunday(app) {
  const t = today(app);
  if (weekdayIndex(t) === 6) sendActivity(app, [activity(app, 'week_closed', { weekStart: weekOf(t) })]);
}

function nextDay(app) {
  closeWeekIfSunday(app);
  app.setEngine({ ...app.engine(), today: addDays(today(app), 1) });
  say('Now ' + dayName(today(app)) + ' ' + formatDay(today(app)) + '.');
}

function workout(app) {
  const fam = PLANS[turn % PLANS.length];
  turn += 1;
  const sets = Object.values(fam).reduce((a, b) => a + b, 0);
  return sendActivity(app, [activity(app, 'workout_done', { sets, exercises: Object.keys(fam).length, families: fam, qualifying: true })]);
}

function habits(app) {
  const extra = EXTRAS[turn % EXTRAS.length];
  turn += 1;
  return sendActivity(app, ['sleep', 'water', extra].map((task) => activity(app, 'habit_done', { task })));
}

function best(app, jump) {
  const old = app.engine().bests[EXERCISE] || 100;
  const target = old * (1 + jump);
  const kg = Math.round(target / (1 + REPS / 30) / 2.5) * 2.5;
  say('Logged ' + EXERCISE + ' ' + kg + ' kg × ' + REPS + ' (e1RM ' + e1rm(kg, REPS) + ', best was ' + old + ').');
  sendActivity(app, [activity(app, 'lift_best', { family: 'press', exercise: EXERCISE, kg, reps: REPS, e1rm: e1rm(kg, REPS), previousE1rm: old, accepted: jump <= 0.1 })]);
}

function fourthDay(app) {
  for (let i = 0; i < 7; i += 1) {
    const out = workout(app);
    if (out.notes.some((n) => n.code === 'capped')) return;
    nextDay(app);
  }
}

function nextRank(app) {
  const owned = RANKS.filter((r) => app.engine().cards.some((c) => c.subject === 'rank-' + r) || app.engine().drops.some((d) => d.card.subject === 'rank-' + r));
  const next = RANKS[owned.length] || null;
  if (!next) { say('Every rank already reached.'); return; }
  say('Reached ' + RANK_NAMES[next] + '.');
  const season = app.engine().season;
  const snapshot = {
    schema: SNAPSHOT_SCHEMA, userId: ME.id, rank: { key: next, placed: true },
    milestones: [{ id: 'rank_reached:' + ME.id + ':' + season + ':' + next, type: 'rank_reached', at: today(app) + 'T12:00:00Z', season, value: next }]
  };
  sendAll(app, fromSnapshot(snapshot).events);
}

function endWeek(app) {
  const t = today(app);
  sendActivity(app, [activity(app, 'week_closed', { weekStart: weekOf(t) })]);
  app.setEngine({ ...app.engine(), today: addDays(weekOf(t), 7) });
  say('New week. Now Mon ' + formatDay(today(app)) + '.');
}

function finishSheet(app, out) {
  const capped = out.notes.find((n) => n.code === 'capped');
  const earned = out.drops.length > 0;
  const line = earned ? '1 drop in your Vault' : capped ? capped.text : out.notes[0] ? out.notes[0].text : '';
  const motion = !reducedMotion(app.store.get().prefs);
  app.sheet('<p class="eyebrow is-muted">Simulated finish screen</p><h2>Workout done</h2>' +
    '<p class="finish-rp"><b class="num" data-rp>' + (motion ? '+0' : '+' + RP_PER_WORKOUT) + '</b> RP</p>' +
    '<p class="finish-line">' + esc(line) + '</p><p class="small">The RP count-up stays the only overlay. Drops add one quiet line. RP comes from Progression, not from drops.</p>' +
    '<div class="btn-row"><button class="btn is-ghost" data-close>Done</button>' + (earned ? '<button class="btn is-primary" data-vault>Vault</button>' : '') + '</div>',
  (el) => {
    const v = el.querySelector('[data-vault]');
    if (v) v.addEventListener('click', () => { app.closeSheet(); app.go('vault'); });
    if (motion) countUp(el.querySelector('[data-rp]'), RP_PER_WORKOUT);
  }, 'Workout done');
}

function countUp(node, to) {
  const start = performance.now();
  const step = (t) => { const p = Math.min(1, (t - start) / 700); node.textContent = '+' + Math.round(to * p); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

const ACTIONS = {
  workout: (app) => { const out = workout(app); return () => finishSheet(app, out); },
  habits: (app) => { habits(app); },
  rest: (app) => { say('Rest day. Rest days count for your week.'); habits(app); },
  nothing: (app) => { say(dayName(today(app)) + ': nothing logged. No drop, and that is fine.'); },
  next: (app) => { nextDay(app); },
  fourth: (app) => { fourthDay(app); },
  best: (app) => { best(app, 0.05); },
  jump: (app) => { best(app, 0.15); },
  duel: (app) => { say('Duel with Kofi finished, both did 2+ workouts.'); sendActivity(app, [activity(app, 'duel_finished', { duelId: 'maya-kofi', season: app.engine().season, opponentId: 'u-kofi', bothFinished: true, result: 'lost', score: 51, opponentScore: 55 })]); },
  duelOne: (app) => { sendActivity(app, [activity(app, 'duel_finished', { duelId: 'maya-ines', season: app.engine().season, opponentId: 'u-ines', bothFinished: false, result: 'void' })]); },
  rank: (app) => { nextRank(app); },
  week: (app) => { endWeek(app); },
  remove: (app) => { say('Removed today’s sets.'); sendActivity(app, [activity(app, 'withdrawn', { reason: 'sets_removed_same_day' }, { supersedes: 'workout_done:' + ME.id + ':' + today(app) })]); }
};

function weekStrip(app) {
  const engine = app.engine();
  const monday = weekOf(engine.today);
  const sum = weekSummary(engine, monday);
  return '<div class="split"><p class="eyebrow is-muted">Week of ' + formatDay(monday) + '</p><b class="num">' + sum.rolled + ' of 7 · ' + sum.training + ' training</b></div><ul class="wk">' +
    weekDays(monday).map(({ name, day }) => {
      const d = engine.drops.find((x) => x.key === 'day|' + day && x.status !== 'withdrawn');
      return '<li class="' + (d ? (d.kind === 'training' ? 'is-t' : 'is-h') : '') + (day === engine.today ? ' is-today' : '') + '"><span>' + name[0] + '</span><b>' + (d ? (d.kind === 'training' ? 'T' : 'H') : day > engine.today ? '' : '–') + '</b></li>';
    }).join('') + '</ul>';
}

function body(app) {
  const b = (id, label) => '<button class="btn" data-act="' + id + '">' + esc(label) + '</button>';
  const motion = app.store.get().prefs.motion;
  return '<p class="eyebrow is-muted">Simulated</p><h2>Try it</h2><p>Today is ' + esc(dayName(today(app)) + ' ' + formatDay(today(app))) + '. Each button sends one event to the drops engine.</p>' +
    weekStrip(app) +
    '<p class="eyebrow is-muted tg">Today</p><div class="try-grid">' + b('workout', 'Log a workout') + b('habits', 'Log habits') + b('rest', 'Rest day, habits logged') + b('nothing', 'Nothing logged') + b('remove', 'Remove today’s sets') + b('next', 'Next day') + '</div>' +
    '<p class="eyebrow is-muted tg">Show a rule</p><div class="try-grid">' + b('fourth', '4th training day') + b('best', 'New best (+5%)') + b('jump', 'Fake jump (+15%)') + b('duel', 'Finish a duel') + b('duelOne', 'One-sided duel') + b('rank', 'Reach next rank') + b('week', 'End the week') + '</div>' +
    '<div class="try-log" aria-live="polite">' + (log.length ? log.map((l) => '<p>' + esc(l) + '</p>').join('') : '<p>What happens shows here.</p>') + '</div>' +
    '<p class="eyebrow is-muted tg">Reveal motion</p><div class="seg" role="group" aria-label="Reveal motion">' +
    [['system', 'Follow phone'], ['full', 'Full'], ['reduce', 'Reduced']].map(([v, l]) => '<button data-motion="' + v + '" aria-pressed="' + (motion === v) + '">' + l + '</button>').join('') + '</div>' +
    '<button class="btn is-danger is-block tg" data-reset>Reset the sample</button>';
}

export function open(app) {
  const mount = (el) => {
    el.innerHTML = '<span class="grab" aria-hidden="true"></span>' + body(app);
    el.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', () => {
      const after = ACTIONS[btn.dataset.act](app);
      app.rerender();
      if (typeof after === 'function') after(); else mount(el);
    }));
    el.querySelectorAll('[data-motion]').forEach((btn) => btn.addEventListener('click', () => { app.setPart('prefs', (p) => ({ ...p, motion: btn.dataset.motion })); mount(el); }));
    el.querySelector('[data-reset]').addEventListener('click', () => { app.store.reset(); log = []; app.closeSheet(); app.go('vault'); app.toast('Sample reset.'); });
  };
  app.sheet('', mount, 'Try it');
}
