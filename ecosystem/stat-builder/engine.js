/* HAVOC Stat Builder: the scoring engine (System 1, pure).
 * No Date, no Math.random, no storage, no DOM. Same input, same output, byte for byte.
 *
 *   HavocStatEngine.score(bank, config, answers, context, meta) -> result
 *   HavocStatEngine.validate(bank, answers) -> [item ids with no usable answer and no exit]
 *   HavocStatEngine.checkAnswer(item, response) -> null, or a short message for the screen
 *
 * answers = { bankVersion: '1.1.0', items: { itemId: { option } | { value, variant? } | { exit } } }
 * context = { ageBand: '16-29'..'70+'|'none', bodyScale: 'women'|'men'|'none' }
 * meta    = { assessmentId, completedAt, locale? }
 *
 * It awards no XP, RP, levels, ranks, loot or rewards, and writes nothing anywhere.
 * Classic script: sets globalThis.HavocStatEngine, and module.exports in Node. */
(function (root) {
  'use strict';

  const CONFIDENCE_RANK = { thin: 0, okay: 1, solid: 2 };

  // ---------- small helpers ----------

  function round(value, places) {
    const f = Math.pow(10, places || 0);
    return Math.round(value * f) / f;
  }

  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }

  function itemMap(bank) {
    return bank.items.reduce(function (map, item) {
      map[item.id] = item;
      return map;
    }, {});
  }

  function exitIds(item) {
    return (item.exits || []).map(function (e) { return e.id; });
  }

  // Straight lines between anchors, flat past the first and the last (diminishing return).
  function interpolate(anchors, x) {
    const first = anchors[0];
    const last = anchors[anchors.length - 1];
    if (x <= first.at) return first.points;
    if (x >= last.at) return last.points;
    for (let i = 1; i < anchors.length; i += 1) {
      const hi = anchors[i];
      if (x <= hi.at) {
        const lo = anchors[i - 1];
        return lo.points + ((x - lo.at) / (hi.at - lo.at)) * (hi.points - lo.points);
      }
    }
    return last.points;
  }

  function weightedMean(entries) {
    const w = entries.reduce(function (s, e) { return s + e.weight; }, 0);
    if (w === 0) return null;
    return entries.reduce(function (s, e) { return s + e.weight * e.points; }, 0) / w;
  }

  // ---------- answer checks ----------

  function checkAnswer(item, response) {
    if (!response || typeof response !== 'object') return 'Pick an answer to go on.';
    if (response.exit !== undefined) {
      return exitIds(item).indexOf(response.exit) === -1 ? 'Pick an answer to go on.' : null;
    }
    if (item.answerType === 'option') {
      const known = item.options.some(function (o) { return o.id === response.option; });
      return known ? null : 'Pick an answer to go on.';
    }
    const v = response.value;
    const range = 'Enter ' + item.input.min + ' to ' + item.input.max;
    if (typeof v !== 'number' || !Number.isInteger(v)) return range;
    if (v < item.input.min || v > item.input.max) return range;
    if (response.variant !== undefined) {
      const ok = (item.variants || []).some(function (x) { return x.id === response.variant; });
      if (!ok) return 'Pick Full or Knees.';
    }
    return null;
  }

  function validate(bank, answers) {
    const given = (answers && answers.items) || {};
    return bank.items
      .filter(function (item) { return checkAnswer(item, given[item.id]) !== null; })
      .map(function (item) { return item.id; });
  }

  // ---------- context ----------

  function factors(config, context) {
    const ctx = context || {};
    const ageBand = ctx.ageBand || 'none';
    const bodyScale = ctx.bodyScale || 'none';
    if (!(ageBand in config.ageBands)) throw new Error('Unknown age band: ' + ageBand);
    if (!(bodyScale in config.bodyScale)) throw new Error('Unknown body scale: ' + bodyScale);
    const mid = config.ageBands[ageBand];
    const age = config.age;
    const ageFactor = mid === null || mid <= age.from
      ? 1
      : Math.max(age.floor, 1 - age.perYear * (mid - age.from));
    return {
      ageBand: ageBand,
      bodyScale: bodyScale,
      ageFactor: round(ageFactor, 4),
      strengthFactor: round(ageFactor * config.bodyScale[bodyScale], 4)
    };
  }

  function scaleFactor(item, ctx) {
    if (item.scale === 'age') return ctx.ageFactor;
    if (item.scale === 'strength') return ctx.strengthFactor;
    return 1;
  }

  // ---------- item points ----------

  // Returns { status: 'answered'|'na'|'missing', answer, value, points }.
  function itemPoints(item, response, config, ctx) {
    if (checkAnswer(item, response) !== null) return { status: 'missing', answer: null, value: null, points: null };
    const ceiling = config.kinds[item.kind].ceiling;
    if (response.exit === 'na') return { status: 'na', answer: 'na', value: null, points: null };
    if (response.exit === 'dontknow') {
      return { status: 'answered', answer: 'dontknow', value: null, points: config.puzzle.dontKnow };
    }
    if (response.exit === 'cant') {
      return { status: 'answered', answer: 'cant', value: 0, points: fromAnchors(item, 0, ceiling, ctx) };
    }
    if (item.answerType === 'number') {
      const variant = response.variant || 'full';
      const factor = item.variants ? config.variantFactor[variant] : 1;
      const value = response.value * factor;
      return { status: 'answered', answer: null, value: value, points: fromAnchors(item, value, ceiling, ctx) };
    }
    const option = item.options.filter(function (o) { return o.id === response.option; })[0];
    if (item.kind === 'puzzle') {
      return { status: 'answered', answer: option.id, value: null, points: option.correct ? config.puzzle.right : config.puzzle.wrong };
    }
    if (item.anchors) {
      return { status: 'answered', answer: option.id, value: option.value, points: fromAnchors(item, option.value, ceiling, ctx) };
    }
    return { status: 'answered', answer: option.id, value: null, points: Math.round(clamp(option.points, 0, ceiling)) };
  }

  function fromAnchors(item, value, ceiling, ctx) {
    const raw = interpolate(item.anchors, value / scaleFactor(item, ctx));
    return Math.round(clamp(raw, 0, ceiling));
  }

  // ---------- honesty flags ----------

  function conditionTrue(cond, given) {
    const a = given[cond.item];
    if (!a) return false;
    if (cond.value !== undefined) return a.value === cond.value || (cond.value === 0 && a.exit === 'cant');
    return cond.options.indexOf(a.option) !== -1;
  }

  function calibrate(config, given) {
    const reasons = config.flags
      .filter(function (rule) { return rule.all.every(function (c) { return conditionTrue(c, given); }); })
      .map(function (rule) { return rule.id; });
    const cal = config.calibration;
    const level = reasons.length >= cal.lowAt ? 'low' : reasons.length >= cal.mixedAt ? 'mixed' : 'ok';
    return { flags: reasons.length, level: level, reasons: reasons };
  }

  function effectiveWeight(kind, level, config) {
    const base = config.kinds[kind].weight;
    const damp = level !== 'ok' && config.calibration.dampenKinds.indexOf(kind) !== -1;
    return damp ? round(base * config.calibration.dampen, 4) : base;
  }

  // ---------- claim gap ----------

  // Any non-trial answer more than `margin` above the trial mean keeps only `pull` of the excess.
  // No threshold to cross, so a better answer can never lower the stat.
  function applyClaimGap(entries, config) {
    const trials = entries.filter(function (e) { return e.status === 'answered' && e.kind === 'trial'; });
    const t = weightedMean(trials);
    if (t === null) return { fired: false, entries: entries };
    const allowed = t + config.claimGap.margin;
    let fired = false;
    const pulled = entries.map(function (e) {
      if (e.status !== 'answered' || e.kind === 'trial' || e.points <= allowed) return e;
      const points = Math.round(allowed + (e.points - allowed) * config.claimGap.pull);
      if (points >= e.points) return e;
      fired = true;
      return Object.assign({}, e, { points: points, pulled: true });
    });
    return { fired: fired, entries: pulled };
  }

  // ---------- one stat ----------

  function gradeFor(score, confidence, level, config) {
    for (let i = 0; i < config.grades.length; i += 1) {
      const g = config.grades[i];
      if (score < g.min) continue;
      if (g.needsConfidence && g.needsConfidence.indexOf(confidence) === -1) continue;
      if (g.needsLevel && g.needsLevel.indexOf(level) === -1) continue;
      return g.grade;
    }
    return config.grades[config.grades.length - 1].grade;
  }

  function scoreStat(stat, items, given, config, ctx, level) {
    const raw = items.map(function (item) {
      const r = itemPoints(item, given[item.id], config, ctx);
      const weight = r.status === 'answered' ? effectiveWeight(item.kind, level, config) : 0;
      return { id: item.id, kind: item.kind, status: r.status, answer: r.answer, value: r.value, points: r.points, weight: weight, pulled: false };
    });
    const gap = config.claimGap.stats.indexOf(stat.key) !== -1 ? applyClaimGap(raw, config) : { fired: false, entries: raw };
    const counted = gap.entries.filter(function (e) { return e.status === 'answered'; });
    const prior = config.prior;
    const sumW = counted.reduce(function (s, e) { return s + e.weight; }, 0);
    const sumWP = counted.reduce(function (s, e) { return s + e.weight * e.points; }, 0);
    const possibleBase = items.reduce(function (s, i) { return s + config.kinds[i.kind].weight; }, 0);
    const answeredBase = counted.reduce(function (s, e) { return s + config.kinds[e.kind].weight; }, 0);
    const confidenceValue = possibleBase > 0 ? round(answeredBase / possibleBase, 2) : 0;
    const conf = config.confidence;
    const confidence = confidenceValue >= conf.solid ? 'solid' : confidenceValue >= conf.okay ? 'okay' : 'thin';
    const rated = counted.length >= conf.minAnswered;
    const score = rated ? Math.round(clamp((sumWP + prior.weight * prior.points) / (sumW + prior.weight), 0, 100)) : null;
    return {
      fired: gap.fired,
      stat: {
        key: stat.key,
        name: stat.name,
        domain: stat.domain,
        score: score,
        grade: rated ? gradeFor(score, confidence, level, config) : config.unratedGrade,
        confidence: confidence,
        confidenceValue: confidenceValue,
        rated: rated,
        answered: counted.length,
        skipped: gap.entries.filter(function (e) { return e.status === 'na'; }).length,
        possible: items.length,
        items: gap.entries
          .filter(function (e) { return e.status !== 'missing'; })
          .map(function (e) {
            return { id: e.id, kind: e.kind, answer: e.answer, value: e.value, points: e.points, weight: e.weight, pulled: e.pulled };
          })
      }
    };
  }

  // ---------- sides, class, profile, observations ----------

  function sideScore(statList, domain, config) {
    const rated = statList.filter(function (s) { return s.domain === domain && s.rated; });
    if (rated.length < config.sides.minRated) return null;
    const parts = rated.map(function (s) {
      return { points: s.score, weight: s.confidence === 'thin' ? config.sides.thinWeight : 1 };
    });
    return Math.round(weightedMean(parts));
  }

  function byStrongest(order) {
    return function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (CONFIDENCE_RANK[b.confidence] !== CONFIDENCE_RANK[a.confidence]) {
        return CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence];
      }
      return order.indexOf(a.key) - order.indexOf(b.key);
    };
  }

  function pickClass(bank, statList, config) {
    const order = bank.stats.map(function (s) { return s.key; });
    const rules = config.classRules;
    const eligible = statList
      .filter(function (s) { return s.rated && rules.eligibleConfidence.indexOf(s.confidence) !== -1; })
      .slice()
      .sort(byStrongest(order));
    if (eligible.length < rules.minEligible) {
      return { primary: null, secondary: null, name: bank.classes.unwritten.name, line: bank.classes.unwritten.line };
    }
    const spread = eligible[0].score - eligible[eligible.length - 1].score;
    if (eligible.length >= rules.vanguardMinEligible && spread < rules.vanguardSpread) {
      return { primary: null, secondary: null, name: bank.classes.vanguard.name, line: bank.classes.vanguard.line };
    }
    const p = eligible[0].key;
    const s = eligible[1].key;
    return { primary: p, secondary: s, name: bank.classes[p].name + ' / ' + bank.classes[s].name, line: bank.classes[p].line };
  }

  function buildProfile(bank, statList, config) {
    const order = bank.stats.map(function (s) { return s.key; });
    const rated = statList.filter(function (s) { return s.rated; });
    const strengths = rated.slice().sort(byStrongest(order)).slice(0, config.profile.strengths).map(function (s) { return s.key; });
    const weaknesses = rated
      .filter(function (s) { return strengths.indexOf(s.key) === -1; })
      .sort(function (a, b) { return a.score !== b.score ? a.score - b.score : order.indexOf(a.key) - order.indexOf(b.key); })
      .slice(0, config.profile.weaknesses)
      .map(function (s) { return s.key; });
    const suggestions = [];
    weaknesses.forEach(function (key) {
      for (let q = 1; q <= config.profile.questsPerStat; q += 1) suggestions.push(key + '.q' + q);
    });
    return { strengths: strengths, weaknesses: weaknesses, suggestions: suggestions };
  }

  function observe(stats, body, life, inflation, config) {
    const o = config.observations;
    const sc = function (k) { return stats[k].score; };
    const has = function () { return Array.prototype.every.call(arguments, function (k) { return stats[k].score !== null; }); };
    const found = [];
    inflation.forEach(function (k) { found.push('obs.claim_gap:' + k); });
    if (body !== null && life !== null && Math.abs(body - life) >= o.sideGap) {
      found.push(body > life ? 'obs.body_leads' : 'obs.life_leads');
    }
    if (has('STR', 'MOB') && sc('STR') - sc('MOB') >= o.strMobGap) found.push('obs.str_mob');
    if (has('DIS', 'REC') && sc('DIS') >= o.high && sc('REC') <= o.low) found.push('obs.rest_little');
    if (has('END', 'STR') && sc('END') >= o.high && sc('STR') <= o.low) found.push('obs.lift_little');
    if (has('LOG', 'DIS') && sc('LOG') >= o.high && sc('DIS') <= o.low) found.push('obs.follow_plan');
    Object.keys(stats).forEach(function (k) {
      if (stats[k].domain === 'body' && !stats[k].rated) found.push('obs.unrated:' + k);
    });
    const shown = found.slice(0, o.max);
    return shown.length < o.max ? shown.concat(['obs.start']) : shown;
  }

  function cleanAnswers(bank, given) {
    return bank.items.reduce(function (out, item) {
      const a = given[item.id];
      if (checkAnswer(item, a) !== null) return out;
      const copy = {};
      ['option', 'value', 'variant', 'exit'].forEach(function (k) { if (a[k] !== undefined) copy[k] = a[k]; });
      out[item.id] = copy;
      return out;
    }, {});
  }

  // ---------- the whole result ----------

  function checkInputs(bank, config, answers, meta) {
    if (!bank || !config) throw new Error('score() needs the bank and the config.');
    if (!answers || answers.bankVersion !== bank.version) {
      throw new Error('Answers are for bank ' + (answers && answers.bankVersion) + ', this bank is ' + bank.version + '.');
    }
    if (!meta || typeof meta.assessmentId !== 'string' || meta.assessmentId.length < 8) {
      throw new Error('meta.assessmentId is required (8+ characters).');
    }
    if (typeof meta.completedAt !== 'string') throw new Error('meta.completedAt is required (ISO date).');
  }

  function score(bank, config, answers, context, meta) {
    checkInputs(bank, config, answers, meta);
    const given = answers.items || {};
    const ctx = factors(config, context);
    const calibration = calibrate(config, given);
    const stats = {};
    const inflation = [];
    bank.stats.forEach(function (stat) {
      const items = bank.items.filter(function (i) { return i.stat === stat.key; });
      const r = scoreStat(stat, items, given, config, ctx, calibration.level);
      stats[stat.key] = r.stat;
      if (r.fired) inflation.push(stat.key);
    });
    const statList = bank.stats.map(function (s) { return stats[s.key]; });
    const body = sideScore(statList, 'body', config);
    const life = sideScore(statList, 'life', config);
    const sides = [body, life].filter(function (v) { return v !== null; });
    const overall = sides.length ? Math.round(sides.reduce(function (a, b) { return a + b; }, 0) / sides.length) : null;
    return {
      schema: config.schema,
      assessmentId: meta.assessmentId,
      bankVersion: bank.version,
      scoringVersion: config.version,
      calibrated: config.calibrated,
      completedAt: meta.completedAt,
      locale: meta.locale || bank.locale,
      selfReported: true,
      context: ctx,
      stats: stats,
      body: body,
      life: life,
      overall: overall,
      class: pickClass(bank, statList, config),
      profile: buildProfile(bank, statList, config),
      calibration: calibration,
      flags: { consistency: calibration.level, inflation: inflation },
      observations: observe(stats, body, life, inflation, config),
      answers: cleanAnswers(bank, given),
      disclaimer: config.disclaimer
    };
  }

  const ENGINE = Object.freeze({
    score: score,
    scoreAssessment: score,
    validate: validate,
    validateAnswers: validate,
    checkAnswer: checkAnswer,
    factors: factors,
    interpolate: interpolate,
    itemMap: itemMap
  });

  root.HavocStatEngine = ENGINE;
  if (typeof module !== 'undefined' && module.exports) module.exports = ENGINE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
