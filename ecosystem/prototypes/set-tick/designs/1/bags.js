/* Design 1: every bag the design opens, so destroy() can release them all at once,
   and the small DOM helpers the parts share. */
import { createBag } from '../../stage/lib.js';

const live = new Set();

export function openBag() {
  const bag = createBag();
  live.add(bag);
  bag.add(() => live.delete(bag));
  return bag;
}

export function releaseAll() {
  Array.from(live).forEach((bag) => bag.release());
}

export function openCount() { return live.size; }

/* a span the bag removes again */
export function part(bag, parent, cls, before) {
  const n = document.createElement('span');
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  if (before) parent.insertBefore(n, before); else parent.appendChild(n);
  return bag.node(n);
}

/* a class the bag takes off again */
export function addClass(bag, el, cls) {
  el.classList.add(cls);
  bag.add(() => el.classList.remove(cls));
}

/* the centre of `el` in the pixels of `host` (host must be positioned) */
export function centreIn(host, el) {
  const h = host.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - h.left + r.width / 2, y: r.top - h.top + r.height / 2, w: h.width };
}

/* resolves after ms (setTimeout, so it slows with Slow-mo); a release before then resolves too */
export function after(bag, ms) {
  return new Promise((resolve) => { bag.add(resolve); bag.timeout(resolve, ms); });
}
