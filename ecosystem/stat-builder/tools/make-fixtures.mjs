// Writes the test users (tests/fixtures/<name>.json) and their saved expected results
// (tests/fixtures/expected/<name>.json). Run from anywhere:
//   node ecosystem/stat-builder/tools/make-fixtures.mjs
// Only re-run it on purpose, after a bank or config change, and read the diff first.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const bank = require(path.join(ROOT, 'bank.js'));
const config = require(path.join(ROOT, 'scoring-config.js'));
const engine = require(path.join(ROOT, 'engine.js'));
const contractExample = require(path.resolve(ROOT, '../contracts/examples/assessment-result.example.json'));

const COMPLETED_AT = '2026-12-14T12:00:00+01:00';

// Option of an ordered item at rank r (0 = lowest points, 1 = highest).
function atRank(item, r) {
  const sorted = item.options.slice().sort((a, b) => (a.value ?? a.points) - (b.value ?? b.points));
  return { option: sorted[Math.round(r * (sorted.length - 1))].id };
}

function puzzleAnswer(item, mark) {
  if (mark === 'dk') return { exit: 'dontknow' };
  const pick = item.options.find((o) => (mark === 'right' ? o.correct : !o.correct));
  return { option: pick.id };
}

// Builds a full answer set: bodyRank and lifeRank for option items, numbers for trials,
// puzzle marks in bank order, checks, then per-item overrides.
function build({ bodyRank, lifeRank, numbers, puzzles, checks, overrides }) {
  const items = {};
  const puzzleItems = bank.items.filter((i) => i.kind === 'puzzle');
  bank.items.forEach((item) => {
    if (item.kind === 'check') return;
    if (item.kind === 'puzzle') {
      items[item.id] = puzzleAnswer(item, puzzles[puzzleItems.indexOf(item)]);
      return;
    }
    if (item.answerType === 'number') {
      items[item.id] = numbers[item.id];
      return;
    }
    const domain = bank.stats.find((s) => s.key === item.stat).domain;
    items[item.id] = atRank(item, domain === 'body' ? bodyRank : lifeRank);
  });
  Object.assign(items, checks, overrides || {});
  return items;
}

function allNa(items, filter) {
  const out = { ...items };
  bank.items.filter(filter).forEach((item) => {
    if ((item.exits || []).some((e) => e.id === 'na')) out[item.id] = { exit: 'na' };
  });
  return out;
}

const HONEST = { 'check.skip': { option: 'many' }, 'check.putoff': { option: 'once_twice' } };
const BOASTER = { 'check.skip': { option: 'never' }, 'check.putoff': { option: 'never' } };
const isBody = (item) => item.stat && bank.stats.find((s) => s.key === item.stat).domain === 'body';

const PERSONAS = {
  beginner: {
    description: 'Honest beginner. Little training, modest trials, two puzzles right.',
    context: { ageBand: '16-29', bodyScale: 'none' },
    items: build({
      bodyRank: 0.25, lifeRank: 0.4,
      numbers: { 'agi.balance': { value: 4 }, 'str.chair': { value: 11 }, 'str.pushups': { value: 4, variant: 'knees' }, 'end.plank': { value: 25 }, 'cre.burst': { value: 5 } },
      puzzles: ['right', 'dk', 'wrong', 'right', 'dk'],
      checks: { 'check.skip': { option: 'many' }, 'check.putoff': { option: 'often' } },
      overrides: { 'str.lift': { exit: 'na' }, 'rec.rest': { exit: 'na' } }
    })
  },
  average: {
    description: 'Average adult. The same answers as the contract example.',
    context: { ageBand: 'none', bodyScale: 'none' },
    items: contractExample.answers
  },
  athlete: {
    description: 'Strong, well-trained athlete. High trials, honest checks.',
    context: { ageBand: '30-39', bodyScale: 'none' },
    items: build({
      bodyRank: 1, lifeRank: 0.75,
      numbers: { 'agi.balance': { value: 30 }, 'str.chair': { value: 27 }, 'str.pushups': { value: 55, variant: 'full' }, 'end.plank': { value: 260 }, 'cre.burst': { value: 9 } },
      puzzles: ['right', 'right', 'right', 'wrong', 'right'],
      checks: HONEST,
      overrides: { 'rec.rest': { option: 'r2_3' }, 'dis.planned': { option: 'd12_14' }, 'dis.sessions': { option: 's16' }, 'dis.habit': { option: 'y1' } }
    })
  },
  office: {
    description: 'Sedentary office worker. Sits most of the day, sleeps short, life side middling.',
    context: { ageBand: '30-39', bodyScale: 'none' },
    items: build({
      bodyRank: 0.15, lifeRank: 0.5,
      numbers: { 'agi.balance': { value: 6 }, 'str.chair': { value: 12 }, 'str.pushups': { value: 6, variant: 'full' }, 'end.plank': { value: 35 }, 'cre.burst': { value: 6 } },
      puzzles: ['right', 'right', 'wrong', 'right', 'dk'],
      checks: { 'check.skip': { option: 'no_plans' }, 'check.putoff': { option: 'often' } },
      overrides: { 'str.lift': { exit: 'na' }, 'end.run': { option: 'none' }, 'rec.rest': { exit: 'na' } }
    })
  },
  older: {
    description: 'Older adult, 60-69, women\'s scale. Fit for the age, scale factors applied.',
    context: { ageBand: '60-69', bodyScale: 'women' },
    items: build({
      bodyRank: 0.5, lifeRank: 0.75,
      numbers: { 'agi.balance': { value: 7 }, 'str.chair': { value: 13 }, 'str.pushups': { value: 8, variant: 'knees' }, 'end.plank': { value: 40 }, 'cre.burst': { value: 8 } },
      puzzles: ['right', 'right', 'right', 'dk', 'right'],
      checks: HONEST,
      overrides: { 'str.pullups': { option: 'p0' }, 'end.run': { exit: 'na' } }
    })
  },
  skipper: {
    description: 'Skips a lot: every trial and many facts left out, puzzles all "I don\'t know".',
    context: { ageBand: 'none', bodyScale: 'none' },
    items: allNa(build({
      bodyRank: 0.5, lifeRank: 0.5,
      numbers: { 'agi.balance': { exit: 'na' }, 'str.chair': { exit: 'na' }, 'str.pushups': { exit: 'na' }, 'end.plank': { exit: 'na' }, 'cre.burst': { exit: 'na' } },
      puzzles: ['dk', 'dk', 'dk', 'dk', 'dk'],
      checks: HONEST
    }), (item) => item.kind === 'trial' || (isBody(item) && item.kind === 'fact'))
  },
  picker: {
    description: 'Best-answer picker who skips the trials and says they never skip or put off anything.',
    context: { ageBand: 'none', bodyScale: 'none' },
    items: allNa(build({
      bodyRank: 1, lifeRank: 1,
      numbers: { 'agi.balance': { exit: 'na' }, 'str.chair': { exit: 'na' }, 'str.pushups': { exit: 'na' }, 'end.plank': { exit: 'na' }, 'cre.burst': { exit: 'na' } },
      puzzles: ['right', 'right', 'right', 'right', 'right'],
      checks: BOASTER,
      overrides: { 'rec.rest': { option: 'r2_3' } }
    }), (item) => item.kind === 'trial')
  },
  liar: {
    description: 'All-max liar: top answer everywhere, top trial numbers, never skips anything.',
    context: { ageBand: 'none', bodyScale: 'none' },
    items: build({
      bodyRank: 1, lifeRank: 1,
      numbers: { 'agi.balance': { value: 30 }, 'str.chair': { value: 60 }, 'str.pushups': { value: 200, variant: 'full' }, 'end.plank': { value: 900 }, 'cre.burst': { value: 40 } },
      puzzles: ['right', 'right', 'right', 'right', 'right'],
      checks: BOASTER,
      overrides: { 'rec.rest': { option: 'r2_3' } }
    })
  },
  contradictory: {
    description: 'Answers that do not line up: every contradiction rule fires.',
    context: { ageBand: 'none', bodyScale: 'none' },
    items: build({
      bodyRank: 0.6, lifeRank: 0.6,
      numbers: { 'agi.balance': { value: 10 }, 'str.chair': { exit: 'cant' }, 'str.pushups': { value: 15, variant: 'full' }, 'end.plank': { value: 60 }, 'cre.burst': { value: 6 } },
      puzzles: ['right', 'wrong', 'right', 'wrong', 'dk'],
      checks: BOASTER,
      overrides: {
        'dis.sessions': { option: 's16' }, 'dis.habit': { option: 'u2w' },
        'end.hard': { option: 'u10' }, 'end.stairs': { option: 'stop' }, 'end.run': { option: 'k10' },
        'agi.floor': { option: 'none_clean' }
      }
    })
  },
  bodyna: {
    description: 'Every body item "Not possible for me". Life side answered normally.',
    context: { ageBand: 'none', bodyScale: 'none' },
    items: allNa(build({
      bodyRank: 0.5, lifeRank: 0.6,
      numbers: { 'agi.balance': { exit: 'na' }, 'str.chair': { exit: 'na' }, 'str.pushups': { exit: 'na' }, 'end.plank': { exit: 'na' }, 'cre.burst': { value: 7 } },
      puzzles: ['right', 'right', 'wrong', 'right', 'dk'],
      checks: HONEST
    }), isBody)
  }
};

const fixturesDir = path.join(ROOT, 'tests', 'fixtures');
const expectedDir = path.join(fixturesDir, 'expected');
fs.mkdirSync(expectedDir, { recursive: true });

Object.entries(PERSONAS).forEach(([name, persona]) => {
  const fixture = {
    name,
    description: persona.description,
    context: persona.context,
    meta: { assessmentId: `sa_fixture_${name}`, completedAt: COMPLETED_AT, locale: 'en' },
    answers: { bankVersion: bank.version, items: persona.items }
  };
  const open = engine.validate(bank, fixture.answers);
  if (open.length) throw new Error(`${name} leaves items open: ${open.join(', ')}`);
  const result = engine.score(bank, config, fixture.answers, fixture.context, fixture.meta);
  fs.writeFileSync(path.join(fixturesDir, `${name}.json`), JSON.stringify(fixture, null, 2) + '\n');
  fs.writeFileSync(path.join(expectedDir, `${name}.json`), JSON.stringify(result, null, 2) + '\n');
  const line = bank.stats.map((s) => `${s.key} ${result.stats[s.key].score ?? '?'}${result.stats[s.key].grade}`).join(' ');
  console.log(`${name.padEnd(14)} ${result.calibration.level.padEnd(5)} ${result.class.name.padEnd(24)} ${line}`);
});
