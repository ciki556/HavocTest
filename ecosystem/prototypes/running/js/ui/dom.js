// Small screen helpers on top of the app's kit (window.HavocUI from kit/havoc-ui.js).

const UI = () => window.HavocUI || {};

export const esc = (text) => (UI().esc ? UI().esc(text) : String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
export const icon = (name, cls) => (UI().icon ? UI().icon(name, cls) : '');
export const fmt = (n) => (UI().fmt ? UI().fmt(Math.round(n)) : String(Math.round(n)));

export function clock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function km(metres) {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

export function dayText(ms) {
  const d = new Date(ms);
  const date = UI().date ? UI().date(d) : `${d.getDate()}/${d.getMonth() + 1}`;
  return `${date} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The app's top bar. back = a hash to go back to; without it, the logo is shown. */
export function topBar(title, { back = null, actions = '' } = {}) {
  const lead = back
    ? `<a class="icon-btn" href="${esc(back)}" aria-label="Back">${icon('caretLeft')}</a>`
    : '<a class="k-top-logo" href="#/" aria-label="Run home"><img src="assets/havoc-logo.png" alt="HAVOC" width="44" height="44"></a>';
  return `<header class="k-top">${lead}<h1 class="k-top-title">${esc(title)}</h1><div class="k-top-actions">${actions}</div></header>`;
}

export function row({ title, sub = '', end = '', href = null, action = null, iconName = null, data = '' }) {
  const inner = `${iconName ? `<span class="k-row-icon">${icon(iconName)}</span>` : ''}
    <span class="k-row-text"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</span>
    <span class="k-row-end">${end}${href || action ? icon('caretRight') : ''}</span>`;
  if (href) return `<li><a class="k-row" href="${esc(href)}">${inner}</a></li>`;
  if (action) return `<li><button class="k-row" type="button" data-action="${esc(action)}" ${data}>${inner}</button></li>`;
  return `<li><div class="k-row">${inner}</div></li>`;
}

export function section(title, body, aside = '') {
  return `<section class="k-section"><div class="k-section-head"><h2>${esc(title)}</h2>${aside}</div>${body}</section>`;
}

/** One line that explains a missing sensor. Empty text gives nothing. */
export function sensorLine(text, tone = 'info') {
  if (!text) return '';
  return `<p class="rn-line ${tone === 'warn' ? 'is-warn' : ''}">${icon(tone === 'warn' ? 'warning' : 'info', 'ic-sm')}<span>${esc(text)}</span></p>`;
}

export function confirm(opts) {
  return UI().confirm ? UI().confirm(opts) : Promise.resolve(window.confirm(opts.title));
}

export function toast(text) {
  if (UI().toast) UI().toast(text);
}

/** Reads ?a=b from a hash like #/setup?a=b. */
export function hashParams(hash) {
  const q = hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}
