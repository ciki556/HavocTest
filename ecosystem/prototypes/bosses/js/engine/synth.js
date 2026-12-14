// Synthetic landmark streams: a made-up stick person doing squats, push-ups and planks.
// Pure, no DOM. Used by the tests and by Simulate mode on a desktop. It is fake on purpose.
// Coordinates are "square" units (aspect 1): x to the right, y down, the floor at y = 0.85.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RAD = Math.PI / 180;
const FLOOR = 0.85;
const add = (p, x, y) => ({ x: p.x + x, y: p.y + y });
const along = (p, len, deg) => ({ x: p.x + len * Math.sin(deg * RAD), y: p.y - len * Math.cos(deg * RAD) });
const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

// The top and bottom of each move's main angle, and what depth 1 means.
export const RANGE = Object.freeze({
  squat: { top: 175, bottom: 80 },
  pushup: { top: 170, bottom: 80 },
  plank: { top: 180, bottom: 180 }
});

// Builds 33 points from a few joints. Both sides share a joint, a hair apart (side view).
function body(j) {
  const pts = new Array(33);
  const set = (i, p, shift = 0) => { pts[i] = { x: p.x + shift, y: p.y + shift / 2, z: 0, visibility: 0.95 }; };
  const n = j.nose;
  set(0, n);
  [1, 2, 3].forEach((i) => set(i, add(n, -0.01, -0.012)));
  [4, 5, 6].forEach((i) => set(i, add(n, -0.008, -0.012), 0.004));
  set(7, add(n, -0.035, -0.005)); set(8, add(n, -0.03, -0.005), 0.004);
  set(9, add(n, 0.004, 0.015)); set(10, add(n, 0.004, 0.015), 0.004);
  set(11, j.shoulder); set(12, j.shoulder, 0.008);
  set(13, j.lElbow); set(14, j.rElbow, 0.008);
  set(15, j.lWrist); set(16, j.rWrist, 0.008);
  [17, 19, 21].forEach((i) => set(i, add(j.lWrist, 0.01, 0.01)));
  [18, 20, 22].forEach((i) => set(i, add(j.rWrist, 0.01, 0.01), 0.008));
  set(23, j.hip); set(24, j.hip, 0.008);
  set(25, j.knee); set(26, j.knee, 0.008);
  set(27, j.ankle); set(28, j.ankle, 0.008);
  set(29, add(j.ankle, -0.02, 0.012)); set(30, add(j.ankle, -0.02, 0.012), 0.008);
  set(31, add(j.ankle, 0.05, 0.015)); set(32, add(j.ankle, 0.05, 0.015), 0.008);
  return pts;
}

// Standing or squatting, side-on, facing right. angle = knee angle. hands: arm angles (0 = down, 180 = up).
function squatPose(angle, hands = {}) {
  const bend = 180 - angle;
  const ankle = { x: 0.5, y: FLOOR };
  const knee = along(ankle, 0.2, 0.45 * bend);
  const hip = along(knee, 0.2, -0.55 * bend);
  const shoulder = along(hip, 0.26, 0.38 * bend);
  const nose = add(along(shoulder, 0.09, 0.38 * bend), 0.03, 0);
  const reach = Math.min(90, bend);            // arms go forward as you sit down
  const arm = (deg) => {
    const dir = 180 - deg;                     // along() measures from straight up
    const elbow = along(shoulder, 0.13, dir);
    return [elbow, along(elbow, 0.12, dir)];
  };
  const [lElbow, lWrist] = arm(hands.left ?? reach);
  const [rElbow, rWrist] = arm(hands.right ?? reach);
  return body({ nose, shoulder, lElbow, rElbow, lWrist, rWrist, hip, knee, ankle });
}

// Push-up, side-on, facing right. angle = elbow angle. sag lowers the hips. knees: knee push-up.
function pushupPose(angle, sag = 0, knees = false) {
  const a = 0.14, b = 0.13;
  const wrist = { x: 0.7, y: FLOOR };
  const d = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(angle * RAD));
  const shoulder = { x: wrist.x, y: FLOOR - d };
  const psi = Math.acos(Math.min(1, Math.max(-1, (b * b + d * d - a * a) / (2 * b * d))));
  const elbow = { x: wrist.x - b * Math.sin(psi), y: wrist.y - b * Math.cos(psi) };
  const kneeFloor = { x: 0.36, y: FLOOR - 0.01 };
  const ankle = knees ? { x: 0.2, y: FLOOR - 0.08 } : { x: 0.15, y: FLOOR - 0.02 };
  const hip = add(knees ? lerp(kneeFloor, shoulder, 0.45) : lerp(ankle, shoulder, 0.55), 0, sag);
  const knee = knees ? kneeFloor : lerp(ankle, hip, 0.5);
  const nose = add(shoulder, 0.08, -0.02);
  return body({ nose, shoulder, lElbow: elbow, rElbow: elbow, lWrist: wrist, rWrist: wrist, hip, knee, ankle });
}

// Forearm plank, side-on, facing right. sag > 0 lowers the hips, sag < 0 lifts them.
function plankPose(sag = 0) {
  const elbow = { x: 0.68, y: FLOOR };
  const shoulder = { x: 0.68, y: FLOOR - 0.14 };
  const ankle = { x: 0.15, y: FLOOR - 0.02 };
  const hip = add(lerp(ankle, shoulder, 0.55), 0, sag);
  const knee = lerp(ankle, hip, 0.5);
  const wrist = { x: 0.8, y: FLOOR };
  const nose = add(shoulder, 0.08, -0.03);
  return body({ nose, shoulder, lElbow: elbow, rElbow: elbow, lWrist: wrist, rWrist: wrist, hip, knee, ankle });
}

// The main angle at a point of a rep: smooth down and back up (0 <= k <= 1).
export function repAngle(move, depth, k) {
  const r = RANGE[move];
  const bottom = r.top - (r.top - r.bottom) * depth;
  return r.top - (r.top - bottom) * (1 - Math.cos(2 * Math.PI * k)) / 2;
}

// One pose for a step of a script at progress k (0..1).
export function poseFor(move, step, k = 0) {
  const s = step || { do: 'idle' };
  if (s.do === 'raise') {
    const up = { left: s.hand === 'left' ? 180 : 0, right: s.hand === 'right' ? 180 : 0 };
    return squatPose(178, up);
  }
  if (s.do === 'stand') return squatPose(178, { left: 0, right: 0 });
  if (move === 'squat') {
    const angle = s.do === 'rep' ? repAngle('squat', s.depth ?? 1, k) : RANGE.squat.top;
    return squatPose(angle, s.wave ? { left: 0, right: 0 } : {});
  }
  if (move === 'pushup') {
    if (s.do === 'wave') return squatPose(178, { left: 90 - 60 * Math.sin(Math.PI * k), right: 0 });
    const angle = s.do === 'rep' ? repAngle('pushup', s.depth ?? 1, k) : RANGE.pushup.top;
    return pushupPose(angle, s.sag ?? 0, Boolean(s.knees));
  }
  return plankPose(s.sag ?? 0);
}

// Turns a pose into a frame, with the problem a step asks for.
export function frameFor(move, step, k, t, rng = Math.random, noise = 0) {
  const s = step || {};
  if (s.do === 'gap') return { t, poses: [], aspect: 1 };
  const jitter = () => (rng() * 2 - 1) * noise;
  let pose = poseFor(move, s, k).map((p) => ({
    x: p.x + jitter(), y: p.y + jitter(), z: 0, visibility: 0.9 + rng() * 0.09
  }));
  if (s.dark) pose = pose.map((p) => ({ ...p, visibility: 0.2 + rng() * 0.2 }));
  if (s.hide) pose = pose.map((p, i) => (s.hide.includes(i) ? { ...p, visibility: 0.08 } : p));
  const poses = [pose];
  if (s.second) poses.push(pose.map((p) => ({ ...p, x: p.x * 0.7 + 0.02, y: p.y * 0.9 + 0.05 })));
  return { t, poses, aspect: 1 };
}

export const FEET = Object.freeze([25, 26, 27, 28, 29, 30, 31, 32]);

// A whole recorded stream from a list of steps: [{ do: 'rep', depth, ms }, { do: 'idle', ms }, ...]
export function script(move, steps, opts = {}) {
  const fps = opts.fps ?? 30;
  const rng = mulberry32(opts.seed ?? 7);
  const noise = opts.noise ?? 0;
  const frames = [];
  let t = opts.t0 ?? 0;
  for (const step of steps) {
    const ms = step.ms ?? 1500;
    const n = Math.max(1, Math.round((ms / 1000) * fps));
    for (let i = 0; i < n; i += 1) {
      frames.push(frameFor(move, step, i / n, Math.round(t), rng, noise));
      t += 1000 / fps;
    }
  }
  return frames;
}

// A handy start: stand still at the top for a moment so the counter sees you first.
export const READY = Object.freeze({ do: 'idle', ms: 800 });
