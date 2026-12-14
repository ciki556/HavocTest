// Boundaries: the Progression and Ecosystem engines only read the assessment result, never write it.
// Run: node --test ecosystem/prototypes/rpg/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { startingProfile } from '../js/seed/starting-profile.js';
import { createBackend } from '../data/mock-backend.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SAMPLE_TEXT = readFileSync(here('../../../contracts/examples/assessment-result.example.json'), 'utf8');
const REWARDS_TEXT = readFileSync(here('../../../contracts/examples/ecosystem-reward.example.json'), 'utf8');

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

async function frozenBackend(storage = memoryStorage()) {
  const sample = deepFreeze(JSON.parse(SAMPLE_TEXT));
  const fetchJson = async (url) => (url.includes('assessment') ? sample : JSON.parse(REWARDS_TEXT));
  const api = await createBackend({ sampleUrl: 'assessment', rewardsUrl: 'rewards', storage, fetchJson });
  return { api, sample, storage };
}

test('the seed copies the assessment and never shares objects with it', () => {
  const sample = deepFreeze(JSON.parse(SAMPLE_TEXT));
  const seed = startingProfile(sample);
  assert.notEqual(seed.stats, sample.stats);
  assert.notEqual(seed.stats.STR, sample.stats.STR);
  assert.equal(JSON.stringify(sample), JSON.stringify(JSON.parse(SAMPLE_TEXT)));
});

test('a full session of actions leaves the frozen assessment result exactly as it was', async () => {
  const { api, sample } = await frozenBackend();
  const guildId = api.state.eco.guilds.find((g) => g.joinType === 'open').id;
  const steps = [
    ['join', { guildId }], ['pickDaily', { questId: 'x' }], ['tick', { task: 'sleep' }],
    ['equip', { slot: 'badge', itemId: 'badge.chalk' }], ['leave', {}],
    ['appeal', { reason: 'wrong_log', note: 'test' }],
  ];
  for (const [type, args] of steps) await api.act(type, args); // frozen input: any write would throw
  await api.setPrefs({ viewAs: 'review' });
  await api.setPrefs({ scenario: 'launch' });
  await api.reset();
  api.me();
  assert.equal(JSON.stringify(sample), JSON.stringify(JSON.parse(SAMPLE_TEXT)));
});

function engineFiles(dir) {
  return readdirSync(here(dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory()
    ? engineFiles(`${dir}${d.name}/`)
    : d.name.endsWith('.js') ? [`${dir}${d.name}`] : []));
}

test('engines never import the assessment side, the mock data or each other', () => {
  const engines = { progression: 'ecosystem', ecosystem: 'progression' };
  for (const [engine, other] of Object.entries(engines)) {
    const files = engineFiles(`../js/${engine}/`);
    assert.ok(files.some((f) => f.includes('/config/')), `${engine} config files are checked too`);
    for (const file of files) {
      const src = readFileSync(here(file), 'utf8');
      const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
      for (const spec of imports) {
        assert.ok(spec.startsWith('./') || spec.startsWith('../'), `${file} imports a package: ${spec}`);
        assert.doesNotMatch(spec, /(seed|data|ui|stat-builder)\//, `${file} reaches outside its engine: ${spec}`);
        assert.ok(!spec.includes(`${other}/`), `${file} imports the ${other} engine: ${spec}`);
      }
      assert.doesNotMatch(src, /localStorage|fetch\(|document\.|window\./, `${file} touches the browser`);
    }
  }
});

test('Start over wipes saved clicks; a reload replays them', async () => {
  const storage = memoryStorage();
  const first = await frozenBackend(storage);
  const guildId = first.api.state.eco.guilds.find((g) => g.joinType === 'open').id;
  const joined = await first.api.act('join', { guildId });
  assert.equal(joined.ok, true);
  const reloaded = await frozenBackend(storage);
  assert.ok(reloaded.api.state.eco.guilds.find((g) => g.id === guildId).members.some((m) => m.userId === reloaded.api.ME.id));
  await reloaded.api.reset();
  const again = await frozenBackend(storage);
  assert.equal(again.api.state.eco.guilds.some((g) => g.members.some((m) => m.userId === again.api.ME.id)), false);
});
