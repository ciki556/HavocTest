/* Slow-mo for the test stage: while it is on, time runs at `rate` for everything a design uses:
   requestAnimationFrame timestamps, performance.now(), setTimeout delays and Web Animations
   (Element.animate gets a playbackRate). CSS transitions and CSS animations are NOT slowed,
   so designs move things with WAAPI or a frame loop. Only switched on between runs.
   The meter keeps the real clock (realNow, realRaf). */
const real = Object.freeze({
  raf: window.requestAnimationFrame.bind(window),
  now: performance.now.bind(performance),
  setTimeout: window.setTimeout.bind(window),
  animate: Element.prototype.animate
});

let rate = 1;
let anchorReal = 0;
let anchorVirtual = 0;
const virtual = (t) => anchorVirtual + (t - anchorReal) * rate;

export const realNow = real.now;
export const realRaf = real.raf;
export const realSetTimeout = real.setTimeout;
export function slowmoRate() { return rate; }

export function setSlowmo(newRate) {
  const r = Number(newRate) > 0 ? Number(newRate) : 1;
  if (r === rate) return;
  if (r === 1) {
    window.requestAnimationFrame = real.raf;
    window.setTimeout = real.setTimeout;
    Element.prototype.animate = real.animate;
    delete performance.now;   // the own wrapper goes; the browser's own now() is back
    rate = 1;
    return;
  }
  anchorReal = real.now();
  anchorVirtual = anchorReal;
  rate = r;
  window.requestAnimationFrame = (cb) => real.raf((ts) => cb(virtual(ts)));
  performance.now = () => virtual(real.now());
  window.setTimeout = (fn, ms, ...args) => real.setTimeout(fn, (Number(ms) || 0) / rate, ...args);
  Element.prototype.animate = function slowAnimate(frames, opts) {
    const a = real.animate.call(this, frames, opts);
    a.playbackRate = rate;
    return a;
  };
}
