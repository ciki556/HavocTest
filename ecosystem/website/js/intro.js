// The page's entry. The phone glides in from the right and settles in its place (no spin);
// the copy, the strip and the notes come in with a small stagger. With reduced motion
// everything only fades. The page starts with the classes `intro-copy-wait` and
// `intro-phone-wait` (in index.html). They keep these parts hidden until their entry begins,
// so nothing jumps on the first paint. css/site.css shows them anyway after a few seconds.
//
// The slide moves the whole phone slot with a transform, so the 3D canvas and the CSS phone
// move together and the canvas never cuts the phone. Only transform and opacity animate.

import { ENTRY, entryPose } from './motion.js';

const SAMPLES = 24;              // keyframes sampled from entryPose (custom ease with a settle)
const OFFSCREEN_PAD_PX = 24;     // the phone starts just past the right edge of the window
const COPY_STEP_MS = 90;         // headline, line, Download one after another
const STRIP_DELAY_MS = 520;      // the strip follows the phone
const NOTES_DELAY_MS = 700;      // the notes come last
const PART_MS = 600;
const PART_RISE_PX = 10;
const PART_EASE = 'cubic-bezier(.16, 1, .3, 1)';

/** The phone's start offset in px: its left edge just past the right edge of the window. */
export function startOffset(slotLeft, viewportWidth) {
  return Math.max(0, Math.round(viewportWidth - slotLeft + OFFSCREEN_PAD_PX));
}

/** Keyframes for the slot (slide + fade) and the CSS phone (turn), sampled from entryPose. */
export function slideKeyframes(offsetPx, samples = SAMPLES) {
  const slot = [];
  const turn = [];
  for (let i = 0; i <= samples; i++) {
    const p = i / samples;
    const pose = entryPose(p);
    slot.push({ offset: p, opacity: pose.opacity, transform: 'translate3d(' + (pose.x * offsetPx).toFixed(2) + 'px,0,0)' });
    turn.push({ offset: p, transform: 'perspective(1600px) rotateY(' + pose.yaw.toFixed(3) + 'deg)' });
  }
  return { slot, turn };
}

function fadeIn(el, delay, reducedMotion) {
  if (!el) return;
  const from = reducedMotion
    ? { opacity: 0 }
    : { opacity: 0, transform: 'translate3d(0,' + PART_RISE_PX + 'px,0)' };
  const to = reducedMotion ? { opacity: 1 } : { opacity: 1, transform: 'none' };
  el.animate([from, to], { duration: reducedMotion ? ENTRY.fadeMs : PART_MS, delay, easing: PART_EASE, fill: 'backwards' });
}

export function createIntro({ page, reducedMotion = false, still = false }) {
  const slot = document.getElementById('slot');
  const cssPhone = document.getElementById('cssPhone');
  const copy = ['.headline', '.desc', '.cta'].map((s) => page.querySelector(s));
  const strip = page.querySelector('.strip-row');
  const notes = page.querySelector('.notes');
  const canAnimate = typeof slot.animate === 'function' && !still;
  let copyShown = false;
  let startedAt = -1;

  function showCopy() {
    if (copyShown) return;
    copyShown = true;
    if (canAnimate) copy.forEach((el, i) => fadeIn(el, i * COPY_STEP_MS, reducedMotion));
    page.classList.remove('intro-copy-wait');
  }

  function slide() {
    const offset = startOffset(slot.getBoundingClientRect().left, window.innerWidth);
    const { slot: slotFrames, turn } = slideKeyframes(offset);
    const timing = { duration: ENTRY.ms, easing: 'linear', fill: 'backwards' };
    slot.animate(slotFrames, timing);
    cssPhone.animate(turn, timing);
  }

  /** Starts the phone's entry (once). Call it when the phone is ready to be seen. */
  function begin() {
    if (startedAt >= 0) return;
    startedAt = performance.now();
    showCopy();
    if (canAnimate) {
      if (reducedMotion) slot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTRY.fadeMs, easing: 'ease-out', fill: 'backwards' });
      else slide();
      fadeIn(strip, reducedMotion ? 0 : STRIP_DELAY_MS, reducedMotion);
      fadeIn(notes, reducedMotion ? 0 : NOTES_DELAY_MS, reducedMotion);
    }
    page.classList.remove('intro-phone-wait');
  }

  return {
    get begun() { return startedAt >= 0; },
    showCopy,
    begin,
    /** 0..1 through the slide, or null when there is no slide (not started, done, reduced, still). */
    progress(now = performance.now()) {
      if (startedAt < 0 || reducedMotion || !canAnimate) return null;
      const p = (now - startedAt) / ENTRY.ms;
      return p >= 1 ? null : Math.max(0, p);
    },
  };
}
