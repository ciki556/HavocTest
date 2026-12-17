/* Design 4, Pulse (heartbeat).
   tick:      one strong heartbeat: the row thumps, the check pops, a heartbeat line underlines the row into it (tick.js)
   rest:      the ring before "Rest" drains with the clock and breathes (4 s in, 6 s out); a word guides
              the first 2 breaths; a bloom behind the clock breathes too (breath.js)
   last 3 s:  the breath settles, the beat quickens, the digits thump on 3, 2, 1, the ring snaps full
   rest done: a heartbeat line along the bar's top edge, a ring snaps full around Tick (end.js)
   Reduced motion: no movement; the ring steps once a second, the words still change.
   Files: index.js (the contract), tick.js, breath.js, end.js, ecg.js (the line), pulse.css. */
import { isReduced } from '../../stage/lib.js';
import { playTick } from './tick.js';
import { buildRest } from './breath.js';
import { playEnd } from './end.js';

export const meta = Object.freeze({
  n: 4,
  name: 'Pulse',
  idea: 'A heartbeat: the row thumps and a heartbeat line runs into the check; the rest ring breathes slowly with you, the beat quickens in the last 3 seconds and the ring snaps full.'
});

const CSS_URL = new URL('./pulse.css', import.meta.url).href;

let cssLink = null;
let ticks = new WeakMap();         // row -> the bag of its running tick
const tickBags = new Set();
const endBags = new Set();
let rest = null;                   // the rest bar's parts (buildRest)

function useCss() {
  if (cssLink && cssLink.isConnected) return;
  cssLink = document.createElement('link');
  cssLink.rel = 'stylesheet';
  cssLink.href = CSS_URL;
  document.head.appendChild(cssLink);
}

/* tick.js keeps one bag per row; this also keeps them in a Set so destroy() can release them all */
const liveRows = {
  get: (row) => ticks.get(row),
  set: (row, bag) => { ticks.set(row, bag); tickBags.add(bag); bag.add(() => tickBags.delete(bag)); },
  delete: (row) => ticks.delete(row)
};

function trackEnd(bag) {
  endBags.add(bag);
  bag.add(() => endBags.delete(bag));
}

function closeRest() {
  if (rest) rest.release();
  rest = null;
}

function releaseAll(set) {
  Array.from(set).forEach((bag) => bag.release());
}

export default {
  tick(row, ctx = {}) {
    useCss();
    if (!row || ctx.reduced || isReduced()) return Promise.resolve();
    return playTick(row, ctx, liveRows);
  },

  restStart(bar, info = {}) {
    useCss();
    closeRest();
    rest = buildRest(bar, { total: info.total, left: info.left, reduced: Boolean(info.reduced) }, { intro: true });
  },

  restTick(bar, info = {}) {
    if (!rest) return;
    /* the numbers jumped, Reduced motion flipped, or the bar was painted again (a stepper):
       draw the parts again for the new numbers, without the rise */
    if (info.jump || bar !== rest.bar || !rest.alive()) {
      closeRest();
      rest = buildRest(bar, { total: info.total, left: info.left, reduced: Boolean(info.reduced) });
      return;
    }
    rest.update(info);
  },

  restEnd(bar, info = {}) {
    closeRest();
    if (info.reason !== 'done' && info.reason !== 'skip') return Promise.resolve();
    useCss();
    return playEnd(bar, info, trackEnd);
  },

  destroy() {
    closeRest();
    releaseAll(tickBags);
    releaseAll(endBags);
    ticks = new WeakMap();
    if (cssLink) cssLink.remove();
    cssLink = null;
  }
};
