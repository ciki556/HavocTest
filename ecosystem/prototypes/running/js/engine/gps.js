// GPS distance with jitter filtering. Pure functions, no DOM. Every call returns a NEW state.
// Feed it fixes { t (ms), lat, lon, accuracy (m) } from navigator.geolocation.watchPosition.
//
// The rules (research-running.md section 2):
// 1. drop fixes worse than maxAccuracyM
// 2. drop fixes while the GPS settles (the first settleMs and until settleFixes good ones in a row)
// 3. drop fixes that imply a speed above a person's limit (maxSpeedMps); many in a row = a vehicle
// 4. smooth the points (a moving average that follows each new fix by smoothShare)
// 5. while standing still, ignore moves inside the accuracy circle (no "creep" at a red light)

export const GPS_RULES = Object.freeze({
  earthRadiusM: 6371000,
  maxAccuracyM: 25,
  settleMs: 5000,
  settleFixes: 3,
  maxSpeedMps: 7,          // about 2:23 min/km; faster is a bike, a car or a bad fix
  noiseAllowance: 0.25,    // the speed check forgives this share of both fixes' accuracy
  vehicleFixes: 5,         // this many too-fast fixes in a row: we say it looks like a vehicle
  smoothShare: 0.35,       // each new fix moves the smoothed point this share of the way
  minMoveM: 5,             // never add a move shorter than this
  accuracyShare: 0.75,     // ...or shorter than this share of the accuracy circle
  paceWindowMs: 30000,     // rolling pace over the last 30 seconds
});

const rad = (deg) => (deg * Math.PI) / 180;

/** Great-circle distance in metres between { lat, lon } points (haversine). */
export function haversineM(a, b, radius = GPS_RULES.earthRadiusM) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function createGpsState() {
  return Object.freeze({
    firstT: null, goodRun: 0, settled: false, anchor: null, smooth: null, lastRaw: null, distanceM: 0, fastRun: 0, vehicle: false,
    lastAccuracy: null, lastVerdict: 'none', moves: Object.freeze([]),
    counts: Object.freeze({ accepted: 0, still: 0, inaccurate: 0, settling: 0, too_fast: 0, bad: 0 }),
  });
}

const tally = (counts, key) => Object.freeze({ ...counts, [key]: counts[key] + 1 });

function validFix(f) {
  return f && [f.t, f.lat, f.lon, f.accuracy].every(Number.isFinite) && Math.abs(f.lat) <= 90 && Math.abs(f.lon) <= 180;
}

function verdict(state, key, extra = {}) {
  return { state: Object.freeze({ ...state, ...extra, lastVerdict: key, counts: tally(state.counts, key) }), verdict: key, addedM: 0 };
}

/** One fix in: { state, verdict, addedM }. verdict is one word the screen can explain. */
export function addFix(state, fix, rules = GPS_RULES) {
  if (!validFix(fix)) return verdict(state, 'bad');
  const base = { ...state, firstT: state.firstT ?? fix.t, lastAccuracy: fix.accuracy };
  if (fix.accuracy > rules.maxAccuracyM) return verdict(base, 'inaccurate', { goodRun: 0 });
  if (!state.settled) {
    const goodRun = state.goodRun + 1;
    const settled = goodRun >= rules.settleFixes && fix.t - base.firstT >= rules.settleMs;
    if (!settled) return verdict(base, 'settling', { goodRun });
    const start = Object.freeze({ t: fix.t, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy });
    return verdict(base, 'settling', { goodRun, settled: true, anchor: start, smooth: start, lastRaw: start });
  }
  const prev = state.smooth;
  const raw = state.lastRaw;
  const dtS = (fix.t - raw.t) / 1000;
  if (dtS <= 0) return verdict(base, 'bad');
  const jumpM = haversineM(raw, fix, rules.earthRadiusM) - rules.noiseAllowance * (raw.accuracy + fix.accuracy);
  if (jumpM / dtS > rules.maxSpeedMps) {
    const fastRun = state.fastRun + 1;
    const isVehicle = fastRun >= rules.vehicleFixes;
    // In a vehicle, start again from where it is now. Otherwise the whole ride would be
    // added later, once enough time has passed for the jump to look slow.
    const moveTo = isVehicle ? Object.freeze({ t: fix.t, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy }) : null;
    const extra = moveTo ? { anchor: moveTo, smooth: moveTo, lastRaw: moveTo } : {};
    return verdict(base, 'too_fast', { fastRun, vehicle: state.vehicle || isVehicle, ...extra });
  }
  const lastRaw = Object.freeze({ t: fix.t, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy });
  const k = rules.smoothShare;
  const smooth = Object.freeze({
    t: fix.t, lat: prev.lat + k * (fix.lat - prev.lat), lon: prev.lon + k * (fix.lon - prev.lon),
    accuracy: prev.accuracy + k * (fix.accuracy - prev.accuracy),
  });
  const dist = haversineM(state.anchor, smooth, rules.earthRadiusM);
  const floor = Math.max(rules.minMoveM, rules.accuracyShare * smooth.accuracy);
  if (dist < floor) return verdict(base, 'still', { fastRun: 0, smooth, lastRaw });
  const moves = [...state.moves.filter((m) => fix.t - m.t <= rules.paceWindowMs), { t: fix.t, m: dist }];
  return {
    state: Object.freeze({
      ...base, anchor: smooth, smooth, lastRaw, distanceM: state.distanceM + dist, fastRun: 0, moves: Object.freeze(moves),
      lastVerdict: 'accepted', counts: tally(state.counts, 'accepted'),
    }),
    verdict: 'accepted',
    addedM: dist,
  };
}

/**
 * Forget where we were, but keep the distance so far. Use it after a pause or a hole in the
 * data (screen locked): the next fixes settle again, and the gap is never added as distance.
 */
export function restartFixes(state) {
  return Object.freeze({
    ...state, firstT: null, goodRun: 0, settled: false, anchor: null, smooth: null, lastRaw: null, fastRun: 0,
    moves: Object.freeze([]), lastVerdict: 'none',
  });
}

/** Rolling speed in m/s over the pace window, 0 when there is not enough to say. */
export function rollingSpeed(state, now, rules = GPS_RULES) {
  const recent = state.moves.filter((m) => now - m.t <= rules.paceWindowMs);
  if (recent.length < 2) return 0;
  const metres = recent.reduce((s, m) => s + m.m, 0);
  const span = Math.max(1, (now - recent[0].t) / 1000 + 1);
  return metres / span;
}

/** Pace as "m:ss" per km, or "" when standing or unknown. */
export function paceText(speedMps) {
  if (!(speedMps > 0.3)) return '';
  const secPerKm = 1000 / speedMps;
  const min = Math.floor(secPerKm / 60);
  const sec = Math.round(secPerKm % 60);
  return sec === 60 ? `${min + 1}:00` : `${min}:${String(sec).padStart(2, '0')}`;
}

/** Runs a whole list of fixes. Handy for tests. */
export function runFixes(fixes, rules = GPS_RULES) {
  return fixes.reduce((st, f) => addFix(st, f, rules).state, createGpsState());
}
