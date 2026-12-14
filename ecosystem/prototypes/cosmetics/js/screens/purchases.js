/* Settings > Purchases (small, simulated): history, one no-questions refund per 90 days,
   a simulated chargeback to show its rule, and Restore purchases (native app only). */

import { refund, chargeback, nextRefundDate, money, offerName } from '../engine/shop.js';
import { fmtDate as fmt } from '../profile.js';
import { RULES } from '../engine/rules.js';

const STATUS = { active: 'Active', refunded: 'Refunded', revoked: 'Revoked (chargeback)' };

export function render(app) {
  const s = app.store.get();
  const next = nextRefundDate(s, s.today);
  const rows = (s.purchases || []).slice().reverse();
  return app.topBar('Purchases') +
    '<section class="k-title"><h1>Purchases</h1><p>Simulated. No money ever moved.</p></section>' +
    (s.account.purchasesPaused ? '<div class="k-pad k-gap-top"><p class="k-banner">' + app.icon('warning') + '<span>Purchases are paused after a chargeback. In the app a person looks at it.</span></p>' +
      '<button class="k-btn is-block cs-gap" type="button" data-unpause>Clear the pause (mock)</button></div>' : '') +
    '<section class="k-section"><div class="k-section-head"><h2>History</h2><span class="k-aside">' + rows.length + '</span></div>' +
    (rows.length ? '<ul class="k-list">' + rows.map((p) => '<li><div class="k-row"><span class="k-row-text"><b>' + app.esc(offerName(app.catalogue, p.offerId)) + '</b>' +
      '<span>' + fmt(p.at) + ' · ' + STATUS[p.status] + (p.refundedAt ? ' ' + fmt(p.refundedAt) : '') + '</span></span><span class="k-row-end"><b>' + money(p.cents) + '</b></span></div>' +
      (p.status === 'active' ? '<div class="k-btn-row pu-actions"><button class="k-btn" type="button" data-refund="' + app.esc(p.ref) + '">Refund</button><button class="k-btn is-danger" type="button" data-charge="' + app.esc(p.ref) + '">Simulate chargeback</button></div>' : '') + '</li>').join('') + '</ul>'
      : '<p class="k-small">Nothing bought yet.</p><button class="k-btn is-block cs-gap" type="button" data-go="shop">Open the shop mockup</button>') + '</section>' +
    '<section class="k-section"><ul class="k-list">' +
    '<li class="k-row"><span class="k-row-text"><b>Refunds</b><span>One refund, no questions, every ' + RULES.refundEveryDays + ' days. ' + (next ? 'Next one from ' + fmt(next) + '.' : 'One is available now.') + '</span></span></li>' +
    '<li class="k-row"><span class="k-row-text"><b>Restore purchases</b><span>Native app only</span></span><span class="k-row-end"><button class="k-btn" type="button" disabled>Restore</button></span></li>' +
    '<li class="k-row"><span class="k-row-text"><b>Receipts</b><span>In the app the payment provider sends them. This mock sends nothing.</span></span></li></ul></section>';
}

export function bind(root, app) {
  root.querySelectorAll('[data-refund]').forEach((b) => b.addEventListener('click', async () => {
    const s = app.store.get();
    const r = refund(s, b.dataset.refund, s.today);
    if (!r.ok) { app.toast(r.reason === 'refund-used' ? 'You used your refund. Next one from ' + fmt(r.next) + '.' : 'This cannot be refunded.'); return; }
    const yes = window.HavocUI ? await window.HavocUI.confirm({ title: 'Refund this?', body: 'The looks leave your profile and inventory. A line stays in history. Simulated: no money moves.', confirm: 'Refund', cancel: 'Keep' }) : true;
    if (!yes) return;
    app.store.set(r.state);
    app.toast('Refunded (simulated).');
    app.rerender();
  }));
  root.querySelectorAll('[data-charge]').forEach((b) => b.addEventListener('click', () => {
    const s = app.store.get();
    app.store.set(chargeback(s, b.dataset.charge, s.today).state);
    app.toast('Chargeback simulated: items revoked, purchases paused.');
    app.rerender();
  }));
  const u = root.querySelector('[data-unpause]');
  if (u) u.addEventListener('click', () => { app.store.update((s) => ({ ...s, account: { ...s.account, purchasesPaused: false } })); app.rerender(); });
}
