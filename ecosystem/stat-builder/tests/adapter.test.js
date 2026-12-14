// The simulated app interface: history, starting profile, pause and resume, the event.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { adapter, fixture, scoreFixture } = require('./helpers.js');
const schemaCheck = require('./lib/schema-check.js');

const SEED_SCHEMA = schemaCheck.loadSchema('character-seed');

function make() {
  let tick = 0;
  return adapter.createStandalone({
    storage: adapter.memoryStorage(),
    now: () => new Date(Date.UTC(2026, 11, 14, 12, 0, tick++)),
    random: () => 0.5
  });
}

function resultFor(name, id) {
  const f = fixture(name);
  return scoreFixture({ ...f, meta: { ...f.meta, assessmentId: id } });
}

test('the standalone adapter has the full documented shape', () => {
  assert.deepEqual(adapter.checkShape(make()), []);
  assert.deepEqual(adapter.checkShape({ getContext() {} }).includes('saveRun'), true);
});

test('runs are saved newest first and capped at 24', () => {
  const a = make();
  for (let i = 0; i < 26; i += 1) a.saveRun(resultFor('average', 'sa_run_' + String(i).padStart(4, '0')));
  const runs = a.listRuns();
  assert.equal(runs.length, 24);
  assert.equal(runs[0].assessmentId, 'sa_run_0025');
  a.clearRuns();
  assert.deepEqual(a.listRuns(), []);
});

test('the starting profile comes from the first saved run whose answer check is not low', () => {
  const a = make();
  assert.equal(a.startingProfile(), null);
  a.saveRun(resultFor('contradictory', 'sa_first_low'));
  assert.equal(a.startingProfile(), null, 'a low run never seeds');
  a.saveRun(resultFor('average', 'sa_second_ok'));
  a.saveRun(resultFor('athlete', 'sa_third_ok'));
  const seed = a.startingProfile();
  assert.equal(seed.assessmentId, 'sa_second_ok');
  assert.deepEqual(schemaCheck.validate(SEED_SCHEMA, seed), []);
  assert.deepEqual(Object.keys(seed.stats.STR).sort(), ['confidence', 'score']);
});

test('saving a run emits assessment.completed with the contract payload, nothing else', () => {
  const a = make();
  const seen = [];
  const off = a.on('assessment.completed', (e) => seen.push(e));
  const r = resultFor('average', 'sa_event_0001');
  a.saveRun(r);
  off();
  a.saveRun(resultFor('average', 'sa_event_0002'));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].event, 'assessment.completed');
  assert.equal(seen[0].result.assessmentId, 'sa_event_0001');
  assert.equal(seen[0].startingProfile.schema, 'havoc.starting-profile/1');
  assert.throws(() => a.on('xp.awarded', () => {}), /Only/);
});

test('saveRun refuses anything that is not a self-reported assessment result', () => {
  const a = make();
  assert.throws(() => a.saveRun({ schema: 'other' }), /stat-assessment/);
  assert.throws(() => a.saveRun({ ...resultFor('average', 'sa_bad_00001'), selfReported: false }), /selfReported/);
});

test('a paused run is kept per bank version; one from another version is dropped', () => {
  const storage = adapter.memoryStorage();
  const a = adapter.createStandalone({ storage });
  a.saveProgress({ bankVersion: '0.9.0', index: 3 });
  a.saveProgress({ bankVersion: '1.0.0', index: 5 });
  assert.equal(a.loadProgress('1.0.0').index, 5);
  assert.equal(storage.getItem('havoc.statbuilder.run.v0.9.0'), null);
  a.clearProgress('1.0.0');
  assert.equal(a.loadProgress('1.0.0'), null);
});

test('context defaults to "Don\'t scale" and stays on the device', () => {
  const a = make();
  assert.deepEqual(a.getContext(), { ageBand: 'none', bodyScale: 'none' });
  a.setContext({ ageBand: '50-59', bodyScale: 'women' });
  assert.deepEqual(a.getContext(), { ageBand: '50-59', bodyScale: 'women' });
});

test('assessment ids are long enough for the contract and come from the injected clock', () => {
  const id = make().newAssessmentId();
  assert.match(id, /^sa_2026-12-14_[0-9a-f]{8}$/);
});

test('a broken saved history is treated as empty, not a crash', () => {
  const storage = adapter.memoryStorage();
  storage.setItem('havoc.statbuilder.history', '{not json');
  assert.deepEqual(adapter.createStandalone({ storage }).listRuns(), []);
});

test('saved history entries that are not results are skipped, not shown', () => {
  const storage = adapter.memoryStorage();
  const good = resultFor('average', 'sa_2026-12-14_0000000a');
  storage.setItem('havoc.statbuilder.history', JSON.stringify([{ stats: 5 }, null, 'x', good, { schema: 'havoc.stat-assessment/1' }]));
  const a = adapter.createStandalone({ storage });
  const runs = a.listRuns();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].assessmentId, good.assessmentId);
  assert.ok(a.startingProfile());
});

test('a broken or empty saved context falls back to "Don\'t scale"', () => {
  for (const raw of ['null', '5', '"x"', '[]', '{"ageBand":7,"bodyScale":{}}']) {
    const storage = adapter.memoryStorage();
    storage.setItem('havoc.statbuilder.context', raw);
    assert.deepEqual(adapter.createStandalone({ storage }).getContext(), { ageBand: 'none', bodyScale: 'none' }, raw);
  }
});
