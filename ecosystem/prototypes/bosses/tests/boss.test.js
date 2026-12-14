// Run from the repo root: node --test ecosystem/prototypes/bosses/tests/
// Boss maths, liveness and the fake community. No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_RULES as R } from '../js/engine/rules.js';
import {
  roundNice, healthFor, phaseFor, tierFor, curve, applySet, applyRest, totals, milestones,
  rewardsFor, stumble, guildScore, rematchHealth, multiplier, rawHits, setLine, restLeft
} from '../js/engine/hits.js';
import { createLivenessCheck, PROMPTS, pickPrompt } from '../js/engine/liveness.js';
import { script } from '../js/engine/synth.js';
import { createCommunity, tick, addPending, settlePending, lostShare } from '../js/engine/community.js';
import { mulberry32 } from '../js/engine/synth.js';

const P = (n) => R.phases[n - 1];
const fresh = () => ({ days: {} });
const D1 = '2026-12-14', D2 = '2026-12-15';

test('health is 160 x fighters x 0.9, rounded to 2 figures', () => {
  assert.equal(roundNice(6048), 6000);
  assert.equal(healthFor(40), 5800);
  assert.equal(healthFor(1750), 250000);
  assert.equal(healthFor(15), 2200);
});

test('phases follow health lost, and each has its weakness', () => {
  assert.equal(phaseFor(0).name, 'Stone Skin');
  assert.equal(phaseFor(0.35).weak, 'squat');
  assert.equal(phaseFor(0.7).weak, 'plank');
  assert.equal(phaseFor(0.9).id, 4);
  assert.equal(phaseFor(1).id, 4);
  assert.equal(multiplier(P(2), 'squat'), 1.5);
  assert.equal(multiplier(P(2), 'squat', { shatter: true }), 2);
  assert.equal(multiplier(P(2), 'pushup'), 1);
});

test('tiers: Held, Repelled, Wounded, Defeated', () => {
  assert.equal(tierFor(0.39).name, 'Held');
  assert.equal(tierFor(0.4).name, 'Repelled');
  assert.equal(tierFor(0.71).name, 'Wounded');
  assert.equal(tierFor(1).print, 'Legendary');
});

test('the daily curve: 40 full, then 80 at half, at most 80', () => {
  assert.equal(curve(40), 40);
  assert.equal(curve(60), 50);
  assert.equal(curve(120), 80);
  assert.equal(curve(1000), 80);
});

test('plank: 1 hit per 5 s', () => {
  assert.equal(rawHits('plank', 59), 11);
  assert.equal(rawHits('squat', 12.7), 12);
  assert.equal(rawHits('squat', -5), 0);
});

test('one daily cap of 90, Rally included, the same for every kind', () => {
  for (const kind of ['camera', 'logged', 'self']) {
    let me = fresh();
    me = applySet(me, { date: D1, move: 'pushup', amount: 500, kind, phase: P(1) }).me;
    assert.equal(totals(me).hits, 90, kind);
    const again = applySet(me, { date: D1, move: 'pushup', amount: 50, kind, phase: P(1) });
    assert.equal(again.result.credited, 0);
    assert.ok(again.result.notes.includes('cap'));
  }
});

test('typed reps are not cut to half weight', () => {
  const typed = applySet(fresh(), { date: D1, move: 'squat', amount: 30, kind: 'self', phase: P(1) }).result;
  const cam = applySet(fresh(), { date: D1, move: 'squat', amount: 30, kind: 'camera', phase: P(1) }).result;
  assert.equal(typed.credited, cam.credited);
});

test('a weakness makes the day kinder: 40 squats in Rooted reach the full part sooner', () => {
  const r = applySet(fresh(), { date: D1, move: 'squat', amount: 40, kind: 'camera', phase: P(2) }).result;
  assert.equal(r.weighted, 60);
  assert.equal(r.credited, 40 + 10 + 10);   // 40 full, 20 at half, plus Rally (25 squats objective)
  assert.match(setLine(r), /40 reps \(x1.5 weakness\) → 60 hits/);
});

test('Rally comes once a day when an objective is done, x2 in the Last Stand', () => {
  let me = fresh();
  let r = applySet(me, { date: D1, move: 'pushup', amount: 10, kind: 'self', phase: P(1) });
  assert.equal(r.result.rallyAdded, 0);
  r = applySet(r.me, { date: D1, move: 'pushup', amount: 10, kind: 'self', phase: P(1) });
  assert.equal(r.result.rallyAdded, 10);
  r = applySet(fresh(), { date: D1, move: 'squat', amount: 15, kind: 'self', phase: P(4) });
  assert.equal(r.result.rallyAdded, 20);
});

test('rest taps count as showing up, at most 2 without a plan, and give no move', () => {
  let me = fresh();
  me = applyRest(me, { date: D1, phase: P(1) }).me;
  me = applyRest(me, { date: D2, phase: P(1) }).me;
  const third = applyRest(me, { date: '2026-12-16', phase: P(1) });
  assert.deepEqual(third.result.notes, ['no-rest-left']);
  assert.equal(totals(me).shownUp, 2);
  assert.equal(totals(me).moved, 0);
  assert.equal(restLeft(me), 0);
});

test('volume counts on at most 5 days; showing up still counts after that', () => {
  let me = fresh();
  for (let d = 1; d <= 6; d += 1) {
    me = applySet(me, { date: `2026-12-${10 + d}`, move: 'pushup', amount: 20, kind: 'camera', phase: P(1) }).me;
  }
  const sixth = me.days['2026-12-16'];
  assert.equal(sixth.raw, 0);
  assert.equal(sixth.rally, 10);
  assert.equal(totals(me).volumeDays, 5);
});

test('milestones and rewards: looks need 3 days with a counted move; typed counts', () => {
  let me = fresh();
  ['2026-12-14', '2026-12-15', '2026-12-16'].forEach((date) => {
    me = applySet(me, { date, move: 'pushup', amount: 25, kind: 'self', phase: P(1) }).me;
  });
  const m = Object.fromEntries(milestones(me).map((x) => [x.id, x.done]));
  assert.equal(m.first, true);
  assert.equal(m.shoulder, true);
  assert.equal(m.three, false);
  const rw = rewardsFor(me, 0.72);
  assert.equal(rw.cardPrint, 'Epic');
  assert.equal(rw.looksOpen, true);
  assert.equal(rw.looks.find((l) => l.id === 'bg').yours, true);
  assert.equal(rw.looks.find((l) => l.id === 'title').yours, false);
});

test('rest taps alone give the card print but no looks', () => {
  let me = fresh();
  me = applyRest(me, { date: D1, phase: P(1) }).me;
  me = applyRest(me, { date: D2, phase: P(1) }).me;
  me = applySet(me, { date: '2026-12-16', move: 'pushup', amount: 20, kind: 'self', phase: P(1) }).me;
  const rw = rewardsFor(me, 1);
  assert.equal(rw.cardPrint, 'Legendary');
  assert.equal(rw.looksOpen, false);
});

test('applySet never changes its input', () => {
  const me = Object.freeze({ days: Object.freeze({}) });
  const out = applySet(me, { date: D1, move: 'squat', amount: 10, kind: 'camera', phase: P(1) });
  assert.notEqual(out.me, me);
  assert.deepEqual(me.days, {});
});

test('stumble reads fighters joined, after day 2, once, and never raises health', () => {
  assert.equal(stumble({ health: 5800, lost: 1000, joined: 20, dayIndex: 1 }), null);
  assert.deepEqual(stumble({ health: 5800, lost: 1000, joined: 20, dayIndex: 2 }), { health: 2900 });
  assert.equal(stumble({ health: 5800, lost: 1000, joined: 35, dayIndex: 3 }), null);
  assert.equal(stumble({ health: 5800, lost: 1000, joined: 20, dayIndex: 3, stumbled: true }), null);
});

test('guild score: averages, so a small guild can win', () => {
  const small = [{ days: 5, hits: 200 }, { days: 4, hits: 160 }, { days: 3, hits: 170 }];
  const big = Array.from({ length: 20 }, (_, i) => ({ days: i % 2 ? 5 : 1, hits: 300 }));
  assert.equal(guildScore(small), 100);
  assert.ok(guildScore(big) < guildScore(small));
});

test('rematch health: weaker by what was lost, never under 30%', () => {
  assert.equal(rematchHealth(20000, 0.62), 7600);
  assert.equal(rematchHealth(20000, 0.95), 6000);
});

test('liveness: the asked hand up for half a second passes', () => {
  const prompt = PROMPTS.find((p) => p.id === 'left-hand');
  const check = createLivenessCheck(prompt);
  const frames = script('squat', [{ do: 'stand', ms: 500 }, { do: 'raise', hand: 'left', ms: 1000 }]);
  const results = frames.map((f) => check.push(f));
  assert.equal(results.at(-1), 'pass');
});

test('liveness: the wrong hand does not pass, and it times out', () => {
  const prompt = PROMPTS.find((p) => p.id === 'left-hand');
  const check = createLivenessCheck(prompt, { timeoutMs: 2000 });
  const frames = script('squat', [{ do: 'raise', hand: 'right', ms: 2500 }]);
  frames.forEach((f) => check.push(f));
  assert.equal(check.result, 'fail');
});

test('liveness: picks a prompt from the list', () => {
  assert.equal(pickPrompt(() => 0).id, 'left-hand');
  assert.equal(pickPrompt(() => 0.99).id, 'right-hand');
});

test('community: ticks every 10 s, slowly, and leaves the last 2% for real hands', () => {
  const rng = mulberry32(5);
  let c = createCommunity({ now: 0, rng });
  assert.equal(c.health, 5800);
  const names = [{ name: 'Mira', guild: 'Iron Lantern' }];
  const same = tick(c, { now: 9000, rng, names });
  assert.equal(same.steps, 0);
  const one = tick(c, { now: 10000, rng, names });
  assert.equal(one.steps, 1);
  assert.ok(one.hit <= 5);
  c = { ...c, lost: 5600 };
  for (let i = 1; i < 30; i += 1) c = tick(c, { now: i * 600000, rng, names }).state;
  assert.ok(c.lost <= Math.floor(5800 * 0.98));
});

test('community: your hits wait as pending until the next poll', () => {
  let c = createCommunity({ now: 0, rng: mulberry32(1) });
  const before = c.lost;
  c = addPending(c, 40);
  assert.equal(c.lost, before);
  const s = settlePending(c);
  assert.equal(s.state.lost, before + 40);
  assert.equal(s.state.pending, 0);
  assert.ok(lostShare(s.state) > 0);
});

test('the set line says "1 hit", not "1 hits", and leaves out "0 over"', () => {
  assert.equal(setLine({ move: 'plank', amount: 7, credited: 1, over: 0, mult: 1, notes: [] }), '7 s → 1 hit');
  assert.equal(setLine({ move: 'squat', amount: 1, credited: 1, over: 0, mult: 1, notes: [] }), '1 rep → 1 hit');
  assert.equal(setLine({ move: 'squat', amount: 30, credited: 20, over: 5, mult: 1, notes: [] }), '30 reps → 20 hits, 5 over your full part');
});
