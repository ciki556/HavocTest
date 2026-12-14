// Screen 1: the event home. The boss, the shared health bar, today's objectives, the Fight button.

import * as store from '../store.js';
import { currentPhase, restToday, markSeen } from '../actions.js';
import { objectivesFor, emptyDay, restLeft, tierFor, rallyFor } from '../engine/hits.js';
import { lostShare } from '../engine/community.js';
import { BOSS_RULES as R } from '../engine/rules.js';
import { titanSvg, playHit } from '../ui/boss-art.js';
import { esc, fmt, count, icon, healthBar, objectiveRows, section, simTag, standingNote, moveName } from '../ui/parts.js';

const HIT_KEY = 'bs-pending-hit';

export function queueHit(hits) {
  try { sessionStorage.setItem(HIT_KEY, String(hits)); } catch (e) { console.warn('No session storage', e); }
}

function weakLine(phase, abilities) {
  if (!phase.weak) return `${esc(phase.name)}: every move counts the same, Rally x2`;
  return `${esc(phase.name)}: weak to ${moveName(phase.weak).toLowerCase()} x${abilities.shatter ? 2 : R.weakness}`;
}

function feed(c) {
  if (!c.feed.length) return '<div data-live="feed"><p class="k-small">The crowd is warming up. New hits show here every 10 seconds.</p></div>';
  return `<div data-live="feed"><ul class="k-list bs-feed">${c.feed.slice(0, 5).map((f) => `<li><div class="k-row">
    <span class="k-av is-them" aria-hidden="true">${esc(f.name[0])}</span>
    <span class="k-row-text"><b>${esc(f.name)}</b><span>${esc(f.guild || 'No guild')}</span></span>
    <span class="k-row-end"><b class="k-them">${count(f.hits, 'hit')}</b></span></div></li>`).join('')}</ul></div>`;
}

function community(c) {
  const chips = [
    ['shatter', 'Shatter', 'weakness x2'], ['shieldWall', 'Shield Wall', 'Rally 15'], ['manyHands', 'Many Hands', 'free crack']
  ].map(([k, n, what]) => `<span class="k-chip${c.abilities[k] ? ' is-on bs-chip-on' : ''}">${c.abilities[k] ? icon('check') : icon('lock')} ${n}<small>${what}</small></span>`).join('');
  const pct = Math.min(100, (c.shownToday / c.todayGoal) * 100);
  return `<div class="k-surface bs-goal" data-live="goal">
    <p class="bs-goal-line"><b>${fmt(c.shownToday)}</b> of ${fmt(c.todayGoal)} fighters showed up today</p>
    <div class="bs-mini-bar"><span style="width:${pct}%"></span></div>
    <p class="k-small">Meeting it unlocks Shatter for everyone. It counts people, not reps.</p>
    <div class="k-chips is-wrap bs-abilities">${chips}</div></div>`;
}

function endedBanner(s) {
  const tier = tierFor(s.ended.share);
  const line = tier.id === 3 ? 'The Titan is defeated.' : tier.id === 0 ? 'The Titan escaped, badly hurt. It will be back.' : `The Titan escaped, ${tier.name.toLowerCase()}. It will be back.`;
  return `<div class="k-pad"><a class="k-surface is-lit bs-ended" href="#/rewards"><b>${esc(line)}</b><span>See what you got ${icon('caretRight')}</span></a></div>`;
}

function render({ state: s, ago }) {
  const c = s.community;
  const phase = currentPhase(s);
  const day = s.me.days[store.today(s)] || emptyDay();
  const objectives = objectivesFor(phase);
  const note = standingNote(s.standing);
  const phaseChanged = phase.id > s.seenPhase;
  return `
  <section class="bs-hero">
    <a class="bs-hero-art" href="#/boss" aria-label="Open the boss">${titanSvg({ phase: phase.id, lost: lostShare(c), size: 'small' })}</a>
    <div class="bs-hero-text">
      <p class="k-kicker">World boss ${simTag()}</p>
      <h2 class="bs-boss-name">The Titan</h2>
      <p class="bs-phase-line">${weakLine(phase, c.abilities)}</p>
      <p class="k-small">Ends ${store.ddmmyyyy(store.endDate(s))}. Day ${store.dayIndex(s) + 1} of ${R.eventDays}.</p>
    </div>
  </section>
  ${phaseChanged ? `<div class="k-pad"><p class="k-banner is-info bs-phase-moment">${icon('lightning')} New phase: <b>${esc(phase.name)}</b>. ${esc(phase.line)}</p></div>` : ''}
  ${s.ended ? endedBanner(s) : ''}
  <div class="k-pad bs-health-wrap">${healthBar(c, { updatedAgo: ago })}</div>
  <div class="k-pad">${s.ended ? '' : `<a class="k-cta" href="#/fight">${icon('swords')} Fight</a>`}
    ${note ? `<p class="k-banner is-info bs-note">${esc(note)}</p>` : ''}</div>
  ${section('Today', `<p class="k-small">Do any one to show up today. Showing up adds a Rally hit (${rallyFor(phase, c.abilities)}).</p>
    ${objectiveRows(objectives, day)}
    <button class="k-btn is-block bs-rest" type="button" data-rest ${day.rest || s.ended ? 'disabled' : ''}>${icon('moon')} ${day.rest ? 'Resting today: counted' : `Resting today (${restLeft(s.me)} left this event)`}</button>`,
    day.rally ? '<b class="k-you">Shown up</b>' : '')}
  ${section('Everyone', community(c))}
  ${section('Just hit the Titan', feed(c), 'Made-up people')}
  <p class="k-small k-pad bs-foot">Rewards are looks and cards only. No RP, no growth, nothing to buy.</p>`;
}

function mount(root, { state: s }) {
  const phase = currentPhase(s);
  if (phase.id > s.seenPhase) setTimeout(() => markSeen(phase.id), 4000);
  let pending = null;
  try { pending = sessionStorage.getItem(HIT_KEY); sessionStorage.removeItem(HIT_KEY); } catch (e) { pending = null; }
  if (pending && Number(pending) > 0) setTimeout(() => playHit(root.querySelector('.bs-hero-art'), Number(pending)), 250);
  const rest = root.querySelector('[data-rest]');
  if (rest) rest.addEventListener('click', () => {
    const r = restToday();
    const say = r && r.credited ? `Rest counted. Rally +${r.credited}` : r && r.notes.includes('no-rest-left') ? 'No rest taps left this event. Showing up with any move still counts.' : 'Already counted today.';
    window.HavocUI.toast(say);
    if (r && r.credited) queueHit(r.credited);
    window.dispatchEvent(new Event('bs:render'));
  });
}

function live(root, { state: s, ago }) {
  const c = s.community;
  const swap = (sel, html) => { const el = root.querySelector(sel); if (el) el.outerHTML = html; };
  swap('[data-live="health"]', healthBar(c, { updatedAgo: ago }));
  swap('[data-live="goal"]', community(c));
  swap('[data-live="feed"]', feed(c));
}

export default { title: 'World boss', back: null, render, mount, live };
