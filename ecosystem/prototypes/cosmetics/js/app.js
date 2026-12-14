/* HAVOC cosmetics prototype: the router and the shared screen helpers.
   Screens live in js/screens/, rules in js/engine/. Sample data only, nothing is sent. */

import { createStore } from './store.js';
import { CATALOGUE, DEFAULTS } from '../data/items.js';
import { PERSON } from '../data/sample.js';
import { resolveLoadout, ownedEntry } from './engine/entitlements.js';
import { esc, icon, LOGO } from './profile.js';
import * as home from './screens/home.js';
import * as customise from './screens/customise.js';
import * as inventory from './screens/inventory.js';
import * as preview from './screens/preview.js';
import * as shop from './screens/shop.js';
import * as buy from './screens/buy.js';
import * as unlock from './screens/unlock.js';
import * as looks from './screens/looks.js';
import * as purchases from './screens/purchases.js';

const SCREENS = { '': home, customise, inventory, item: preview, shop, buy, unlock, looks, purchases };
const BACK_ICON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 4.6 8 12l7.4 7.4 1.4-1.4-6-6 6-6z"/></svg>';

const main = document.getElementById('main');
const store = createStore();
let depth = 0;

function parse() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [name, ...rest] = raw.split('/');
  return { name: SCREENS[name] ? name : '', arg: rest.join('/') || null };
}

/* A profile view for the engine's audience ('self' or 'public'), optionally with a loadout
   that replaces the saved one (try-on). */
function view(audience, loadoutOverride) {
  const s = store.get();
  const state = loadoutOverride ? { ...s, loadout: loadoutOverride } : s;
  const r = resolveLoadout(state, CATALOGUE, audience, DEFAULTS);
  return { person: PERSON, loadout: r.loadout, pins: r.pins, hidden: r.hidden, entryOf: (id) => ownedEntry(s, CATALOGUE, id) };
}

function topBar(title, opts) {
  const o = opts || {};
  const lead = o.home
    ? '<span class="k-top-logo"><img src="' + LOGO + '" alt="HAVOC" width="44" height="44" decoding="async"></span>'
    : '<button class="icon-btn" type="button" data-back aria-label="Back">' + BACK_ICON + '</button>';
  return '<header class="k-top">' + lead + '<p class="k-top-title">' + esc(title) + '</p>' +
    '<div class="k-top-actions"><span class="k-badge proto-tag">Sample data</span></div></header>';
}

function toast(text) {
  if (window.HavocUI) window.HavocUI.toast(text);
}

function go(route) {
  depth += 1;
  location.hash = '#/' + route;
}

function back() {
  if (depth > 0) { depth -= 1; history.back(); } else location.hash = '#/';
}

/* Effects pause when their card is off screen. */
const fxWatch = 'IntersectionObserver' in window
  ? new IntersectionObserver((list) => list.forEach((e) => e.target.classList.toggle('is-off', !e.isIntersecting)), { rootMargin: '40px' })
  : null;

function finish(root) {
  if (window.HavocUI) window.HavocUI.paintScenes(root);
  root.querySelectorAll('.pf-scene svg, .th-bg svg').forEach((svg) => svg.setAttribute('preserveAspectRatio', 'xMidYMid slice'));
  if (fxWatch) root.querySelectorAll('.pf-bg, .th-bg').forEach((el) => fxWatch.observe(el));
  root.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', back));
  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
}

const app = {
  store, catalogue: CATALOGUE, person: PERSON, view, topBar, toast, go, back, icon, esc,
  rerender() { render(false); }
};

function render(animate) {
  const { name, arg } = parse();
  const screen = SCREENS[name];
  document.body.classList.toggle('is-wide', name === 'looks');
  try {
    main.innerHTML = screen.render(app, arg);
    if (screen.bind) screen.bind(main, app, arg);
    finish(main);
  } catch (e) {
    console.error('[cosmetics] screen failed', name, e);
    main.innerHTML = topBar('Something broke') + '<section class="k-section"><p class="k-body">This screen could not be drawn. <a class="k-link" href="#/">Back to the start</a>.</p></section>';
    finish(main);
  }
  if (animate) {
    window.scrollTo(0, 0);
    if (window.HM) window.HM.play('screen-transitions', main, { dir: 'forward' });
  }
}

window.addEventListener('hashchange', () => render(true));
if (window.HM) window.HM.play('micro', document, { kind: 'wire' });
render(false);
if (store.note) toast(store.note);
