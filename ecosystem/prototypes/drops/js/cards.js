/* One card renderer, three styles (Drops verdict, rules 60 to 64).
     floodlight  the subject under one lamp; the print is the lamp shape and the floor pool
     spec        Spec Sheet: off-white race number, one big figure, stamped code and notches
     twoink      Two-Ink Print: amber and rival-blue halftone, flat colour, foil stamp at Legendary
   Every card prints the print word and 1 to 5 notches, so it reads at 72 px and without colour.
   renderCard(card, { style, width, count }) returns an HTML string. */

import { PRINT_INFO } from './rules.js';
import { glyph } from './glyphs.js';
import { describe, setLabel, DEFAULT_STYLE, LOGO } from './subjects.js';
import { formatSerial } from './engine/collection.js';

export const STYLES = Object.freeze([
  { id: 'floodlight', name: 'Floodlight' },
  { id: 'spec', name: 'Spec Sheet' },
  { id: 'twoink', name: 'Two-Ink Print' }
]);

const MINI_WIDTH = 100;
let uid = 0;

export function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function styleFor(card, choice) {
  if (choice && choice !== 'auto') return choice;
  return DEFAULT_STYLE[card.set] || 'floodlight';
}

export function notches(print) {
  const n = (PRINT_INFO[print] || PRINT_INFO.common).notches;
  let out = '<span class="cd-notches" aria-hidden="true">';
  for (let i = 1; i <= 5; i += 1) out += '<i class="' + (i <= n ? 'is-on' : '') + '"></i>';
  return out + '</span>';
}

function serialText(card) {
  if (card.set === 'moment') return '#1 of 1';
  return card.serial ? formatSerial(card.serial) : 'Sealed';
}

/* ---------- Floodlight ---------- */

const LAMPS = {
  common: { spread: 44, tone: 'var(--text)', edge: null, second: null, alpha: 0.2 },
  rare: { spread: 38, tone: 'var(--text)', edge: 'var(--you)', second: null, alpha: 0.18 },
  epic: { spread: 20, tone: 'var(--you)', edge: null, second: null, alpha: 0.36 },
  legendary: { spread: 24, tone: 'var(--you)', edge: null, second: 'side', alpha: 0.4 },
  mythic: { spread: 30, tone: 'var(--you)', edge: null, second: 'duel', alpha: 0.42 }
};

function beam(id, x, top, spread, floorX, tone, alpha) {
  return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" style="stop-color:' + tone + ';stop-opacity:' + alpha + '"/>' +
    '<stop offset="1" style="stop-color:' + tone + ';stop-opacity:0.02"/></linearGradient>' +
    '<polygon points="' + (x - 3) + ',' + top + ' ' + (x + 3) + ',' + top + ' ' + (floorX + spread) + ',100 ' + (floorX - spread) + ',100" fill="url(#' + id + ')"/>';
}

function pool(cx, rx, tone, alpha) {
  return '<ellipse cx="' + cx + '" cy="100" rx="' + rx + '" ry="' + (rx / 6).toFixed(1) + '" style="fill:' + tone + ';opacity:' + alpha + '"/>';
}

function lampHead(x, y, tone) {
  return '<rect x="' + (x - 6) + '" y="' + (y - 3) + '" width="12" height="3" rx="1" fill="#1b1c20"/><rect x="' + (x - 4) + '" y="' + y + '" width="8" height="1.4" style="fill:' + tone + '"/>';
}

function floodScene(card, info) {
  const p = LAMPS[card.print] || LAMPS.common;
  const id = 'fl' + (uid += 1);
  let svg = '<svg class="cd-scene" viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">';
  svg += '<rect width="100" height="140" fill="#050506"/><rect y="100" width="100" height="40" fill="#0b0b0d"/>';
  if (p.second === 'duel') {
    svg += beam(id + 'a', 18, 6, p.spread, 44, 'var(--you)', p.alpha) + beam(id + 'b', 82, 6, p.spread, 56, 'var(--them)', p.alpha);
    svg += pool(44, p.spread, 'var(--you)', 0.35) + pool(56, p.spread, 'var(--them)', 0.3);
    svg += lampHead(18, 6, 'var(--you)') + lampHead(82, 6, 'var(--them)');
  } else {
    svg += beam(id, 50, 8, p.spread, 50, p.tone, p.alpha);
    if (p.edge) {
      svg += '<line x1="47" y1="8" x2="' + (50 - p.spread) + '" y2="100" style="stroke:' + p.edge + '" stroke-width=".8" opacity=".85"/>';
      svg += '<line x1="53" y1="8" x2="' + (50 + p.spread) + '" y2="100" style="stroke:' + p.edge + '" stroke-width=".8" opacity=".85"/>';
    }
    if (p.second === 'side') {
      svg += beam(id + 's', 92, 14, 14, 66, 'var(--them)', 0.3) + lampHead(92, 14, 'var(--them)');
    }
    svg += pool(50, p.spread * 0.9, p.tone, card.print === 'common' ? 0.16 : 0.3) + lampHead(50, 8, p.tone);
  }
  svg += '</svg>';
  return svg + floodSubject(card, info);
}

function floodSubject(card, info) {
  if (info.img) return '<img class="cd-subject is-img" src="' + esc(info.img) + '" alt="" loading="lazy">';
  if (info.logo) return '<img class="cd-subject is-logo" src="' + esc(LOGO) + '" alt="" loading="lazy">';
  if (info.number) return '<span class="cd-subject is-number" aria-hidden="true">' + esc(info.number) + '</span>';
  return '<span class="cd-subject is-glyph" aria-hidden="true"><span class="rim">' + glyph(info.glyph) + '</span><span class="body">' + glyph(info.glyph) + '</span></span>';
}

function floodlight(card, info) {
  return floodScene(card, info) +
    '<div class="cd-top"><span class="cd-set">' + esc(setLabel(card.set)) + '</span>' + notches(card.print) + '</div>' +
    '<div class="cd-foot"><b class="cd-name">' + esc(info.short) + '</b>' +
    '<div class="cd-meta"><span class="cd-print">' + esc(PRINT_INFO[card.print].word) + '</span><span class="cd-serial">' + esc(card.season) + ' · ' + esc(serialText(card)) + '</span></div></div>';
}

/* ---------- Spec Sheet ---------- */

function figureSize(figure) {
  const n = String(figure).length;
  return n > 9 ? 'is-longer' : n > 6 ? 'is-long' : '';
}

function specFigure(card, info) {
  if (card.set === 'rival') {
    return '<div class="sp-rival"><span class="is-you">' + esc(info.you) + '</span><b>' + esc(info.figure) + '</b><span class="is-them">' + esc(info.them) + '</span></div>';
  }
  const img = info.img ? '<img class="sp-rank" src="' + esc(info.img) + '" alt="" loading="lazy">' : '';
  const glyphPart = !info.img && info.glyph && card.set !== 'moment' ? '<span class="sp-glyph">' + glyph(info.glyph) + '</span>' : '';
  return '<div class="sp-figure">' + img + glyphPart + '<b class="' + figureSize(info.figure) + '">' + esc(info.figure) + '</b></div>';
}

function spec(card, info) {
  const pi = PRINT_INFO[card.print];
  return '<div class="sp-band"><span>' + esc(setLabel(card.set)) + '</span><span>' + esc(card.season) + '</span></div>' +
    '<span class="sp-pin is-l" aria-hidden="true"></span><span class="sp-pin is-r" aria-hidden="true"></span>' +
    '<div class="sp-punch" aria-hidden="true">' + Array.from({ length: pi.notches }, () => '<i></i>').join('') + '</div>' +
    specFigure(card, info) +
    '<div class="sp-name"><b class="cd-name">' + esc(info.short) + '</b><span>' + esc(info.date || info.sub) + '</span></div>' +
    '<div class="sp-foot"><span class="sp-stamp" aria-hidden="true">' + pi.code + '</span>' +
    '<span class="cd-print">' + esc(pi.word) + '</span><span class="cd-serial">' + esc(serialText(card)) + '</span></div>';
}

/* ---------- Two-Ink Print ---------- */

function twoInk(card, info) {
  const id = 'ti' + (uid += 1);
  const inks = card.print === 'common' ? 1 : 2;
  const pi = PRINT_INFO[card.print];
  let svg = '<svg class="cd-scene" viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>' +
    '<pattern id="' + id + 'a" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><circle cx="1.6" cy="1.6" r="1.15" style="fill:var(--you)"/></pattern>' +
    '<pattern id="' + id + 'b" width="2.6" height="2.6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="1.3" cy="1.3" r=".8" style="fill:var(--them)"/></pattern>' +
    '</defs><rect width="100" height="140" fill="#EFE8DA"/>' +
    '<circle cx="50" cy="56" r="34" fill="url(#' + id + 'a)"/>';
  if (inks > 1) svg += '<path d="M8 96 L92 64 L92 104 L8 120 Z" fill="url(#' + id + 'b)" opacity=".95"/>';
  if (card.print === 'mythic') svg += '<circle cx="62" cy="44" r="16" style="fill:var(--them)" opacity=".9"/>';
  svg += '</svg>';
  const subject = info.img ? '<img class="cd-subject is-img" src="' + esc(info.img) + '" alt="" loading="lazy">'
    : info.number ? '<span class="cd-subject is-number">' + esc(info.number) + '</span>'
      : '<span class="cd-subject is-glyph">' + glyph(info.glyph || 'moment') + '</span>';
  const foil = card.print === 'legendary' || card.print === 'mythic' ? ' is-foil' : '';
  return svg + subject +
    '<div class="cd-top"><span class="cd-set">' + esc(setLabel(card.set)) + '</span>' + notches(card.print) + '</div>' +
    '<div class="cd-foot"><b class="cd-name' + foil + '">' + esc(info.short) + '</b>' +
    '<div class="cd-meta"><span class="cd-print">' + esc(pi.word) + '</span><span class="cd-serial">' + esc(card.season) + ' · ' + esc(serialText(card)) + '</span></div></div>';
}

const RENDER = { floodlight, spec, twoink: twoInk };

export function renderCard(card, opts) {
  const o = opts || {};
  const style = styleFor(card, o.style);
  const info = describe(card);
  const width = o.width || 160;
  const pi = PRINT_INFO[card.print] || PRINT_INFO.common;
  const label = info.name + ', ' + pi.word + ' print, ' + serialText(card) + (o.count > 1 ? ', ' + o.count + ' copies' : '');
  const count = o.count > 1 ? '<span class="cd-count" aria-hidden="true">×' + o.count + '</span>' : '';
  const cls = 'cd is-' + style + ' p-' + card.print + (width <= MINI_WIDTH ? ' is-mini' : '') + (o.extraClass ? ' ' + o.extraClass : '');
  return '<div class="' + cls + '" style="--w:' + width + 'px" role="img" aria-label="' + esc(label) + '">' +
    '<div class="cd-face">' + RENDER[style](card, info) + '</div>' + count + '</div>';
}

/* The back of a card (Card detail flip). lines: [{ label, value }] */
export function renderBack(card, lines, opts) {
  const o = opts || {};
  const info = describe(card);
  const pi = PRINT_INFO[card.print];
  const rows = lines.map((l) => '<div class="cb-row"><span>' + esc(l.label) + '</span><b>' + esc(l.value) + '</b></div>').join('');
  return '<div class="cd cb p-' + card.print + '" style="--w:' + (o.width || 160) + 'px"><div class="cd-face">' +
    '<div class="cb-head"><span class="cd-set">' + esc(setLabel(card.set)) + ' · ' + esc(card.season) + '</span>' + notches(card.print) + '</div>' +
    '<b class="cb-name">' + esc(info.name) + '</b><span class="cb-print">' + esc(pi.word) + ' print</span>' +
    '<p class="cb-lore">' + esc(info.lore) + '</p>' + rows +
    '<img class="cb-logo" src="' + esc(LOGO) + '" alt="" loading="lazy"></div></div>';
}

/* A sealed drop, drawn as a slab with the logo stamp. kind picks the small label. */
export function renderSealed(drop, opts) {
  const o = opts || {};
  const width = o.width || 120;
  const label = { training: 'Training', habit: 'Habit', weekly: 'Weekly', moment: 'Moment', rank: 'Rank', rival: 'Rival', mythic: 'Mythic' }[drop.kind] || 'Drop';
  return '<div class="sealed' + (drop.rolled ? '' : ' is-earned') + (width <= MINI_WIDTH ? ' is-mini' : '') + '" style="--w:' + width + 'px" aria-hidden="true">' +
    '<span class="sl-band"></span><img class="sl-logo" src="' + esc(LOGO) + '" alt=""><span class="sl-kind">' + esc(label) + '</span></div>';
}

export function renderOutline(width) {
  return '<div class="sealed is-outline" style="--w:' + (width || 120) + 'px" aria-hidden="true"></div>';
}
