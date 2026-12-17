/* The meter's numbers from a list of frame times (no DOM, so Node tests it). */
const LONG_FRAME_MS = 20;   // a frame longer than this is a missed 60 fps frame (16.7 ms plus slack)

export function summarize(deltas, totalMs) {
  const n = deltas.length;
  const sum = deltas.reduce((a, b) => a + b, 0);
  return Object.freeze({
    frames: n,
    avgFps: n && sum > 0 ? Math.round((1000 * n) / sum) : 0,
    worstMs: n ? Math.round(Math.max(...deltas) * 10) / 10 : 0,
    longFrames: deltas.filter((d) => d > LONG_FRAME_MS).length,
    totalMs: Math.round(totalMs)
  });
}
