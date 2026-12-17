/* Design 5: small DOM helpers shared by its parts. */
export const EXPO = 'cubic-bezier(.16, 1, .3, 1)';
export const SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
export const POP = 'cubic-bezier(.2, 1.4, .4, 1)';

/* An aria-hidden element with a class, appended to parent (when given). */
export function part(tag, cls, parent, before) {
  const n = document.createElement(tag);
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  if (parent) parent.insertBefore(n, before || null);
  return n;
}

/* Adds a class for the life of a bag; the bag takes it off again. */
export function classFor(bag, node, cls) {
  if (!node) return;
  const had = node.classList.contains(cls);
  if (had) return;
  node.classList.add(cls);
  bag.add(() => node.classList.remove(cls));
}

/* How big the combo pop is drawn: 1, 2, 3, then 4 for anything higher. */
export const popSize = (combo) => Math.max(1, Math.min(4, combo));
