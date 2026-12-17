/* Design 3, Glass stamp. The check lands like a stamp on glass: a crisp star of micro-cracks
   races out and seals itself, a floodlight glint sweeps the row. The rest is a light beam on
   the bar's top edge that narrows as the time runs down; when it runs out the beam flares and
   a soft shock ring leaves the Tick button. tick.js holds the tick, rest.js the rest and its end. */
import { createBag, haptic } from '../../stage/lib.js';
import { playTick } from './tick.js';
import { startRest, playDone, playOff } from './rest.js';

export const meta = Object.freeze({
  n: 3,
  name: 'Glass stamp',
  idea: 'The check lands like a stamp on glass: micro-cracks race out and seal, a floodlight glint sweeps the row. The rest is a beam of light that narrows; at the end it flares with a soft shock ring.'
});

const CSS_URL = new URL('./glass.css', import.meta.url).href;
const TICK_BUZZ_MS = 8;
const DONE_BUZZ = Object.freeze([14, 40, 22]);

let cssLink = null;
const tickBags = new Map();      // row -> bag of its running tick (a replay cancels the old one)
const endBags = new Set();
let rest = null;                 // { bag, beam } for the running rest

function useCss() {
  if (cssLink && cssLink.isConnected) return;
  cssLink = document.createElement('link');
  cssLink.rel = 'stylesheet';
  cssLink.href = CSS_URL;
  document.head.appendChild(cssLink);
}

function closeRest() {
  if (!rest) return 0;
  const frac = rest.beam ? rest.beam.frac() : 0;
  rest.bag.release();
  rest = null;
  return frac;
}

function runEnd(play) {
  const bag = createBag();
  endBags.add(bag);
  return play(bag).then(() => { endBags.delete(bag); bag.release(); });
}

export default {
  tick(row, ctx = {}) {
    useCss();
    haptic(TICK_BUZZ_MS);
    if (ctx.reduced || !row) return Promise.resolve();
    const old = tickBags.get(row);
    if (old) old.release();
    const bag = createBag();
    tickBags.set(row, bag);
    const done = () => {
      if (tickBags.get(row) === bag) tickBags.delete(row);
      bag.release();
    };
    return playTick(bag, row, ctx).then(done, (e) => { done(); throw e; });
  },

  restStart(bar, info = {}) {
    useCss();
    closeRest();
    if (!bar) return;
    const bag = createBag();
    rest = { bag, beam: null };
    rest.beam = startRest(bag, bar, info);
  },

  restTick(bar, info = {}) {
    if (rest && rest.beam) rest.beam.sync(info);
  },

  restEnd(bar, info = {}) {
    const frac = closeRest();
    if (info.reason === 'done') {
      haptic(DONE_BUZZ);
      if (info.reduced || !bar) return Promise.resolve();
      return runEnd((bag) => playDone(bag, bar, frac));
    }
    if (info.reason === 'skip' && !info.reduced && bar) return runEnd((bag) => playOff(bag, bar, frac));
    return Promise.resolve();
  },

  destroy() {
    closeRest();
    tickBags.forEach((bag) => bag.release());
    tickBags.clear();
    endBags.forEach((bag) => bag.release());
    endBags.clear();
    if (cssLink) cssLink.remove();
    cssLink = null;
  }
};
