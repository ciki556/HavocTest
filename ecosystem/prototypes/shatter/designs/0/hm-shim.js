/* The smallest window.HM that crack.js needs (register, get, play, enabled), so the copied
   crack runs here without the app's js/havoc-motion.js. Reduced motion comes from the stage. */
const registry = {};
let reduced = false;

if (!window.HM) {
  window.HM = Object.freeze({
    register(name, mod) { registry[name] = mod; },
    get(name) { return registry[name] || null; },
    play(name, el, opts) {
      const mod = registry[name];
      return mod ? mod.play(el, opts) : Promise.resolve(null);
    },
    enabled() { return !reduced; }
  });
}

export function setReduced(on) { reduced = Boolean(on); }
