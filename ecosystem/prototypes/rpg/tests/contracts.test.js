// Contracts: what the prototype's engines hand on must match the JSON Schemas in ecosystem/contracts.
// It runs the contracts' own checker (contracts/tools/validate.mjs) on what the engines make.
// Run: node --test ecosystem/prototypes/rpg/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import { createBackend } from '../data/mock-backend.js';
import { toSnapshot } from '../js/progression/character.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const CONTRACTS = here('../../../contracts/');
const VALIDATOR = join(CONTRACTS, 'tools', 'validate.mjs');
const SAMPLE_TEXT = readFileSync(join(CONTRACTS, 'examples', 'assessment-result.example.json'), 'utf8');
const REWARDS_TEXT = readFileSync(join(CONTRACTS, 'examples', 'ecosystem-reward.example.json'), 'utf8');
const SAMPLE_PEOPLE = 12;

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

async function backend() {
  const fetchJson = async (url) => JSON.parse(url.includes('assessment') ? SAMPLE_TEXT : REWARDS_TEXT);
  return createBackend({ sampleUrl: 'assessment', rewardsUrl: 'rewards', storage: memoryStorage(), fetchJson });
}

/** Writes the docs to a temp file and runs the contract checker. Returns its output. */
function checkAgainst(contract, docs) {
  const dir = mkdtempSync(join(tmpdir(), 'rpg-contract-'));
  const file = join(dir, `${contract}.json`);
  writeFileSync(file, JSON.stringify(docs));
  try {
    return { ok: true, out: execFileSync(process.execPath, [VALIDATOR, join(CONTRACTS, `${contract}.schema.json`), file], { encoding: 'utf8' }) };
  } catch (err) {
    return { ok: false, out: String(err.stdout || err.message) };
  }
}

function assertValid(contract, docs) {
  const res = checkAgainst(contract, docs);
  assert.ok(res.ok, `${contract} failed its schema:\n${res.out}`);
}

test('the starting seed matches havoc.starting-profile/1', async () => {
  const api = await backend();
  assertValid('character-seed', [api.seed]);
});

test('your character snapshot matches havoc.character-snapshot/1 in every demo view', async () => {
  const api = await backend();
  const snaps = [];
  for (const viewAs of ['you', 'review', 'under16']) {
    await api.setPrefs({ viewAs });
    snaps.push(api.me().snapshot);
  }
  assertValid('progression-snapshot', snaps);
});

test('other people\'s snapshots match havoc.character-snapshot/1', async () => {
  const api = await backend();
  const people = api.people().filter((p) => p.id !== api.ME.id).slice(0, SAMPLE_PEOPLE);
  assertValid('progression-snapshot', people.map((p) => toSnapshot(api.character(p.id))));
});

test('the mock activity events match havoc.activity-event/1', async () => {
  const api = await backend();
  const people = [api.ME, ...api.people().filter((p) => p.id !== api.ME.id).slice(0, SAMPLE_PEOPLE)];
  const events = people.flatMap((p) => api.eventsOf(p.id));
  assert.ok(events.length > 0, 'expected some events');
  assertValid('activity-event', events);
});

test('the rewards shown on Rewards match havoc.ecosystem-reward/1', async () => {
  const api = await backend();
  assert.ok(api.sampleRewards.length > 0);
  assertValid('ecosystem-reward', api.sampleRewards);
});

test('the checker really fails a broken snapshot', async () => {
  const api = await backend();
  const broken = { ...api.me().snapshot, xp: 9999 };
  assert.equal(checkAgainst('progression-snapshot', [broken]).ok, false);
});
