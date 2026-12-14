// What to measure for each move, one frame at a time. Pure, no DOM.
// Starting values from research-pose.md 2.2. They must be tuned on real people.

import { SIDES, angleAt, betterSide, dist, flat, meanVis, sagOf, tiltFromLevel, vis, clamp } from './geometry.js';

export const MOVE_RULES = Object.freeze({
  pushup: {
    keys: ['shoulder', 'elbow', 'wrist', 'hip', 'knee'],
    down: 95, up: 155, attempt: 25,
    minMove: 0.15,          // shoulders drop by 15% of torso length
    lineMin: 150,           // shoulder-hip-knee: works for full and knee push-ups
    maxTilt: 45,            // the body must be closer to flat than upright
    setup: 'Side-on. Phone on the floor, 1.5 to 2 m away, at your side.'
  },
  squat: {
    keys: ['shoulder', 'hip', 'knee', 'ankle'],
    down: 105, up: 160, attempt: 25,
    minMove: 0.20,          // hips drop by 20% of thigh length
    setup: 'Side-on or at a slight angle, 2 to 3 m away. Head to feet in view.'
  },
  plank: {
    keys: ['shoulder', 'elbow', 'hip', 'ankle'],
    lineMin: 160,
    maxTilt: 35,
    sag: 0.06,              // hips more than 6% of body length off the line
    graceMs: 500,
    setup: 'Side-on. Phone on the floor, 1.5 to 2 m away, at your side.'
  }
});

export const VIS_MIN = 0.6;        // a needed point counts only above this
export const LIGHT_MIN = 0.45;     // mean of all 33 points below this: too dark or blurry

// One frame -> plain numbers for the counter. Returns { ok:false, reason } if it cannot judge.
export function measure(move, pose, aspect = 1, world = null) {
  const rule = MOVE_RULES[move];
  if (!rule) throw new Error('Unknown move: ' + move);
  if (!Array.isArray(pose) || pose.length < 33) return { ok: false, reason: 'no-body' };

  const overall = meanVis(pose);
  if (overall < LIGHT_MIN) return { ok: false, reason: 'low-light', visibility: overall };

  const pick = betterSide(pose, rule.keys);
  const ids = SIDES[pick.side];
  const missing = rule.keys.filter((k) => vis(pose[ids[k]]) < VIS_MIN);
  if (missing.length) return { ok: false, reason: 'not-in-view', missing, visibility: pick.visibility };

  const p = (k) => flat(pose[ids[k]], aspect);
  // Angles: 3D "world" points when the model gives them (they do not depend on the camera
  // angle as much), else the 2D picture points.
  const w = world && world.length >= 33 ? (k) => world[ids[k]] : p;

  const base = { ok: true, side: pick.side, visibility: pick.visibility };
  if (move === 'pushup') {
    const torso = dist(p('shoulder'), p('hip'));
    return {
      ...base,
      angle: angleAt(w('shoulder'), w('elbow'), w('wrist')),
      line: angleAt(w('shoulder'), w('hip'), w('knee')),
      tilt: tiltFromLevel(p('shoulder'), p('knee')),
      ref: p('shoulder').y,
      scale: torso
    };
  }
  if (move === 'squat') {
    const thigh = dist(p('hip'), p('knee'));
    return {
      ...base,
      angle: angleAt(w('hip'), w('knee'), w('ankle')),
      hipAngle: angleAt(w('shoulder'), w('hip'), w('knee')),
      upright: p('shoulder').y < p('hip').y,
      ref: p('hip').y,
      scale: thigh
    };
  }
  // plank
  const torso = dist(p('shoulder'), p('hip'));
  const wrist = pose[ids.wrist] ? flat(pose[ids.wrist], aspect) : null;
  const under = (pt) => pt && Math.abs(pt.x - p('shoulder').x) < 0.6 * torso && pt.y > p('shoulder').y;
  return {
    ...base,
    line: angleAt(w('shoulder'), w('hip'), w('ankle')),
    tilt: tiltFromLevel(p('shoulder'), p('ankle')),
    sag: sagOf(p('shoulder'), p('hip'), p('ankle')),
    supported: under(p('elbow')) || under(wrist),
    scale: torso
  };
}

// 0 at the top of the move, 1 at (or past) the "down" line.
export function depthOf(move, angle) {
  const rule = MOVE_RULES[move];
  if (!rule || !Number.isFinite(angle) || move === 'plank') return 0;
  return clamp((rule.up - angle) / (rule.up - rule.down), 0, 1);
}

// Why a plank frame is not good, or '' when it is.
export function plankFault(m) {
  const rule = MOVE_RULES.plank;
  if (!m.ok) return m.reason;
  if (!(m.tilt <= rule.maxTilt) || !m.supported) return 'not-flat';
  if (m.line >= rule.lineMin && Math.abs(m.sag) <= rule.sag) return '';
  return m.sag > 0 ? 'hips-low' : 'hips-high';
}
