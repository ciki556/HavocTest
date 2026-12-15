/* Design 5: what a seed changes, the colours per kind, and the timeline.
   Everything random is drawn from the run's seeded rnd, in a fixed order, so the same seed and
   impact always give the same break, and another seed gives a visibly different one. */
import { range, pick, COLORS } from '../../stage/lib.js';

const TAU = Math.PI * 2;

/* the timeline, ms from the first frame */
export const T = Object.freeze({
  PULL_START: 40,     // the pieces start to go, the ones near the hole first
  PULL_SPREAD: 260,   // the outermost start this much later
  ARRIVE_MIN: 470,    // the nearest piece reaches the hole ...
  IN_END: 760,        // ... the last one; everything is inside
  COLLAPSE: 60,       // the light shrinks to a point
  CHARGE: 110,        // the last part of the stillness: a ring closes on the point
  BANG: 960,          // after the beat of stillness (140 ms), the blast
  OUT_LIFE: 760,      // the longest a flying piece lives
  END: 1880,          // the last drawn frame
  SETTLE: 1900
});

export const RGB = Object.freeze({
  amber: COLORS.youRgb,
  blue: COLORS.themRgb,
  hot: '255, 230, 184',
  heat: '255, 196, 110',   // the tint of a piece that glows: amber-hot, never beige
  white: '255, 249, 240'
});

/* [colour, weight] lists: the dust that falls in, and the sparks that fly out */
const PALETTES = Object.freeze({
  pb: { inbound: [['amber', 5], ['hot', 3], ['blue', 2]], outbound: [['amber', 6], ['blue', 2.5], ['hot', 1.5]] },
  rank: { inbound: [['amber', 5], ['hot', 4], ['blue', 1]], outbound: [['hot', 3.5], ['amber', 5], ['blue', 1.5]] },
  /* a duel: their blue falls in, your amber comes out */
  duel: { inbound: [['blue', 7], ['hot', 1.5], ['amber', 1.5]], outbound: [['amber', 6], ['blue', 2.5], ['hot', 1.5]] }
});

export function palette(kind) { return PALETTES[kind] || PALETTES.pb; }

export function weighted(rnd, list) {
  const total = list.reduce((s, x) => s + x[1], 0);
  let v = rnd() * total;
  for (let i = 0; i < list.length; i += 1) {
    v -= list[i][1];
    if (v <= 0) return list[i][0];
  }
  return list[list.length - 1][0];
}

export function makeLook(rnd, kind, cell) {
  const spin = rnd() < 0.5 ? 1 : -1;
  const jets = rnd() < 0.4 ? 0 : 2 + Math.floor(rnd() * 3);
  return Object.freeze({
    cell,
    spin,
    twist: range(rnd, 1.7, 3.6),              // radians the vortex turns the pieces on the way in
    skew: spin * range(rnd, 0.25, 0.8),       // how much the cell edges lean
    wobbleF: 3 + Math.floor(rnd() * 5),
    wobbleAmp: range(rnd, 0.02, 0.08),
    arms: 2 + Math.floor(rnd() * 4),          // spiral arms of falling dust
    rings: 2 + Math.floor(rnd() * 2) + (kind === 'rank' ? 1 : 0),
    swap: rnd() < 0.5,                        // blue outside the ring instead of amber
    jets,                                     // 0: pieces fly out evenly; 2 to 4: in jets
    jetAt: rnd() * TAU,
    glint: rnd() * Math.PI,
    sag: range(rnd, 20, 70),                  // how much the flying pieces fall
    stretch: range(rnd, 2.2, 3.4)
  });
}

/* the direction a flying thing leaves in: even, or bunched into the look's jets */
export function outAngle(rnd, look) {
  if (!look.jets || rnd() < 0.3) return rnd() * TAU;
  const j = Math.floor(rnd() * look.jets);
  const spread = (rnd() + rnd() - 1) * 0.55;
  return look.jetAt + (j * TAU) / look.jets + spread;
}

/* dust falling in along the arms: { c, w, a0, r0, t0, dur } */
export function makeDust(rnd, look, pal, maxR, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const arm = Math.floor(rnd() * look.arms);
    const t0 = range(rnd, 60, 420);
    out.push(Object.freeze({
      c: weighted(rnd, pal.inbound),
      w: rnd() < 0.3 ? 1 : 0,
      a0: (arm * TAU) / look.arms + range(rnd, -0.45, 0.45),
      r0: range(rnd, 0.3, 1.05) * maxR,
      t0,
      dur: Math.min(T.IN_END - 20 - t0, range(rnd, 260, 460))
    }));
  }
  return out;
}

/* sparks and embers out of the blast: { c, w, a, R, t0, life } */
export function makeSparks(rnd, look, pal, reach, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const ember = rnd() < 0.25;
    out.push(Object.freeze({
      c: weighted(rnd, pal.outbound),
      w: ember ? 1 : (rnd() < 0.35 ? 1 : 0),
      a: outAngle(rnd, look),
      R: ember ? range(rnd, 0.15, 0.45) * reach : range(rnd, 0.45, 1.25) * reach,
      t0: T.BANG + range(rnd, 0, ember ? 120 : 40),
      life: ember ? range(rnd, 560, 760) : range(rnd, 320, 600),
      ember
    }));
  }
  return out;
}

/* the pieces that fly back out: an index into the shards plus how it flies */
export function makeFragments(rnd, look, shardCount, reach, count) {
  const out = [];
  const n = Math.min(count, shardCount);
  for (let i = 0; i < n; i += 1) {
    const vz = range(rnd, -0.25, 0.7);        // toward you: it grows as it passes ...
    out.push({
      i: Math.floor((i * shardCount) / n),
      a: outAngle(rnd, look),
      dist: range(rnd, 0.5, 1.25) * reach * (1 + Math.max(0, vz)),   // ... so it also leaves faster
      vz,
      t0: T.BANG + range(rnd, 0, 60),
      life: range(rnd, 480, T.OUT_LIFE),
      spin: range(rnd, -7, 7),
      sc: range(rnd, 0.45, 1.05),
      c: pick(rnd, ['amber', 'amber', 'blue', 'hot'])
    });
  }
  /* far ones first, so the near ones cover them */
  return Object.freeze(out.sort((p, q) => p.vz - q.vz).map(Object.freeze));
}
