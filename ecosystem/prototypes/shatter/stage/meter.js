/* The frame-time meter: real frames, real ms (slow-mo does not change it).
   const m = startMeter(); ... const stats = m.stop();
   stats: { frames, avgFps, worstMs, longFrames, totalMs } */
import { realNow, realRaf } from './slowmo.js';
import { summarize } from './stats.js';

export function startMeter() {
  const t0 = realNow();
  const deltas = [];
  let last = null;
  let on = true;
  const frame = (ts) => {
    if (!on) return;
    if (last !== null) deltas.push(ts - last);
    last = ts;
    realRaf(frame);
  };
  realRaf(frame);
  return {
    elapsed() { return realNow() - t0; },
    stop() {
      on = false;
      return summarize(deltas.slice(), realNow() - t0);
    }
  };
}
