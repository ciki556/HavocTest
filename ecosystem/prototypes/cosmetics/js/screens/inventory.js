/* Inventory: one inventory for looks and cards (Council decision 28). Earned items wear the
   stamped EARNED mark on a lit tile; bought items sit on a flat Studio tile with a SHOP tag.
   Cards are drawn by the drops mock's own renderer from Maya's drops sample season. */

import { thumbHtml, markHtml } from '../profile.js';
import { inventory } from '../engine/entitlements.js';
import { SLOT_NAMES } from '../engine/rules.js';
import { money, offerName } from '../engine/shop.js';
import { fmtDate } from '../profile.js';
import { renderCard } from '../../../drops/js/cards.js';
import { stacks, PRINTS } from '../../../drops/js/engine/drops-engine.js';
import { buildSample } from '../../../drops/data/sample.js';

const FILTERS = [['all', 'All'], ['earned', 'Earned'], ['shop', 'Shop'], ['premium', 'Premium'], ['starter', 'Starter'], ['cards', 'Cards']];
let filter = 'all';
let cardsCache = null;

function bestCards() {
  if (!cardsCache) {
    const best = new Map();
    for (const st of stacks(buildSample())) {
      const prev = best.get(st.subject);
      if (!prev || PRINTS.indexOf(st.print) > PRINTS.indexOf(prev.print)) best.set(st.subject, st);
    }
    cardsCache = [...best.values()].sort((a, b) => PRINTS.indexOf(b.print) - PRINTS.indexOf(a.print)).slice(0, 9);
  }
  return cardsCache;
}

function tile(app, entry) {
  const it = entry.item;
  const cls = entry.earnedMark ? ' is-earned' : entry.via === 'shop' ? ' is-studio' : entry.via === 'premium' ? ' is-premium' : '';
  return '<button class="inv-tile' + cls + '" type="button" data-go="item/' + app.esc(it.id) + '">' + thumbHtml(it, app.person) +
    '<span class="inv-name">' + app.esc(it.name) + '</span><span class="inv-slot">' + app.esc(it.slot === 'plate' ? 'Name colour' : SLOT_NAMES[it.slot]) + '</span>' + markHtml(entry) + '</button>';
}

function cardsBody(app) {
  return '<p class="k-small">Your cards come from Drops. Best copy of each, as in the drops Collection.</p>' +
    '<div class="inv-cards cs-cards">' + bestCards().map((st) => '<div class="inv-card">' + renderCard(st.cards[0], { width: 96, count: st.count }) + '</div>').join('') + '</div>' +
    '<a class="k-btn is-block cs-gap" href="../drops/#collection">' + app.icon('caretRight') + 'Open the full Collection (drops mock)</a>';
}

function historyBody(app, s) {
  const gone = (s.purchases || []).filter((p) => p.status !== 'active');
  if (!gone.length) return '';
  return '<section class="k-section"><div class="k-section-head"><h2>History</h2></div><ul class="k-list">' + gone.map((p) =>
    '<li class="k-row"><span class="k-row-text"><b>' + app.esc(offerName(app.catalogue, p.offerId)) + '</b><span>' + (p.status === 'refunded' ? 'Refunded ' + fmtDate(p.refundedAt) : 'Revoked after a chargeback') + '</span></span><span class="k-row-end">' + money(p.cents) + '</span></li>').join('') + '</ul></section>';
}

export function render(app) {
  const s = app.store.get();
  const inv = inventory(s, app.catalogue);
  const shown = filter === 'all' ? inv : inv.filter((e) => e.via === filter);
  const count = (via) => inv.filter((e) => e.via === via).length;
  return app.topBar('Inventory') +
    '<section class="k-title"><h1>Inventory</h1><p>' + count('earned') + ' earned · ' + count('shop') + ' bought · ' + count('starter') + ' starter</p></section>' +
    '<div class="k-pad cs-legend"><span><span class="mark mark-earned">Earned</span> only from taking part. Money never buys it.</span><span><span class="mark mark-shop">Shop</span> bought. Same look power, no mark.</span></div>' +
    '<nav class="k-chips cs-tabs" aria-label="Filter">' + FILTERS.map(([id, name]) => '<button class="k-chip" type="button" data-filter="' + id + '" aria-pressed="' + (id === filter) + '">' + name + '</button>').join('') + '</nav>' +
    '<section class="k-pad cs-tab-body">' + (filter === 'cards' ? cardsBody(app)
      : shown.length ? '<div class="inv-grid">' + shown.map((e) => tile(app, e)).join('') + '</div>'
        : '<p class="k-small">' + (filter === 'shop' ? 'Nothing bought yet. The shop is a mockup.' : filter === 'premium' ? 'Premium looks show here while you have Premium or a trial.' : 'Nothing here yet.') + '</p>') +
    '</section>' + historyBody(app, s);
}

export function bind(root, app) {
  root.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.filter; app.rerender(); }));
}
