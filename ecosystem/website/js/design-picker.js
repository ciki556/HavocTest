// DESIGN PICKER, for Andrija's review only. REMOVE BEFORE LAUNCH.
// Switched on by showDesignPicker in js/config.js. A small "Designs" button bottom-left opens
// a panel with every new part and its designs. A pick switches at once and is written into
// the address, so a copied link shows the same mix. "Hide picker" hides the button until
// the address has ?designs=1 again.

import { THINGS } from './variants.js';

const HIDDEN_KEY = 'havoc-site-designs-hidden';
const CSS_HREF = new URL('../css/design-picker.css', import.meta.url).href;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function isHidden(storage) {
  if (new URLSearchParams(location.search).get('designs') === '1') {
    try { if (storage) storage.removeItem(HIDDEN_KEY); } catch { /* storage off */ }
    return false;
  }
  try { return Boolean(storage && storage.getItem(HIDDEN_KEY) === '1'); } catch { return false; }
}

function buildRow(t, current, onPick) {
  const row = el('fieldset', 'dp-row');
  const legend = el('legend', 'dp-thing', t.label);
  const where = el('span', 'dp-where', t.where === 'hero' ? 'hero' : t.where === 'band' ? 'band' : 'lower');
  legend.append(' ', where);
  const options = el('div', 'dp-options');
  const buttons = t.names.map((name, i) => {
    const n = i + 1;
    const button = el('button', 'dp-opt');
    button.type = 'button';
    button.dataset.n = String(n);
    button.setAttribute('aria-pressed', String(n === current));
    button.append(el('b', '', String(n)), el('span', '', name));
    button.addEventListener('click', () => onPick(t.key, n));
    return button;
  });
  options.append(...buttons);
  row.append(legend, options);
  return { row, buttons };
}

export function createDesignPicker({ variants, storage = null }) {
  if (isHidden(storage)) return null;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = CSS_HREF;
  document.head.append(css);

  const root = el('div', 'dp');
  root.dataset.designPicker = '';
  const toggle = el('button', 'dp-toggle', 'Designs');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'designPanel');

  const panel = el('div', 'dp-panel');
  panel.id = 'designPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Pick a design for each part');
  const head = el('div', 'dp-head');
  head.append(el('p', 'dp-title', 'Designs'), el('p', 'dp-note', 'Review only. The address keeps your picks, so a copied link shows the same mix.'));

  const rows = new Map();
  const onPick = (key, n) => {
    rows.get(key).forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n)));
    variants.choose(key, n).then(() => {
      if (key !== 'rule-facts' && key !== 'chapter-badge') {
        const target = document.getElementById(key);
        if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    });
  };
  const list = el('div', 'dp-list');
  THINGS.forEach((t) => {
    const { row, buttons } = buildRow(t, variants.choices[t.key], onPick);
    rows.set(t.key, buttons);
    list.append(row);
  });

  const foot = el('div', 'dp-foot');
  const gallery = el('a', 'dp-link', 'All side by side');
  gallery.href = new URL('../variants/', import.meta.url).href;
  const hide = el('button', 'dp-link', 'Hide picker');
  hide.type = 'button';
  foot.append(gallery, hide);
  panel.append(head, list, foot);
  root.append(panel, toggle);
  document.body.append(root);

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); }
  });
  hide.addEventListener('click', () => {
    try { if (storage) storage.setItem(HIDDEN_KEY, '1'); } catch { /* storage off: hidden for this visit */ }
    root.remove();
    css.remove();
  });
  return { destroy() { root.remove(); css.remove(); } };
}
