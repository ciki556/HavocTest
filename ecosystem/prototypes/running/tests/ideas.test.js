// Session, Ghost Run, First Run, Expedition and economy checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, addSteps, addMetres, addFlag, summarize, activeCurve, learnWalkCadence, SESSION_RULES } from '../js/engine/session.js';
import { ghostChoices, raceState, raceResult, sideChange, liveActiveSeconds } from '../js/engine/ghost.js';
import { STAGES, planAt, planMs, followed, pathProgress, nextStage } from '../js/engine/firstrun.js';
import { expeditionState, legsFrom, sessionEffect, ROUTE } from '../js/engine/expedition.js';
import { weekLedger, sessionGain, levelAfter, weekStart, bossCounted, FAKE_PROFILE } from '../js/engine/economy.js';

const MIN = 60000;
/** A local time (the day and week rules use the phone's own day). */
const at = (y, mo, d, h) => new Date(y, mo, d, h).getTime();
/** A made-up session: perMinute = steps in each minute, spread over its six slots. */
function made(perMinute, { id = 's', startedAt = at(2026, 11, 14, 9), metresPerMinute = 0, gps = false } = {}) {
  let s = createSession({ id, startedAt, gps });
  perMinute.forEach((steps, m) => {
    for (let k = 0; k < 6; k += 1) {
      const t = m * MIN + k * 10000 + 5000;
      s = addSteps(s, Math.round(steps / 6), t);
      s = addMetres(s, metresPerMinute / 6, t);
    }
  });
  return addSteps(s, 0, perMinute.length * MIN);
}

test('an active minute needs 60 phone steps; walking counts the same as running', () => {
  const sum = summarize(made([120, 120, 30, 162, 54]));
  assert.equal(sum.activeMinutes, 3);
  assert.equal(sum.steps, 120 + 120 + 30 + 162 + 54);
});

test('run minutes sit clearly above your own walking cadence', () => {
  const history = [made([108, 108, 108, 114, 114, 108])];
  assert.equal(learnWalkCadence(history), 108);
  const sum = summarize(made([108, 132, 162]), history);
  assert.equal(sum.runMinutes, 2);
});

test('with GPS on, a minute that moved too far for its steps is a vehicle minute and does not count', () => {
  const sum = summarize(made([120, 120], { metresPerMinute: 800, gps: true }));
  assert.equal(sum.vehicleMinutes, 2);
  assert.equal(sum.activeMinutes, 0);
});

test('sessions are never changed in place', () => {
  const s = createSession({ id: 'a', startedAt: 1 });
  const s2 = addSteps(s, 5, 1000);
  assert.equal(s.slots.length, 0);
  assert.equal(s2.slots[0], 5);
  assert.equal(addFlag(addFlag(s2, 'shake'), 'shake').flags.length, 1);
});

test('Ghost Run: ghosts come only from your own sessions, last, best and first', () => {
  const a = made([110, 110, 110, 110], { id: 'a', startedAt: 1000 });
  const b = made([110, 110, 110, 110, 110, 110], { id: 'b', startedAt: 2000 });
  const c = made([110, 110, 110], { id: 'c', startedAt: 3000 });
  const tiny = made([110], { id: 'tiny', startedAt: 4000 });
  const ghosts = ghostChoices([a, b, c, tiny]);
  assert.deepEqual(ghosts.map((g) => `${g.key}:${g.sessionId}`), ['last:c', 'best:b', 'first:a']);
});

test('Ghost Run: ahead and behind are in active minutes, and the cue fires on a pass', () => {
  const ghost = ghostChoices([made([110, 110, 0, 0, 110], { id: 'g' })])[0];
  const mine = made([110, 110, 110, 110]).slots;
  const at4 = raceState(ghost, mine, 4 * MIN);
  assert.equal(at4.side, 'ahead');
  assert.ok(Math.abs(at4.gapS - 120) < 1, `gap ${at4.gapS}`);
  assert.equal(sideChange('behind', 'ahead'), 'passed');
  assert.equal(sideChange('ahead', 'behind'), 'caught');
  assert.equal(sideChange('ahead', 'level'), null);
});

test('Ghost Run: you win only if you finish the race ahead', () => {
  const ghost = ghostChoices([made([110, 110, 110, 0, 110], { id: 'g' })])[0];
  assert.equal(raceResult(ghost, made([110, 110, 110, 110, 110]).slots, 5 * MIN).won, true);
  assert.equal(raceResult(ghost, made([110, 110]).slots, 2 * MIN).finished, false);
});

test('Ghost Run: the live count includes the slot in progress when you are on the rhythm', () => {
  const slots = [10, 10, 5];
  assert.ok(Math.abs(liveActiveSeconds(slots, 25000) - 25) < 0.01);
  assert.equal(liveActiveSeconds([10, 10, 0], 25000), 20);
});

test('First Run: stage 1 is walking only, and the plan says what comes next', () => {
  assert.ok(STAGES[0].blocks.every((b) => b.kind === 'walk'));
  assert.equal(STAGES.length, 9);
  const s2 = STAGES[1];
  assert.deepEqual([planAt(s2, 0).kind, planAt(s2, 5 * MIN + 1).kind, planAt(s2, 6 * MIN + 1).kind], ['walk', 'run', 'walk']);
  assert.equal(planAt(s2, planMs(s2)).done, true);
});

test('First Run: a stage needs 3 followed sessions; skipped stages give no card', () => {
  const stage = STAGES[0];
  const good = { durationMs: planMs(stage), activeMinutes: 18 };
  assert.equal(followed(stage, good), true);
  assert.equal(followed(stage, { durationMs: planMs(stage), activeMinutes: 5 }), false);
  const done = [1, 2, 3].map(() => ({ mode: 'firstrun', stage: 1, followed: true }));
  const p = pathProgress([...done, { mode: 'firstrun', stage: 5, followed: true }], 1);
  assert.equal(p.cards, 1);
  assert.equal(nextStage(p), 2);
  assert.equal(p.stages[4].count, 1);
  assert.equal(p.stages[4].card, false);
});

test('Expedition: the first session of 10+ active minutes reaches the first landmark', () => {
  const st = expeditionState([{ id: 'a', startedAt: at(2026, 11, 14, 9), activeMinutes: 12 }]);
  assert.equal(st.leg, 1);
  assert.equal(st.reached[0].name, ROUTE.landmarks[0].name);
  assert.equal(sessionEffect(expeditionState([]), st).landmarks.length, 1);
});

test('Expedition: the map moves per session, not per minute, and at most 2 legs a day', () => {
  const day = at(2026, 11, 14, 8);
  const sessions = [60, 15, 15, 15].map((m, i) => ({ id: `s${i}`, startedAt: day + i * 3600000, activeMinutes: m }));
  assert.equal(legsFrom(sessions).length, 2);
  assert.equal(legsFrom([{ id: 'short', startedAt: day, activeMinutes: 9 }]).length, 0);
});

test('Economy: phone steps pay no RP, and the daily cap is 60 active minutes', () => {
  const now = at(2026, 11, 16, 20);
  const s = { startedAt: at(2026, 11, 16, 9), activeMinutes: 95 };
  const led = weekLedger([s], now);
  assert.equal(led.rp, 0);
  assert.equal(led.today.counted, 60);
  assert.equal(led.bossHitsToday, 50, '60 minutes on the boss curve: 40 full + 20 at half');
});

test('Economy: 4 cardio20 days keep the END habit, inside the END cap of 2.0', () => {
  const monday = weekStart(at(2026, 11, 16, 12));
  const days = [0, 1, 2, 3].map((d) => ({ startedAt: monday + d * 86400000 + 9 * 3600000, activeMinutes: 25, ghostWon: true }));
  const led = weekLedger(days, monday + 4 * 86400000);
  assert.equal(led.habitKept, true);
  assert.equal(led.questDone, true);
  assert.equal(led.endGrowth, Math.min(2.0 - FAKE_PROFILE.endGrowthLogged, 1.5));
  assert.equal(led.keptWeek.runs, 2, 'at most 2 run sessions count for the kept week');
  assert.equal(led.drops, 3 - FAKE_PROFILE.trainingDropsThisWeek, 'drops share the Training limit');
});

test('Economy: one session shows what it adds; more minutes past the cap add nothing', () => {
  const now = at(2026, 11, 16, 20);
  const before = [{ startedAt: at(2026, 11, 16, 8), activeMinutes: 50 }];
  const gain = sessionGain(before, { startedAt: at(2026, 11, 16, 18), activeMinutes: 30 }, now);
  assert.equal(gain.countedMinutes, 10);
  assert.equal(gain.capped, true);
  assert.equal(gain.rp, 0);
});

test('Level: n to n+1 costs 2 + 0.1 x n raw growth', () => {
  assert.deepEqual(levelAfter(12, 3.0, 0.3), { level: 13, progress: 0.1, cost: 3.3 });
});

test('the active curve and slot rules agree with the session rules', () => {
  assert.deepEqual(activeCurve([10, 9, 12]), [10, 10, 20]);
  assert.equal(SESSION_RULES.activeStepsPerSlot * SESSION_RULES.slotsPerMinute, SESSION_RULES.activeStepsPerMinute);
});

test('Boss curve: 40 hits in full, then half up to 120, at most 90 with the Rally hit', () => {
  assert.equal(bossCounted(30), 30);
  assert.equal(bossCounted(60), 50);
  assert.equal(bossCounted(120), 80);
  assert.equal(bossCounted(500), 80, 'over 120 adds nothing');
  assert.equal(bossCounted(500, true), 90, 'one daily cap of 90, Rally included');
  assert.equal(bossCounted(0, true), 10);
});

test('Boss hits from runs share the day with other evidence (no separate cap)', () => {
  const now = at(2026, 11, 16, 20);
  const run = { startedAt: at(2026, 11, 16, 9), activeMinutes: 60 };
  const busy = { ...FAKE_PROFILE, bossHitsToday: 120, bossRallyToday: true };
  assert.equal(weekLedger([run], now, busy).bossHitsToday, 0, 'the day was already full');
  const some = { ...FAKE_PROFILE, bossHitsToday: 20 };
  assert.equal(weekLedger([run], now, some).bossHitsToday, 20 + 20, '20 more in full, then 40 at half');
});

test('Ghost Run: a finish inside the 5-second margin is a draw, not a win', () => {
  const ghost = ghostChoices([made([110, 110, 110, 110], { id: 'g' })])[0];
  const res = raceResult(ghost, made([110, 110, 110, 110]).slots, 4 * MIN);
  assert.equal(res.won, false);
  assert.equal(res.tied, true);
});
