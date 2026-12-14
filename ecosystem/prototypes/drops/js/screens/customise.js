/* Customise (rule 75.5): frame, title, banner, nameplate colour and 3 shelf cards, with a
   live profile preview. Saved in this browser (localStorage). Locked items say how to get
   them. Accessories come only from sets, Mythics and ranks (rule 47). */

import { esc, icon } from '../ui.js';
import { renderCard } from '../cards.js';
import { stacks, PRINTS } from '../engine/drops-engine.js';
import { SET_REWARDS, MYTHICS, NAMEPLATES, RANK_NAMES } from '../../data/catalogue.js';
import { RANKS } from '../rules.js';
import { topBar, bindTop, allUnlocks } from './common.js';
import { profilePreview } from './profile-preview.js';

const SHELF_SLOTS = 3;
const SET_HINT = { lift: 'Complete the Lift set', habit: 'Complete the Habit set', season: 'Complete Season 2027', rank: 'Complete the Rank set' };

function option(part, id, label, on, locked, hint, swatch) {
  return '<button class="opt' + (on ? ' is-on' : '') + (locked ? ' is-locked' : '') + '" data-part="' + part + '" data-id="' + esc(id || '') + '"' + (locked ? ' aria-disabled="true"' : '') + ' aria-pressed="' + on + '">' +
    (swatch || '') + '<span class="opt-text"><b>' + esc(label) + '</b>' + (hint ? '<span>' + esc(hint) + '</span>' : '') + '</span>' +
    '<span class="opt-end">' + (locked ? icon('lock') : on ? icon('check') : '') + '</span></button>';
}

function group(title, body) {
  return '<section class="block"><p class="eyebrow is-muted">' + esc(title) + '</p><div class="opts">' + body + '</div></section>';
}

function setOptions(part, unlocked, current) {
  const none = option(part, '', 'None', !current, false);
  return none + Object.entries(SET_REWARDS).map(([set, r]) => {
    const id = part === 'frame' ? r.frame : 'title-' + set;
    const has = unlocked.some((x) => x.id === id);
    const swatch = part === 'frame' ? '<span class="pv-av mini frame-' + r.frame + '"></span>' : '';
    return option(part, id, part === 'frame' ? r.frameName : r.title, has && current === id, !has, has ? 'From the ' + set + ' set' : SET_HINT[set], swatch);
  }).join('');
}

function bannerOptions(unlocked, current) {
  return option('banner', '', 'None', !current, false) + MYTHICS.map((m) => {
    const id = 'banner-' + m.id;
    const has = unlocked.some((b) => b.id === id);
    return option('banner', id, m.banner, has && current === id, !has, has ? 'From a Mythic card' : m.how, '<span class="ban-swatch is-' + id + '"></span>');
  }).join('');
}

function plateOptions(unlocked, current) {
  return option('plate', '', 'Default', !current, false) + RANKS.map((rank) => {
    const id = 'plate-' + rank;
    const has = unlocked.some((p) => p.id === id);
    return option('plate', id, RANK_NAMES[rank], has && current === id, !has, has ? 'From your Rank card' : 'Reach ' + RANK_NAMES[rank], '<span class="plate-swatch" style="background:' + NAMEPLATES[rank] + '"></span>');
  }).join('');
}

function shelfPicker(app) {
  const { engine, loadout, prefs } = app.store.get();
  const best = new Map();
  for (const st of stacks(engine)) {
    const key = st.subject + st.season;
    const prev = best.get(key);
    if (!prev || PRINTS.indexOf(st.print) > PRINTS.indexOf(prev.print)) best.set(key, st);
  }
  const list = [...best.values()].sort((a, b) => PRINTS.indexOf(b.print) - PRINTS.indexOf(a.print));
  return '<section class="block"><div class="split"><p class="eyebrow is-muted">Shelf · pick 3</p><b class="num">' + loadout.shelf.length + ' of ' + SHELF_SLOTS + '</b></div>' +
    '<div class="col-grid is-tight">' + list.map((st) => {
      const id = st.cards[0].id;
      const pos = loadout.shelf.indexOf(id);
      return '<button class="col-tile pick' + (pos >= 0 ? ' is-on' : '') + '" data-shelf="' + id + '" aria-pressed="' + (pos >= 0) + '">' + renderCard(st.cards[0], { style: prefs.style, width: 80 }) + (pos >= 0 ? '<span class="pick-n">' + (pos + 1) + '</span>' : '') + '</button>';
    }).join('') + '</div></section>';
}

export function render(app) {
  const { engine, loadout } = app.store.get();
  const u = allUnlocks(engine, app.ctx);
  return topBar(app, { title: 'Customise' }) +
    '<div class="block cust-preview">' + profilePreview(app, { shelfWidth: 84 }) + '</div>' +
    '<p class="block small">Cosmetic only. Nothing here has stats or effects, and nothing changes RP, rank, streak or duels.</p>' +
    group('Frame', setOptions('frame', u.frames, loadout.frame)) +
    group('Title', setOptions('title', u.titles, loadout.title)) +
    group('Banner', bannerOptions(u.banners, loadout.banner)) +
    group('Nameplate colour', plateOptions(u.nameplates, loadout.plate)) +
    shelfPicker(app);
}

export function bind(root, app) {
  bindTop(root, app);
  root.querySelectorAll('[data-part]').forEach((b) => b.addEventListener('click', () => {
    if (b.getAttribute('aria-disabled') === 'true') { app.toast(b.querySelector('.opt-text span').textContent + ' to unlock this.'); return; }
    const part = b.dataset.part;
    app.setPart('loadout', (l) => ({ ...l, [part]: b.dataset.id || null }));
    app.rerender();
  }));
  root.querySelectorAll('[data-shelf]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.shelf;
    const shelf = app.store.get().loadout.shelf;
    if (!shelf.includes(id) && shelf.length >= SHELF_SLOTS) { app.toast('The shelf holds 3. Take one off first.'); return; }
    app.setPart('loadout', (l) => ({ ...l, shelf: shelf.includes(id) ? shelf.filter((x) => x !== id) : [...shelf, id] }));
    app.rerender();
  }));
}
