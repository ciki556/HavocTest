/* Design 5: Combo meter. Game feel for logging sets.
   tick:      the check takes a hit, sparks fly, the combo number pops (x1, x2, x3 for the
              exercise, bigger each set) and the combo meter on the card grows; the last set of a
              card is a slightly bigger burst with FULL COMBO (tick-burst.js, combo-meter.js)
   rest:      a cooldown ring before "Rest" charges up as the rest runs out (cooldown.js)
   rest done: READY, the Tick button flashes like an ability coming off cooldown
   See README.md in this folder for the timings and the checks. */
import { createBag } from '../../stage/lib.js';
import { useStyle, dropStyle } from './style.js';
import { createComboMeter } from './combo-meter.js';
import { playTick } from './tick-burst.js';
import { createCooldown, playReady, playSkip } from './cooldown.js';

export const meta = Object.freeze({
  n: 5,
  name: 'Combo meter',
  idea: 'Each set adds to a combo (x1, x2, x3) with a number pop and a meter across the card; the rest is a cooldown ring that charges up, and the end flashes READY.'
});

const meter = createComboMeter();
const cooldown = createCooldown();
const live = new Set();              // every bag of a moment still playing
const byRow = new WeakMap();         // row -> the bag of its tick (a Replay cancels the old one)

function run(play) {
  const bag = createBag();
  live.add(bag);
  const done = () => { live.delete(bag); bag.release(); };
  let p;
  try { p = Promise.resolve(play(bag)); } catch (e) { done(); return Promise.reject(e); }
  return p.then(done, (e) => { done(); throw e; });
}

export default {
  tick(row, ctx = {}) {
    useStyle();
    const old = byRow.get(row);
    if (old) { live.delete(old); old.release(); }
    return run((bag) => {
      byRow.set(row, bag);
      return playTick(row, ctx, meter, bag);
    });
  },
  restStart(bar, info = {}) {
    useStyle();
    cooldown.start(bar, info);
  },
  restTick(bar, info = {}) {
    cooldown.tick(bar, info);
  },
  restEnd(bar, info = {}) {
    cooldown.stop();
    if (info.reduced) return Promise.resolve();
    if (info.reason === 'done') return run((bag) => playReady(bar, bag));
    if (info.reason === 'skip') return run((bag) => playSkip(bar, bag));
    return Promise.resolve();
  },
  destroy() {
    cooldown.stop();
    Array.from(live).forEach((bag) => bag.release());
    live.clear();
    meter.destroy();
    dropStyle();
  }
};
