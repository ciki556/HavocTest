/* The smallest window.HM that set-tick.js needs (register, get, play, enabled), so the copied
   file runs here without the app's js/havoc-motion.js. enabled() follows the stage's
   Reduced motion switch and the system setting (isReduced in stage/lib.js). */
import { isReduced } from '../../stage/lib.js';

const registry = {};

if (!window.HM) {
  window.HM = Object.freeze({
    register(name, mod) { registry[name] = mod; },
    get(name) { return registry[name] || null; },
    play(name, el, opts) {
      const mod = registry[name];
      return mod ? mod.play(el, opts) : Promise.resolve(null);
    },
    enabled() { return !isReduced(); }
  });
}
