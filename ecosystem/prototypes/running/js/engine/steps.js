// The phone step counter: peak detection on the motion sensor. Pure functions, no DOM.
// Feed it samples { t (ms), x, y, z } from devicemotion.accelerationIncludingGravity (m/s²).
// Every call returns a NEW state; the old one is never changed.
//
// Steps:
// 1. magnitude of the acceleration (works in any phone position)
// 2. low-pass filter (smooths the signal), slow average = gravity, signal = smooth - gravity
// 3. a peak above a dynamic threshold, at least minGapMs after the last one, is a candidate
// 4. candidates count only in a steady rhythm: the first warmupSteps are held, then counted
// 5. rejections: too fast (cadence), too hard (a shake or a knock), mostly sideways (a shake),
//    too even for too long (a machine), and no rhythm at all (a car, a bus)

export const STEP_RULES = Object.freeze({
  lowPassHz: 4,            // smoothing cut-off; steps are 1 to 3.7 a second
  gravityTauMs: 1500,      // the slow average that stands for gravity
  verticalTauMs: 2000,     // how fast the "up and down vs sideways" share follows
  minGapMs: 250,           // never two steps closer than this
  minCadence: 60,          // steps a minute; slower is not a rhythm
  maxCadence: 220,         // faster is not a person walking or running
  minPeak: 0.9,            // m/s² above gravity: the floor of the dynamic threshold
  thresholdShare: 0.4,     // a peak must reach this share of the recent peak average
  peakAvgWeight: 0.2,      // how fast the recent peak average follows
  maxPeak: 40,             // m/s² after smoothing: harder than this is a shake or a knock
  shakeHoldMs: 1500,       // after a shake, nothing counts for this long
  minVerticalShare: 0.3,   // steps move the phone mostly up and down; less is a sideways shake
  maxFastShare: 1.5,       // energy above the step band ÷ energy in it; more is a fast shake
  warmupSteps: 8,          // steps held until the rhythm is steady (research: 6 to 10)
  rhythmTolerance: 0.3,    // a step may be 30% off the recent median gap
  breakMs: 2000,           // a longer pause ends the rhythm
  offRhythmLimit: 3,       // this many off-rhythm steps in a row end the rhythm
  evenWindow: 24,          // gaps looked at for "too even"
  evenCv: 0.012,           // real steps vary more than 1.2%; a drill or a machine does not
  maxSampleGapMs: 500,     // a longer hole in the samples restarts the filters
});

export function createStepState() {
  return Object.freeze({
    started: false, t: 0, lp: 0, grav: 0, gvec: [0, 0, 0], vEnergy: 0, hEnergy: 0,
    fastEnergy: 0, bandEnergy: 0,
    prevS: 0, prev2S: 0, prevT: 0, prev2T: 0, armed: true, peakAvg: 0, lastPeakT: -Infinity,
    pending: [], inBout: false, boutGaps: [], offRhythm: 0, shakeUntil: -Infinity,
    steps: 0, held: 0, lastStepT: null, status: 'idle', samples: 0, lastThreshold: STEP_RULES.minPeak,
    rejected: Object.freeze({ shake: 0, fast: 0, even: 0, weak: 0 }),
  });
}

const median = (list) => {
  if (list.length === 0) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function variation(list) {
  if (list.length < 2) return 1;
  const mean = list.reduce((s, v) => s + v, 0) / list.length;
  const sq = list.reduce((s, v) => s + (v - mean) ** 2, 0) / list.length;
  return mean > 0 ? Math.sqrt(sq) / mean : 1;
}

const gapsOf = (times) => times.slice(1).map((t, i) => t - times[i]);

function gapInRange(gap, rules) {
  return gap >= 60000 / rules.maxCadence && gap <= 60000 / rules.minCadence;
}

function steadyGaps(gaps, rules) {
  if (!gaps.every((g) => gapInRange(g, rules))) return false;
  const mid = median(gaps);
  return gaps.every((g) => Math.abs(g - mid) / mid <= rules.rhythmTolerance);
}

/** Drops the oldest held steps until the rest are in a steady rhythm. */
function trimPending(pending, rules) {
  let list = pending;
  while (list.length >= 2 && !steadyGaps(gapsOf(list), rules)) list = list.slice(1);
  return list;
}

const bump = (rejected, key) => Object.freeze({ ...rejected, [key]: rejected[key] + 1 });

function resetRhythm(st, t, status) {
  return { ...st, pending: [t], inBout: false, boutGaps: [], offRhythm: 0, status };
}

function verticalShare(st) {
  const total = st.vEnergy + st.hEnergy;
  return total > 0 ? st.vEnergy / total : 1;
}

function fastShare(st) {
  return st.bandEnergy > 0 ? st.fastEnergy / st.bandEnergy : 0;
}

function looksLikeShake(st, t, v, rules) {
  return v > rules.maxPeak || t < st.shakeUntil || verticalShare(st) < rules.minVerticalShare || fastShare(st) > rules.maxFastShare;
}

/** A candidate peak at time t with height v. Returns the new state (steps may grow). */
function onPeak(st, t, v, rules) {
  if (v < rules.minPeak) return st;
  const threshold = Math.max(rules.minPeak, rules.thresholdShare * st.peakAvg);
  const peakAvg = st.peakAvg === 0 ? v : st.peakAvg + rules.peakAvgWeight * (Math.min(v, rules.maxPeak) - st.peakAvg);
  const base = { ...st, peakAvg, lastThreshold: threshold };
  if (v < threshold) return { ...base, rejected: bump(st.rejected, 'weak') };
  const armedOff = { ...base, armed: false };
  if (looksLikeShake(st, t, v, rules)) {
    const hold = v > rules.maxPeak ? t + rules.shakeHoldMs : st.shakeUntil;
    return { ...resetRhythm(armedOff, t, 'shake'), pending: [], shakeUntil: hold, lastPeakT: t, rejected: bump(st.rejected, 'shake') };
  }
  const gap = t - st.lastPeakT;
  if (gap < rules.minGapMs) return armedOff;
  const next = { ...armedOff, lastPeakT: t };
  if (gap > rules.breakMs) return resetRhythm(next, t, 'warming');
  if (gap < 60000 / rules.maxCadence) return { ...resetRhythm(next, t, 'warming'), rejected: bump(st.rejected, 'fast') };
  return next.inBout ? onBoutStep(next, t, gap, rules) : onWarmupStep(next, t, rules);
}

function onWarmupStep(st, t, rules) {
  const pending = trimPending([...st.pending, t], rules);
  if (pending.length < rules.warmupSteps) return { ...st, pending, status: 'warming' };
  return {
    ...st, pending: [], inBout: true, boutGaps: gapsOf(pending).slice(-rules.evenWindow), offRhythm: 0,
    steps: st.steps + pending.length, lastStepT: t, status: 'counting',
  };
}

function onBoutStep(st, t, gap, rules) {
  const mid = median(st.boutGaps.slice(-8));
  const off = mid > 0 && Math.abs(gap - mid) / mid > rules.rhythmTolerance;
  const offRhythm = off ? st.offRhythm + 1 : 0;
  if (offRhythm >= rules.offRhythmLimit) return resetRhythm(st, t, 'warming');
  if (!gapInRange(gap, rules)) return { ...st, offRhythm };
  const boutGaps = off ? st.boutGaps : [...st.boutGaps, gap].slice(-rules.evenWindow);
  const tooEven = boutGaps.length >= rules.evenWindow && variation(boutGaps) < rules.evenCv;
  if (tooEven) return { ...st, boutGaps, offRhythm, held: st.held + 1, status: 'too_even', rejected: bump(st.rejected, 'even') };
  return { ...st, boutGaps, offRhythm, steps: st.steps + 1, lastStepT: t, status: 'counting' };
}

/** Sub-sample peak time and height from three points (parabola through them). */
function refinePeak(t0, y0, t1, y1, t2, y2) {
  const denom = y0 - 2 * y1 + y2;
  if (denom === 0) return { t: t1, v: y1 };
  const offset = Math.max(-1, Math.min(1, (0.5 * (y0 - y2)) / denom));
  const half = (t2 - t0) / 2;
  return { t: t1 + offset * half, v: y1 - 0.25 * (y0 - y2) * offset };
}

function restart(st, s) {
  const mag = Math.hypot(s.x, s.y, s.z);
  return {
    ...st, started: true, t: s.t, lp: mag, grav: mag, gvec: [s.x, s.y, s.z], prevS: 0, prev2S: 0,
    prevT: s.t, prev2T: s.t, armed: true, pending: [], inBout: false, boutGaps: [], offRhythm: 0,
    status: st.steps > 0 ? 'warming' : 'idle', samples: st.samples + 1,
  };
}

const ease = (dt, tauMs) => dt / (tauMs + dt);

/** One sample in, a new state out. { state, newSteps }. Bad samples are ignored. */
export function stepSample(state, sample, rules = STEP_RULES) {
  const { t, x, y, z } = sample || {};
  if (![t, x, y, z].every(Number.isFinite)) return { state, newSteps: 0 };
  if (!state.started || t - state.t > rules.maxSampleGapMs) return { state: Object.freeze(restart(state, sample)), newSteps: 0 };
  const dt = t - state.t;
  if (dt <= 0) return { state, newSteps: 0 };
  const mag = Math.hypot(x, y, z);
  const lp = state.lp + ease(dt, 1000 / (2 * Math.PI * rules.lowPassHz)) * (mag - state.lp);
  const aG = ease(dt, rules.gravityTauMs);
  const grav = state.grav + aG * (lp - state.grav);
  const raw = [x, y, z];
  const gvec = state.gvec.map((g, i) => g + aG * (raw[i] - g));
  const gLen = Math.hypot(...gvec) || 1;
  const d = raw.map((v, i) => v - gvec[i]);
  const vert = (d[0] * gvec[0] + d[1] * gvec[1] + d[2] * gvec[2]) / gLen;
  const horiz2 = Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - vert ** 2);
  const aV = ease(dt, rules.verticalTauMs);
  const s = lp - grav;
  let st = {
    ...state, t, lp, grav, gvec, samples: state.samples + 1,
    vEnergy: state.vEnergy + aV * (vert ** 2 - state.vEnergy),
    hEnergy: state.hEnergy + aV * (horiz2 - state.hEnergy),
    fastEnergy: state.fastEnergy + aV * ((mag - lp) ** 2 - state.fastEnergy),
    bandEnergy: state.bandEnergy + aV * ((lp - grav) ** 2 - state.bandEnergy),
  };
  if (state.armed && state.prevS > state.prev2S && state.prevS >= s) {
    const peak = refinePeak(state.prev2T, state.prev2S, state.prevT, state.prevS, t, s);
    st = onPeak(st, peak.t, peak.v, rules);
  }
  if (s < 0) st = { ...st, armed: true };
  st = { ...st, prev2S: state.prevS, prev2T: state.prevT, prevS: s, prevT: t };
  return { state: Object.freeze(st), newSteps: st.steps - state.steps };
}

/** Steps a minute from the current rhythm, 0 when there is none. */
export function cadenceOf(state, now = state.t, rules = STEP_RULES) {
  if (!state.inBout || state.lastStepT == null || now - state.lastStepT > rules.breakMs) return 0;
  const mid = median(state.boutGaps.slice(-8));
  return mid > 0 ? Math.round(60000 / mid) : 0;
}

/** What the counter is doing now, in a word the screen can explain. */
export function statusOf(state, now = state.t, rules = STEP_RULES) {
  if (state.status === 'counting' && now - state.lastPeakT > rules.breakMs) return 'paused';
  // A shake stays on screen while shake peaks keep coming (a sideways shake sets no hold time).
  if (state.status === 'shake' && now > Math.max(state.shakeUntil, state.lastPeakT) + rules.breakMs) return 'paused';
  return state.status;
}

/** Runs a whole list of samples. Handy for tests and the trace tools. */
export function countTrace(samples, rules = STEP_RULES) {
  return samples.reduce((st, s) => stepSample(st, s, rules).state, createStepState());
}

/** The two shake signals, for the debug screen: up-and-down share and fast share. */
export function shakeSignalsOf(state) {
  return { vertical: verticalShare(state), fast: fastShare(state) };
}
