// Small shared pieces of markup. Every string that came from data goes through esc().

import { BOSS_RULES as R } from '../engine/rules.js';
import { lostShare, left } from '../engine/community.js';
import { dayTotal } from '../engine/hits.js';
import { ddmm } from '../store.js';

const GROUP = new Intl.NumberFormat('en-GB');
export const fmt = (n) => GROUP.format(Math.round(Number(n) || 0));
// "1 day", "2 days": the number and its word.
export const count = (n, word) => `${fmt(n)} ${word}${Math.round(Number(n) || 0) === 1 ? '' : 's'}`;

export function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const icon = (name, cls = '') => (window.FL_ICON ? window.FL_ICON(name, cls) : '');

export const simTag = () => '<span class="k-badge bs-sim">Simulated</span>';

export function section(title, body, aside = '') {
  return `<section class="k-section"><div class="k-section-head"><h2>${esc(title)}</h2>${aside ? `<span class="k-aside">${aside}</span>` : ''}</div>${body}</section>`;
}

// The community health bar. Blue is the boss. Your pending hits are a thin amber edge.
export function healthBar(c, { updatedAgo = 0, compact = false } = {}) {
  const share = lostShare(c);
  const leftPct = Math.max(0, 1 - share) * 100;
  const pendingPct = Math.min(leftPct, (c.pending / Math.max(1, c.health)) * 100);
  const notches = R.notches.filter((n) => n.at < 1).map((n) => {
    const reached = share >= n.at;
    return `<span class="bs-notch${reached ? ' is-reached' : ''}" style="left:${(1 - n.at) * 100}%" title="${esc(n.name)}"></span>`;
  }).join('');
  const next = R.notches.find((n) => share < n.at);
  const ago = updatedAgo < 3 ? 'Updated just now' : `Updated ${Math.round(updatedAgo)} s ago`;
  return `<div class="bs-health${compact ? ' is-compact' : ''}" data-live="health">
    <div class="bs-health-top">
      <p class="bs-health-num"><b class="k-num">${fmt(left(c))}</b> <span>left of ${fmt(c.health)}</span></p>
      ${compact ? '' : `<span class="k-small">${esc(ago)}</span>`}
    </div>
    <div class="bs-bar" role="meter" aria-label="Boss health" aria-valuemin="0" aria-valuemax="${c.health}" aria-valuenow="${left(c)}">
      <span class="bs-bar-fill" style="width:${leftPct}%"></span>
      ${pendingPct > 0 ? `<span class="bs-bar-pending" style="left:${leftPct - pendingPct}%;width:${pendingPct}%"></span>` : ''}
      ${notches}
    </div>
    ${compact ? '' : `<p class="k-small bs-health-note">${c.pending ? `Your ${count(c.pending, 'hit')} land at the next update. ` : ''}${next ? `Next: <b>${esc(next.name)}</b> at ${Math.round(next.at * 100)}% lost.` : 'Defeated.'}</p>`}
    ${c.stumbled && !compact ? '<p class="k-banner is-info bs-stumble">The Titan stumbled. Health was lowered because fewer people joined than we expected.</p>' : ''}
  </div>`;
}

// 7 dots: the event week. Rest days fill the same as moved days.
export function weekDots(dates, me, todayIso) {
  return `<ol class="bs-week" aria-label="Days shown up">${dates.map((d, i) => {
    const day = me.days[d];
    const shown = day && day.rally > 0;
    const state = shown ? (day.rest && !dayTotal({ ...day, rally: 0 }) ? 'is-rest' : 'is-on') : '';
    return `<li class="bs-dot ${state}${d === todayIso ? ' is-today' : ''}"><span>${'MTWTFSS'[i % 7] || ''}</span><i>${shown ? icon('check') : ''}</i><small>${ddmm(d)}</small></li>`;
  }).join('')}</ol>`;
}

export function objectiveRows(objectives, day) {
  return `<ul class="k-list bs-objectives">${objectives.map((o) => {
    const done = o.done(day);
    return `<li><div class="k-row"><span class="k-row-icon${done ? ' k-you' : ''}">${icon(done ? 'check' : 'target')}</span>
      <span class="k-row-text"><b>${esc(o.text)}</b></span>${done ? '<span class="k-row-end"><b class="k-you">Done</b></span>' : ''}</div></li>`;
  }).join('')}</ul>`;
}

// The Council's exact lines (decision 15).
export function standingNote(standing) {
  if (standing === 'new') return 'First week: your part is smaller while we get to know you. Up to 40 hits a day, plus Rally. The board counts you from day 7, once your account is linked to an email.';
  if (standing === 'flagged') return 'Counted for you. Waiting to join the world bar. Your milestones still count. You can ask for a review.';
  return '';
}

export function moveName(move) {
  return { squat: 'Squats', pushup: 'Push-ups', plank: 'Plank', adapted: 'A move I can do' }[move] || move;
}
