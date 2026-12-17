/* Design 6, Forge combo: the combo numbers. No DOM, so Node tests it (combo.test.mjs).
   The combo is the number of ticked sets on the card (x1, x2, x3 for the exercise). The higher
   the combo, the hotter the metal: more sparks, a whiter number, a brighter meter.

     comboFor(done, of)        a frozen { combo, of, full, heat, size, sparks, rings, label, tag, ink, glow }
     sparkCount(c, slow)       the sparks for a strike, fewer on a slow phone
     inkCss(c), glowCss(c)     the number's colour and its glow, as CSS text */
import { clamp } from '../../stage/lib.js';
import { heatColor } from './sparks.js';

export const HEAT_FLOOR = 0.3;      // x1 on a card of several sets: warm, not yet white
export const HEAT_TOP = 0.7;        // the set before the last: gold, so only the full combo is white
export const SPARKS_BASE = 8;
export const SPARKS_PER_HEAT = 10;  // a combo at full heat throws this many more
export const SPARKS_FULL = 22;      // every set of the exercise done
export const SLOW_SHARE = 0.6;
export const MAX_POP_SIZE = 4;
const INK_FROM = 0.1;               // x1 cools to orange, x2 to gold, x3 stays white-hot
const GLOW_FROM = 0.35;

const whole = (v, min) => Math.max(min, Math.floor(Number(v) || 0));

function heatOf(combo, of, full) {
  if (combo <= 0) return 0;
  if (full) return 1;
  return HEAT_FLOOR + (HEAT_TOP - HEAT_FLOOR) * ((combo - 1) / Math.max(1, of - 2));
}

export function comboFor(done, of) {
  const sets = whole(of, 1);
  const combo = clamp(whole(done, 0), 0, sets);
  const full = combo > 0 && combo >= sets;
  const heat = heatOf(combo, sets, full);
  return Object.freeze({
    combo,
    of: sets,
    full,
    heat,
    size: clamp(combo, 1, MAX_POP_SIZE),
    sparks: full ? SPARKS_FULL : Math.round(SPARKS_BASE + heat * SPARKS_PER_HEAT),
    rings: full ? 2 : 1,
    label: 'x' + combo,
    tag: full ? 'FULL COMBO' : '',
    ink: Object.freeze(heatColor(INK_FROM + (1 - INK_FROM) * heat)),
    glow: GLOW_FROM + (1 - GLOW_FROM) * heat
  });
}

export function sparkCount(c, slow) {
  return Math.max(0, Math.round(c.sparks * (slow ? SLOW_SHARE : 1)));
}

export const inkCss = (c) => 'rgb(' + c.ink.join(', ') + ')';

/* a white core, an orange glow that grows with the heat, and a hard black drop so it reads on any row */
export function glowCss(c) {
  const g = c.glow.toFixed(2);
  const spread = Math.round(10 + 18 * c.heat);
  return '0 0 2px rgba(255, 253, 244, ' + g + '), 0 0 ' + spread + 'px rgba(255, 128, 34, ' + g + '), 0 2px 0 rgba(0, 0, 0, .9)';
}
