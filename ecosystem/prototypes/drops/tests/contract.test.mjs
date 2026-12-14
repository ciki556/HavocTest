/* Run: node --test ecosystem/prototypes/drops/tests/  (from the repo root). Node only, no packages.
   Checks the drops engine only talks to other systems through ecosystem/contracts/:
   it reads havoc.activity-event/1 and the snapshot's milestones, and every reward it writes
   passes havoc.ecosystem-reward/1 (checked with contracts/tools/validate.mjs). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  createState, applyEvents, openDrop, fromActivityEvents, fromSnapshot, toRewards, sealed, fuse
} from '../js/engine/drops-engine.js';
import { RULES } from '../js/rules.js';
import { CATALOGUE } from '../data/catalogue.js';
import { buildSample } from '../data/sample.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DROPS = path.resolve(HERE, '..');
const CONTRACTS = path.resolve(HERE, '../../../contracts');
const ctx = { rules: RULES, catalogue: CATALOGUE };
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function validate(schemaName, docs) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'drops-contract-')), schemaName + '.json');
  fs.writeFileSync(file, JSON.stringify(docs));
  const run = spawnSync(process.execPath, [path.join(CONTRACTS, 'tools/validate.mjs'), path.join(CONTRACTS, schemaName + '.schema.json'), file], { encoding: 'utf8' });
  return { ok: run.status === 0, out: run.stdout + run.stderr };
}

function event(type, day, data, extra) {
  return {
    schema: 'havoc.activity-event/1', eventId: type + ':u1:' + day + (extra && extra.ref ? ':' + extra.ref : ''), type, userId: 'u1', day,
    occurredAt: day + 'T18:00:00Z', source: { system: 'mock', table: 'set_logs', ref: day }, verification: type === 'habit_done' ? 'ticked' : 'logged', data,
    ...(extra && extra.supersedes ? { supersedes: extra.supersedes } : {})
  };
}

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return jsFiles(p);
    return /\.(m?js|html)$/.test(e.name) ? [p] : [];
  });
}

test('contract: the drops prototype imports no other engine', () => {
  const offenders = jsFiles(DROPS).flatMap((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const specs = [...text.matchAll(/(?:import|from)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    return specs.filter((s) => s.startsWith('.') && !path.resolve(path.dirname(file), s).startsWith(DROPS + path.sep)).map((s) => path.relative(DROPS, file) + ' -> ' + s);
  });
  assert.deepEqual(offenders, []);
});

test('contract: the shared activity-event example translates and earns drops', () => {
  const sample = readJson(path.join(CONTRACTS, 'examples/activity-event.example.json'));
  const real = fromActivityEvents(sample);
  const proto = fromActivityEvents(sample, { prototype: true });
  assert.equal(real.events.length, 0, 'a real engine refuses mock events');
  assert.deepEqual(proto.events.map((e) => e.type), ['training_day', 'habit_day', 'lift_best', 'week_closed']);
  assert.equal(proto.events[3].week, '2026-12-07');
  const out = applyEvents(createState({ user: 'u_sample_01', season: '2026', secret: 's', today: '2026-12-14' }), proto.events, ctx);
  assert.equal(out.drops.filter((d) => d.kind === 'training').length, 1);
});

test('contract: replays count once, unused types are skipped, bad events are refused', () => {
  const w = event('workout_done', '2027-01-04', { sets: 8, exercises: 2, families: { squat: 4, other: 4 }, qualifying: true });
  const rest = event('rest_day', '2027-01-05', { planned: true });
  const bad = { ...w, eventId: 'x:1', day: '04/01/2027' };
  const out = fromActivityEvents([w, w, rest, bad, null], { prototype: true });
  assert.equal(out.events.length, 1);
  assert.deepEqual(out.events[0].families, { squat: 4 }, "the 'other' family is not a drops family");
  assert.deepEqual(out.skipped.map((s) => s.reason), ['replay', 'not read by drops', 'bad day', 'not an object']);
});

test('contract: habits and a same-day withdrawal come through as the engine expects', () => {
  const day = '2027-01-04';
  const list = ['sleep', 'water', 'steps'].map((t) => event('habit_done', day, { task: t }, { ref: t }));
  const gone = event('withdrawn', day, { reason: 'task_unticked_same_day' }, { ref: 'w', supersedes: list[0].eventId });
  const { events } = fromActivityEvents([...list, gone], { prototype: true });
  const out = applyEvents(createState({ user: 'u1', season: '2027', secret: 's', today: day }), events, ctx);
  assert.deepEqual(events.map((e) => e.type), ['habit_day', 'withdrawn'], 'same-day habits arrive as one habit day');
  assert.deepEqual(events[0].tasks, ['sleep', 'water', 'steps']);
  assert.equal(events[1].what, 'tasks');
  assert.equal(out.state.drops[0].status, 'withdrawn');
});

test('contract: snapshot milestones give Rank cards and the season end, nothing else', () => {
  const snap = readJson(path.join(CONTRACTS, 'examples/progression-snapshot.example.json'));
  const withEnd = { ...snap, milestones: [...snap.milestones, { id: 'season_ended:u_sample_01:2026:diamond', type: 'season_ended', at: '2026-12-31T23:59:00Z', season: '2026', value: 'diamond' }] };
  const { events } = fromSnapshot(withEnd);
  assert.deepEqual(events.map((e) => e.type), ['rank_reached', 'season_ended']);
  assert.equal(events[0].rank, 'silver');
  assert.equal(fromSnapshot({ ...snap, schema: 'other/1' }).events.length, 0);
});

test('contract: every reward from Maya\'s season passes havoc.ecosystem-reward/1', () => {
  const engine = buildSample();
  const opened = sealed(engine).reduce((s, d) => openDrop(s, d.id, ctx).state, engine);
  const stack = opened.cards.find((c) => !c.earned && c.print === 'common' && opened.cards.filter((x) => x.subject === c.subject && x.print === 'common' && x.season === c.season).length >= 3);
  const fused = stack ? fuse(opened, { subject: stack.subject, print: 'common', season: stack.season }, '2027-03-17').state : opened;
  const rewards = toRewards(fused, { style: 'two_ink' });
  const result = validate('ecosystem-reward', rewards);
  assert.ok(result.ok, result.out);
  assert.ok(rewards.some((r) => r.kind === 'drop') && rewards.some((r) => r.kind === 'card'));
  assert.ok(rewards.every((r) => r.cosmetic === true && r.effects.length === 0 && r.transferable === false));
  assert.equal(new Set(rewards.map((r) => r.rewardId)).size, rewards.length, 'reward ids are unique');
});

test('contract: a drop points at the card it becomes', () => {
  const day = '2027-01-04';
  const w = event('workout_done', day, { sets: 8, exercises: 2, families: { squat: 4, press: 4 }, qualifying: true });
  const { events } = fromActivityEvents([w], { prototype: true });
  const earned = applyEvents(createState({ user: 'u1', season: '2027', secret: 's', today: day }), events, ctx).state;
  const after = openDrop(earned, earned.drops[0].id, ctx).state;
  const [drop, card] = toRewards(after);
  assert.equal(drop.drop.opened, true);
  assert.equal(drop.drop.cardRewardId, card.rewardId);
  assert.ok(validate('ecosystem-reward', [drop, card]).ok);
});
