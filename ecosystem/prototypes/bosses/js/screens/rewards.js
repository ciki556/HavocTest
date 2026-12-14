// Screens 8 and 10: rewards while the fight runs, and the result when it ends
// (defeated, escaped wounded, escaped). Rewards only go up. Cosmetic only.

import { rewardsFor, tierFor, rematchHealth, healthFor } from '../engine/hits.js';
import { lostShare } from '../engine/community.js';
import { BOSS_RULES as R } from '../engine/rules.js';
import { titanSvg } from '../ui/boss-art.js';
import { esc, fmt, icon, section, simTag } from '../ui/parts.js';

function card(print, revealed = true) {
  return `<div class="bs-card is-${print.toLowerCase()}${revealed ? '' : ' is-hidden'}" aria-label="Event card, ${esc(print)} print">
    <div class="bs-card-face">
      <span class="bs-card-print">${esc(print)}</span>
      <div class="bs-card-art">${titanSvg({ phase: 4, lost: 1, size: 'card' })}</div>
      <b>Titan's Fall</b><small>Event card · Earned</small>
    </div>
    <div class="bs-card-back" aria-hidden="true"><img src="assets/havoc-logo.png" alt="" width="56" height="56"></div>
  </div>`;
}

function ladder(share) {
  const tier = tierFor(share);
  return `<ol class="bs-ladder">${[...R.tiers].reverse().map((t) => `<li class="${tier.id >= t.id ? 'is-secured' : ''}${tier.id === t.id ? ' is-now' : ''}">
    <span class="bs-ladder-mark">${tier.id >= t.id ? icon('check') : icon('lock')}</span>
    <span><b>${esc(t.name)}</b><small>${t.at ? `${Math.round(t.at * 100)}% of health lost` : 'Under 40%'} · ${esc(t.print)} card</small></span>
    ${tier.id >= t.id && t.id > 0 ? '<em>Secured</em>' : ''}</li>`).join('')}</ol>
    <p class="k-small">Rewards only go up. A secured tier cannot be lost.</p>`;
}

function resultMoment(s, rw) {
  const share = s.ended.share;
  const tier = tierFor(share);
  if (tier.id === 3) {
    return `<section class="bs-result is-win">
      <p class="k-kicker">The fight is over ${simTag()}</p>
      <h2 class="bs-result-title">Titan defeated</h2>
      <p class="k-body">The community brought it down. ${rw.looksOpen ? 'You earned the title <b>Titanbreaker</b>.' : 'Move on 3 days in the next fight to earn the looks too.'}</p>
      <button class="bs-card-flip" type="button" data-flip aria-label="Turn the card">${card(rw.cardPrint, false)}</button>
      <p class="k-small">Tap the card to turn it.</p></section>`;
  }
  const next = rematchHealth(healthFor(R.expectedFighters), share);
  const how = tier.id === 0 ? 'badly hurt' : tier.name.toLowerCase();
  return `<section class="bs-result">
    <p class="k-kicker">The fight is over ${simTag()}</p>
    <h2 class="bs-result-title">The Titan escaped</h2>
    <p class="k-body">It got away ${esc(how)}, with ${Math.round(share * 100)}% of its health gone. It will be back.</p>
    <div class="bs-result-art">${titanSvg({ phase: 4, lost: share, size: 'small' })}</div>
    <ul class="k-list"><li><div class="k-row"><span class="k-row-icon">${icon('calendar')}</span><span class="k-row-text"><b>Rematch in 4 to 8 weeks</b><span>It comes back weaker: about ${fmt(next)} health, with the old cracks.</span></span></div></li>
    <li><div class="k-row"><span class="k-row-icon">${icon('gift')}</span><span class="k-row-text"><b>${esc(tier.name)} rewards are yours</b><span>Event card in ${esc(rw.cardPrint)} print. Nothing you earned goes away.</span></span></div></li>
    <li><div class="k-row"><span class="k-row-icon">${icon('medal')}</span><span class="k-row-text"><b>Fight both times</b><span>A Rematch win adds "(Rematch)" next to your title.</span></span></div></li></ul>
  </section>`;
}

function render({ state: s }) {
  const share = s.ended ? s.ended.share : lostShare(s.community);
  const rw = rewardsFor(s.me, share);
  const cameraSets = s.log.filter((l) => l.kind === 'camera').length;
  return `
  ${s.ended ? resultMoment(s, rw) : `<div class="k-title"><h1>Rewards</h1><p>What everyone who joined gets, by how far the community gets. ${simTag()}</p></div>`}
  ${section('Tiers', ladder(share), esc(tierFor(share).name))}
  ${section('Your event card', `<div class="bs-card-row">${card(rw.cardPrint)}
    <div><p class="k-body">Print: <b>${esc(rw.cardPrint)}</b></p>
    <p class="k-small">The community picks the print. Showing up on ${R.daysForCardPrint} days (rest taps count) gets you the print everyone reached. You have ${fmt(rw.shownUp)}.</p>
    <p class="k-small">Earned, never random, never sold.</p></div></div>`)}
  ${section('Looks', `<ul class="k-list">${rw.looks.map((l) => `<li><div class="k-row">
    <span class="k-row-icon${l.yours ? ' k-you' : ''}">${icon(l.yours ? 'check' : 'lock')}</span>
    <span class="k-row-text"><b>${esc(l.name)}</b><span>${l.secured ? (l.yours ? 'Yours when the event ends' : `Secured by the community. You need ${R.daysForLooks} days with a counted move.`) : `Needs the ${esc(R.tiers[l.tier].name)} tier`}</span></span></div></li>`).join('')}
    <li><div class="k-row"><span class="k-row-icon${cameraSets ? ' k-you' : ''}">${icon(cameraSets ? 'check' : 'camera')}</span>
    <span class="k-row-text"><b>Nameplate effect "Lens Spark"</b><span>${cameraSets ? 'Earned with a camera-counted set.' : 'For one camera-counted set. A look only: the camera never adds hits.'}</span></span></div></li></ul>
    <p class="k-small">Days with a counted move: ${fmt(rw.moved)} of ${R.daysForLooks}. A move typed in counts, so any body can earn every look.</p>`)}
  <p class="k-small k-pad bs-foot">No RP, no growth, no currency. Nothing here can be bought.</p>`;
}

function mount(root) {
  const flip = root.querySelector('[data-flip]');
  if (flip) flip.addEventListener('click', () => {
    const c = flip.querySelector('.bs-card');
    c.classList.toggle('is-hidden');
  });
}

export default { title: 'Rewards', render, mount };
