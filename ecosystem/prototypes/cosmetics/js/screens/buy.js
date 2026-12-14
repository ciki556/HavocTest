/* Purchase confirmation: FAKE. A mockup with no payment fields, no card inputs, no network
   call. "Buy (simulated)" runs the mock webhook grant in js/engine/shop.js and nothing else.
   The 18+ tick is an open decision (Council open decision 5); it is not stored anywhere. */

import { profileCard, thumbHtml } from '../profile.js';
import { offer, quote, canBuy, buy, money } from '../engine/shop.js';
import { tryOn, itemById } from '../engine/entitlements.js';
import { RULES, NEVER_CHANGED } from '../engine/rules.js';

const WHY = {
  'earned-only': 'Earned items are never sold. Take part to earn it.',
  'premium-only': 'This comes with Premium. It is not sold on its own.',
  free: 'Everyone has this already.',
  'not-for-sale': 'This is not sold.',
  owned: 'You own all of this already.',
  paused: 'Purchases are paused after a chargeback (simulated).',
  'needs-adult': 'Tick the 18+ line first.',
  'already-revoked': 'This was already taken back.'
};
let adult = false;
let adultFor = null;
let done = null;

export function render(app, id) {
  const s = app.store.get();
  const o = offer(app.catalogue, id);
  if (!o) {
    const item = itemById(app.catalogue, id);
    const reason = canBuy(s, app.catalogue, id).reason;
    return app.topBar('Not for sale') + '<section class="k-section"><p class="k-body">' + app.esc(item ? item.name + ': ' : '') + app.esc(WHY[reason] || WHY['not-for-sale']) + '</p>' +
      '<button class="k-btn is-block cs-gap" type="button" data-back>Back</button></section>';
  }
  if (done && done.id === id) { done = null; return doneScreen(app, o); }
  if (adultFor !== id) { adult = false; adultFor = id; }
  const q = quote(s, app.catalogue, id);
  const can = canBuy(s, app.catalogue, id);
  const v = app.view('self');
  const shown = { ...v, loadout: tryOn(v.loadout, app.catalogue, o.items) };
  return app.topBar('Confirm') +
    '<div class="by-mock" role="note"><b>MOCKUP</b><span>No payment. No card. Nothing is sent. No money moves.</span></div>' +
    '<div class="k-pad k-gap-top">' + profileCard(app.catalogue, shown, { size: 'full' }) + '</div>' +
    '<section class="k-section"><div class="k-section-head"><h2>' + app.esc(o.name) + '</h2><b class="sh-price">' + money(q.cents) + '</b></div>' +
    '<ul class="k-list">' + o.items.map((iid) => {
      const it = itemById(app.catalogue, iid);
      const have = !q.grants.includes(iid);
      return '<li class="k-row">' + thumbHtml(it, app.person) + '<span class="k-row-text"><b>' + app.esc(it.name) + '</b><span>' + (have ? 'You own this already' : 'Included') + '</span></span></li>';
    }).join('') + '</ul>' +
    '<ul class="by-terms">' +
    '<li>Yours to keep. Shown in full before you pay. Nothing random.</li>' +
    '<li>One refund, no questions, every ' + RULES.refundEveryDays + ' days, in Purchases.</li>' +
    '<li>Looks only: never ' + NEVER_CHANGED.join(', ') + '.</li>' +
    '<li>Bought looks never carry the Earned mark.</li></ul>' +
    '<button class="k-toggle" type="button" data-adult><span class="k-row-text"><b>I am 18 or older</b><span>Open decision: the age rule for buying is not settled</span></span><span class="k-switch" role="switch" aria-checked="' + adult + '"></span></button>' +
    (can.ok ? '' : '<p class="k-error">' + app.icon('warning') + app.esc(WHY[can.reason] || 'Not available.') + '</p>') +
    '<button class="k-cta" type="button" data-buy' + (can.ok && adult ? '' : ' disabled') + '>Buy (simulated) · ' + money(q.cents) + '</button>' +
    '<button class="k-ghost" type="button" data-back>Not now</button></section>';
}

function doneScreen(app, o) {
  return app.topBar('Done') +
    '<div class="by-mock" role="note"><b>SIMULATED</b><span>No money moved. Nothing was sent.</span></div>' +
    '<section class="k-section"><div class="k-empty-light">' + app.icon('check', 'ic-lg') + '</div>' +
    '<h2 class="by-done">' + app.esc(o.name) + ' is in your inventory</h2>' +
    '<p class="k-small">Marked "From the shop". It can be worn now. You can refund it once in Purchases.</p>' +
    '<button class="k-cta" type="button" data-go="customise">Wear it in Customise</button>' +
    '<button class="k-btn is-block cs-gap" type="button" data-go="inventory">Open inventory</button></section>';
}

export function bind(root, app, id) {
  const a = root.querySelector('[data-adult]');
  if (a) a.addEventListener('click', () => { adult = !adult; app.rerender(); });
  const b = root.querySelector('[data-buy]');
  if (b) b.addEventListener('click', () => {
    const s = app.store.get();
    /* ref stands in for the payment event id; the same ref twice grants once */
    const r = buy(s, app.catalogue, id, { ref: 'mock_evt_' + Date.now().toString(36), now: s.today, adultConfirmed: adult });
    if (!r.ok) { app.toast(WHY[r.reason] || 'Could not complete the simulated purchase.'); return; }
    app.store.set(r.state);
    done = { id };
    adult = false;
    app.rerender();
  });
}
