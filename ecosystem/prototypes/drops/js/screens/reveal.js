/* Open and Reveal (rules 68 to 71). Tap the drop to crack it. One beat per print
   (Common 1 ... Mythic 5), each about 400 ms; the last beat splits it and stamps the print
   word. Tap anywhere to skip to the end. Reduced motion: a plain fade, no crack, no shake.
   No sound. The card was decided when the drop was earned; opening only shows it. */

import { esc, icon, reducedMotion } from '../ui.js';
import { renderSealed, renderCard, notches } from '../cards.js';
import { openDrop, copies, setProgress, canFuse, formatDay, sealed, nextPrint } from '../engine/drops-engine.js';
import { hash32 } from '../engine/roll.js';
import { PRINT_INFO } from '../rules.js';
import { describe, sourceName, printWord } from '../subjects.js';
import { SET_REWARDS } from '../../data/catalogue.js';

const BEAT_MS = 400;
const SLAB_W = 210;
const CARD_W = 230;

let timers = [];
function clearTimers() { timers.forEach(clearTimeout); timers = []; }

export function render(app, id) {
  clearTimers();
  const engine = app.engine();
  const drop = engine.drops.find((d) => d.id === id);
  if (!drop) return '<div class="rv"><div class="rv-msg"><p class="lede">That drop is not in your Vault.</p><button class="btn" data-vault>Back to Vault</button></div></div>';
  if (drop.status === 'withdrawn') return '<div class="rv"><div class="rv-msg"><p class="eyebrow">Withdrawn</p><p class="lede">The sets or tasks behind this drop were removed on the same day, so it was withdrawn.</p><button class="btn" data-vault>Back to Vault</button></div></div>';
  const head = '<div class="rv-head"><button class="icon-btn" data-vault aria-label="Close">' + icon('close') + '</button><button class="link" data-odds>Odds</button></div>';
  if (drop.status === 'opened') {
    const card = engine.cards.find((c) => c.id === drop.cardId) || null;
    return '<div class="rv is-done">' + head + '<div class="rv-result is-on">' + (card ? resultHtml(app, card, drop, true) : '<p class="lede">This card has been fused since.</p>') + '</div></div>';
  }
  return '<div class="rv p-' + drop.card.print + '" data-print="' + drop.card.print + '">' + head +
    '<button class="rv-slab" aria-label="Open this ' + esc(sourceName(drop.kind)) + '">' +
    '<span class="rv-half is-a">' + renderSealed(drop, { width: SLAB_W }) + '</span>' +
    '<span class="rv-half is-b">' + renderSealed(drop, { width: SLAB_W }) + '</span>' +
    '<svg class="rv-cracks" viewBox="0 0 100 140" aria-hidden="true"></svg></button>' +
    '<div class="rv-cap"><b>' + esc(sourceName(drop.kind)) + '</b><span>' + formatDay(drop.day) + (drop.rolled ? '' : ' · earned, not random') + '</span><span class="rv-tap">Tap to open</span></div>' +
    '<div class="rv-result" aria-live="polite"></div></div>';
}

function extraLines(app, card, before) {
  const engine = app.engine();
  const lines = [];
  const dupes = card.earned ? 1 : copies(engine, card).length;
  const firstOfSubject = engine.cards.filter((c) => c.subject === card.subject).length === 1;
  if (firstOfSubject) lines.push('<span class="badge is-you">New card</span>');
  else if (dupes > 1) lines.push('<span class="badge">Duplicate · you have ×' + dupes + '</span>');
  if (['lift', 'habit', 'season', 'rank'].includes(card.set)) {
    const p = setProgress(engine, app.ctx.catalogue, card.set, card.set === 'season' ? card.season : undefined);
    const wasDone = before && before[card.set];
    if (p.done && !wasDone) {
      const reward = card.set === 'season' ? { title: 'Season ' + card.season } : SET_REWARDS[card.set];
      lines.push('<span class="badge is-you">Set complete · title ' + esc(reward.title) + '</span>');
    } else lines.push('<span class="badge">' + esc(card.set === 'season' ? 'Season' : card.set[0].toUpperCase() + card.set.slice(1)) + ' set ' + p.have + ' of ' + p.total + '</span>');
  }
  const f = canFuse(engine, card);
  if (f.ok) lines.push('<span class="badge is-you">Fuse ready: 3 make 1 ' + esc(printWord(nextPrint(card.print))) + '</span>');
  return lines.join('');
}

function resultHtml(app, card, drop, already, before, earnedMore) {
  const info = describe(card);
  const pi = PRINT_INFO[card.print];
  const style = app.store.get().prefs.style;
  const left = sealed(app.engine());
  const more = earnedMore && earnedMore.length ? '<p class="small rv-more">Also earned: ' + earnedMore.map((d) => esc(sourceName(d.kind))).join(', ') + '. It is in your Vault.</p>' : '';
  return '<div class="rv-card">' + renderCard(card, { style, width: CARD_W }) + '</div>' +
    '<p class="rv-print"><span>' + esc(pi.word) + '</span>' + notches(card.print) + '</p>' +
    '<p class="rv-name">' + esc(info.name) + '</p>' +
    '<div class="rv-lines">' + (already ? '<span class="badge">Opened ' + formatDay(drop.openedOn) + '</span>' : extraLines(app, card, before)) + '</div>' + more +
    '<div class="btn-row rv-actions"><button class="btn is-ghost" data-see="' + card.id + '">See card</button>' +
    (left.length ? '<button class="btn is-primary" data-next="' + left[0].id + '">Open next</button>' : '<button class="btn is-primary" data-vault>Vault</button>') + '</div>';
}

/* Crack paths, seeded by the drop id so the same drop always cracks the same way. */
function crackPath(seed, beat) {
  let s = (hash32(seed + ':' + beat) % 233280) || 1;
  const rand = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const angle = (beat * 137.5 + rand() * 40) * Math.PI / 180;
  let x = 50 + (rand() - 0.5) * 8;
  let y = 62 + (rand() - 0.5) * 8;
  let d = 'M' + x.toFixed(1) + ' ' + y.toFixed(1);
  const steps = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < steps; i += 1) {
    const a = angle + (rand() - 0.5) * 0.9;
    const len = 7 + rand() * 9;
    x += Math.cos(a) * len;
    y += Math.sin(a) * len;
    d += ' L' + x.toFixed(1) + ' ' + y.toFixed(1);
  }
  return d;
}

function crackTone(print, beat) {
  if (print === 'common') return 'var(--text)';
  if (print === 'mythic' && beat % 2 === 0) return 'var(--them)';
  if (print === 'legendary' && beat === 4) return 'var(--them)';
  return 'var(--you)';
}

function addCrack(svg, drop, beat) {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', crackPath(drop.id, beat));
  p.setAttribute('class', 'rv-crack');
  p.setAttribute('pathLength', '100');
  p.style.stroke = crackTone(drop.card.print, beat);
  p.style.setProperty('--beat', beat);
  svg.append(p);
  requestAnimationFrame(() => p.classList.add('is-on'));
}

function hit(slab, beat) {
  slab.style.setProperty('--amp', (0.6 + beat * 0.45).toFixed(2));
  slab.classList.remove('is-hit');
  void slab.offsetWidth;   // restart the shake animation
  slab.classList.add('is-hit');
}

export function bind(root, app, id) {
  root.querySelectorAll('[data-vault]').forEach((b) => b.addEventListener('click', () => app.go('vault')));
  const oddsBtn = root.querySelector('[data-odds]');
  if (oddsBtn) oddsBtn.addEventListener('click', () => app.go('odds'));
  bindResult(root, app);
  const slab = root.querySelector('.rv-slab');
  if (!slab) return;
  const stage = root.querySelector('.rv');
  const drop = app.engine().drops.find((d) => d.id === id);
  let started = false;
  let finished = false;

  const finish = (card, earnedMore, before) => {
    if (finished) return;
    finished = true;
    clearTimers();
    /* The member left the screen mid-reveal: the card is already saved, so just stop. */
    if (!stage.isConnected) return;
    stage.classList.add('is-done');
    const box = root.querySelector('.rv-result');
    box.innerHTML = resultHtml(app, card, drop, false, before, earnedMore);
    requestAnimationFrame(() => box.classList.add('is-on'));
    bindResult(root, app);
  };

  slab.addEventListener('click', () => {
    if (started) return;
    started = true;
    const engine = app.engine();
    const before = Object.fromEntries(['lift', 'habit', 'season', 'rank'].map((set) => [set, setProgress(engine, app.ctx.catalogue, set, set === 'season' ? drop.card.season : undefined).done]));
    const out = openDrop(engine, drop.id, app.ctx);
    if (!out.card) { app.toast(out.error || 'Could not open.'); return; }
    app.setEngine(out.state);   // saved before any animation: closing the app cannot change it
    const done = () => finish(out.card, out.drops, before);
    if (reducedMotion(app.store.get().prefs)) {
      stage.classList.add('is-fade');
      timers.push(setTimeout(done, 220));
      return;
    }
    stage.classList.add('is-running');
    const beats = PRINT_INFO[drop.card.print].notches;
    const svg = root.querySelector('.rv-cracks');
    for (let b = 1; b <= beats; b += 1) {
      timers.push(setTimeout(() => {
        if (!stage.isConnected) return;
        addCrack(svg, drop, b);
        hit(slab, b);
        if (b === beats) stage.classList.add('is-split');
      }, (b - 1) * BEAT_MS));
    }
    timers.push(setTimeout(done, (beats - 1) * BEAT_MS + 260));
    /* Tap anywhere to skip to the end (rule 68). */
    setTimeout(() => stage.addEventListener('pointerdown', () => { stage.classList.add('is-split'); done(); }, { once: true }), 50);
  });
}

function bindResult(root, app) {
  root.querySelectorAll('[data-see]').forEach((b) => b.addEventListener('click', () => app.go('card/' + b.dataset.see)));
  root.querySelectorAll('[data-next]').forEach((b) => b.addEventListener('click', () => app.go('open/' + b.dataset.next)));
  root.querySelectorAll('.rv-result [data-vault]').forEach((b) => b.addEventListener('click', () => app.go('vault')));
}
