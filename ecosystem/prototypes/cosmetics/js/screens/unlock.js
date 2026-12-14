/* Earned unlock moment. THE TITAN (simulated): add a day, the mock server checks the tiers
   (js/engine/unlocks.js) and grants what was earned. A big unlock (3rd day: background and
   frame) plays the app kit's crack; a small one gets a quiet stamp. With reduced motion the
   crack fades its card in and the stamp just fades. In the app this waits for the next
   Profile visit and never shows over the RP count-up (drops rule 66). */

import { profileCard, thumbHtml, LOGO, fmtDate as fmt } from '../profile.js';
import { TITAN, serverGrant, countedDays, nextTier, isCountedMove } from '../engine/unlocks.js';
import { itemById, equip, tryOn } from '../engine/entitlements.js';
import { addDaysIso } from '../engine/shop.js';
import { RULES, SLOT_NAMES } from '../engine/rules.js';
import { startTitan, startTitanGrants } from '../../data/sample.js';

let moment = null;

const KIND_LINE = { 'self-entered': 'Typed in', logged: 'Logged sets', camera: 'Camera-counted', sensor: 'Active minutes (phone)', rally: 'Rest-day Rally tap' };

function entriesHtml(app, entries) {
  return '<ul class="k-list">' + entries.map((e) => '<li class="k-row"><span class="k-row-text"><b>' + fmt(e.date) + ' · ' + app.esc(KIND_LINE[e.kind]) + (e.adapted ? ' (adapted move)' : '') + '</b>' +
    '<span>' + (!isCountedMove(e) ? 'Counts toward the shared card print, not toward looks' : e.flagged ? 'Counted for you. Others see the look after a review' : 'Counts as a day shown up') + '</span></span>' +
    '<span class="k-row-end">' + (e.flagged ? '<span class="mark mark-held">Under review</span>' : e.kind === 'camera' ? '<span class="mark mark-camera">' + app.icon('camera', 'ic-sm') + 'Camera</span>' : '') + '</span></li>').join('') + '</ul>';
}

function momentHtml(app) {
  const first = itemById(app.catalogue, moment.grants[0].itemId);
  const held = moment.grants.every((g) => g.status === 'held');
  const v = app.view('self');
  const shown = { ...v, loadout: tryOn(v.loadout, app.catalogue, moment.grants.map((g) => g.itemId).filter((id) => itemById(app.catalogue, id).slot !== 'badge')) };
  return '<section class="ul-moment" aria-live="polite">' +
    '<p class="k-kicker">' + app.esc(TITAN.name) + '</p><h2 class="ul-title">' + app.esc(first.name) + '</h2>' +
    '<div class="ul-card">' + profileCard(app.catalogue, shown, { size: 'full' }) + (held ? '<span class="mark mark-held ul-stamp">Under review</span>' : '<span class="mark mark-earned ul-stamp">Earned</span>') + '</div>' +
    '<p class="k-body">' + app.esc(held ? moment.grants[0].source.line.replace(/^Earned: /, 'Counted for you: ') : moment.grants[0].source.line) + '.</p>' +
    (moment.grants.some((g) => g.status === 'held') ? '<p class="k-small">Some days are under review. You can wear the look now; others see it once the review clears. No Earned mark until then.</p>' : '') +
    '<ul class="ul-list">' + moment.grants.map((g) => { const it = itemById(app.catalogue, g.itemId); return '<li>' + thumbHtml(it, app.person) + '<span><b>' + app.esc(it.name) + '</b><span class="k-small">' + app.esc(SLOT_NAMES[it.slot] || '') + '</span></span></li>'; }).join('') + '</ul>' +
    '<button class="k-cta" type="button" data-wear>Wear</button><button class="k-ghost" type="button" data-later>Later</button>' +
    '<p class="k-small">Saved to your inventory either way. Nothing expires.</p></section>';
}

export function render(app) {
  const s = app.store.get();
  if (moment) return app.topBar('Earned') + momentHtml(app);
  const entries = s.titan.entries;
  const days = countedDays(entries).length;
  const next = nextTier(TITAN, entries);
  return app.topBar('THE TITAN') +
    '<section class="k-hero is-short"><div class="k-hero-media" data-scene="pullup" data-tone="cold" aria-hidden="true"></div>' +
    '<div class="k-hero-body"><p class="k-kicker">Boss event · simulated</p><h1 class="k-hero-title">The Titan</h1>' +
    '<p class="k-hero-line">Looks come from days you show up, never from how many reps.</p></div></section>' +
    '<div class="k-pad k-gap-top"><div class="k-surface is-lit"><div class="k-stat"><b>' + days + '</b><span>of ' + RULES.lookDaysNeeded + ' days with a counted move</span></div>' +
    '<p class="k-small cs-gap">' + (next ? next.left + ' more day' + (next.left === 1 ? '' : 's') + ' for: ' + next.items.map((id) => { const it = itemById(app.catalogue, id); return app.esc(it.name + ' ' + (SLOT_NAMES[it.slot] || '').toLowerCase()); }).join(', ') + '.' : 'Every day tier is done. Beat the boss for the title and the effect.') + '</p></div></div>' +
    '<section class="k-section"><div class="k-section-head"><h2>Simulate a day</h2></div>' +
    '<p class="k-small">Each tap adds the next day. Typing an adapted move counts the same as the camera.</p>' +
    '<div class="ul-buttons"><button class="k-btn is-primary" type="button" data-add="self-entered">Type 10 squats</button>' +
    '<button class="k-btn" type="button" data-add="adapted">Type an adapted move</button>' +
    '<button class="k-btn" type="button" data-add="camera">Camera-counted day</button>' +
    '<button class="k-btn" type="button" data-add="sensor">20 active minutes</button>' +
    '<button class="k-btn" type="button" data-add="flagged">Flagged day (review)</button>' +
    '<button class="k-btn" type="button" data-add="rally">Rally tap only</button>' +
    '<button class="k-btn" type="button" data-defeat' + (s.titan.defeated ? ' disabled' : '') + '>' + (s.titan.defeated ? 'Boss defeated' : 'Boss defeated (simulate)') + '</button></div>' +
    '<p class="k-small cs-gap">No camera here: this screen only simulates days. The camera counter is its own prototype.</p></section>' +
    '<section class="k-section"><div class="k-section-head"><h2>Your days</h2></div>' + entriesHtml(app, entries) +
    '<button class="k-ghost" type="button" data-reset-titan>Reset THE TITAN</button></section>';
}

function nextDate(entries, today) {
  const last = entries.map((e) => e.date).sort().pop();
  return last ? addDaysIso(last, 1) : today;
}

function arrive(app, fresh) {
  if (!fresh.length) { app.toast('Saved. Nothing new unlocked this time.'); app.rerender(); return; }
  const ordered = [...fresh].sort((a, b) => Number(b.big) - Number(a.big));
  moment = { grants: ordered };
  /* The crack is for a clean, active unlock only. A held one gets the quiet screen. */
  const big = ordered.find((g) => g.big && g.status === 'active');
  const HM = window.HM;
  if (big && HM && HM.get('crack')) {
    const item = itemById(app.catalogue, big.itemId);
    HM.play('crack', document.body, {
      kind: 'rank', kicker: 'Earned', title: item.name, value: '', line: big.source.line, logo: LOGO, seed: 27,
      onShare: () => app.toast('Share is a preview only in this mock.'),
      onClose: () => { window.scrollTo(0, 0); app.rerender(); }
    });
    return;
  }
  window.scrollTo(0, 0);
  app.rerender();
}

const ENTRY = {
  adapted: { kind: 'self-entered', amount: 12, adapted: true },
  sensor: { kind: 'sensor', amount: 20 },
  flagged: { kind: 'camera', amount: 10, flagged: true },
  rally: { kind: 'rally', amount: 1 }
};

function addEntry(app, kind) {
  const s = app.store.get();
  const date = nextDate(s.titan.entries, s.today);
  const entry = ENTRY[kind] ? { date, ...ENTRY[kind] } : { date, kind, amount: 10 };
  const titan = { ...s.titan, entries: [...s.titan.entries, entry] };
  grantNow(app, { ...s, titan });
}

function grantNow(app, s) {
  const r = serverGrant(s, TITAN, s.titan.entries, s.titan.defeated, s.today);
  app.store.set({ ...s, grants: r.grants });
  arrive(app, r.fresh);
}

export function bind(root, app) {
  root.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => addEntry(app, b.dataset.add)));
  const d = root.querySelector('[data-defeat]');
  if (d) d.addEventListener('click', () => { const s = app.store.get(); grantNow(app, { ...s, titan: { ...s.titan, defeated: true } }); });
  const reset = root.querySelector('[data-reset-titan]');
  if (reset) reset.addEventListener('click', () => {
    app.store.update((s) => ({ ...s, titan: startTitan(), grants: [...s.grants.filter((g) => !(g.source && g.source.type === 'boss_event')), ...startTitanGrants()] }));
    app.toast('THE TITAN reset to day 2 (sample only).');
    app.rerender();
  });
  const wear = root.querySelector('[data-wear]');
  if (wear) wear.addEventListener('click', () => {
    let s = app.store.get();
    for (const g of moment.grants) {
      const it = itemById(app.catalogue, g.itemId);
      if (it.slot === 'badge') continue;
      const r = equip(s, app.catalogue, it.slot, it.id);
      if (r.ok) s = { ...s, loadout: r.loadout };
    }
    app.store.set(s);
    moment = null;
    app.go('');
  });
  const later = root.querySelector('[data-later]');
  if (later) later.addEventListener('click', () => { moment = null; app.rerender(); });
  const stamp = root.querySelector('.ul-stamp');
  if (stamp) stamp.classList.add('is-stamping');
}
