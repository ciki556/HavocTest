/* Card detail (rule 75.4): flip to the back, where it came from, serial, copies, lore.
   Fuse with a confirm sheet (rule 40). Moment cards get Share, a picture preview only. */

import { esc, icon } from '../ui.js';
import { renderCard, renderBack } from '../cards.js';
import { canFuse, fuse, copies, formatSerial, cardsOf, PRINTS } from '../engine/drops-engine.js';
import { describe, originLine, printWord, setLabel } from '../subjects.js';
import { topBar, bindTop, bindGo, styleSeg, bindStyleSeg } from './common.js';

const BIG_W = 260;

function backLines(app, card) {
  const engine = app.engine();
  const n = card.earned ? 1 : copies(engine, card).length;
  return [
    { label: 'From', value: originLine(card) },
    { label: 'Serial', value: card.set === 'moment' ? '#1 of 1' : formatSerial(card.serial) },
    { label: 'Copies', value: card.earned ? 'Earned, bound to you' : '×' + n + ' of this print' },
    { label: 'Season', value: card.season }
  ];
}

function fuseHtml(app, card) {
  const f = canFuse(app.engine(), card);
  if (f.ok) {
    return '<div class="fuse"><div><p class="eyebrow">Fuse</p><b>3 ' + esc(printWord(card.print)) + ' make 1 ' + esc(printWord(f.to)) + '</b><span>You have ' + f.have + '.</span></div>' +
      '<button class="btn is-primary" data-fuse>Fuse</button></div>';
  }
  return '<div class="fuse is-off"><div><p class="eyebrow is-muted">Fuse</p><span>' + esc(f.text) + '</span></div></div>';
}

function otherPrints(app, card) {
  const style = app.store.get().prefs.style;
  const mine = cardsOf(app.engine(), card.subject).filter((c) => c.id !== card.id);
  const byPrint = PRINTS.map((p) => mine.find((c) => c.print === p && c.season === card.season)).filter(Boolean);
  if (!byPrint.length) return '';
  return '<div class="block"><p class="eyebrow is-muted">Your other prints</p><div class="strip">' +
    byPrint.map((c) => '<button class="col-tile" data-go="card/' + c.id + '">' + renderCard(c, { style, width: 80 }) + '</button>').join('') + '</div></div>';
}

export function render(app, id) {
  const card = app.engine().cards.find((c) => c.id === id);
  if (!card) return topBar(app, { title: 'Card' }) + '<div class="block"><p class="lede">This card is not in your collection any more. It may have been fused.</p></div>';
  const info = describe(card);
  const style = app.store.get().prefs.style;
  const share = card.set === 'moment' ? '<button class="btn is-ghost is-block" data-share>Share</button>' : '';
  return topBar(app, { title: setLabel(card.set) + ' card' }) +
    '<div class="block"><div class="flip" data-flip-box><button class="flip-in" data-flip aria-label="Flip the card" aria-pressed="false">' +
    '<span class="flip-front">' + renderCard(card, { style, width: BIG_W }) + '</span>' +
    '<span class="flip-back">' + renderBack(card, backLines(app, card), { width: BIG_W }) + '</span></button></div>' +
    '<button class="link flip-hint" data-flip-link>' + icon('flip') + ' Flip to the back</button></div>' +
    '<div class="block">' + styleSeg(app) + '<p class="small">Any card can be seen in all three styles. Andrija picks the defaults.</p></div>' +
    '<div class="block"><p class="eyebrow">' + esc(printWord(card.print)) + ' print</p><h2 class="display is-sm">' + esc(info.name) + '</h2><p class="lede">' + esc(info.lore) + '</p></div>' +
    '<div class="block"><div class="facts">' + backLines(app, card).map((l) => '<div><span>' + esc(l.label) + '</span><b>' + esc(l.value) + '</b></div>').join('') + '</div></div>' +
    '<div class="block">' + (card.earned ? '<p class="small">Earned cards never fuse and never move between accounts. Nothing on a card changes RP, rank, streak or duels.</p>' : fuseHtml(app, card)) + share + '</div>' +
    otherPrints(app, card);
}

function openFuseSheet(app, card) {
  const engine = app.engine();
  const f = canFuse(engine, card);
  const going = copies(engine, card).slice(0, 3);
  const style = app.store.get().prefs.style;
  const preview = { ...card, print: f.to, serial: null };
  app.sheet('<h2>Fuse 3 into 1</h2><p>These 3 go. 1 ' + esc(printWord(f.to)) + ' comes. This cannot be undone.</p>' +
    '<div class="fuse-row">' + going.map((c) => renderCard(c, { style, width: 60 })).join('') + '<span class="fuse-arrow" aria-hidden="true">→</span>' + renderCard(preview, { style, width: 78 }) + '</div>' +
    '<div class="btn-row"><button class="btn is-ghost" data-close>Keep them</button><button class="btn is-primary" data-confirm>Fuse</button></div>',
  (el) => el.querySelector('[data-confirm]').addEventListener('click', () => {
    const out = fuse(app.engine(), { subject: card.subject, print: card.print, season: card.season }, app.engine().today);
    app.closeSheet();
    if (!out.ok) { app.toast(out.text); return; }
    app.setEngine(out.state);
    app.toast('Fused. New ' + printWord(out.card.print) + ' ' + formatSerial(out.card.serial) + '.');
    app.go('card/' + out.card.id);
  }), 'Fuse');
}

function openShare(app, card) {
  const info = describe(card);
  app.sheet('<p class="eyebrow is-muted">Preview only</p><h2>Share picture</h2><p>The app would make this picture with its share pipeline. Nothing is exported here.</p>' +
    '<div class="share-pic"><img src="../../../photos/havoc-logo.png" alt="HAVOC" class="share-logo"><p class="eyebrow">New best</p><b class="share-fig">' + esc(info.figure) + '</b><span>' + esc(info.name) + ' · ' + esc(info.sub) + '</span><span>' + esc(info.date || '') + '</span>' +
    renderCard(card, { style: 'spec', width: 120 }) + '</div><button class="btn is-block" data-close>Close</button>', null, 'Share picture');
}

export function bind(root, app, id) {
  bindTop(root, app);
  bindGo(root, app);
  bindStyleSeg(root, app);
  const card = app.engine().cards.find((c) => c.id === id);
  if (!card) return;
  const box = root.querySelector('[data-flip-box]');
  const btn = root.querySelector('[data-flip]');
  const flip = () => { const on = box.classList.toggle('is-flipped'); btn.setAttribute('aria-pressed', String(on)); };
  btn.addEventListener('click', flip);
  root.querySelector('[data-flip-link]').addEventListener('click', flip);
  const fb = root.querySelector('[data-fuse]');
  if (fb) fb.addEventListener('click', () => openFuseSheet(app, card));
  const sb = root.querySelector('[data-share]');
  if (sb) sb.addEventListener('click', () => openShare(app, card));
}
