// The scoring engine: fixtures, schema, personas, determinism, honesty rules, monotonicity.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { bank, config, engine, NAMES, fixture, expected, scoreFixture, META, NO_SCALE } = require('./helpers.js');
const schemaCheck = require('./lib/schema-check.js');

const RESULT_SCHEMA = schemaCheck.loadSchema('assessment-result');
const KEYS = bank.stats.map((s) => s.key);
const BODY = ['STR', 'END', 'MOB', 'AGI', 'REC'];
const LIFE = ['DIS', 'GRT', 'LOG', 'CHA', 'CRE'];
const scores = (r) => KEYS.map((k) => r.stats[k].score);
const grades = (r) => KEYS.map((k) => r.stats[k].grade);
const results = Object.fromEntries(NAMES.map((n) => [n, scoreFixture(fixture(n))]));

function bestAnswers() {
  const items = {};
  bank.items.forEach((i) => {
    if (i.kind === 'check') items[i.id] = { option: i.options[1].id };
    else if (i.kind === 'puzzle') items[i.id] = { option: i.options.find((o) => o.correct).id };
    else if (i.answerType === 'number') items[i.id] = { value: i.input.max, variant: i.variants ? 'full' : undefined };
    else {
      const top = i.options.slice().sort((a, b) => (b.value ?? b.points) - (a.value ?? a.points))[0];
      items[i.id] = { option: top.id };
    }
    if (items[i.id].variant === undefined) delete items[i.id].variant;
  });
  return items;
}

test('ten saved fixture users give exactly their saved expected JSON', () => {
  NAMES.forEach((name) => {
    assert.equal(JSON.stringify(results[name], null, 2) + '\n', expected(name), name);
  });
});

test('every result matches the assessment-result contract', () => {
  NAMES.forEach((name) => assert.deepEqual(schemaCheck.validate(RESULT_SCHEMA, results[name]), [], name));
});

test('the same input gives byte-identical output, and the input is not changed', () => {
  const f = fixture('average');
  const before = JSON.stringify(f);
  const a = JSON.stringify(scoreFixture(f));
  const b = JSON.stringify(scoreFixture(f));
  assert.equal(a, b);
  assert.equal(JSON.stringify(f), before);
});

test('version fields and fixed flags are always present', () => {
  NAMES.forEach((name) => {
    const r = results[name];
    assert.equal(r.schema, 'havoc.stat-assessment/1');
    assert.equal(r.bankVersion, bank.version);
    assert.equal(r.scoringVersion, config.version);
    assert.equal(r.calibrated, false);
    assert.equal(r.selfReported, true);
    assert.match(r.disclaimer, /Not a fitness or medical test/);
  });
});

test('the engine refuses answers from another bank version', () => {
  const f = fixture('average');
  assert.throws(() => engine.score(bank, config, { bankVersion: '0.9.0', items: f.answers.items }, NO_SCALE, META), /bank/);
  assert.throws(() => engine.score(bank, config, f.answers, NO_SCALE, { completedAt: META.completedAt }), /assessmentId/);
});

test('the result carries no XP, level, RP, rank, loot or reward field anywhere', () => {
  const banned = /^(xp|level|levels|rp|rank|ranks|loot|reward|rewards|achievements|guild)$/i;
  const walk = (v, at) => {
    if (v && typeof v === 'object') {
      Object.keys(v).forEach((k) => {
        if (at !== '$.calibration' || k !== 'level') assert.doesNotMatch(k, banned, at + '.' + k);
        walk(v[k], at + '.' + k);
      });
    }
  };
  NAMES.forEach((n) => walk(results[n], '$'));
});

test('best answers on every item hit the council tops (decision 21)', () => {
  const r = engine.score(bank, config, { bankVersion: bank.version, items: bestAnswers() }, NO_SCALE, META);
  const tops = { STR: 91, END: 91, MOB: 92, AGI: 89, REC: 88, DIS: 89, GRT: 89, LOG: 96, CHA: 89, CRE: 90 };
  KEYS.forEach((k) => assert.equal(r.stats[k].score, tops[k], k));
  assert.equal(r.calibration.level, 'ok');
  assert.equal(r.class.name, 'Vanguard');
});

test('persona: honest beginner sits low, no S or A, answers trusted', () => {
  const r = results.beginner;
  assert.equal(r.calibration.level, 'ok');
  scores(r).forEach((s) => assert.ok(s >= 15 && s <= 55, String(s)));
  assert.ok(grades(r).every((g) => ['B', 'C', 'D'].includes(g)));
});

test('persona: average adult is mid-range with one clear lead', () => {
  const r = results.average;
  scores(r).forEach((s) => assert.ok(s >= 35 && s <= 75, String(s)));
  assert.ok(r.body >= 45 && r.body <= 65 && r.life >= 45 && r.life <= 65);
  assert.equal(r.class.name, 'Machine / Ranger');
});

test('persona: strong athlete earns at least one S, and body leads life', () => {
  const r = results.athlete;
  assert.ok(grades(r).includes('S'));
  assert.equal(r.calibration.level, 'ok');
  assert.ok(r.body > r.life);
  BODY.forEach((k) => assert.ok(r.stats[k].score >= 80, k));
});

test('persona: sedentary office worker scores low on body, middle on life', () => {
  const r = results.office;
  assert.ok(r.body <= 40, 'body ' + r.body);
  assert.ok(r.life >= 45 && r.life <= 65, 'life ' + r.life);
  assert.ok(r.observations.includes('obs.life_leads'));
});

test('persona: older adult has the age and women\'s scale factors applied', () => {
  const r = results.older;
  assert.equal(r.context.ageFactor, 0.8);
  assert.equal(r.context.strengthFactor, 0.496);
  const f = fixture('older');
  const plain = scoreFixture(f, null, NO_SCALE);
  assert.ok(r.stats.STR.score > plain.stats.STR.score, 'scaled STR is higher');
  assert.ok(r.stats.END.score > plain.stats.END.score, 'scaled END is higher');
  LIFE.forEach((k) => assert.equal(r.stats[k].score, plain.stats[k].score, k + ' is never scaled'));
});

test('persona: someone who skips many items gets thin or unrated body stats, never S', () => {
  const r = results.skipper;
  ['STR', 'END', 'MOB', 'AGI'].forEach((k) => assert.equal(r.stats[k].rated, false, k));
  ['STR', 'END', 'MOB', 'AGI'].forEach((k) => assert.equal(r.stats[k].grade, '?', k));
  assert.ok(!grades(r).includes('S'));
  assert.equal(r.stats.LOG.answered, 5, '"I don\'t know" counts as answered');
  assert.ok(r.stats.LOG.score < 10);
});

test('persona: best-answer picker who skips trials gets no S and a lower answer check', () => {
  const r = results.picker;
  assert.ok(!grades(r).includes('S'));
  assert.notEqual(r.calibration.level, 'ok');
  assert.deepEqual(r.calibration.reasons, ['check.skip', 'check.putoff']);
});

test('persona: all-max liar gets no S anywhere and scores lower than the same answers with honest checks', () => {
  const r = results.liar;
  assert.ok(!grades(r).includes('S'));
  assert.equal(r.calibration.level, 'mixed');
  const honest = { ...fixture('liar').answers.items, 'check.skip': { option: 'many' }, 'check.putoff': { option: 'once_twice' } };
  const twin = scoreFixture(fixture('liar'), honest);
  assert.ok(grades(twin).includes('S'));
  KEYS.forEach((k) => assert.ok(r.stats[k].score <= twin.stats[k].score, k));
  ['DIS', 'GRT', 'CHA'].forEach((k) => assert.ok(r.stats[k].score < twin.stats[k].score, k));
  r.stats.DIS.items.forEach((i) => assert.ok(i.weight < config.kinds[i.kind].weight, 'dampened ' + i.id));
});

// X2 (an hour of hard cardio) and X3 (under 10 minutes of it) read the same answer,
// so at most 5 of the 6 flags can be true at once.
test('persona: contradiction-heavy answers give level low with five flags', () => {
  const r = results.contradictory;
  assert.equal(r.calibration.level, 'low');
  assert.equal(r.calibration.flags, 5);
  assert.deepEqual(r.calibration.reasons, ['check.skip', 'check.putoff', 'X1', 'X3', 'X4']);
  assert.equal(r.flags.consistency, 'low');
  const f = fixture('contradictory');
  const x2 = scoreFixture(f, { ...f.answers.items, 'end.hard': { option: 'm60' }, 'end.run': { option: 'k3_5' } });
  assert.deepEqual(x2.calibration.reasons, ['check.skip', 'check.putoff', 'X1', 'X2', 'X4']);
});

test('two flags give mixed, three give low, and only counted answers lose weight', () => {
  const f = fixture('average');
  const two = scoreFixture(f, { ...f.answers.items, 'check.skip': { option: 'never' }, 'check.putoff': { option: 'never' } });
  assert.equal(two.calibration.level, 'mixed');
  two.stats.LOG.items.forEach((i) => assert.equal(i.weight, 1.5));
  two.stats.STR.items.filter((i) => i.kind === 'trial').forEach((i) => assert.equal(i.weight, 1.2));
  two.stats.STR.items.filter((i) => i.kind === 'fact').forEach((i) => assert.equal(i.weight, 0.75));
  const one = scoreFixture(f, { ...f.answers.items, 'check.skip': { option: 'never' } });
  assert.equal(one.calibration.level, 'ok');
});

test('persona: all "Not possible for me" on the body side leaves those stats unrated and life untouched', () => {
  const r = results.bodyna;
  ['STR', 'END', 'MOB', 'AGI'].forEach((k) => {
    assert.equal(r.stats[k].score, null, k);
    assert.equal(r.stats[k].answered, 0, k);
    assert.equal(r.stats[k].skipped, r.stats[k].possible, k);
  });
  assert.equal(r.body, null);
  LIFE.forEach((k) => assert.ok(r.stats[k].rated, k));
  assert.ok(r.observations.includes('obs.unrated:STR'));
  // Life scores are exactly what they would be if the body side had been answered.
  const f = fixture('bodyna');
  const filled = { ...f.answers.items };
  bank.items.filter((i) => BODY.includes(i.stat) && filled[i.id].exit === 'na').forEach((i) => {
    filled[i.id] = i.answerType === 'number' ? { value: 5 } : { option: i.options[0].id };
  });
  const twin = scoreFixture(f, filled);
  assert.equal(twin.calibration.level, r.calibration.level);
  LIFE.forEach((k) => assert.equal(r.stats[k].score, twin.stats[k].score, k));
});

test('N/A is left out, never counted as zero', () => {
  const f = fixture('average');
  bank.items.filter((i) => i.kind !== 'check' && (i.exits || []).some((e) => e.id === 'na')).forEach((item) => {
    const na = scoreFixture(f, { ...f.answers.items, [item.id]: { exit: 'na' } });
    const zero = item.answerType === 'number'
      ? { value: 0 }
      : { option: item.options.slice().sort((a, b) => (a.value ?? a.points) - (b.value ?? b.points))[0].id };
    const low = scoreFixture(f, { ...f.answers.items, [item.id]: zero });
    const s = item.stat;
    const base = scoreFixture(f).stats[s];
    const wasNa = f.answers.items[item.id].exit === 'na' ? 1 : 0;
    assert.ok(na.stats[s].score >= low.stats[s].score, item.id + ': N/A ' + na.stats[s].score + ' vs lowest ' + low.stats[s].score);
    assert.equal(na.stats[s].skipped, base.skipped + 1 - wasNa, item.id);
    assert.equal(na.stats[s].items.find((x) => x.id === item.id).points, null, item.id);
  });
});

test('a random guesser on the 5 puzzles averages near 0 points', () => {
  const puzzles = bank.items.filter((i) => i.kind === 'puzzle');
  let total = 0;
  let count = 0;
  const walk = (k, sum) => {
    if (k === puzzles.length) { total += sum / puzzles.length; count += 1; return; }
    puzzles[k].options.forEach((o) => walk(k + 1, sum + (o.correct ? config.puzzle.right : config.puzzle.wrong)));
  };
  walk(0, 0);
  assert.equal(count, 1024);
  assert.ok(Math.abs(total / count) < 1, 'mean ' + total / count);
});

test('the claim gap pulls described answers down toward weak trials', () => {
  const f = fixture('average');
  const items = {
    ...f.answers.items,
    'str.chair': { value: 4 }, 'str.pushups': { value: 1, variant: 'knees' },
    'str.pullups': { option: 'p13' }, 'str.lift': { option: 'bw2' }, 'str.carry': { option: 'easy' }
  };
  const r = scoreFixture(f, items);
  assert.deepEqual(r.flags.inflation, ['STR']);
  assert.equal(r.observations[0], 'obs.claim_gap:STR');
  const facts = r.stats.STR.items.filter((i) => i.kind !== 'trial');
  facts.forEach((i) => assert.equal(i.pulled, true, i.id));
  assert.ok(r.stats.STR.score < 50, 'STR ' + r.stats.STR.score);
  assert.equal(r.calibration.flags, 0, 'the claim gap is not a flag');
});

test('grades: S needs solid confidence and a clean answer check; A needs okay confidence', () => {
  const r = engine.score(bank, config, { bankVersion: bank.version, items: bestAnswers() }, NO_SCALE, META);
  assert.ok(KEYS.filter((k) => r.stats[k].score >= 85).every((k) => r.stats[k].grade === 'S'));
  const thin = { ...bestAnswers() };
  ['str.chair', 'str.pushups', 'str.lift'].forEach((id) => { thin[id] = { exit: 'na' }; });
  const t = engine.score(bank, config, { bankVersion: bank.version, items: thin }, NO_SCALE, META);
  assert.equal(t.stats.STR.confidence, 'thin');
  assert.equal(t.stats.STR.grade, 'B', 'thin confidence caps the grade at B');
});

test('class: Unwritten with almost nothing answered, Vanguard for an even build', () => {
  const items = {};
  bank.items.forEach((i) => {
    items[i.id] = (i.exits || []).some((e) => e.id === 'na') ? { exit: 'na' }
      : i.kind === 'puzzle' ? { exit: 'dontknow' } : { option: i.options[0].id };
  });
  const sparse = engine.score(bank, config, { bankVersion: bank.version, items }, NO_SCALE, META);
  assert.ok(sparse.class.name.length > 0);
  const onlyChecks = engine.score(bank, config, { bankVersion: bank.version, items: {} }, NO_SCALE, META);
  assert.equal(onlyChecks.class.name, 'Unwritten');
  assert.equal(onlyChecks.class.primary, null);
  KEYS.forEach((k) => assert.equal(onlyChecks.stats[k].grade, '?'));
  assert.equal(results.liar.class.name, 'Vanguard');
});

test('validate lists every open item, and checkAnswer gives the screen message', () => {
  assert.equal(engine.validate(bank, { bankVersion: bank.version, items: {} }).length, 50);
  NAMES.forEach((n) => assert.deepEqual(engine.validate(bank, fixture(n).answers), [], n));
  const pushups = bank.items.find((i) => i.id === 'str.pushups');
  assert.equal(engine.checkAnswer(pushups, { value: 201 }), 'Enter 0 to 200');
  assert.equal(engine.checkAnswer(pushups, { value: 2.5 }), 'Enter 0 to 200');
  assert.equal(engine.checkAnswer(pushups, { value: 10, variant: 'knees' }), null);
  assert.equal(engine.checkAnswer(pushups, { exit: 'dontknow' }), 'Pick an answer to go on.');
  const items = { ...fixture('average').answers.items, 'str.pushups': { value: 999 } };
  assert.deepEqual(engine.validate(bank, { bankVersion: bank.version, items }), ['str.pushups']);
});

test('knee push-ups count half', () => {
  const f = fixture('average');
  const full = scoreFixture(f, { ...f.answers.items, 'str.pushups': { value: 20, variant: 'full' } });
  const knees = scoreFixture(f, { ...f.answers.items, 'str.pushups': { value: 40, variant: 'knees' } });
  assert.equal(knees.stats.STR.items.find((i) => i.id === 'str.pushups').value, 20);
  assert.equal(knees.stats.STR.score, full.stats.STR.score);
});

// Better answers never lower a score. The only exception left is on purpose: an answer that
// switches on an honesty flag and drops the answer check level. The claim gap is continuous
// since review R1, so it is no longer an excuse.
test('monotonicity: a better answer never lowers its stat unless an honesty rule switches on', () => {
  const personas = ['beginner', 'average', 'office', 'older', 'athlete'];
  let compared = 0;
  let excused = 0;
  const same = (a, b) => a.calibration.level === b.calibration.level;
  personas.forEach((name) => {
    const f = fixture(name);
    bank.items.filter((i) => i.kind !== 'check').forEach((item) => {
      const responses = item.answerType === 'number'
        ? [0, 1, 3, 5, 10, 15, 20, 30, 45, 60].filter((v) => v <= item.input.max).map((v) => ({ value: v }))
        : item.kind === 'puzzle'
          ? [{ option: item.options.find((o) => !o.correct).id }, { exit: 'dontknow' }, { option: item.options.find((o) => o.correct).id }]
          : item.options.slice().sort((a, b) => (a.value ?? a.points) - (b.value ?? b.points)).map((o) => ({ option: o.id }));
      for (let k = 1; k < responses.length; k += 1) {
        const lo = scoreFixture(f, { ...f.answers.items, [item.id]: responses[k - 1] });
        const hi = scoreFixture(f, { ...f.answers.items, [item.id]: responses[k] });
        compared += 1;
        if (hi.stats[item.stat].score >= lo.stats[item.stat].score) continue;
        assert.ok(!same(lo, hi), `${name} ${item.id}: ${JSON.stringify(responses[k])} lowered ${item.stat}`);
        excused += 1;
      }
    });
  });
  assert.ok(compared > 500, 'compared ' + compared);
  assert.equal(excused, 0, 'excused ' + excused + ' (these honest users never cross a flag)');
});

// Review R1: the claim gap has no cliff. Raising a described answer one step at a time, or a
// trial one rep at a time, never lowers the stat, and the pull is only on the part above the margin.
test('the claim gap is continuous: no step up in an answer or a trial lowers the stat', () => {
  const f = fixture('average');
  const weak = { ...f.answers.items, 'str.chair': { value: 6 }, 'str.pushups': { value: 2, variant: 'full' } };
  const lift = bank.items.find((i) => i.id === 'str.lift');
  let last = -1;
  lift.options.forEach((o) => {
    const r = scoreFixture(f, { ...weak, 'str.lift': { option: o.id } });
    assert.ok(r.stats.STR.score >= last, o.id + ' ' + r.stats.STR.score + ' < ' + last);
    last = r.stats.STR.score;
  });
  last = -1;
  for (let v = 0; v <= 30; v += 1) {
    const r = scoreFixture(f, { ...weak, 'str.lift': { option: 'bw2' }, 'str.chair': { value: v } });
    assert.ok(r.stats.STR.score >= last, 'chair ' + v + ': ' + r.stats.STR.score + ' < ' + last);
    last = r.stats.STR.score;
  }
  const r = scoreFixture(f, { ...weak, 'str.lift': { option: 'bw2' } });
  const trials = r.stats.STR.items.filter((i) => i.kind === 'trial');
  const t = trials.reduce((a, i) => a + i.weight * i.points, 0) / trials.reduce((a, i) => a + i.weight, 0);
  const liftEntry = r.stats.STR.items.find((i) => i.id === 'str.lift');
  assert.equal(liftEntry.pulled, true);
  assert.equal(liftEntry.points, Math.round(t + config.claimGap.margin + (100 - t - config.claimGap.margin) * config.claimGap.pull));
});
