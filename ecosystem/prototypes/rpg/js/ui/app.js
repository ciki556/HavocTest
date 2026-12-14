// The prototype shell: router, bars, sheets, toasts and the reward moment.
// Screens live in ./screens/. Engines are never imported here.

import { createBackend } from '../../data/mock-backend.js';
import { html, raw, icon, localDayTime, timeZoneName } from './dom.js';
import * as character from './screens/character.js';
import * as quests from './screens/quests.js';
import * as guild from './screens/guild.js';
import * as war from './screens/war.js';
import * as boards from './screens/boards.js';
import * as rewards from './screens/rewards.js';
import * as standing from './screens/standing.js';
import * as inspect from './screens/inspect.js';

const TABS = [
  { id: 'character', label: 'Character', icon: 'character', href: '#/character' },
  { id: 'quests', label: 'Quests', icon: 'quests', href: '#/quests' },
  { id: 'guild', label: 'Guild', icon: 'guild', href: '#/guild' },
  { id: 'war', label: 'War', icon: 'war', href: '#/war' },
  { id: 'boards', label: 'Boards', icon: 'boards', href: '#/boards/friends' },
];
const SCREENS = { character, quests, guild, war, boards, rewards, standing };
const SHARED_ACTIONS = { ...inspect.actions };

const root = document.getElementById('app');
let api = null;
let current = null;
let busy = false;

function parseRoute() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'character').split('/').map(decodeURIComponent);
  if (!SCREENS[parts[0]]) {
    // Unknown deep link: show Character and fix the address, so Back does not loop.
    history.replaceState(null, '', '#/character');
    return { name: 'character', params: [] };
  }
  return { name: parts[0], params: parts.slice(1) };
}

function tabFor(name) {
  return { rewards: 'character', standing: 'character' }[name] || name;
}

function demoControls() {
  const p = api.prefs;
  const opt = (key, value, label) => html`<button type="button" aria-pressed="${String(p[key] === value)}" data-act="pref" data-key="${key}" data-value="${value}">${label}</button>`;
  return html`<div class="demo">
    <div class="field"><span class="label">World</span><div class="seg" role="group" aria-label="World">${raw(opt('scenario', 'launch', 'Launch week'))}${raw(opt('scenario', 'busy', 'Busy'))}</div></div>
    <div class="field"><span class="label">View as</span><div class="seg" role="group" aria-label="View as">${raw(opt('viewAs', 'you', 'You'))}${raw(opt('viewAs', 'review', 'Under review'))}${raw(opt('viewAs', 'under16', 'Under 16'))}</div></div>
    <button type="button" class="btn btn-secondary btn-sm" data-act="reset">Start over</button>
  </div>`;
}

function shell(route) {
  const active = tabFor(route.name);
  const nav = TABS.map((t) => html`<li><a href="${t.href}" ${raw(active === t.id ? 'aria-current="page"' : '')}>${icon(t.icon, 22)}<span>${t.label}</span></a></li>`).join('');
  return html`
  <div class="proto-strip" role="note"><b>Prototype: simulated data</b><span>Clock ${localDayTime(api.clock())} your time</span></div>
  <div class="shell">
    <aside class="rail" aria-label="Prototype navigation">
      <div class="brand"><img src="assets/havoc-logo.png" alt="HAVOC" width="40" height="40"><b>RPG</b></div>
      <nav aria-label="Main"><ul>${raw(nav)}</ul></nav>
      ${raw(demoControls())}
    </aside>
    <main class="main" id="main" tabindex="-1">
      <div class="topbar">
        <img class="logo" src="assets/havoc-logo.png" alt="HAVOC" width="32" height="32">
        <span class="sim-tag">Simulated</span>
        <span class="spacer"></span>
        <button type="button" class="icon-btn" data-act="demo" aria-label="Demo controls">${icon('sliders', 22)}</button>
      </div>
      <div id="screen"></div>
    </main>
  </div>
  <nav class="tabbar" aria-label="Main"><ul>${raw(nav)}</ul></nav>`;
}

function render({ keepScroll = false } = {}) {
  const route = parseRoute();
  const changed = !current || current.name !== route.name || current.params.join('/') !== route.params.join('/');
  current = route;
  const y = window.scrollY;
  root.innerHTML = shell(route);
  const screen = SCREENS[route.name];
  document.getElementById('screen').innerHTML = screen.render(api, route.params, ctx);
  document.title = `${screen.title ? screen.title(api, route.params) : 'HAVOC'} | HAVOC RPG prototype`;
  if (screen.after) screen.after(api, route.params, ctx);
  if (keepScroll && !changed) window.scrollTo(0, y);
  else { window.scrollTo(0, 0); document.getElementById('main').focus({ preventScroll: true }); }
}

let toastTimer = 0;
/** The toast sits outside the re-rendered shell, so a render never wipes it. */
function toastEl() {
  let el = document.getElementById('toast');
  if (el) return el;
  el = document.createElement('div');
  el.className = 'toast';
  el.id = 'toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  document.body.append(el);
  return el;
}

function toast(message, bad = false) {
  if (!message) return;
  const el = toastEl();
  el.textContent = message;
  el.classList.toggle('bad', bad);
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
}

let lastFocus = null;
function openSheet(title, body, onOpen) {
  removeSheet(true);
  lastFocus = document.activeElement;
  // One history entry per open sheet, so the phone Back gesture closes the sheet first.
  if (!sheetEntry) { history.pushState({ rpgSheet: true }, '', location.href); sheetEntry = true; }
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.dataset.act = 'close-sheet';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', title);
  sheet.innerHTML = html`<div class="grab"></div><div class="sheet-head"><h2>${title}</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div><div class="sheet-body">${raw(body)}</div>`;
  document.body.append(scrim, sheet);
  requestAnimationFrame(() => { scrim.classList.add('is-on'); sheet.classList.add('is-on'); });
  const first = sheet.querySelector('input, select, textarea, button:not([data-act="close-sheet"])') || sheet.querySelector('button');
  setTimeout(() => first && first.focus(), 60);
  if (onOpen) onOpen(sheet);
}

let sheetEntry = false; // the sheet's history entry is on top
let skipPops = 0; // pops we caused ourselves
let pendingGo = null; // a navigation waiting for our own pop to finish

/** Takes the sheet off the screen. Leaves history alone. */
function removeSheet(instant = false) {
  const nodes = document.querySelectorAll('.sheet, .scrim');
  if (!nodes.length) return;
  nodes.forEach((n) => n.classList.remove('is-on'));
  setTimeout(() => nodes.forEach((n) => n.remove()), instant ? 0 : 320);
  if (instant) return;
  if (lastFocus && lastFocus !== document.body && document.contains(lastFocus)) lastFocus.focus();
  else document.getElementById('main')?.focus({ preventScroll: true });
}

/** Closes the sheet and drops its history entry. */
function closeSheet(instant = false) {
  removeSheet(instant);
  if (!sheetEntry) return;
  sheetEntry = false;
  skipPops += 1;
  history.back();
}

function go(hash) {
  if (skipPops) pendingGo = hash;
  else location.hash = hash;
}

/** The reward moment: plays once per claim. Missing it loses nothing. */
let momentReturn = null;
function moment({ kicker, number, stat, line, rewardsLink = true }) {
  momentReturn = document.activeElement;
  const el = document.createElement('div');
  el.className = 'moment';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `${kicker}: ${number} ${stat}`);
  el.innerHTML = html`<div class="beam" aria-hidden="true"></div><div class="m-body">
    <p class="m-kicker">${kicker}</p><span class="m-num">${number}</span><span class="m-stat">${stat}</span>
    <p class="m-line">${line}</p>
    <div class="btn-row">${raw(rewardsLink ? '<button type="button" class="btn btn-secondary" data-act="moment-rewards">See rewards</button>' : '')}<button type="button" class="btn btn-primary" data-act="moment-close">Done</button></div></div>`;
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-on')));
  setTimeout(() => el.querySelector('[data-act="moment-close"]').focus(), 400);
}

function closeMoment() {
  const el = document.querySelector('.moment');
  if (!el) return;
  el.classList.remove('is-on');
  setTimeout(() => el.remove(), 280);
  if (momentReturn && momentReturn !== document.body && document.contains(momentReturn)) momentReturn.focus();
  else document.getElementById('main')?.focus({ preventScroll: true });
}

/** Keeps Tab inside an open sheet or reward moment. */
function trapTab(e) {
  const box = document.querySelector('.moment') || document.querySelector('.sheet.is-on');
  if (!box) return;
  const items = [...box.querySelectorAll('a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea')].filter((n) => n.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/** Run an action on the fake backend, show its message, re-render. */
async function run(type, args, button) {
  if (busy) return { ok: false };
  busy = true;
  if (button) button.classList.add('is-busy');
  try {
    const res = await api.act(type, args);
    toast(res.message, !res.ok);
    if (res.ok) render({ keepScroll: true });
    return res;
  } catch (err) {
    toast('Something broke in the simulated backend. Try Start over.', true);
    console.warn('[rpg prototype]', err);
    return { ok: false };
  } finally {
    busy = false;
    if (button && document.contains(button)) button.classList.remove('is-busy');
  }
}

const ctx = { run, toast, openSheet, closeSheet, moment, render, go };

const SHELL_ACTIONS = {
  demo: () => openSheet('Demo controls', html`<p class="muted small">Switch the simulated world. Every number on every screen is made up.</p>${raw(demoControls())}<p class="tiny muted">Times use your time zone (${timeZoneName()}).</p>`),
  'close-sheet': () => closeSheet(),
  'moment-close': () => closeMoment(),
  'moment-rewards': () => { closeMoment(); go('#/rewards'); },
  pref: async (el) => {
    closeSheet(true);
    await api.setPrefs({ [el.dataset.key]: el.dataset.value });
    render({ keepScroll: true });
    toast(el.dataset.key === 'scenario' ? `World: ${el.textContent}.` : `Viewing as: ${el.textContent}.`);
  },
  reset: async () => { closeSheet(true); await api.reset(); render(); toast('Started over.'); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !api) return;
  const name = el.dataset.act;
  const screen = SCREENS[current?.name];
  const handler = SHELL_ACTIONS[name] || screen?.actions?.[name] || SHARED_ACTIONS[name];
  if (!handler) return;
  e.preventDefault();
  handler(el, api, ctx);
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form || !api) return;
  e.preventDefault();
  const screen = SCREENS[current?.name];
  const handler = screen?.forms?.[form.dataset.form] || inspect.forms?.[form.dataset.form];
  if (handler) handler(form, api, ctx);
});

document.addEventListener('input', (e) => {
  const screen = SCREENS[current?.name];
  const el = e.target.closest('[data-input]');
  if (el && screen?.inputs?.[el.dataset.input]) screen.inputs[el.dataset.input](el, api, ctx);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { trapTab(e); return; }
  if (e.key !== 'Escape') return;
  if (document.querySelector('.moment')) closeMoment();
  else closeSheet();
});

window.addEventListener('popstate', () => {
  if (skipPops) {
    skipPops -= 1;
    if (!skipPops && pendingGo) { const next = pendingGo; pendingGo = null; location.hash = next; }
    return;
  }
  if (sheetEntry && !history.state?.rpgSheet) { sheetEntry = false; removeSheet(); }
});

// A link followed from inside a sheet leaves the sheet entry behind it in history: that is fine.
window.addEventListener('hashchange', () => { if (skipPops) return; sheetEntry = false; removeSheet(true); render(); });

async function boot() {
  try {
    api = await createBackend({
      sampleUrl: '../../contracts/examples/assessment-result.example.json',
      rewardsUrl: '../../contracts/examples/ecosystem-reward.example.json',
    });
    window.__rpg = api; // for testing in the console only
    render();
  } catch (err) {
    root.innerHTML = html`<div class="loading" role="alert"><div><p>Could not start the prototype.</p><p class="small">${err.message}. Open it through the local server from the repo root.</p></div></div>`;
  }
}

boot();
