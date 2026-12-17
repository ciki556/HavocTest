/* TEST COPY for designs/5/test/check.py only: stage/registry.js with 5 added. The check serves it
   in place of stage/registry.js (the stage itself is not changed). */
/* The designs: each is designs/<n>/index.js, an ES module that exports
     meta     { n, name, idea }     n is its number; name and idea are short plain English
     default  { tick, restStart, restTick, restEnd, destroy }   (see README.md, "The contract")
   0 is the app's current set-tick. Add a new design's number here once its folder exists. */
export const DESIGN_NUMBERS = Object.freeze([0, 5]);
export const HOOKS = Object.freeze(['tick', 'restStart', 'restTick', 'restEnd', 'destroy']);

/* every page load gets fresh design files (the server sends no cache rules) */
const BOOT = Date.now().toString(36);
const loads = new Map();

/* Checks a loaded module against the contract. Returns { meta, design } or throws a plain message. */
export function checkDesign(n, mod) {
  const m = mod && mod.meta;
  if (!m || m.n !== n || typeof m.name !== 'string' || typeof m.idea !== 'string') {
    throw new Error('design ' + n + ': meta must be { n: ' + n + ', name, idea }');
  }
  const d = mod.default;
  if (!d || typeof d !== 'object') throw new Error('design ' + n + ': export default { ' + HOOKS.join(', ') + ' } is missing');
  const missing = HOOKS.filter((k) => typeof d[k] !== 'function');
  if (missing.length) throw new Error('design ' + n + ': missing ' + missing.join(', '));
  return Object.freeze({ meta: Object.freeze(Object.assign({}, m)), design: d });
}

/* Resolves with { meta, design }; rejects with a plain message if the design is missing or wrong. */
export function loadDesign(n) {
  const num = Number(n);
  if (!DESIGN_NUMBERS.includes(num)) return Promise.reject(new Error('no design ' + n));
  if (!loads.has(num)) {
    const url = new URL('../designs/' + num + '/index.js?b=' + BOOT, import.meta.url).href;
    const p = import(url).then((mod) => checkDesign(num, mod));
    p.catch(() => loads.delete(num));
    loads.set(num, p);
  }
  return loads.get(num);
}
