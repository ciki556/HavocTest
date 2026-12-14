/* Vault (rule 75.1): sealed drops, the 10-bar, the shelf, this week, the Odds link.
   No timers, no countdowns, no expiry (rule 21). */

import { icon, esc } from '../ui.js';
import { renderSealed, renderOutline } from '../cards.js';
import { sealed, barStatus, weekSummary, weekOf, weekDays, formatDay } from '../engine/drops-engine.js';
import { sourceName } from '../subjects.js';
import { topBar, bindTop, bindGo, shelfHtml, setsSummary, SET_NAMES } from './common.js';

function sealedHtml(engine) {
  const list = sealed(engine);
  if (!list.length && !engine.drops.length) {
    return '<div class="vault-empty">' + renderOutline(150) + '<p>Your first drop comes after a workout, or a day with sleep, water and one more task logged.</p></div>';
  }
  if (!list.length) {
    return '<div class="vault-empty">' + renderOutline(150) + '<p>Nothing sealed. Drops wait here until you open them. They never expire.</p></div>';
  }
  const [first, ...rest] = list;
  const more = rest.map((d) => '<button class="vault-more" data-go="open/' + d.id + '" aria-label="Open ' + esc(sourceName(d.kind)) + '">' + renderSealed(d, { width: 86 }) + '</button>').join('');
  return '<div class="vault-sealed"><button class="vault-first" data-go="open/' + first.id + '" aria-label="Open ' + esc(sourceName(first.kind)) + '">' + renderSealed(first, { width: 170 }) +
    '<span class="vault-first-cap"><b>' + esc(sourceName(first.kind)) + '</b><span>' + formatDay(first.day) + ' · tap to open</span></span></button>' +
    (more ? '<div class="vault-rest">' + more + '</div>' : '') + '</div>';
}

function barHtml(engine) {
  const b = barStatus(engine);
  let segs = '';
  for (let i = 0; i < b.every; i += 1) segs += '<i class="' + (i < b.count ? 'is-on' : i === b.count ? 'is-next' : '') + '"></i>';
  return '<div class="block"><div class="split"><p class="eyebrow">The bar</p><b class="num">' + b.count + ' of ' + b.every + '</b></div>' +
    '<div class="bar10" role="img" aria-label="' + b.count + ' of ' + b.every + '">' + segs + '</div>' +
    '<p class="small">' + (b.nextIsRare ? 'Your next drop is Rare or better.' : 'Every 10th drop is Rare or better. Any Rare or better starts it again.') + ' <button class="link" data-go="odds">Odds</button></p></div>';
}

function weekHtml(engine) {
  const week = weekOf(engine.today);
  const sum = weekSummary(engine, week);
  const days = weekDays(week).map(({ name, day }) => {
    const d = engine.drops.find((x) => x.key === 'day|' + day && x.status !== 'withdrawn');
    const mark = d ? (d.kind === 'training' ? 'T' : 'H') : day > engine.today ? '' : '–';
    const cls = d ? (d.kind === 'training' ? 'is-t' : 'is-h') : '';
    return '<li class="' + cls + (day === engine.today ? ' is-today' : '') + '"><span>' + name[0] + '</span><b>' + mark + '</b></li>';
  }).join('');
  return '<div class="block"><div class="split"><p class="eyebrow is-muted">This week</p><b class="num">' + sum.rolled + ' of 7 drops</b></div>' +
    '<ul class="wk">' + days + '</ul><p class="small">T training drop, H habit drop. At most 3 training drops and 7 drops a week. Rest days count too.</p></div>';
}

export function render(app) {
  const engine = app.engine();
  const sets = setsSummary(engine, app.ctx);
  const setLine = sets.map((s) => SET_NAMES[s.set] + ' ' + s.have + '/' + s.total).join(' · ');
  return topBar(app, { title: 'Vault', face: false }) +
    '<div class="block">' + sealedHtml(engine) + '</div>' +
    barHtml(engine) +
    '<div class="block"><div class="split"><p class="eyebrow is-muted">Your shelf</p><button class="link" data-go="customise">Change</button></div>' + shelfHtml(app, 100) + '</div>' +
    weekHtml(engine) +
    '<div class="block"><div class="rows">' +
    '<button class="row" data-go="collection"><span class="row-text"><b>Collection</b><span>' + esc(setLine) + '</span></span><span class="row-end">' + icon('chev') + '</span></button>' +
    '<button class="row" data-go="history"><span class="row-text"><b>Drop history</b><span>' + engine.drops.length + ' drops this season</span></span><span class="row-end">' + icon('chev') + '</span></button>' +
    '<button class="row" data-go="odds"><span class="row-text"><b>Odds</b><span>The chances, in plain words</span></span><span class="row-end">' + icon('chev') + '</span></button>' +
    '<button class="row" data-go="swap"><span class="row-text"><b>Swap</b><span>Parked. Not in the first version.</span></span><span class="row-end">' + icon('chev') + '</span></button>' +
    '</div></div>';
}

export function bind(root, app) {
  bindTop(root, app);
  bindGo(root, app);
}
