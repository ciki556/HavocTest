/* Start: your profile as others see it, the way into every screen, and the sample account. */

import { profileCard } from '../profile.js';

const ROWS = [
  ['customise', 'sliders', 'Customise', 'Change your look with a live preview'],
  ['inventory', 'toolbox', 'Inventory', 'Everything you own: earned, bought, Premium, cards'],
  ['shop', 'storefront', 'Shop (mockup)', 'Looks only. No real payments'],
  ['unlock', 'trophy', 'Earned unlock', 'THE TITAN: earn a background on your 3rd day'],
  ['looks', 'user', 'Compare looks', 'Five finished profiles side by side'],
  ['purchases', 'clock', 'Purchases', 'History, refund and chargeback (simulated)']
];

const PREMIUM = [['none', 'Free'], ['trial', 'Trial'], ['active', 'Premium']];

export function render(app) {
  const s = app.store.get();
  const pub = app.view('public');
  const p = s.account.premium;
  return app.topBar('Looks', { home: true }) +
    '<section class="k-title"><h1>Your look</h1><p>As other people see your profile.</p></section>' +
    '<div class="k-pad k-gap-top">' + profileCard(app.catalogue, pub, { size: 'full', parts: true }) + '</div>' +
    (pub.hidden.length ? '<p class="k-pad k-small cs-note">' + pub.hidden.length + ' item(s) show only to you: trial preview or under review.</p>' : '') +
    '<div class="k-pad"><button class="k-cta" type="button" data-go="customise">' + app.icon('sliders') + 'Customise</button></div>' +
    '<section class="k-section"><div class="k-section-head"><h2>Screens</h2></div><ul class="k-list">' +
    ROWS.map(([route, ic, title, line]) => '<li><button class="k-row" type="button" data-go="' + route + '"><span class="k-row-icon">' + app.icon(ic) + '</span>' +
      '<span class="k-row-text"><b>' + app.esc(title) + '</b><span>' + app.esc(line) + '</span></span><span class="k-row-end">' + app.icon('caretRight') + '</span></button></li>').join('') +
    '</ul></section>' +
    '<section class="k-section"><div class="k-section-head"><h2>Sample account</h2><span class="k-aside">Made up</span></div>' +
    '<p class="k-small">Switch the plan to see the trial rule: Premium looks can be tried on, but others only see them with a paid plan.</p>' +
    '<div class="k-seg cs-gap" role="group" aria-label="Plan">' + PREMIUM.map(([id, name]) => '<button type="button" data-plan="' + id + '" aria-pressed="' + (p === id) + '">' + name + '</button>').join('') + '</div>' +
    '<button class="k-btn is-block cs-gap" type="button" data-reset>Reset the sample</button>' +
    '<p class="k-small cs-gap">Prototype. Everything is simulated and saved in this browser only. Nothing is sent, no payment exists, no account is made.</p></section>';
}

export function bind(root, app) {
  root.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => {
    app.store.update((s) => ({ ...s, account: { ...s.account, premium: b.dataset.plan } }));
    app.toast(b.dataset.plan === 'trial' ? 'Trial: Premium looks are preview only.' : b.dataset.plan === 'active' ? 'Premium (simulated).' : 'Free plan.');
    app.rerender();
  }));
  root.querySelector('[data-reset]').addEventListener('click', async () => {
    const yes = window.HavocUI ? await window.HavocUI.confirm({ title: 'Reset the sample?', body: 'Your clicks in this prototype are cleared. Nothing else is touched.', confirm: 'Reset', cancel: 'Keep' }) : true;
    if (!yes) return;
    app.store.reset();
    app.toast('Sample reset.');
    app.rerender();
  });
}
