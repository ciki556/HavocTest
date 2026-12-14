/* The phone mockup: hash router, shared app object, the prototype bar.
   Screens live in js/screens/; each exports render(app, param) and bind(root, app, param). */

import { RULES } from './rules.js';
import { CATALOGUE } from '../data/catalogue.js';
import { loadApp, createStore } from './store.js';
import { openSheet, closeSheet, toast, icon, esc } from './ui.js';
import { sealed } from './engine/drops-engine.js';
import * as profile from './screens/profile.js';
import * as vault from './screens/vault.js';
import * as reveal from './screens/reveal.js';
import * as collection from './screens/collection.js';
import * as detail from './screens/detail.js';
import * as customise from './screens/customise.js';
import * as historyScreen from './screens/history.js';
import * as swap from './screens/swap.js';
import * as odds from './screens/odds.js';
import * as tryit from './screens/tryit.js';

const ROUTES = {
  profile: { mod: profile, name: 'Profile' },
  vault: { mod: vault, name: 'Vault' },
  open: { mod: reveal, name: 'Open' },
  collection: { mod: collection, name: 'Collection' },
  card: { mod: detail, name: 'Card' },
  customise: { mod: customise, name: 'Customise' },
  history: { mod: historyScreen, name: 'Drop history' },
  swap: { mod: swap, name: 'Swap' },
  odds: { mod: odds, name: 'Odds' }
};

const MENU = [
  ['profile', 'Your profile', 'Where the Vault opens from'],
  ['vault', 'Vault', 'Sealed drops, the 10-bar, the shelf'],
  ['collection', 'Collection', 'Sets, filters, completion'],
  ['customise', 'Customise', 'Frame, title, banner, nameplate, shelf'],
  ['history', 'Drop history', 'Every drop, newest first'],
  ['swap', 'Swap (parked)', 'Friend duplicate swap, not in v1'],
  ['odds', 'Odds sheet', 'The chances, in plain words']
];

const phone = document.querySelector('.phone');
const screenEl = phone.querySelector('.screen');
const barName = phone.querySelector('[data-bar-name]');
const store = createStore(loadApp());

export const app = {
  store, phone,
  ctx: { rules: RULES, catalogue: CATALOGUE },
  engine: () => store.get().engine,
  setEngine(next) { store.set((s) => ({ ...s, engine: next })); },
  setPart(part, value) { store.set((s) => ({ ...s, [part]: typeof value === 'function' ? value(s[part]) : value })); },
  go(hash) {
    if (location.hash === '#' + hash) { route(); return; }
    history.pushState({ dropsDepth: depth() + 1 }, '', '#' + hash);
    route();
  },
  /* Back only steps through screens opened inside the mockup, so it never leaves the page
     (a fresh tab or a shared link has no in-app history). */
  back() {
    if (depth() > 0) { history.back(); return; }
    const parent = parse().name === 'vault' ? 'profile' : 'vault';
    history.replaceState({ dropsDepth: 0 }, '', '#' + parent);
    route();
  },
  sheet: (html, onMount, label) => openSheet(phone, html, onMount, label),
  closeSheet,
  toast: (text) => toast(phone, text),
  rerender: () => route(true),
  sealedCount: () => sealed(store.get().engine).length
};

function depth() {
  return (history.state && Number.isInteger(history.state.dropsDepth)) ? history.state.dropsDepth : 0;
}

let shownHash = null;

function parse() {
  const raw = (location.hash || '#profile').slice(1);
  const [name, param] = raw.split('/');
  return ROUTES[name] ? { name, param: param ? decodeURIComponent(param) : null } : { name: 'profile', param: null };
}

function route(keepScroll) {
  const { name, param } = parse();
  const r = ROUTES[name];
  const top = screenEl.scrollTop;
  shownHash = location.hash;
  try {
    screenEl.innerHTML = r.mod.render(app, param);
    if (r.mod.bind) r.mod.bind(screenEl, app, param);
  } catch (err) {
    console.error('[drops prototype] screen failed', name, err);
    screenEl.innerHTML = '<div class="block" style="margin-top:80px"><p class="eyebrow">Something broke</p><p class="lede">This screen could not load. Try Reset in the Try it sheet.</p></div>';
  }
  screenEl.scrollTop = keepScroll === true ? top : 0;
  barName.textContent = r.name;
  phone.dataset.route = name;
  stickyTop();
}

function stickyTop() {
  const topBar = screenEl.querySelector('.top');
  if (topBar) topBar.classList.toggle('is-stuck', screenEl.scrollTop > 4);
}
screenEl.addEventListener('scroll', stickyTop, { passive: true });

function openMenu() {
  const rows = MENU.map(([id, name, line]) =>
    '<button class="row" data-go="' + id + '"><span class="row-text"><b>' + esc(name) + '</b><span>' + esc(line) + '</span></span><span class="row-end">' + icon('chev') + '</span></button>').join('');
  app.sheet('<p class="eyebrow is-muted">Prototype menu</p><h2>Screens</h2><p>Not part of the app. A quick way around the mockup.</p>' +
    '<div class="rows">' + rows + '<a class="row" href="styles.html"><span class="row-text"><b>Style compare sheet</b><span>All three card styles side by side</span></span><span class="row-end">' + icon('chev') + '</span></a>' +
    '<a class="row" href="tests.html"><span class="row-text"><b>Rule checks</b><span>The engine tests, run in this browser</span></span><span class="row-end">' + icon('chev') + '</span></a></div>',
  (el) => el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { closeSheet(); app.go(b.dataset.go); })), 'Screens');
}

phone.querySelector('[data-menu]').addEventListener('click', openMenu);
phone.querySelector('[data-tryit]').addEventListener('click', () => tryit.open(app));
/* Browser back/forward fire popstate and, between hashes, hashchange too: render once. */
const onNav = () => { if (location.hash !== shownHash) route(); };
window.addEventListener('popstate', onNav);
window.addEventListener('hashchange', onNav);
route();
