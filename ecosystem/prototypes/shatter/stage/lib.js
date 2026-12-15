/* Shared helpers for the shatter designs. Designs import only this file:

     import * as lib from '../../stage/lib.js';

   Nothing here touches the DOM when the file loads, so Node can import it for the tests.
   What is in it:
     rng, hashSeed, range, pick          seeded random numbers (mulberry32)
     clamp, lerp, progress, ease, bezier easing for canvas timelines
     COLORS, MAX_DPR, BUDGET_MS, capDpr  the look and the limits
     words, WORDS                        what the result card says, per kind
     createBag, liveBags                 cleanup: listeners, frames, timers, animations, canvases
     copyText, useCss, isSlowDevice, supportsWebGL, prefersReducedMotion
     createRun                           the overlay, the result card, skip, Share, Done (run.js)
     snapshot                            the screen drawn into a canvas (snapshot.js) */

export * from './core.js';
export { createRun, currentRun, cardIn } from './run.js';
export { snapshot, domCopy } from './snapshot.js';
