// Run from the repo root: node --test ecosystem/prototypes/bosses/tests/
// The Council fairness rules (council/v2-ecosystem.md decisions 13 to 15). No DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_RULES as R } from '../js/engine/rules.js';
import { applySet, applyRest, totals, milestones, rewardsFor, objectivesFor, rallyFor, emptyDay } from '../js/engine/hits.js';

const P = (n) => R.phases[n - 1];
const fresh = () => ({ days: {} });
const dates = ['2026-12-14', '2026-12-15', '2026-12-16'];
const done = (me) => Object.fromEntries(milestones(me).map((m) => [m.id, m.done]));

test('logged sets cannot skip the cap: logged, typed and camera share one 90 a day', () => {
  let me = fresh();
  me = applySet(me, { date: dates[0], move: 'pushup', amount: 100, kind: 'logged', phase: P(1) }).me;
  const typed = applySet(me, { date: dates[0], move: 'squat', amount: 100, kind: 'self', phase: P(1) });
  const cam = applySet(typed.me, { date: dates[0], move: 'squat', amount: 100, kind: 'camera', phase: P(1) });
  assert.equal(totals(cam.me).hits, R.dailyCap);
  assert.equal(cam.result.credited, 0);
});

test('an adapted move typed in shows you up in every phase (ability is never a gate)', () => {
  for (const phase of R.phases) {
    const r = applySet(fresh(), { date: dates[0], move: 'adapted', amount: R.adaptedRepsToShowUp, kind: 'self', phase });
    assert.ok(r.result.rallyAdded > 0, phase.name);
  }
  const few = applySet(fresh(), { date: dates[0], move: 'adapted', amount: 5, kind: 'self', phase: P(1) });
  assert.equal(few.result.rallyAdded, 0);
});

test('an adapted move never gets a weakness bonus and is never camera-counted by itself', () => {
  const r = applySet(fresh(), { date: dates[0], move: 'adapted', amount: 20, kind: 'self', phase: P(2) }).result;
  assert.equal(r.mult, 1);
  assert.equal(r.weighted, 20);
});

test('looks and the All Three card can be earned with only an adapted move', () => {
  let me = fresh();
  dates.forEach((date) => { me = applySet(me, { date, move: 'adapted', amount: 40, kind: 'self', phase: P(1) }).me; });
  assert.equal(totals(me).moved, 3);
  assert.equal(done(me).three, true);
  assert.equal(rewardsFor(me, 1).looksOpen, true);
  assert.equal(rewardsFor(me, 1).looks.find((l) => l.id === 'title').yours, true);
});

test('Fair Share is a title, so 160 hits on 2 days is not enough', () => {
  let me = fresh();
  me = applySet(me, { date: dates[0], move: 'pushup', amount: 200, kind: 'self', phase: P(1) }).me;
  me = applySet(me, { date: dates[1], move: 'pushup', amount: 200, kind: 'self', phase: P(1) }).me;
  assert.ok(totals(me).hits >= R.fairShare);
  assert.equal(done(me).fair, false);
  me = applySet(me, { date: dates[2], move: 'pushup', amount: 1, kind: 'self', phase: P(1) }).me;
  assert.equal(done(me).fair, true);
});

test('rest taps count for the card print but never for Fair Share or looks', () => {
  let me = fresh();
  me = applyRest(me, { date: dates[0], phase: P(1) }).me;
  me = applyRest(me, { date: dates[1], phase: P(1) }).me;
  me = applySet(me, { date: dates[2], move: 'pushup', amount: 20, kind: 'self', phase: P(1) }).me;
  assert.equal(done(me).shoulder, true);
  assert.equal(done(me).fair, false);
  assert.equal(rewardsFor(me, 0.7).cardPrint, 'Epic');
  assert.equal(rewardsFor(me, 0.7).looks.every((l) => !l.yours), true);
});

test('Shield Wall makes Rally 15, and the 90 cap still holds', () => {
  assert.equal(rallyFor(P(1)), 10);
  assert.equal(rallyFor(P(1), { shieldWall: true }), 15);
  assert.equal(rallyFor(P(4), { shieldWall: true }), 30);
  const r = applySet(fresh(), { date: dates[0], move: 'pushup', amount: 500, kind: 'self', phase: P(4), abilities: { shieldWall: true } });
  assert.equal(r.result.day, R.dailyCap);
  const rest = applyRest(fresh(), { date: dates[0], phase: P(1), abilities: { shieldWall: true } });
  assert.equal(rest.result.credited, 15);
});

test('new accounts: volume up to 40 a day, Rally on top, with a plain line', () => {
  const r = applySet(fresh(), { date: dates[0], move: 'pushup', amount: 100, kind: 'self', phase: P(1), standing: 'new' });
  assert.equal(r.result.credited, R.newAccountVolumeCap + R.rally);
  assert.ok(r.result.notes.includes('new-cap'));
  const counted = applySet(fresh(), { date: dates[0], move: 'pushup', amount: 100, kind: 'self', phase: P(1) });
  assert.ok(counted.result.credited > r.result.credited);
});

test('old saved days without the adapted move still work', () => {
  const old = { days: { [dates[0]]: { ...emptyDay(), moves: { squat: 5, pushup: 0, plank: 0 } } } };
  const r = applySet(old, { date: dates[0], move: 'adapted', amount: 15, kind: 'self', phase: P(1) });
  assert.equal(r.me.days[dates[0]].moves.adapted, 15);
  assert.equal(totals(r.me).moves.squat, 5);
  assert.ok(objectivesFor(P(1))[0].done(r.me.days[dates[0]]));
});
