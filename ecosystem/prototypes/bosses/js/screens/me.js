// Screen 7: your contribution and milestones. One headline number: your hits this event.

import * as store from '../store.js';
import { totals, milestones, emptyDay, curve, dayTotal } from '../engine/hits.js';
import { BOSS_RULES as R, KINDS } from '../engine/rules.js';
import { GUILDS } from '../../data/fake.js';
import { esc, fmt, count, icon, section, simTag, weekDots, moveName, standingNote } from '../ui/parts.js';

function dayLine(day) {
  const full = Math.min(day.raw, R.fullHits);
  const volume = curve(day.raw);
  return `<div class="k-surface bs-today">
    <p class="bs-today-line"><b>${fmt(full)}</b> of ${R.fullHits} full today · ${fmt(volume)} of ${R.fullHits + R.halfHits * R.halfWeight} max</p>
    <div class="bs-mini-bar is-you"><span style="width:${Math.min(100, (volume / (R.fullHits + R.halfHits * R.halfWeight)) * 100)}%"></span></div>
    <p class="k-small">${day.raw >= R.fullHits + R.halfHits ? 'You\'ve done your part today. Rest counts too.' : day.raw >= R.fullHits ? 'Full part done for today. More still helps a bit.' : 'The first 40 hits count in full. The next 80 count half.'}
    Today in all: ${fmt(dayTotal(day))} of ${R.dailyCap}.</p></div>`;
}

function kindRows(t) {
  const rows = [['camera', t.kinds.camera], ['logged', t.kinds.logged], ['self', t.kinds.self]];
  return `<ul class="k-list">${rows.map(([k, v]) => `<li><div class="k-row"><span class="k-row-icon">${icon(k === 'camera' ? 'camera' : k === 'logged' ? 'barbell' : 'pencil')}</span>
    <span class="k-row-text"><b>${esc(KINDS[k])}</b></span><span class="k-row-end"><b>${fmt(v)}</b></span></div></li>`).join('')}
    <li><div class="k-row"><span class="k-row-icon">${icon('flame')}</span><span class="k-row-text"><b>Rally (showed up)</b></span>
    <span class="k-row-end"><b>${fmt(t.hits - t.kinds.camera - t.kinds.logged - t.kinds.self)}</b></span></div></li></ul>
    <p class="k-small">Every kind counts the same. The camera adds a mark, not more hits.</p>`;
}

function guildPart(t) {
  const g = GUILDS.find((x) => x.id === 'lantern');
  const mine = Math.min(t.hits, R.fairShare) / R.fairShare;
  return `<div class="k-surface"><p class="bs-today-line"><b>${Math.round(mine * 100)}%</b> of your fair share (${R.fairShare} hits)</p>
    <p class="k-small">Your guild ${esc(g.name)} is scored on averages: who showed up on 3+ days, and each member's part up to ${R.fairShare}. More than ${R.fairShare} adds nothing, so nobody has to carry the guild.</p></div>`;
}

function setName(l) {
  if (l.kind === 'rest') return 'Resting today';
  if (l.move === 'adapted') return `${count(l.amount, 'rep')} of your own move`;
  return `${fmt(l.amount)}${l.move === 'plank' ? ' s' : ''} ${esc(moveName(l.move).toLowerCase())}`;
}

function sessions(log) {
  if (!log.length) return '<p class="k-small">No sets yet. Fight from the event screen.</p>';
  return `<ul class="k-list">${log.slice(0, 8).map((l) => `<li><div class="k-row">
    <span class="k-row-icon">${icon(l.kind === 'camera' ? 'camera' : l.kind === 'rest' ? 'moon' : l.kind === 'logged' ? 'barbell' : 'pencil')}</span>
    <span class="k-row-text"><b>${setName(l)}</b>
    <span>${esc(l.kind === 'rest' ? 'Rest tap' : KINDS[l.kind])} · ${store.ddmm(l.date)}</span></span>
    <span class="k-row-end"><b class="k-you">+${fmt(l.credited)}</b></span></div></li>`).join('')}</ul>`;
}

function render({ state: s }) {
  const t = totals(s.me);
  const day = s.me.days[store.today(s)] || emptyDay();
  const ms = milestones(s.me);
  const note = standingNote(s.standing);
  return `
  <div class="k-title"><h1>Your part</h1><p>What you added to the fight. ${simTag()}</p></div>
  <div class="k-pad bs-big-num"><b class="k-num k-you">${fmt(t.hits)}</b><span>hits this event</span></div>
  ${note ? `<div class="k-pad"><p class="k-banner is-info">${esc(note)}</p></div>` : ''}
  ${section('Days shown up', `${weekDots(store.eventDates(s), s.me, store.today(s))}
    <p class="k-small">${count(t.shownUp, 'day')} shown up · ${count(t.moved, 'day')} with a counted move. Rest taps fill a day too.</p>`)}
  ${section('Today', dayLine(day))}
  ${section('Milestones', `<ul class="k-list">${ms.map((m) => `<li><div class="k-row">
    <span class="k-row-icon${m.done ? ' k-you' : ''}">${icon(m.done ? 'check' : 'target')}</span>
    <span class="k-row-text"><b>${esc(m.name)}</b><span>${esc(m.needs)}</span><span>${esc(m.reward)}</span></span>
    ${m.done ? '<span class="k-row-end"><b class="k-you">Done</b></span>' : ''}</div></li>`).join('')}</ul>
    <p class="k-small">That is the whole list. There is no milestone for "most hits".</p>`, `${ms.filter((m) => m.done).length} of ${ms.length}`)}
  ${section('How you added it', kindRows(t))}
  ${section('Your guild', guildPart(t))}
  ${section('Your sets', sessions(s.log))}`;
}

export default { title: 'Your part', render };
