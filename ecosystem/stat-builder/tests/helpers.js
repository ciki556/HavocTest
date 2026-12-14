// Shared loaders for the Stat Builder tests. Not a test file itself.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const bank = require(path.join(ROOT, 'bank.js'));
const config = require(path.join(ROOT, 'scoring-config.js'));
const engine = require(path.join(ROOT, 'engine.js'));
const copy = require(path.join(ROOT, 'results-copy.js'));
const results = require(path.join(ROOT, 'results.js'));
const run = require(path.join(ROOT, 'run.js'));
const adapter = require(path.join(ROOT, 'adapter.js'));

const FIXTURES = path.join(__dirname, 'fixtures');
const NAMES = ['beginner', 'average', 'athlete', 'office', 'older', 'skipper', 'picker', 'liar', 'contradictory', 'bodyna'];

function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name + '.json'), 'utf8'));
}

function expected(name) {
  return fs.readFileSync(path.join(FIXTURES, 'expected', name + '.json'), 'utf8');
}

function scoreFixture(f, items, context) {
  return engine.score(bank, config, { bankVersion: bank.version, items: items || f.answers.items }, context || f.context, f.meta);
}

const META = { assessmentId: 'sa_test_000001', completedAt: '2026-12-14T12:00:00+01:00' };
const NO_SCALE = { ageBand: 'none', bodyScale: 'none' };

module.exports = { ROOT, bank, config, engine, copy, results, run, adapter, NAMES, fixture, expected, scoreFixture, META, NO_SCALE };
