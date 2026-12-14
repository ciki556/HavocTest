/* Customise: live preview on top, five slot tabs plus Badges. Built on the drops mock's
   Customise (prototypes/drops/js/screens/customise.js): same idea, same frames, titles,
   banners and colours (read from drops data), plus the new slots. Saved in this browser. */

import { profileCard, thumbHtml, markHtml, lockMark } from '../profile.js';
import { equip, togglePin, ownedEntry, canWear } from '../engine/entitlements.js';
import { NEVER_CHANGED, RULES } from '../engine/rules.js';

const TABS = [
  ['background', 'Background'], ['frame', 'Frame'], ['nameStyle', 'Name'], ['title', 'Title'], ['effect', 'Effect'], ['badge', 'Badges']
];
const REASON = {
  'not-earned': 'Not earned yet', 'not-bought': 'In the shop', 'needs-premium': 'Premium',
  'pins-full': 'You can pin 3. Take one off first.', 'trial-preview': 'Trial: preview only'
};
let audience = 'self';

function option(app, item, part, current) {
  const s = app.store.get();
  const entry = item ? ownedEntry(s, app.catalogue, item.id) : { via: 'starter' };
  const on = item ? current === item.id : !current;
  const locked = item && !canWear(s, app.catalogue, item.id, 'self').ok;
  const sub = !item ? 'Nothing here' : locked ? (item.how || REASON[canWear(s, app.catalogue, item.id, 'self').reason]) : entry.via === 'premium' && entry.trial ? 'Trial: only you see it' : '';
  return '<button class="cs-opt' + (on ? ' is-on' : '') + (locked ? ' is-locked' : '') + '" type="button" data-part="' + part + '" data-id="' + (item ? app.esc(item.id) : '') + '"' +
    ' aria-pressed="' + on + '"' + (locked ? ' data-locked' : '') + '>' + thumbHtml(item, app.person) +
    '<span class="cs-opt-text"><b>' + app.esc(item ? item.name : 'None') + '</b>' + (sub ? '<span>' + app.esc(sub) + '</span>' : '') + '</span>' +
    '<span class="cs-opt-end">' + (item ? (locked ? lockMark(item) : markHtml(entry)) : '') + (on ? app.icon('check', 'ic-sm') : '') + '</span></button>';
}

function slotOptions(app, part) {
  const s = app.store.get();
  const items = app.catalogue.items.filter((i) => i.slot === part);
  const withNone = part === 'title' || part === 'effect' || part === 'plate';
  return (withNone ? option(app, null, part, s.loadout[part]) : '') + items.map((i) => option(app, i, part, s.loadout[part])).join('');
}

function badgeOptions(app) {
  const s = app.store.get();
  return app.catalogue.items.filter((i) => i.slot === 'badge').map((b) => {
    const entry = ownedEntry(s, app.catalogue, b.id);
    const on = s.pins.includes(b.id);
    return '<button class="cs-opt' + (on ? ' is-on' : '') + (entry ? '' : ' is-locked') + '" type="button" data-pin="' + b.id + '" aria-pressed="' + on + '">' + thumbHtml(b) +
      '<span class="cs-opt-text"><b>' + app.esc(b.name) + '</b><span>' + app.esc(entry ? (on ? 'Pinned' : 'Tap to pin') : b.how) + '</span></span>' +
      '<span class="cs-opt-end">' + (entry ? markHtml(entry) : lockMark(b)) + (on ? app.icon('check', 'ic-sm') : '') + '</span></button>';
  }).join('');
}

export function render(app, arg) {
  const tab = TABS.some(([id]) => id === arg) ? arg : 'background';
  const v = app.view(audience);
  const s = app.store.get();
  const body = tab === 'badge'
    ? '<p class="k-small">Badges are app achievements. Pin up to ' + RULES.badgePins + '. Never sold. ' + s.pins.length + ' of ' + RULES.badgePins + ' pinned.</p><div class="cs-opts">' + badgeOptions(app) + '</div>'
    : tab === 'nameStyle'
      ? '<p class="eyebrow-k">Style</p><div class="cs-opts">' + slotOptions(app, 'nameStyle') + '</div><p class="eyebrow-k">Colour · from your Rank cards, never sold</p><div class="cs-opts">' + slotOptions(app, 'plate') + '</div>'
      : '<div class="cs-opts">' + slotOptions(app, tab) + '</div>';
  return app.topBar('Customise') +
    '<div class="cs-preview k-pad">' + profileCard(app.catalogue, v, { size: 'full' }) +
    '<button class="k-toggle cs-toggle" type="button" data-audience><span class="k-row-text"><b>See it as others do</b><span>' + (audience === 'public' ? 'Public view: trial and under-review items are hidden' : 'Your own view, including try-ons you may preview') + '</span></span>' +
    '<span class="k-switch" role="switch" aria-checked="' + (audience === 'public') + '"></span></button>' +
    (audience === 'public' && v.hidden.length ? '<p class="k-small cs-note">Hidden from others: ' + v.hidden.map((h) => app.esc(app.catalogue.items.find((i) => i.id === h.itemId).name) + ' (' + app.esc(REASON[h.reason] || 'under review') + ')').join(', ') + '.</p>' : '') +
    '</div>' +
    '<p class="k-pad k-small cs-rule">' + app.icon('info', 'ic-sm') + 'Cosmetic only. Nothing here changes ' + NEVER_CHANGED.join(', ') + '.</p>' +
    '<nav class="k-chips cs-tabs" aria-label="Slots">' + TABS.map(([id, name]) => '<button class="k-chip" type="button" data-tab="' + id + '" aria-pressed="' + (id === tab) + '">' + name + '</button>').join('') + '</nav>' +
    '<section class="k-pad cs-tab-body">' + body + '</section>' +
    '<div class="k-pad cs-gap"><button class="k-btn is-block" type="button" data-go="shop">' + app.icon('storefront') + 'Shop (mockup)</button></div>';
}

export function bind(root, app, arg) {
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { history.replaceState(null, '', '#/customise/' + b.dataset.tab); app.rerender(); }));
  root.querySelector('[data-audience]').addEventListener('click', () => { audience = audience === 'self' ? 'public' : 'self'; app.rerender(); });
  root.querySelectorAll('[data-part]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.id || null;
    if (b.hasAttribute('data-locked')) { app.go('item/' + id); return; }
    const r = equip(app.store.get(), app.catalogue, b.dataset.part, id);
    if (!r.ok) { app.toast(REASON[r.reason] || 'Cannot wear that.'); return; }
    app.store.update((s) => ({ ...s, loadout: r.loadout }));
    app.rerender();
  }));
  root.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', () => {
    const r = togglePin(app.store.get(), app.catalogue, b.dataset.pin);
    if (!r.ok) { app.toast(r.reason === 'not-earned' ? 'Earn it first: ' + app.catalogue.items.find((i) => i.id === b.dataset.pin).how + '.' : REASON[r.reason]); return; }
    app.store.update((s) => ({ ...s, pins: r.pins }));
    app.rerender();
  }));
  void arg;
}
