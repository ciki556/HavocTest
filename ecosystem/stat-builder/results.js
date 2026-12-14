/* HAVOC Stat Builder: turns a scored result into the words on the character sheet.
 * Reads only the result, the bank (for labels) and the copy. Never re-scores.
 * Pure: no DOM, no storage, no Date.
 *
 *   HavocStatResults.sheet(result, bank, copy, previous?) -> plain object for the screens
 *   HavocStatResults.copyText(result, bank, copy) -> the "Copy stats" text
 *
 * Classic script: sets globalThis.HavocStatResults, and module.exports in Node. */
(function (root) {
  'use strict';

  function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, function (_, k) { return values[k] !== undefined ? String(values[k]) : ''; });
  }

  function statMeta(bank, key) {
    return bank.stats.filter(function (s) { return s.key === key; })[0];
  }

  // The anchor line at or below the score; the lowest line for scores under 30.
  function anchorLine(copy, key, score) {
    const lines = copy.anchors[key];
    const steps = Object.keys(lines).map(Number).sort(function (a, b) { return a - b; });
    const hit = steps.filter(function (s) { return score !== null && score >= s; }).pop();
    return lines[hit === undefined ? steps[0] : hit];
  }

  function sideLine(result, copy) {
    const show = function (v) { return v === null ? copy.sides.unknown : v; };
    return copy.sides.body + ' ' + show(result.body) + ' · ' + copy.sides.life + ' ' + show(result.life);
  }

  function signed(n) {
    if (n === 0) return '±0';
    return n > 0 ? '+' + n : String(n);
  }

  function change(result, previous, key) {
    if (!previous || !previous.stats || !previous.stats[key]) return null;
    const now = result.stats[key].score;
    const was = previous.stats[key].score;
    if (now === null || was === null) return null;
    return signed(now - was);
  }

  function observationText(id, result, bank, copy) {
    const parts = id.replace(/^obs\./, '').split(':');
    const kind = parts[0];
    const key = parts[1];
    const template = copy.observations[kind];
    if (!template) return null;
    const values = { X: key ? statMeta(bank, key).name : '' };
    if (kind === 'body_leads' || kind === 'life_leads') values.n = Math.abs(result.body - result.life);
    if (kind === 'str_mob') values.n = result.stats.STR.score - result.stats.MOB.score;
    return fill(template, values);
  }

  function scaleLine(context, copy) {
    const parts = [];
    if (context.ageBand !== 'none') parts.push('age ' + context.ageBand);
    if (context.bodyScale === 'women') parts.push("women's scale");
    if (context.bodyScale === 'men') parts.push("men's scale");
    return parts.length ? 'Scaled for ' + parts.join(', ') : copy.breakdown.oneScale;
  }

  function answerWords(bankItem, entry, copy) {
    if (entry.answer && copy.exitWords[entry.answer]) return copy.exitWords[entry.answer];
    if (bankItem.answerType === 'number') return entry.value + ' ' + (bankItem.input.unit || '');
    const option = bankItem.options.filter(function (o) { return o.id === entry.answer; })[0];
    return option ? option.label : '';
  }

  function breakdown(result, bank, copy) {
    const byId = bank.items.reduce(function (m, i) { m[i.id] = i; return m; }, {});
    const stats = bank.stats.map(function (s) {
      const st = result.stats[s.key];
      return {
        key: s.key,
        name: s.fullName,
        score: st.score,
        grade: st.grade,
        confidence: st.confidence,
        confidenceValue: st.confidenceValue,
        items: st.items.map(function (e) {
          return {
            id: e.id,
            label: copy.labels[e.id],
            answer: answerWords(byId[e.id], e, copy).trim(),
            points: e.points,
            kind: copy.kindWords[e.kind],
            weight: e.weight,
            note: e.pulled ? copy.breakdown.pulled : (e.points === null ? 'not counted' : '')
          };
        })
      };
    });
    return {
      stats: stats,
      prior: copy.breakdown.prior,
      confidenceRule: copy.breakdown.confidenceRule,
      gradeRule: copy.breakdown.gradeRule,
      scale: scaleLine(result.context, copy),
      flags: result.calibration.reasons.map(function (r) { return copy.flagWords[r]; }),
      flagsEffect: result.calibration.flags === 0 ? null
        : (result.calibration.level === 'ok' ? copy.breakdown.flagsOne : copy.breakdown.flagsSome),
      points: copy.breakdown.points,
      claimGap: copy.breakdown.claimGap,
      calibration: result.calibrated ? null : copy.breakdown.notCalibrated
    };
  }

  function sheet(result, bank, copy, previous) {
    const rows = bank.stats.map(function (s) {
      const st = result.stats[s.key];
      return {
        key: s.key,
        name: s.fullName,
        domain: s.domain,
        score: st.score,
        grade: st.grade,
        confidence: copy.confidenceWords[st.confidence],
        rated: st.rated,
        change: change(result, previous, s.key),
        anchors: copy.anchors[s.key]
      };
    });
    return {
      className: result.class.name,
      classLine: result.class.line,
      sides: sideLine(result, copy),
      heading: previous ? result.completedAt.slice(0, 10) : copy.firstRun,
      rows: rows,
      strengths: result.profile.strengths.map(function (k) {
        return { key: k, name: statMeta(bank, k).name, line: anchorLine(copy, k, result.stats[k].score) };
      }),
      weaknesses: result.profile.weaknesses.map(function (k) {
        return {
          key: k,
          name: statMeta(bank, k).name,
          line: anchorLine(copy, k, result.stats[k].score),
          quests: result.profile.suggestions.filter(function (q) { return q.indexOf(k + '.') === 0; }).map(function (q) { return copy.quests[q]; }),
          note: copy.questNote
        };
      }),
      notes: result.observations.map(function (id) { return observationText(id, result, bank, copy); }).filter(Boolean),
      checkLine: copy.checkLevel[result.calibration.level],
      breakdown: breakdown(result, bank, copy),
      disclaimer: result.disclaimer
    };
  }

  function copyText(result, bank, copy) {
    const show = function (v) { return v === null ? '?' : v; };
    const lines = [result.class.name, 'BODY ' + show(result.body) + ' · LIFE ' + show(result.life)];
    bank.stats.forEach(function (s) {
      const st = result.stats[s.key];
      lines.push(s.key + ' ' + show(st.score) + ' ' + st.grade);
    });
    lines.push(copy.copyFooter);
    return lines.join('\n');
  }

  const RESULTS = Object.freeze({ sheet: sheet, copyText: copyText, anchorLine: anchorLine, scaleLine: scaleLine });

  root.HavocStatResults = RESULTS;
  if (typeof module !== 'undefined' && module.exports) module.exports = RESULTS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
