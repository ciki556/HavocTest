// A run session: steps and metres in 10-second slots, and what they add up to.
// Pure functions, no DOM. Every call returns a NEW session.
//
// The one effort unit is the ACTIVE MINUTE (running-ideas.md 0.2, Council decision 11):
// a whole minute of the session with at least 60 phone steps. A brisk walk counts the same as
// a run. A RUN MINUTE is an active minute clearly above your own walking cadence.

export const SESSION_RULES = Object.freeze({
  slotMs: 10000,
  slotsPerMinute: 6,
  activeStepsPerMinute: 60,   // MOCK: test with slow walkers (Council decision 11)
  activeStepsPerSlot: 10,     // the same rhythm on a 10-second slot, for the live ghost bar
  strideMaxM: 2.5,            // metres a step; longer is a vehicle (research section 4)
  vehicleMinM: 60,            // only judge the stride on a minute that moved this far
  runAboveWalk: 20,           // a run minute is 20+ steps a minute above your walking cadence
  defaultWalkCadence: 112,    // until we have learnt yours
  walkCadenceMax: 140,        // minutes above this are not used to learn your walk
  learnMinutes: 5,            // active minutes needed before we trust what we learnt
});

export function createSession({ id, startedAt, mode = 'free', ghostId = null, stage = null, source = 'sensor', gps = false }) {
  return Object.freeze({
    id, startedAt, mode, ghostId, stage, source, gps, durationMs: 0,
    slots: Object.freeze([]), metres: Object.freeze([]), flags: Object.freeze([]),
  });
}

const slotIndex = (elapsedMs, rules) => Math.max(0, Math.floor(elapsedMs / rules.slotMs));

function addAt(list, index, amount) {
  const out = list.length > index ? [...list] : [...list, ...new Array(index + 1 - list.length).fill(0)];
  out[index] += amount;
  return Object.freeze(out);
}

export function addSteps(session, count, elapsedMs, rules = SESSION_RULES) {
  if (!(count > 0)) return tick(session, elapsedMs);
  return Object.freeze({ ...tick(session, elapsedMs), slots: addAt(session.slots, slotIndex(elapsedMs, rules), count) });
}

export function addMetres(session, metres, elapsedMs, rules = SESSION_RULES) {
  if (!(metres > 0)) return session;
  return Object.freeze({ ...session, metres: addAt(session.metres, slotIndex(elapsedMs, rules), metres) });
}

export function tick(session, elapsedMs) {
  return elapsedMs > session.durationMs ? Object.freeze({ ...session, durationMs: elapsedMs }) : session;
}

export function addFlag(session, flag) {
  return session.flags.includes(flag) ? session : Object.freeze({ ...session, flags: Object.freeze([...session.flags, flag]) });
}

const sum = (list) => list.reduce((s, v) => s + (v || 0), 0);

/** Steps (and metres) per whole minute. The last, unfinished minute is left out unless asked. */
export function perMinute(list, durationMs, { includePartial = false } = {}, rules = SESSION_RULES) {
  const whole = Math.floor(durationMs / (rules.slotMs * rules.slotsPerMinute));
  const total = includePartial ? Math.ceil(durationMs / (rules.slotMs * rules.slotsPerMinute)) : whole;
  return Array.from({ length: total }, (_, m) => sum(list.slice(m * rules.slotsPerMinute, (m + 1) * rules.slotsPerMinute)));
}

/** A minute is a vehicle minute when it moved far with too few steps for that distance. */
function vehicleMinute(steps, metres, rules) {
  return metres >= rules.vehicleMinM && (steps === 0 || metres / steps > rules.strideMaxM);
}

/** Your walking cadence, learnt from your earlier sessions (median of the walking minutes). */
export function learnWalkCadence(history, rules = SESSION_RULES) {
  const minutes = history.flatMap((s) => perMinute(s.slots || [], s.durationMs || 0, {}, rules))
    .filter((c) => c >= rules.activeStepsPerMinute && c <= rules.walkCadenceMax)
    .sort((a, b) => a - b);
  if (minutes.length < rules.learnMinutes) return rules.defaultWalkCadence;
  return minutes[minutes.length >> 1];
}

/** Everything the screens need about one session. history = earlier sessions (for your walk). */
export function summarize(session, history = [], rules = SESSION_RULES) {
  const stepsMin = perMinute(session.slots, session.durationMs, {}, rules);
  const metresMin = perMinute(session.metres, session.durationMs, {}, rules);
  const walkCadence = learnWalkCadence(history, rules);
  const minutes = stepsMin.map((steps, i) => {
    const vehicle = session.gps && vehicleMinute(steps, metresMin[i] || 0, rules);
    const active = !vehicle && steps >= rules.activeStepsPerMinute;
    return { steps, metres: metresMin[i] || 0, vehicle, active, run: active && steps >= walkCadence + rules.runAboveWalk };
  });
  const steps = sum(session.slots);
  const minutesLong = session.durationMs / 60000;
  return Object.freeze({
    steps,
    distanceM: Math.round(sum(session.metres)),
    durationMs: session.durationMs,
    activeMinutes: minutes.filter((m) => m.active).length,
    runMinutes: minutes.filter((m) => m.run).length,
    vehicleMinutes: minutes.filter((m) => m.vehicle).length,
    avgCadence: minutesLong > 0 ? Math.round(steps / minutesLong) : 0,
    walkCadence,
    minutes: Object.freeze(minutes),
    flags: session.flags,
  });
}

/** Cumulative active seconds after each 10-second slot: the curve a ghost is made of. */
export function activeCurve(slots, rules = SESSION_RULES) {
  let total = 0;
  return Object.freeze(slots.map((n) => {
    total += n >= rules.activeStepsPerSlot ? rules.slotMs / 1000 : 0;
    return total;
  }));
}

/** Active seconds on a curve at a moment (straight line inside the slot). */
export function activeAt(curve, elapsedMs, rules = SESSION_RULES) {
  if (curve.length === 0 || elapsedMs <= 0) return 0;
  const pos = elapsedMs / rules.slotMs;
  const i = Math.floor(pos);
  if (i >= curve.length) return curve[curve.length - 1];
  const before = i === 0 ? 0 : curve[i - 1];
  return before + (curve[i] - before) * (pos - i);
}
