// Small motion helpers shared by both phone views. Pure functions, no DOM.

import { TIMING } from './chapters.js';

export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/** How far down a tall screen is, in the picture's pixels, `elapsed` ms into the chapter. */
export function scrollTop(screen, elapsed, still = false) {
  if (!screen.tall || !screen.scroll || still) return screen.scroll ? screen.scroll.from : 0;
  const t = clamp01((elapsed - TIMING.scrollStart) / TIMING.scrollLength);
  return screen.scroll.from + (screen.scroll.to - screen.scroll.from) * easeInOut(t);
}

// The captures have no status bar, so on a real phone the Dynamic Island would sit on the
// app's top row. The phone keeps this share of the display's top black, as iOS does.
export const STATUS_BAR = 0.062;   // 53 of 852 points on a 6.1-inch iPhone

/** The height of one phone screen's worth of a tall picture, below the status bar, in its pixels. */
export function windowHeight(screen, displayAspect) {
  return Math.min(screen.height, screen.width * displayAspect * (1 - STATUS_BAR));
}

/** Which part of a picture shows on the display below the status bar.
 *  Returns [v of the top, height in v, width scale]. A tall picture scrolls at full width;
 *  a one-screen picture is shown whole, a little narrower, so nothing at its bottom is cut. */
export function screenWindow(screen, top, uploadedHeight, displayAspect) {
  const height = uploadedHeight || screen.height;
  if (!screen.tall) return [1, screen.height / height, 1 - STATUS_BAR];
  return [1 - top / height, windowHeight(screen, displayAspect) / height, 1];
}

// ---- the phone's entry: it glides in from the right and settles, no spin ----
export const ENTRY = Object.freeze({
  ms: 1300,          // the slide
  fadeMs: 420,       // reduced motion: a short fade only
  yawDeg: -16,       // at the start the screen is turned a little toward the viewer's left
  settle: 0.5,       // how far it runs past its place before it settles (back-ease strength)
  fadeShare: 0.3,    // share of the slide spent fading in
});

/** easeOutBack with a gentle overshoot: 0 -> 1, runs a little past 1, comes back to 1. */
export function easeOutSettle(t, strength = ENTRY.settle) {
  const u = clamp01(t) - 1;
  return 1 + (strength + 1) * u * u * u + strength * u * u;
}

/** Where the phone is `p` (0..1) into its entry.
 *  x: share of the start offset still to go (1 at the start, 0 at rest, a hair below 0 in the settle).
 *  yaw: extra turn in degrees. opacity: 0..1. */
export function entryPose(p) {
  const t = clamp01(p);
  return {
    x: 1 - easeOutSettle(t),
    yaw: (1 - easeOut(t)) * ENTRY.yawDeg,
    opacity: easeOut(clamp01(t / ENTRY.fadeShare)),
  };
}
