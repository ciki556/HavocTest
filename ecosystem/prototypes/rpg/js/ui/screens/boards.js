// Boards: Friends, Guild, Region, Global, Guilds, with a rank-tier filter and eligibility notes.
// Level never ranks anyone. Flagged members are hidden from Region, Global and Guild.

import { html, raw, icon, avatar, rankBadge, RANK_NAMES } from '../dom.js';
import { bannerSvg } from '../banner.js';
import { myGuild, countedSize } from '../derive.js';
import { buildBoard } from '../../ecosystem/boards.js';
import { bandLabel } from '../../ecosystem/wars.js';

const TABS = [['friends', 'Friends'], ['guild', 'Guild'], ['region', 'Region'], ['global', 'Global'], ['guilds', 'Guilds']];
const TIERS = ['all', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'universal'];
let tier = 'all';
let band = null;

export const title = () => 'Boards';

/** Snapshot-shaped read model per person (what Ecosystem may see). */
function people(api) {
  const guildOf = {};
  api.state.eco.guilds.forEach((g) => g.members.forEach((m) => { guildOf[m.userId] = g.id; }));
  return api.people().map((p) => {
    const c = api.character(p.id);
    return {
      id: p.id, name: p.id === api.ME.id ? 'You' : p.name, initials: p.initials, country: p.country, guildId: guildOf[p.id] || null,
      snapshot: { rp: c.ranked.rp, level: c.level, rank: { key: c.rank, placed: c.ranked.placed }, season: { keptWeeks: c.keptWeeksSeason }, eligibility: c.eligibility },
    };
  });
}

export function render(api, params) {
  const tab = TABS.some(([t]) => t === params[0]) ? params[0] : 'friends';
  const g = myGuild(api);
  const guilds = api.state.eco.guilds.map((x) => ({ id: x.id, name: x.name, weeksKept: x.weeksKept, counted: countedSize(x), optUp: x.optUp, banner: x.banner }));
  const board = buildBoard(tab, { meId: api.ME.id, people: people(api), friends: api.friends(), guilds, myGuildId: g?.id || null, tier, band: g ? undefined : (band ?? 0) });
  const personal = tab !== 'guilds' && tab !== 'guild';
  const valueLabel = tab === 'guild' ? 'kept weeks' : tab === 'guilds' ? 'weeks kept' : 'RP';
  const me = api.people().find((p) => p.id === api.ME.id);

  const rows = board.rows.map((r) => (tab === 'guilds'
    ? html`<a class="row board-row ${r.isMe ? 'is-you' : ''}" href="#/guild/${r.id}"><span class="place">${r.place}</span>${raw(bannerSvg(r.banner, { size: 40, label: r.name }))}<div class="row-text"><b class="ellipsis">${r.name}</b><span>${r.counted} counted</span></div><div class="row-end"><b>${r.value}</b><span>${valueLabel}</span></div></a>`
    : html`<button type="button" class="row board-row ${r.isMe ? 'is-you' : ''}" data-act="inspect" data-user="${r.id}"><span class="place">${r.place}</span>${avatar({ name: r.name, initials: r.isMe ? api.ME.initials : api.person(r.id)?.initials }, { you: r.isMe })}<div class="row-text"><b class="ellipsis">${r.name}</b><span>${RANK_NAMES[r.rank]}, ${r.country}</span></div>${rankBadge(r.rank, 28)}<div class="row-end"><b>${r.value}</b><span>${valueLabel}</span></div></button>`)).join('');

  return html`
  <header class="screen-head"><h1>Boards</h1><p>${tab === 'region' ? `Region: ${me.country}. Picked in settings, no GPS. A change counts from next season.` : 'Ranked RP is the number here. Level never ranks anyone.'}</p></header>
  <section class="section" style="padding-top:16px">
    <div class="seg seg-fit" role="tablist" aria-label="Board">${raw(TABS.map(([t, l]) => html`<button type="button" role="tab" aria-selected="${String(t === tab)}" aria-pressed="${String(t === tab)}" data-act="tab" data-tab="${t}">${l}</button>`).join(''))}</div>
  </section>
  <div class="cols wide-left">
    <section class="section" aria-label="${TABS.find(([t]) => t === tab)[1]} board" style="padding-top:16px">
      <div class="section-head">
        ${raw(personal ? html`<label class="tier-select"><span class="label">Tier</span><select data-input="tier" aria-label="Rank tier">${raw(TIERS.map((t) => html`<option value="${t}" ${raw(t === tier ? 'selected' : '')}>${t === 'all' ? 'All tiers' : RANK_NAMES[t]}</option>`).join(''))}</select></label>` : tab === 'guilds' ? (g ? html`<span class="label">Your band: ${bandLabel(board.band)}</span>` : html`<div class="seg" role="group" aria-label="Band">${raw([0, 1, 2].map((b) => html`<button type="button" aria-pressed="${String(board.band === b)}" data-act="band" data-band="${b}">${bandLabel(b)}</button>`).join(''))}</div>`) : html`<span class="label">${g ? g.name : ''}</span>`)}
        <span class="label">${board.rows.length} shown</span>
      </div>
      ${raw(board.me.why ? html`<div class="note warn" style="margin-bottom:12px">${icon('eye')}<span>${board.me.why}${board.me.why.includes('review') ? ' ' : ''}</span>${raw(board.me.why.includes('review') ? '<a class="btn btn-secondary btn-sm" href="#/standing">See why</a>' : '')}</div>` : '')}
      <div class="group">${raw(rows || html`<div class="empty"><p>${tab === 'guild' && !g ? 'Join a guild to see this board.' : 'Nobody here for this filter.'}</p>${raw(tab === 'guild' && !g ? '<a class="btn btn-primary" href="#/guild/find">Find a guild</a>' : '')}</div>`)}</div>
    </section>
    <aside class="section" aria-label="Who is on this board">
      <div class="section-head"><h2>Who counts</h2></div>
      <div class="note">${icon('info')}<span>${board.note}</span></div>
      <ul class="lines" style="margin-top:12px">
        <li>Region, Global and Guild boards need a 7-day-old account and Ranked placement.</li>
        <li>Anyone under review is hidden from Region, Global and Guild boards until it clears. Friends still see them.</li>
        <li>Season top 100 and any future prize also need a 30-day account and an admin check of the logs before it is shown.</li>
        <li>Tap a person to inspect them. Lifts show only if they share records. Pace is never shown.</li>
      </ul>
    </aside>
  </div>`;
}

export const actions = {
  tab: (el, api, ctx) => ctx.go(`#/boards/${el.dataset.tab}`),
  band: (el, api, ctx) => { band = Number(el.dataset.band); ctx.render({ keepScroll: true }); },
};

export const inputs = {
  tier: (el, api, ctx) => { tier = el.value; ctx.render({ keepScroll: true }); },
};
