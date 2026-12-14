/* The shop (MOCKUP). Calm: no countdowns, no "ends in", no red dots, no "people also bought".
   This year's Studio looks first (collections, then single looks), then the Archive, which is
   always open at the same price. The paid-items rule sits at the top. */

import { profileCard, thumbHtml, fmtDate as fmt } from '../profile.js';
import { listShop, quote, canBuy, money, shelfOf, archivedOn } from '../engine/shop.js';
import { tryOn, itemById } from '../engine/entitlements.js';
import { NEVER_CHANGED, SLOT_NAMES } from '../engine/rules.js';

function collectionTile(app, o) {
  const s = app.store.get();
  const q = quote(s, app.catalogue, o.id);
  const can = canBuy(s, app.catalogue, o.id);
  const v = app.view('self', tryOn(s.loadout, app.catalogue, o.items));
  const shown = { ...v, loadout: tryOn(v.loadout, app.catalogue, o.items) };
  return '<div class="sh-col">' + profileCard(app.catalogue, shown, { size: 'full' }) +
    '<div class="sh-meta"><span><b>' + app.esc(o.name) + '</b><span>Collection · ' + o.items.length + ' looks · in the shop since ' + fmt(o.since) + (shelfOf(o, s.today) === 'archive' ? ' · in the Archive since ' + fmt(archivedOn(o)) : '') + '</span></span>' +
    '<b class="sh-price">' + (can.reason === 'owned' ? 'Owned' : money(q.cents)) + '</b></div>' +
    (q.alreadyOwned && can.ok ? '<p class="k-small">You own ' + q.alreadyOwned + ' already, so it costs less.</p>' : '') +
    '<button class="k-btn is-block" type="button" data-go="buy/' + o.id + '">' + (can.reason === 'owned' ? 'See it' : 'See the collection') + '</button></div>';
}

function singleTile(app, o) {
  const s = app.store.get();
  const can = canBuy(s, app.catalogue, o.id);
  const item = itemById(app.catalogue, o.id);
  return '<button class="sh-one" type="button" data-go="item/' + o.id + '">' + thumbHtml(item, app.person) +
    '<span class="inv-name">' + app.esc(o.name) + '</span><span class="inv-slot">' + app.esc(item.slot === 'nameStyle' ? 'Name style' : SLOT_NAMES[item.slot]) + '</span>' +
    '<b class="sh-price">' + (can.reason === 'owned' ? 'Owned' : money(o.listPrice)) + '</b></button>';
}

function shelf(app, offers) {
  const cols = offers.filter((o) => o.kind === 'collection');
  const singles = offers.filter((o) => o.kind === 'single');
  return '<div class="sh-cols">' + cols.map((o) => collectionTile(app, o)).join('') + '</div>' +
    (singles.length ? '<p class="eyebrow-k">Single looks</p><div class="inv-grid">' + singles.map((o) => singleTile(app, o)).join('') + '</div>' : '');
}

export function render(app) {
  const s = app.store.get();
  const list = listShop(app.catalogue, s.today);
  return app.topBar('Shop') +
    '<section class="k-title"><h1>Shop</h1><p>A mockup to test interest. There is no real shop and no payment.</p></section>' +
    '<div class="k-pad k-gap-top"><div class="sh-rule" role="note"><b>Looks only. Nothing here wins anything.</b>' +
    '<p>Paid looks never change ' + NEVER_CHANGED.join(', ') + '. Earned items are never sold. Nothing is random. Buy once, keep it.</p></div>' +
    (s.account.purchasesPaused ? '<p class="k-banner cs-gap">' + app.icon('warning') + '<span>Purchases are paused after a chargeback (simulated). See Purchases.</span></p>' : '') + '</div>' +
    '<section class="k-section"><div class="k-section-head"><h2>This year</h2><span class="k-aside">Studio looks</span></div>' + shelf(app, list.shop) + '</section>' +
    '<section class="k-section"><div class="k-section-head"><h2>Archive</h2><span class="k-aside">Always open</span></div>' +
    '<p class="k-small">Past years. Same price as when new, still stamped with their year. Nothing leaves for good.</p>' + shelf(app, list.archive) + '</section>' +
    '<div class="k-pad cs-gap"><button class="k-btn is-block" type="button" data-go="purchases">' + app.icon('clock') + 'Purchases and refunds</button></div>';
}
