// Inspect a member (rule 61). Guildmates see the radar and kept weeks; strangers see face, name,
// rank, Level and title. Lifts only if the person shares records. The pace bar is never shown.

import { html, raw, icon, rankBadge, RANK_NAMES, g1 } from '../dom.js';
import { radar } from '../radar.js';
import { myGuild } from '../derive.js';
import { inspectView } from '../../ecosystem/boards.js';
import { STATS } from '../../progression/config/stat-keys.js';

const SAMPLE_TITLES = ['Full Rack', 'Well Kept', 'Season 2026', 'Kept 10 war weeks', null, null];

function guildOf(api, id) {
  return api.state.eco.guilds.find((g) => g.members.some((m) => m.userId === id)) || null;
}

export function openInspect(api, ctx, userId) {
  if (userId === api.ME.id) { ctx.closeSheet(true); ctx.go('#/character'); return; }
  const p = api.person(userId);
  const c = api.character(userId);
  if (!p || !c) return;
  const g = guildOf(api, userId);
  const snapshot = { rank: { key: c.rank }, rp: c.ranked.rp, level: c.level, season: { keptWeeks: c.keptWeeksSeason }, stats: c.stats, eligibility: c.eligibility };
  const idx = Number(userId.replace(/\D/g, '')) || 0;
  const best = Math.max(0, ...api.eventsOf(userId).map((e) => e.data.bigLiftE1rmBest || 0));
  const records = best > 0 ? [{ lift: 'Best big lift, estimated 1-rep max', kg: Math.round(best) }] : [];
  const v = inspectView({ viewerGuildId: myGuild(api)?.id || null, target: { ...p, guildId: g?.id || null }, snapshot, loadout: { title: SAMPLE_TITLES[idx % SAMPLE_TITLES.length] }, records });
  const statsList = v.radar ? STATS.map((s) => html`<div class="stat-row"><span class="name">${s.name}</span><span class="val ${v.radar[s.key].rated ? '' : 'unrated'}">${v.radar[s.key].rated ? g1(v.radar[s.key].value) : '?'}</span><span class="meta"><span>${s.domain === 'life' ? 'Life' : 'Body'}</span><span>${v.radar[s.key].source}</span></span></div>`).join('') : '';

  ctx.openSheet(v.name, html`
    <div class="row" style="border-radius:var(--radius)"><span class="av" style="--av:56px" aria-hidden="true">${v.initials}</span><div class="row-text"><b>${v.title || 'No title'}</b><span>${v.country}${g ? `, ${g.name}` : ', no guild'}</span></div></div>
    <div class="facts"><div class="lead"><b>${v.level}</b><span>Level</span></div><div><b style="display:flex;gap:6px;align-items:center">${rankBadge(v.rank, 26)}${RANK_NAMES[v.rank]}</b><span>Rank</span></div><div><b>${v.guildmate ? v.keptWeeks : '-'}</b><span>${v.guildmate ? 'Kept weeks this season' : 'Guildmates only'}</span></div></div>
    ${raw(v.underReview ? html`<div class="note warn">${icon('info')}<span>Under review. Hidden from Region, Global and Guild boards for now.</span></div>` : '')}
    ${raw(v.radar ? html`<div class="radar-wrap" style="max-width:300px">${raw(radar(v.radar, { size: 280, id: 'inspect-radar' }))}</div><div class="group">${raw(statsList)}</div><p class="tiny muted">Logic, Charisma and Creativity grow from self-ticked habits only. They never feed boards or wars.</p>` : html`<div class="note">${icon('eye')}<span>Stats and kept weeks show to guildmates only.</span></div>`)}
    ${raw(v.records ? html`<div class="group">${raw(v.records.map((r) => html`<div class="row"><div class="row-text"><b>${r.lift}</b><span>Shared because they turned on show records</span></div><div class="row-end"><b>${r.kg}</b><span>kg</span></div></div>`).join(''))}</div>` : html`<p class="tiny muted">Lifts stay private unless the person turns on show records.</p>`)}
    <p class="tiny muted">Pace, bodyweight, age and sex are never shown to anyone.</p>`);
}

export const actions = {
  inspect: (el, api, ctx) => openInspect(api, ctx, el.dataset.user),
};
export const forms = {};
