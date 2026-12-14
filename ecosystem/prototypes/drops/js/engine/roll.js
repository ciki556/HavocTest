/* The seeded roll. Pure and repeatable: the same secret and key always give the same number.

   In the app this is HMAC(server secret, key) inside drop_award() (Drops verdict, rule 53),
   so a member can never see or redo a roll. Here it is a plain FNV-1a hash and a
   mulberry32 step, which is fine for a mockup and NOT safe for real use. */

const WEIGHT_TOTAL = 10000;

export function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let t = (seed + 0x6D2B79F5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* A number from 0 (included) to 1 (not included) for this key. */
export function unitFor(secret, key) {
  return mulberry32(hash32(String(secret) + '|' + key));
}

/* Pick a print from a weight table ({ common: 7200, ... } out of 10000). */
export function printFromTable(table, unit, order) {
  const point = Math.floor(unit * WEIGHT_TOTAL);
  let edge = 0;
  for (const print of order) {
    edge += table[print] || 0;
    if (point < edge) return print;
  }
  /* Rounding safety: the last print with any weight. */
  return [...order].reverse().find((p) => (table[p] || 0) > 0);
}

export function tableTotal(table) {
  return Object.values(table).reduce((sum, w) => sum + w, 0);
}

export { WEIGHT_TOTAL };
