// Small maths for pose landmarks. Pure, no DOM.
// Landmark numbers are MediaPipe Pose's 33 points. Left and right are the PERSON's sides.

export const LM = Object.freeze({
  nose: 0,
  leftShoulder: 11, rightShoulder: 12,
  leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28
});

export const SIDES = Object.freeze({
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 }
});

// The lines of the skeleton overlay (pairs of landmark numbers).
export const BONES = Object.freeze([
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32], [0, 11], [0, 12]
]);

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const DEG = 180 / Math.PI;

export function vis(p) {
  if (!p) return 0;
  const v = typeof p.visibility === 'number' ? p.visibility : 1;
  return Number.isFinite(v) ? v : 0;
}

export function meanVis(points) {
  if (!points.length) return 0;
  return points.reduce((s, p) => s + vis(p), 0) / points.length;
}

// 2D point in "square" units: x is stretched by the frame's width / height.
export function flat(p, aspect) {
  return { x: p.x * aspect, y: p.y };
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
}

// The angle at b, in degrees (0 to 180), for 2D or 3D points.
export function angleAt(a, b, c) {
  const ux = a.x - b.x, uy = a.y - b.y, uz = (a.z || 0) - (b.z || 0);
  const vx = c.x - b.x, vy = c.y - b.y, vz = (c.z || 0) - (b.z || 0);
  const nu = Math.hypot(ux, uy, uz), nv = Math.hypot(vx, vy, vz);
  if (nu === 0 || nv === 0) return NaN;
  const cos = clamp((ux * vx + uy * vy + uz * vz) / (nu * nv), -1, 1);
  return Math.acos(cos) * DEG;
}

// How far the line a -> b leans from flat, in degrees (0 = level, 90 = upright).
export function tiltFromLevel(a, b) {
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  if (dx === 0 && dy === 0) return NaN;
  return Math.atan2(dy, dx) * DEG;
}

// Which side of the line a -> c the point b is on, as a share of the line's length.
// Image y grows downwards, so a positive value means b sits below the line (hips sagging).
// Meant for a body that lies roughly flat (plank, push-up).
export function sagOf(a, b, c) {
  const lx = c.x - a.x, ly = c.y - a.y;
  const len = Math.hypot(lx, ly);
  if (len === 0 || Math.abs(lx) < 1e-6) return 0;
  const yOnLine = a.y + ((b.x - a.x) / lx) * ly;
  return (b.y - yOnLine) / len;
}

// The side of the body the camera sees better.
export function betterSide(pose, keys) {
  const score = (side) => meanVis(keys.map((k) => pose[SIDES[side][k]]));
  const l = score('left'), r = score('right');
  return { side: l >= r ? 'left' : 'right', visibility: Math.max(l, r) };
}

export function mean(list) {
  return list.length ? list.reduce((s, v) => s + v, 0) / list.length : 0;
}

export function stdev(list) {
  if (list.length < 2) return 0;
  const m = mean(list);
  return Math.sqrt(mean(list.map((v) => (v - m) ** 2)));
}
