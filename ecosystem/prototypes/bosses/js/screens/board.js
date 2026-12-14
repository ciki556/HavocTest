// Screen 9: the event board. People are ranked by days shown up, never by hits.
// Only accounts linked to an email and 7+ days old are on it (Council decision 16).

import { totals, guildScore } from '../engine/hits.js';
import { BOSS_RULES as R } from '../engine/rules.js';
import { PEOPLE, GUILDS, FRIENDS, YOU } from '../../data/fake.js';
import { esc, fmt, section, simTag } from '../ui/parts.js';

let tab = 'people';

const counted = (p) => p.linked && p.accountDays >= R.boardMinAccountDays;

function you(s) {
  const t = totals(s.me);
  const isNew = s.standing === 'new';
  return { name: YOU.name, guild: YOU.guild, days: t.shownUp, hits: t.hits, accountDays: isNew ? 3 : YOU.accountDays, linked: YOU.linked, you: true, flagged: s.standing === 'flagged' };
}

function people(s) {
  const me = you(s);
  const all = [...PEOPLE, me];
  const shown = all.filter((p) => counted(p) && !p.flagged)
    .sort((a, b) => b.days - a.days || (a.you ? -1 : b.you ? 1 : a.name.localeCompare(b.name)));
  const hidden = all.length - shown.length;
  const rows = shown.map((p) => `<li><div class="k-row${p.you ? ' is-you' : ''}">
    <span class="k-av ${p.you ? 'is-you' : 'is-them'}" aria-hidden="true">${esc(p.name[0])}</span>
    <span class="k-row-text"><b class="${p.you ? 'k-you' : ''}">${esc(p.name)}</b><span>${esc(p.guild || 'No guild')}</span></span>
    <span class="k-row-end"><b>${fmt(p.days)}</b> of 7 days</span></div></li>`).join('');
  const meMissing = !shown.includes(me) ? `<p class="k-banner is-info">${me.flagged ? 'You are under review, so you are not on the board until it clears. Your days still count for you.' : 'You join the board once your account is 7 days old and linked to an email.'}</p>` : '';
  return `${meMissing}<ol class="k-list bs-board">${rows}</ol>
    <p class="k-small">Ranked by days shown up (rest days count), then by name. Hits are never ranked. ${fmt(hidden)} accounts are not on the board yet (new, not linked, or under review).</p>`;
}

function guilds() {
  const bands = [...new Set(GUILDS.map((g) => g.band))];
  return bands.map((band) => {
    const list = GUILDS.filter((g) => g.band === band).map((g) => ({ ...g, score: guildScore(g.members) })).sort((a, b) => b.score - a.score);
    const showed = (g) => Math.round((g.members.filter((m) => m.days >= 3).length / g.members.length) * 100);
    return `<h3 class="bs-band">Guilds of ${esc(band)} members</h3>
      <ol class="k-list bs-board">${list.map((g, i) => `<li><div class="k-row${g.id === 'lantern' ? ' is-you' : ''}">
        <span class="bs-place">${i + 1}</span>
        <span class="k-row-text"><b class="${g.id === 'lantern' ? 'k-you' : ''}">${esc(g.name)}</b><span>${showed(g)}% showed up on 3+ days · ${g.members.length} counted</span></span>
        <span class="k-row-end"><b>${fmt(g.score)}</b> / 100</span></div></li>`).join('')}</ol>
      ${list.length < 4 ? '<p class="k-small">Fewer than 4 guilds in this band, so the place is shown for fun only.</p>' : ''}`;
  }).join('') + '<p class="k-small">Score = 50 for showing up + 50 for each member\'s part (up to 160). Averages, so size does not win.</p>';
}

function friends(s) {
  const me = you(s);
  const list = [...PEOPLE.filter((p) => FRIENDS.includes(p.name)), me].sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
  return `<ol class="k-list bs-board">${list.map((p) => `<li><div class="k-row${p.you ? ' is-you' : ''}">
    <span class="k-av ${p.you ? 'is-you' : 'is-them'}" aria-hidden="true">${esc(p.name[0])}</span>
    <span class="k-row-text"><b class="${p.you ? 'k-you' : ''}">${esc(p.name)}</b><span>${p.days >= 5 ? 'The Long Week' : p.days >= 3 ? 'Shoulder to Shoulder' : 'Joined'}</span></span>
    <span class="k-row-end"><b>${fmt(p.days)}</b> days</span></div></li>`).join('')}</ol>`;
}

function render({ state: s }) {
  const body = tab === 'guilds' ? guilds() : tab === 'friends' ? friends(s) : people(s);
  return `
  <div class="k-title"><h1>Board</h1><p>Who keeps showing up. ${simTag()}</p></div>
  <div class="k-pad"><div class="k-seg" role="tablist">${[['people', 'People'], ['guilds', 'Guilds'], ['friends', 'Friends']].map(([k, n]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${n}</button>`).join('')}</div></div>
  ${section(tab === 'guilds' ? 'Guild race' : tab === 'friends' ? 'Friends' : 'Fighters', body)}`;
}

function mount(root) {
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.getAttribute('data-tab');
    window.dispatchEvent(new Event('bs:render'));
  }));
}

export default { title: 'Event board', render, mount };
