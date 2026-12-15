/* The designs: each is designs/<n>/index.js, an ES module that exports
     meta  { n, name, idea }            (n is its number, name and idea are short plain English)
     play(target, opts) -> Promise      resolves when the result card is settled
   0 is the current crack; 1 to 5 are the new ones. */
export const DESIGN_NUMBERS = Object.freeze([0, 1, 2, 3, 4, 5]);

/* every page load gets fresh design files (the server sends no cache rules) */
const BOOT = Date.now().toString(36);
const loads = new Map();

function check(n, mod) {
  const m = mod && mod.meta;
  if (!m || m.n !== n || typeof m.name !== 'string' || typeof m.idea !== 'string') {
    throw new Error('design ' + n + ': meta must be { n: ' + n + ', name, idea }');
  }
  if (typeof mod.play !== 'function') throw new Error('design ' + n + ': play(target, opts) is missing');
  return Object.freeze({ meta: m, play: mod.play });
}

/* Resolves with { meta, play }; rejects with a plain message if the design is missing or wrong. */
export function loadDesign(n) {
  const num = Number(n);
  if (!DESIGN_NUMBERS.includes(num)) return Promise.reject(new Error('no design ' + n));
  if (!loads.has(num)) {
    const url = new URL('../designs/' + num + '/index.js?b=' + BOOT, import.meta.url).href;
    const p = import(url).then((mod) => check(num, mod));
    p.catch(() => loads.delete(num));
    loads.set(num, p);
  }
  return loads.get(num);
}
