/* Skin preview: one item tried on your own profile, full screen, with its animation.
   Switch between the three sizes, still the motion, and see where the item comes from.
   Buttons: Wear (owned), See in shop (sold), How to earn (earned-only). Never a timer. */

import { profileCard, markHtml, lockMark, fmtDate as fmt } from '../profile.js';
import { itemById, ownedEntry, canWear, equip, tryOn, originLine } from '../engine/entitlements.js';
import { SLOT_NAMES } from '../engine/rules.js';
import { offer, quote, money } from '../engine/shop.js';

let size = 'full';
let still = false;

export function render(app, id) {
  const item = itemById(app.catalogue, id);
  if (!item) return app.topBar('Preview') + '<section class="k-section"><p class="k-body">That item does not exist. <a class="k-link" href="#/inventory">Inventory</a></p></section>';
  const s = app.store.get();
  const entry = ownedEntry(s, app.catalogue, id);
  const wear = canWear(s, app.catalogue, id, 'self');
  const tried = item.slot === 'badge' ? null : tryOn(s.loadout, app.catalogue, [id]);
  const v = item.slot === 'badge' ? { ...app.view('self'), pins: [id, ...s.pins.filter((p) => p !== id)].slice(0, 3) } : app.view('self', tried);
  /* try-on shows the item even if not owned: draw it straight from the tried loadout */
  const shown = item.slot === 'badge' ? v : { ...v, loadout: { ...v.loadout, [item.slot]: id } };
  const sold = item.acquire === 'shop';
  const col = sold && item.collection ? offer(app.catalogue, item.collection) : null;
  const q = sold ? quote(s, app.catalogue, id) : null;
  const worn = s.loadout[item.slot] === id;
  let action;
  if (wear.ok && item.slot !== 'badge') action = worn ? '<button class="k-cta" type="button" disabled>' + app.icon('check') + 'Wearing it</button>' : '<button class="k-cta" type="button" data-wear>Wear</button>';
  else if (wear.ok) action = '<button class="k-cta" type="button" data-go="customise/badge">Pin in Customise</button>';
  else if (sold) action = '<button class="k-cta" type="button" data-go="buy/' + app.esc(id) + '">See in shop · ' + money(q.cents) + '</button>' +
    (col ? '<button class="k-btn is-block cs-gap" type="button" data-go="buy/' + col.id + '">Whole collection: ' + app.esc(col.name) + '</button>' : '');
  else if (item.acquire === 'premium') action = '<p class="k-banner is-info">' + app.icon('star') + '<span>Included with Premium. Switch the sample plan on the start screen to try it.</span></p>';
  else action = '<p class="k-banner is-info">' + app.icon('lock') + '<span>How to earn it: ' + app.esc(item.how) + '. Money never buys it.</span></p>';

  return app.topBar(item.name) +
    '<div class="pv-stage k-pad' + (still ? ' is-still' : '') + '" data-size="' + size + '">' +
    '<div class="pv-card">' + (size === 'tiny'
      ? '<div class="pv-board"><p class="eyebrow-k">Board row</p>' + ['Sam', null, 'Ana'].map((n, i) => (n ? '<div class="pf is-tiny"><span class="pf-pos">' + (i + 1) + '</span><span class="pf-av frame-plain" style="--av:30px"><span class="k-av is-them">' + n[0] + '</span></span><b class="pf-name">' + n + '</b></div>' : profileCard(app.catalogue, shown, { size: 'tiny', pos: 2 }))).join('') + '<p class="k-small">Boards stay plain: paid looks never make a name bigger here.</p></div>'
      : profileCard(app.catalogue, shown, { size, parts: size === 'full', still })) + '</div></div>' +
    '<div class="k-pad cs-gap"><div class="k-seg" role="group" aria-label="Size">' + [['full', 'Profile'], ['row', 'Feed row'], ['tiny', 'Board']].map(([k, n]) => '<button type="button" data-size="' + k + '" aria-pressed="' + (size === k) + '">' + n + '</button>').join('') + '</div>' +
    (item.animated ? '<button class="k-toggle" type="button" data-still><span class="k-row-text"><b>Reduced motion</b><span>Every effect has a still frame</span></span><span class="k-switch" role="switch" aria-checked="' + still + '"></span></button>' : '') +
    '</div>' +
    '<section class="k-section"><ul class="k-list">' +
    '<li class="k-row"><span class="k-row-text"><b>' + app.esc(SLOT_NAMES[item.slot] || 'Name colour') + ' · ' + (item.family === 'studio' ? 'Studio art' : 'Floodlight art') + '</b><span>' + app.esc(originLine(entry, 'self')) + '</span></span><span class="k-row-end">' + (entry ? markHtml(entry) : lockMark(item)) + '</span></li>' +
    (sold ? '<li class="k-row"><span class="k-row-text"><b>In the shop since ' + app.esc(fmt(item.since)) + '</b><span>No end date. After its year it moves to the Archive and stays buyable.</span></span></li>' : '') +
    '<li class="k-row"><span class="k-row-text"><b>Looks only</b><span>No stats, no RP, no odds, no boss hits.</span></span></li></ul></section>' +
    '<div class="k-pad cs-gap">' + action + '</div>';
}

export function bind(root, app, id) {
  root.querySelectorAll('[data-size]').forEach((b) => b.addEventListener('click', () => { if (b.tagName === 'BUTTON') { size = b.dataset.size; app.rerender(); } }));
  const st = root.querySelector('[data-still]');
  if (st) st.addEventListener('click', () => { still = !still; app.rerender(); });
  const w = root.querySelector('[data-wear]');
  if (w) w.addEventListener('click', () => {
    const item = itemById(app.catalogue, id);
    const r = equip(app.store.get(), app.catalogue, item.slot, id);
    if (!r.ok) { app.toast('Cannot wear that yet.'); return; }
    app.store.update((s) => ({ ...s, loadout: r.loadout }));
    app.toast('Wearing ' + item.name + '.');
    app.rerender();
  });
  const card = root.querySelector('.pv-card');
  if (card && window.HM && window.HM.enabled()) card.animate([{ opacity: 0, transform: 'translateY(12px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
