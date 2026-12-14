// Made-up motion and GPS streams for Simulate mode and the tests. Pure, seeded, no DOM.
// Nothing here is real data. The motion stream gives { t, x, y, z } like
// devicemotion.accelerationIncludingGravity; the GPS stream gives fixes like watchPosition.

export const G = 9.81;

/** A small seeded random number generator (mulberry32). Same seed, same numbers. */
export function makeRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng) {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// cadence: steps a minute; amp: m/s² of the step bump; width: seconds of the bump;
// jitter: how much each step gap varies (real people vary 2 to 5%); horiz: sideways share.
export const GAITS = Object.freeze({
  walk: Object.freeze({ cadence: 110, amp: 2.6, width: 0.22, jitter: 0.035, horiz: 0.45, speed: 1.4 }),
  slowWalk: Object.freeze({ cadence: 80, amp: 1.7, width: 0.26, jitter: 0.045, horiz: 0.45, speed: 0.9 }),
  run: Object.freeze({ cadence: 165, amp: 9, width: 0.16, jitter: 0.03, horiz: 0.4, speed: 3.0 }),
  machine: Object.freeze({ cadence: 120, amp: 3, width: 0.2, jitter: 0, horiz: 0.05, speed: 0 }),
});

export const KINDS = Object.freeze(['walk', 'slowWalk', 'run', 'shake', 'car', 'still', 'machine']);

/** A phone held in some fixed way: three unit axes (up, forward, side) in phone coordinates. */
function phonePose(rng) {
  const up = normalise([gauss(rng) * 0.4, -1, gauss(rng) * 0.4]);
  const helper = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  const side = normalise(cross(up, helper));
  return { up, side, fwd: cross(side, up) };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function normalise(v) { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }

function toPhone(pose, up, fwd, side) {
  return [0, 1, 2].map((i) => pose.up[i] * up + pose.fwd[i] * fwd + pose.side[i] * side);
}

/** One step's up-and-down push at u seconds after it starts (zero on average over the step). */
function stepWave(step, u) {
  if (u < 0 || u > step.gap) return 0;
  const { amp, width } = step;
  if (u < width) {
    const main = amp * Math.sin((Math.PI * u) / width);
    const toe = u > width * 0.55 ? 0.3 * amp * Math.sin((Math.PI * (u - width * 0.55)) / (width * 0.45)) : 0;
    return main + toe;
  }
  const rest = step.gap - width;
  const area = amp * width * (2 / Math.PI) * 1.135;
  return -(area / rest) * (Math.PI / 2) * Math.sin((Math.PI * (u - width)) / rest);
}

/**
 * A live motion stream. take(ms) returns the next samples; setKind() switches what the
 * made-up person does. truth() is how many real steps were generated (for the debug line).
 */
export function createMotionStream({ kind = 'walk', seed = 1, hz = 60, startT = 0 } = {}) {
  const rng = makeRng(seed);
  const pose = phonePose(rng);
  const period = 1000 / hz;
  let now = startT;
  let current = kind;
  let steps = [];
  let nextStepAt = startT + 400;
  let truth = 0;
  let shake = { until: startT, axis: pose.side, freq: 5, amp: 20, phase: 0, rest: false };
  let car = { bumps: [], nextBump: startT + 500, turnUntil: startT, turn: 0 };

  function gaitSignal(tSec, gait) {
    while (nextStepAt / 1000 <= tSec) {
      const gap = (60 / gait.cadence) * (1 + gait.jitter * gauss(rng));
      const amp = gait.amp * (gait.jitter ? 1 + 0.1 * gauss(rng) : 1);
      steps = [...steps.filter((s) => s.start + s.gap > tSec - 1), { start: nextStepAt / 1000, gap, amp, width: gait.width }];
      nextStepAt += gap * 1000;
      truth += 1;
    }
    const up = steps.reduce((sum, s) => sum + stepWave(s, tSec - s.start), 0);
    const phase = (2 * Math.PI * tSec * gait.cadence) / 60;
    return { up, fwd: gait.amp * gait.horiz * Math.sin(phase), side: gait.amp * gait.horiz * 0.6 * Math.sin(phase / 2) };
  }

  function shakeSignal(tSec, dt) {
    if (tSec * 1000 >= shake.until) {
      const rest = !shake.rest && rng() < 0.4;
      const axis = normalise(toPhone(pose, gauss(rng) * 0.5, gauss(rng), gauss(rng)));
      shake = { ...shake, rest, axis, until: tSec * 1000 + (rest ? 400 + rng() * 600 : 1500 + rng() * 3000), freq: 4 + rng() * 3, amp: 12 + rng() * 18 };
    }
    if (shake.rest) return [0, 0, 0];
    shake = { ...shake, phase: shake.phase + 2 * Math.PI * shake.freq * dt * (1 + 0.15 * gauss(rng)) };
    const a = shake.amp * Math.sin(shake.phase);
    return shake.axis.map((c) => c * a);
  }

  function carSignal(tSec) {
    if (tSec * 1000 >= car.nextBump) {
      const bump = { start: tSec, amp: 1.5 + rng() * 3.5 };
      car = { ...car, bumps: [...car.bumps.filter((b) => tSec - b.start < 1.5), bump], nextBump: tSec * 1000 - Math.log(Math.max(rng(), 1e-6)) * 1600 };
    }
    if (tSec * 1000 >= car.turnUntil) car = { ...car, turn: rng() < 0.3 ? gauss(rng) * 2 : 0, turnUntil: tSec * 1000 + 3000 + rng() * 4000 };
    const up = car.bumps.reduce((sum, b) => {
      const u = tSec - b.start;
      return sum + b.amp * Math.exp(-u * 3) * Math.sin(2 * Math.PI * 1.6 * u);
    }, 0) + 0.4 * Math.sin(2 * Math.PI * 14 * tSec) + 0.25 * gauss(rng);
    return { up, fwd: 1.2 * Math.sin(2 * Math.PI * 0.07 * tSec), side: car.turn };
  }

  function sampleAt(t, dt) {
    const tSec = t / 1000;
    const noise = () => 0.12 * gauss(rng);
    let vec;
    if (current === 'shake') {
      const s = shakeSignal(tSec, dt);
      vec = toPhone(pose, G, 0, 0).map((g, i) => g + s[i]);
    } else if (current === 'car') {
      const c = carSignal(tSec);
      vec = toPhone(pose, G + c.up, c.fwd, c.side);
    } else if (current === 'still') {
      vec = toPhone(pose, G, 0, 0).map((v) => v + 0.04 * gauss(rng));
      return { t, x: vec[0], y: vec[1], z: vec[2] };
    } else {
      const g = gaitSignal(tSec, GAITS[current] || GAITS.walk);
      vec = toPhone(pose, G + g.up, g.fwd, g.side);
    }
    return { t, x: vec[0] + noise(), y: vec[1] + noise(), z: vec[2] + noise() };
  }

  return Object.freeze({
    take(ms) {
      const end = now + ms;
      const out = [];
      while (now + period <= end) {
        const dt = period * (1 + 0.06 * gauss(rng));
        now += Math.max(period * 0.5, dt);
        out.push(sampleAt(now, dt / 1000));
      }
      return out;
    },
    setKind(next) {
      if (next === current) return;
      current = KINDS.includes(next) ? next : 'walk';
      nextStepAt = Math.max(nextStepAt, now + 300);
    },
    kind: () => current,
    now: () => now,
    truth: () => truth,
  });
}

/** Samples for a whole made-up trace, for the tests. */
export function generateTrace(kind, seconds, seed = 1) {
  const stream = createMotionStream({ kind, seed });
  const samples = stream.take(seconds * 1000);
  return { samples, truth: stream.truth() };
}

// The made-up starting point: an open field, not anyone's home.
export const FAKE_START = Object.freeze({ lat: 48.1, lon: 11.5 });
const SPEEDS = Object.freeze({ walk: 1.4, slowWalk: 0.9, run: 3.0, car: 14, still: 0, shake: 0, machine: 0 });
const M_PER_DEG = 111320;

/** A live GPS stream: one fix a second, noisy, a bad first few fixes and the odd jump. */
export function createGpsStream({ kind = 'walk', seed = 7, start = FAKE_START, startT = 0 } = {}) {
  const rng = makeRng(seed);
  let now = startT;
  let current = kind;
  let pos = { lat: start.lat, lon: start.lon };
  let heading = rng() * 2 * Math.PI;
  let travelled = 0;
  let count = 0;

  function move(seconds) {
    const metres = (SPEEDS[current] ?? 1.4) * seconds;
    heading += gauss(rng) * 0.05;
    travelled += metres;
    const dLat = (metres * Math.cos(heading)) / M_PER_DEG;
    const dLon = (metres * Math.sin(heading)) / (M_PER_DEG * Math.cos((pos.lat * Math.PI) / 180));
    pos = { lat: pos.lat + dLat, lon: pos.lon + dLon };
  }

  function fix(t) {
    count += 1;
    const settling = count <= 5;
    const bad = !settling && rng() < 0.03;
    const accuracy = settling ? 30 + rng() * 50 : bad ? 40 + rng() * 60 : 4 + rng() * 8;
    const errM = bad ? 50 + rng() * 40 : (accuracy / 2) * Math.abs(gauss(rng)) * 0.6;
    const dir = rng() * 2 * Math.PI;
    const lat = pos.lat + (errM * Math.cos(dir)) / M_PER_DEG;
    const lon = pos.lon + (errM * Math.sin(dir)) / (M_PER_DEG * Math.cos((pos.lat * Math.PI) / 180));
    return { t, lat, lon, accuracy, speed: null };
  }

  let nextFixAt = startT + 1000;
  return Object.freeze({
    take(ms) {
      const out = [];
      now += ms;
      while (nextFixAt <= now) {
        move(1);
        out.push(fix(nextFixAt));
        nextFixAt += 1000;
      }
      return out;
    },
    setKind(next) { current = next; },
    travelled: () => travelled,
  });
}
