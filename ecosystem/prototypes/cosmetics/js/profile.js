/* The profile card at three sizes (cosmetics.md section 3), and small item thumbnails.
   It only draws what it is given: the caller resolves the loadout through the engine first,
   so nothing un-owned can show. Returns HTML strings; all text goes through esc(). */

import { itemById, partsForSize } from './engine/entitlements.js';
import { SLOT_NAMES } from './engine/rules.js';
import { RANK_NAMES } from '../../drops/data/catalogue.js';

export const RANK_IMG = (rank) => '../../../photos/ranks/' + rank + '-sm.png';
export const LOGO = '../../../photos/havoc-logo.png';

export function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function icon(name, cls) {
  return typeof window !== 'undefined' && window.FL_ICON ? window.FL_ICON(name, cls) : '';
}

/* ISO date (YYYY-MM-DD) as DD/MM/YYYY, the app's date style. */
export function fmtDate(iso) {
  const [y, m, d] = String(iso || '').split('-');
  return d && m && y ? d + '/' + m + '/' + y : '';
}

/* ---------- art pieces ---------- */
export function bgHtml(item) {
  const a = (item && item.art) || {};
  if (a.scene) {
    return '<span class="pf-scene" aria-hidden="true" data-scene="' + esc(a.scene.prop) + '" data-tone="' + esc(a.scene.tone) + '"' +
      (a.scene.lx != null ? ' data-lx="' + a.scene.lx + '"' : '') + ' data-dim="' + (a.scene.dim || 0) + '"></span>';
  }
  if (a.studio) return '<span class="bg-studio is-' + esc(a.studio) + '" aria-hidden="true"></span>';
  if (a.banner) return '<span class="bg-banner is-' + esc(a.banner) + '" aria-hidden="true"><span>' + esc(item.name.replace(' banner', '')) + '</span></span>';
  return '<span class="bg-studio bg-plain-night" aria-hidden="true"></span>';
}

export function fxHtml(item) {
  if (!item || !item.art || !item.art.effect) return '';
  return '<span class="fx fx-' + esc(item.art.effect) + '" aria-hidden="true">' + '<i></i>'.repeat(item.art.effect === 'ember' ? 6 : 1) + '</span>';
}

function frameClass(item) {
  return 'frame-' + ((item && item.art && item.art.frame) || 'plain');
}

function nameClass(item) {
  return item && item.art && item.art.name && item.art.name !== 'plain' ? ' ns-' + item.art.name : '';
}

function avatarHtml(person, frame, size) {
  return '<span class="pf-av ' + frameClass(frame) + '" style="--av:' + size + 'px"><span class="k-av is-you" style="--av:' + (size - 10) + 'px" aria-hidden="true">' + esc(person.initial) + '</span></span>';
}

/* For an item you do not have yet: say how it is got, never just "locked". */
export function lockMark(item) {
  if (item.acquire === 'shop') return '<span class="mark mark-shop">Shop</span>';
  if (item.acquire === 'premium') return '<span class="mark mark-premium">Premium</span>';
  return '<span class="mark mark-lock">' + icon('lock') + 'Earn it</span>';
}

export function markHtml(entry) {
  if (!entry) return '<span class="mark mark-lock">' + icon('lock') + 'Locked</span>';
  if (entry.held) return '<span class="mark mark-held">Under review</span>';
  if (entry.earnedMark) return '<span class="mark mark-earned">Earned</span>';
  if (entry.via === 'shop') return '<span class="mark mark-shop">Shop</span>';
  if (entry.via === 'premium') return '<span class="mark mark-premium">' + (entry.trial ? 'Trial preview' : 'Premium') + '</span>';
  return '<span class="mark mark-starter">Starter</span>';
}

/* ---------- the card ----------
   view: { person, loadout (resolved), pins, entryOf(itemId) -> owned entry or null }
   opts: { size: 'full' | 'row' | 'tiny', parts: true (list each piece and its mark), still, pos } */
export function profileCard(catalogue, view, opts) {
  const o = opts || {};
  const size = o.size || 'full';
  const l = partsForSize(view.loadout, size);
  const get = (part) => (l[part] ? itemById(catalogue, l[part]) : null);
  const bg = get('background');
  const frame = get('frame');
  const title = get('title');
  const ns = get('nameStyle');
  const fx = get('effect');
  const plate = get('plate');
  const colour = plate ? ' style="color:' + esc(plate.art.colour) + '"' : '';
  const rankLine = '<span class="pf-rank"><img src="' + RANK_IMG(view.person.rank) + '" alt="" width="20" height="20"> ' + esc(RANK_NAMES[view.person.rank]) + (size === 'tiny' ? '' : ' · ' + esc(view.person.handle)) + '</span>';
  const still = o.still ? ' is-still' : '';

  if (size === 'tiny') {
    return '<div class="pf is-tiny" aria-label="' + esc(view.person.name) + ', board row">' + (o.pos ? '<span class="pf-pos">' + o.pos + '</span>' : '') +
      avatarHtml(view.person, frame, 30) + '<b class="pf-name' + nameClass(ns) + '"' + colour + '>' + esc(view.person.name) + '</b>' + rankLine + '</div>';
  }
  if (size === 'row') {
    const earned = Object.values(view.loadout).filter(Boolean).map((id) => view.entryOf(id)).find((e) => e && e.earnedMark);
    return '<div class="pf is-row" aria-label="' + esc(view.person.name) + ', feed row">' + avatarHtml(view.person, frame, 44) +
      '<span class="pf-who"><b class="pf-name' + nameClass(ns) + '"' + colour + '>' + esc(view.person.name) + '</b>' + rankLine + '</span>' +
      (earned ? '<span class="mark mark-earned">Earned</span>' : '') + '</div>';
  }

  const badges = (view.pins || []).map((id) => itemById(catalogue, id)).filter(Boolean)
    .map((b) => '<li class="pf-badge">' + icon(b.art.icon) + esc(b.name) + '</li>').join('');
  const parts = o.parts ? '<ul class="pf-parts" aria-label="What this profile wears">' +
    ['background', 'frame', 'nameStyle', 'plate', 'title', 'effect'].filter((p) => l[p]).map((p) => {
      const it = get(p);
      return '<li><span class="pf-part-name">' + esc(p === 'plate' ? 'Colour' : SLOT_NAMES[p]) + ': <b>' + esc(it.name) + '</b></span>' + (view.entryOf(it.id) ? markHtml(view.entryOf(it.id)) : '<span class="mark mark-lock">' + icon('eye') + 'Trying on</span>') + '</li>';
    }).join('') + '</ul>' : '';
  return '<article class="pf is-full' + still + '" aria-label="Profile of ' + esc(view.person.name) + '">' +
    '<div class="pf-bg">' + bgHtml(bg) + fxHtml(fx) + '</div>' +
    '<div class="pf-id">' + avatarHtml(view.person, frame, 72) +
    '<div class="pf-plate"><b class="pf-name' + nameClass(ns) + '"' + colour + '>' + esc(view.person.name) + '</b>' +
    '<span class="pf-title' + (title ? '' : ' is-none') + '">' + esc(title ? title.name : 'No title') + '</span>' + rankLine + '</div></div>' +
    (badges ? '<ul class="pf-badges" aria-label="Pinned badges">' + badges + '</ul>' : '') + parts + '</article>';
}

/* ---------- a small picture of one item, for option tiles ---------- */
export function thumbHtml(item, person) {
  if (!item) return '<span class="th th-none" aria-hidden="true">None</span>';
  const p = person || { initial: 'M' };
  switch (item.slot) {
    case 'background': return '<span class="th th-bg" aria-hidden="true">' + bgHtml(item) + '</span>';
    case 'effect': return '<span class="th th-bg" aria-hidden="true"><span class="bg-studio bg-plain-night"></span>' + fxHtml(item) + '</span>';
    case 'frame': return '<span class="th th-frame" aria-hidden="true">' + avatarHtml(p, item, 48) + '</span>';
    case 'nameStyle': return '<span class="th th-name" aria-hidden="true"><b class="pf-name' + nameClass(item) + '">Aa</b></span>';
    case 'plate': return '<span class="th th-name" aria-hidden="true"><b class="pf-name" style="color:' + esc(item.art.colour) + '">Aa</b></span>';
    case 'badge': return '<span class="th th-badge" aria-hidden="true">' + icon(item.art.icon, 'ic-lg') + '</span>';
    default: return '<span class="th th-title" aria-hidden="true">' + esc(item.name) + '</span>';
  }
}
