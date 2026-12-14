// The camera rep counter. Pure: it takes landmark frames and returns events. No DOM, no camera.
//
// A frame is { t: ms, poses: [ [33 points {x, y, z, visibility}] ], world?: [33 points], aspect?: w/h }.
// createRepCounter(move).push(frame) returns the events that frame caused:
//   { type: 'status', status, message }      ok | no-body | two-people | low-light | not-in-view
//   { type: 'rep', n, quality, ms, minAngle }  a counted rep
//   { type: 'rejected', reason, message }     shallow | too-fast | no-move | form
//   { type: 'hint', hint, message }           go-lower (live, while moving)
//   { type: 'hold', state, reason, message }  plank: start | pause | resume
//   { type: 'hold-hit', hits, ms }            plank: every 5 s of good form
//   { type: 'set-full' }                      200 reps in one set: the rest are not counted
// The counts are "camera-counted". They are a good guess, never proof.

import { MOVE_RULES, measure, depthOf, plankFault } from './moves.js';
import { BOSS_RULES } from './rules.js';
import { clamp, mean, stdev } from './geometry.js';

const SMOOTH = 3;            // moving average over the last 3 angles
const GAP_MS = 400;          // a problem must last this long before the status changes
const STALL_MS = 1000;       // a longer hole between frames throws away the rep in progress
const SECOND_PERSON_VIS = 0.5;

export const MESSAGES = Object.freeze({
  ok: 'Whole body found',
  search: 'Looking for you…',
  'no-body': 'Looking for you…',
  'two-people': 'One person in the frame, please',
  'low-light': 'Find more light',
  'not-in-view': 'Move so we can see your whole body',
  shallow: 'Not counted: go lower',
  'too-fast': 'Not counted: a bit slower',
  'no-move': 'Not counted: move your whole body',
  form: 'Not counted: keep your body straight',
  'go-lower': 'Go a bit lower',
  'hips-low': 'Lift your hips a bit',
  'hips-high': 'Lower your hips a bit',
  'not-flat': 'Get down into the plank',
  'set-full': 'That is a full set. Send it, then start a new one.'
});

const msg = (key) => MESSAGES[key] || key;

function frameProblem(frame) {
  const poses = Array.isArray(frame.poses) ? frame.poses : [];
  if (!poses.length) return 'no-body';
  if (poses.length > 1) {
    const seen = poses.filter((p) => mean(p.map((q) => q.visibility ?? 1)) > SECOND_PERSON_VIS);
    if (seen.length > 1) return 'two-people';
  }
  return '';
}

export function createRepCounter(move, options = {}) {
  const rule = MOVE_RULES[move];
  if (!rule) throw new Error('Unknown move: ' + move);
  const minMs = options.minRepMs ?? BOSS_RULES.camera.minRepMs[move] ?? 0;
  const maxReps = options.maxReps ?? BOSS_RULES.camera.maxRepsPerSet;

  const s = {
    status: 'search', badSince: null, badReason: '', lastT: null,
    angles: [], angle: NaN, top: false, rep: null, topRef: null,
    count: 0, rejected: { shallow: 0, 'too-fast': 0, 'no-move': 0, form: 0 },
    reps: [], lastRep: null, hint: '', full: false,
    hold: { ms: 0, holding: false, hits: 0, badSince: null, reason: 'not-flat', pauses: 0 }
  };

  function setStatus(next, t, out) {
    if (s.status === next) return;
    s.status = next;
    out.push({ type: 'status', status: next, message: msg(next), t });
  }

  function dropRep() { s.rep = null; s.top = false; s.angles = []; }

  function judge(rep, t) {
    const ms = t - rep.start;
    const moved = rep.scale > 0 ? (rep.maxRef - rep.topRef) / rep.scale : 0;
    if (rep.minAngle > rule.down) {
      return rep.minAngle <= rule.up - rule.attempt ? { reason: 'shallow' } : null;
    }
    if (ms < minMs) return { reason: 'too-fast' };
    if (moved < rule.minMove) return { reason: 'no-move' };
    if (move === 'pushup' && (rep.minLine < rule.lineMin || rep.maxTilt > rule.maxTilt)) return { reason: 'form' };
    if (move === 'squat' && rep.notUpright > 0.5 * rep.frames) return { reason: 'form' };
    return { ok: true, ms, moved };
  }

  function quality(rep, ms) {
    const depth = clamp((rule.down - rep.minAngle) / 20 + 0.6, 0, 1);
    const seen = clamp((mean(rep.vis) - 0.6) / 0.35, 0, 1);
    const form = move === 'pushup' ? clamp((rep.minLine - rule.lineMin) / 25, 0, 1)
      : 1 - clamp(rep.notUpright / Math.max(1, rep.frames), 0, 1);
    const tempo = ms < minMs * 2 ? clamp((ms - minMs) / Math.max(1, minMs), 0, 1) : ms > 6000 ? 0.7 : 1;
    return Math.round(100 * (0.35 * depth + 0.30 * seen + 0.20 * form + 0.15 * tempo));
  }

  function stepReps(m, t, out) {
    s.angles.push(m.angle);
    if (s.angles.length > SMOOTH) s.angles.shift();
    const a = mean(s.angles);
    s.angle = a;

    if (!s.rep) {
      if (a >= rule.up) { s.top = true; s.topRef = m.ref; return; }
      if (!s.top) return;                   // wait for the top position first
      s.rep = { start: t, minAngle: a, topRef: s.topRef ?? m.ref, maxRef: m.ref, scale: m.scale,
        minLine: m.line ?? 180, maxTilt: m.tilt ?? 0, notUpright: 0, frames: 0, vis: [], hinted: false };
      s.hint = '';
    }
    const r = s.rep;
    r.frames += 1;
    r.vis.push(m.visibility);
    r.minAngle = Math.min(r.minAngle, a);
    r.maxRef = Math.max(r.maxRef, m.ref);
    if (m.line !== undefined) r.minLine = Math.min(r.minLine, m.line);
    if (m.tilt !== undefined) r.maxTilt = Math.max(r.maxTilt, m.tilt);
    if (m.upright === false) r.notUpright += 1;

    if (!r.hinted && r.minAngle > rule.down && r.minAngle <= rule.up - rule.attempt && a > r.minAngle + 8) {
      r.hinted = true;
      s.hint = 'go-lower';
      out.push({ type: 'hint', hint: 'go-lower', message: msg('go-lower'), t });
    }
    if (a < rule.up) return;

    // Back at the top: the rep is over.
    const verdict = judge(r, t);
    s.rep = null;
    s.topRef = m.ref;
    s.hint = '';
    if (!verdict) return;                   // a small wobble, not an attempt
    if (!verdict.ok) {
      s.rejected[verdict.reason] += 1;
      out.push({ type: 'rejected', reason: verdict.reason, message: msg(verdict.reason), minAngle: Math.round(r.minAngle), t });
      return;
    }
    if (s.count >= maxReps) {
      if (!s.full) { s.full = true; out.push({ type: 'set-full', message: msg('set-full'), t }); }
      return;
    }
    s.count += 1;
    const q = quality(r, verdict.ms);
    s.lastRep = { n: s.count, quality: q, ms: verdict.ms, minAngle: Math.round(r.minAngle), start: r.start, vis: mean(r.vis) };
    s.reps.push(s.lastRep);
    out.push({ type: 'rep', ...s.lastRep, t });
  }

  function stepHold(m, t, dt, out) {
    const h = s.hold;
    const fault = plankFault(m);
    if (!fault) {
      h.badSince = null;
      if (!h.holding) {
        h.holding = true;
        out.push({ type: 'hold', state: h.ms > 0 ? 'resume' : 'start', message: 'Hold it', t });
      } else {
        addHold(dt, t, out);
      }
      return;
    }
    if (!h.holding) { h.reason = fault; return; }
    if (h.badSince === null) h.badSince = t;
    if (t - h.badSince <= MOVE_RULES.plank.graceMs) { addHold(dt, t, out); return; }
    h.holding = false;
    h.reason = fault;
    h.pauses += 1;
    out.push({ type: 'hold', state: 'pause', reason: fault, message: msg(fault), t });
  }

  function addHold(dt, t, out) {
    const h = s.hold;
    h.ms += dt;
    const hits = Math.floor(h.ms / (BOSS_RULES.plankSecondsPerHit * 1000));
    if (hits > h.hits) { h.hits = hits; out.push({ type: 'hold-hit', hits, ms: Math.round(h.ms), t }); }
  }

  function pauseHold(t, reason, out) {
    const h = s.hold;
    if (!h.holding) return;
    h.holding = false;
    h.reason = reason;
    h.pauses += 1;
    out.push({ type: 'hold', state: 'pause', reason, message: msg(reason), t });
  }

  function push(frame) {
    const out = [];
    if (!frame || typeof frame !== 'object') return out;
    const t = Number(frame.t);
    if (!Number.isFinite(t)) return out;
    const gap = s.lastT === null ? 0 : t - s.lastT;
    // After a long hole (tab hidden, phone froze) nothing is added: the plank clock only
    // counts time it actually saw.
    const stalled = gap > STALL_MS;
    const dt = stalled ? 0 : clamp(gap, 0, STALL_MS);
    if (stalled) dropRep();
    s.lastT = t;

    let problem = frameProblem(frame);
    let m = null;
    if (!problem) {
      m = measure(move, frame.poses[0], frame.aspect || 1, frame.world && frame.world[0]);
      if (!m.ok) problem = m.reason;
    }
    if (problem) {
      if (s.badSince === null) { s.badSince = t; s.badReason = problem; }
      if (t - s.badSince >= GAP_MS || s.status === 'search') {
        setStatus(problem === 'no-body' && s.status === 'search' ? 'search' : problem, t, out);
        dropRep();
        if (move === 'plank') pauseHold(t, problem, out);
      }
      return out;
    }
    s.badSince = null;
    setStatus('ok', t, out);
    if (move === 'plank') stepHold(m, t, dt, out);
    else stepReps(m, t, out);
    return out;
  }

  function snapshot() {
    return {
      move, status: s.status, message: msg(s.status), count: s.count,
      rejected: { ...s.rejected }, angle: Number.isFinite(s.angle) ? Math.round(s.angle) : null,
      depth: depthOf(move, s.angle), moving: Boolean(s.rep), hint: s.hint, lastRep: s.lastRep,
      holdMs: Math.round(s.hold.ms), holding: s.hold.holding, holdReason: s.hold.reason, full: s.full
    };
  }

  function summary() {
    const times = s.reps.map((r) => r.ms);
    const flags = [];
    const avgLimit = BOSS_RULES.camera.avgRepMs[move];
    if (move !== 'plank' && times.length >= 3 && mean(times) < avgLimit) flags.push('fast-average');
    if (times.length >= 8 && stdev(times) < 40) flags.push('too-even');
    const notCounted = Object.values(s.rejected).reduce((a, b) => a + b, 0);
    return {
      move,
      counted: move === 'plank' ? 0 : s.count,
      notCounted,
      rejected: { ...s.rejected },
      holdMs: Math.round(s.hold.ms),
      holdPauses: s.hold.pauses,
      reps: s.reps.map((r) => ({ ...r })),
      avgQuality: s.reps.length ? Math.round(mean(s.reps.map((r) => r.quality))) : null,
      avgRepMs: times.length ? Math.round(mean(times)) : null,
      flags
    };
  }

  return { push, snapshot, summary };
}

// Run a whole recorded stream at once (tests and the simulator use this).
export function countReps(frames, move, options) {
  const counter = createRepCounter(move, options);
  const events = [];
  for (const f of frames) events.push(...counter.push(f));
  return { events, summary: counter.summary(), snapshot: counter.snapshot() };
}
