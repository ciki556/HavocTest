/* Small UI helpers: icons, the bottom sheet, the toast, reduced motion. */

export { esc } from './cards.js';

const PATHS = {
  back: 'M15.4 4.6 8 12l7.4 7.4-1.4 1.4L5.2 12 14 3.2z',
  chev: 'M9.4 4.6 16.8 12l-7.4 7.4L8 18l6-6-6-6z',
  close: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z',
  info: 'M11 10h2v7h-2zm0-3h2v2h-2zm1-5a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  flip: 'M12 4a8 8 0 0 1 7.7 6H22l-3.5 4-3.5-4h2.6A6 6 0 0 0 6.3 9.4L4.6 8.3A8 8 0 0 1 12 4zm-6.5 6 3.5 4H6.4a6 6 0 0 0 11.3 1.6l1.7 1.1A8 8 0 0 1 4.3 14H2z',
  check: 'M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z'
};

export function icon(name) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="' + (PATHS[name] || '') + '"/></svg>';
}

export function reducedMotion(prefs) {
  if (prefs && prefs.motion === 'reduce') return true;
  if (prefs && prefs.motion === 'full') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let sheetEl = null;
let scrimEl = null;
let lastFocus = null;

export function closeSheet() {
  if (!sheetEl) return;
  const s = sheetEl;
  const c = scrimEl;
  sheetEl = null;
  scrimEl = null;
  s.classList.remove('is-on');
  c.classList.remove('is-on');
  setTimeout(() => { s.remove(); c.remove(); }, 320);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

/* openSheet(html, onMount(sheetElement)) */
export function openSheet(phone, html, onMount, label) {
  closeSheet();
  lastFocus = document.activeElement;
  scrimEl = document.createElement('div');
  scrimEl.className = 'scrim';
  sheetEl = document.createElement('div');
  sheetEl.className = 'sheet';
  sheetEl.setAttribute('role', 'dialog');
  sheetEl.setAttribute('aria-modal', 'true');
  sheetEl.setAttribute('aria-label', label || 'Sheet');
  sheetEl.tabIndex = -1;
  sheetEl.innerHTML = '<span class="grab" aria-hidden="true"></span>' + html;
  phone.append(scrimEl, sheetEl);
  scrimEl.addEventListener('click', closeSheet);
  requestAnimationFrame(() => { scrimEl.classList.add('is-on'); sheetEl.classList.add('is-on'); sheetEl.focus(); });
  sheetEl.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  if (onMount) onMount(sheetEl);
  return sheetEl;
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

let toastTimer = 0;
export function toast(phone, text) {
  let el = phone.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    phone.append(el);
  }
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
}
