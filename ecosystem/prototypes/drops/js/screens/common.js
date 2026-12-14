/* Parts several screens share: the top bar, the shelf, the style switch, unlocks. */

import { icon, esc } from '../ui.js';
import { renderCard, renderOutline, STYLES } from '../cards.js';
import { unlocks, setProgress, SET_IDS, copies } from '../engine/drops-engine.js';
import { SET_REWARDS, NAMEPLATES } from '../../data/catalogue.js';
import { RANKS } from '../rules.js';

export const SET_NAMES = { lift: 'Lift', habit: 'Habit', season: 'Season 2027', rank: 'Rank' };

export function topBar(app, { title, back = true, face = true }) {
  const n = app.sealedCount();
  const faceBtn = face
    ? '<button class="face-btn" data-go-vault aria-label="Vault, ' + n + ' sealed">' + (n ? '<span class="count-badge num">' + n + '</span>' : '') + '</button>'
    : '';
  return '<header class="top">' + (back ? '<button class="icon-btn" data-back aria-label="Back">' + icon('back') + '</button>' : '') +
    '<h1>' + esc(title) + '</h1>' + faceBtn + '</header>';
}

export function bindTop(root, app) {
  const b = root.querySelector('[data-back]');
  if (b) b.addEventListener('click', () => app.back());
  const f = root.querySelector('[data-go-vault]');
  if (f) f.addEventListener('click', () => app.go('vault'));
}

export function bindGo(root, app) {
  root.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => app.go(el.dataset.go)));
}

export function allUnlocks(engine, ctx) {
  return unlocks(engine, ctx.catalogue, SET_REWARDS, RANKS);
}

export function shelfCards(app) {
  const { engine, loadout } = app.store.get();
  return loadout.shelf.map((id) => engine.cards.find((c) => c.id === id)).filter(Boolean);
}

export function shelfHtml(app, width) {
  const style = app.store.get().prefs.style;
  const cards = shelfCards(app);
  const slots = [0, 1, 2].map((i) => (cards[i] ? '<button class="shelf-slot" data-go="card/' + cards[i].id + '" aria-label="Open shelf card">' + renderCard(cards[i], { style, width }) + '</button>' : '<div class="shelf-slot is-empty">' + renderOutline(width) + '<span>Empty</span></div>'));
  return '<div class="shelf">' + slots.join('') + '</div>';
}

export function styleSeg(app) {
  const current = app.store.get().prefs.style;
  const opts = [{ id: 'auto', name: 'Default' }, ...STYLES.map((s) => ({ id: s.id, name: s.id === 'twoink' ? 'Two-Ink' : s.id === 'spec' ? 'Spec' : s.name }))];
  return '<div class="seg" role="group" aria-label="Card style">' +
    opts.map((o) => '<button data-style="' + o.id + '" aria-pressed="' + (o.id === current) + '">' + esc(o.name) + '</button>').join('') + '</div>';
}

export function bindStyleSeg(root, app) {
  root.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
    app.setPart('prefs', (p) => ({ ...p, style: b.dataset.style }));
    app.rerender();
  }));
}

export function setsSummary(engine, ctx) {
  return SET_IDS.map((set) => setProgress(engine, ctx.catalogue, set, set === 'season' ? engine.season : undefined));
}

export function copyCount(engine, card) {
  return card.earned ? 1 : copies(engine, card).length;
}

export function nameplateColour(plate) {
  return plate ? NAMEPLATES[plate.replace('plate-', '')] : null;
}
