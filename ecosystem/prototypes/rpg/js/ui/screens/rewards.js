// Rewards: titles, honours, banner pieces, sample accessories and drops from the Drop System,
// milestones and the seasonal track. Everything here is cosmetic. Nothing is for sale.

import { html, raw, icon, localDate } from '../dom.js';
import { myGuild } from '../derive.js';
import { bannerPieces } from '../../ecosystem/guilds.js';
import { warHonours } from '../../ecosystem/wars.js';
import { seasonPath } from '../../progression/quests.js';

export const title = () => 'Rewards';
const NOTCHES = { common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };
const GROUPS = [['title', 'Titles'], ['frame', 'Frames'], ['nameplate', 'Nameplates'], ['badge', 'Badges']];

function itemCell(api, o, locked) {
  const on = api.state.loadout[o.slot] === o.id;
  const body = html`<b>${o.name}</b><span>${o.how}</span><span class="from">From the ${o.from === 'Default' ? 'app' : o.from}</span>`;
  if (locked) return html`<div class="item locked"><span class="state">${icon('lock', 16)}</span>${raw(body)}</div>`;
  return html`<button type="button" class="item ${on ? 'equipped' : ''}" data-act="equip" data-slot="${o.slot}" data-item="${on ? '' : o.id}" aria-pressed="${String(on)}"><span class="state">${raw(on ? '<span class="chip chip-you">On</span>' : '<span class="chip">Equip</span>')}</span>${raw(body)}</button>`;
}

function card(reward) {
  if (reward.kind === 'drop') {
    return html`<div class="card-mini spec" aria-label="Unopened training drop"><span>Training drop</span><b>Sealed</b><span>Opens in the Drop System</span></div>`;
  }
  const c = reward.card;
  const n = NOTCHES[c.print] || 1;
  return html`<div class="card-mini ${c.style === 'spec_sheet' ? 'spec' : ''}" aria-label="${c.subject} card, ${c.print} print, number ${c.serial}"><span>${c.set} set, #${String(c.serial).padStart(4, '0')}</span><b>${c.subject}</b><span>${c.print[0].toUpperCase()}${c.print.slice(1)} print</span><span class="notches" aria-hidden="true">${raw(Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''))}</span></div>`;
}

export function render(api) {
  const owned = api.ownedItems();
  const g = myGuild(api);
  const snap = api.me().snapshot;
  const pieces = g ? bannerPieces(g.weeksKeptTotal) : [];
  const honours = warHonours(0);
  const path = seasonPath(api.SIM.seasonStart, api.clock(), snap.season.keptWeeks);
  const milestones = [...snap.milestones].sort((a, b) => b.at.localeCompare(a.at));
  const MS = { level_up: (m) => `Reached Level ${m.value}`, rank_reached: (m) => `Reached ${String(m.value)[0].toUpperCase()}${String(m.value).slice(1)} in Ranked`, season_step: (m) => `Season path step ${m.value} done`, season_ended: (m) => `Season ended at ${m.value}` };

  return html`
  <a class="back-link" href="#/character" style="margin-left:12px">${icon('back', 18)}Character</a>
  <header class="screen-head"><h1>Rewards</h1><p>All cosmetic. Nothing here changes a score, and nothing is for sale.</p></header>
  <div class="cols">
    <div>
      ${raw(GROUPS.map(([slot, label]) => {
        const mine = owned.filter((o) => o.slot === slot);
        const locked = api.LOCKED_ITEMS.filter((o) => o.slot === slot);
        return html`<section class="section" aria-labelledby="rw-${slot}"><div class="section-head"><h2 id="rw-${slot}">${label}</h2><span class="label">${mine.length} owned</span></div>
          <div class="shelf">${raw(mine.map((o) => itemCell(api, o, false)).join(''))}${raw(locked.map((o) => itemCell(api, o, true)).join(''))}</div></section>`;
      }).join(''))}
    </div>
    <div>
      <section class="section" aria-labelledby="rw-drops"><div class="section-head"><h2 id="rw-drops">Drops and cards</h2><span class="label">Sample from the Drop System</span></div>
        <div class="cards">${raw(api.sampleRewards.map(card).join(''))}</div>
        <p class="tiny muted" style="margin-top:8px">From the contract samples (havoc.ecosystem-reward/1). Effort picks the card, chance picks the print. Opening and fusing live in the Drop System mockups.</p>
      </section>
      <section class="section" aria-labelledby="rw-honours"><div class="section-head"><h2 id="rw-honours">War honours</h2><span class="label">Titles from the Ecosystem</span></div>
        <div class="group">${raw(honours.map((h) => html`<div class="row">${icon(h.earned ? 'check' : 'lock')}<div class="row-text"><b>${h.name}</b><span>Keep your week in ${h.at} war weeks</span></div></div>`).join(''))}</div>
      </section>
      <section class="section" aria-labelledby="rw-pieces"><div class="section-head"><h2 id="rw-pieces">Banner pieces</h2><span class="label">${g ? g.name : 'No guild'}</span></div>
        ${raw(g ? html`<div class="pieces">${raw(pieces.map((p) => html`<span class="piece ${p.unlocked ? 'on' : ''}">${icon(p.unlocked ? 'check' : 'lock', 14)}${p.name}, ${p.at} weeks</span>`).join(''))}</div>${raw(owned.some((o) => o.slot === 'bannerPiece') ? html`<div class="shelf" style="margin-top:12px">${raw(owned.filter((o) => o.slot === 'bannerPiece').map((o) => itemCell(api, o, false)).join(''))}</div>` : '')}` : html`<div class="empty"><p>Banner pieces unlock as your guild keeps weeks: 1, 4, 12, 26 and 52.</p><a class="btn btn-secondary" href="#/guild/find">Find a guild</a></div>`)}
      </section>
      <section class="section" aria-labelledby="rw-season"><div class="section-head"><h2 id="rw-season">Season ${api.SIM.seasonId}</h2><a class="label" href="#/quests">Season path</a></div>
        <ol class="path">${raw(path.map((s) => html`<li class="${s.done ? 'done' : s.open ? 'open' : 'locked'}" aria-label="Step ${s.step}">${s.step}</li>`).join(''))}</ol>
        <p class="tiny muted" style="margin-top:8px">${path.filter((s) => s.done).length} of 8 steps done. Step 8 pays the title Path Walker ${api.SIM.seasonId}.</p>
      </section>
      <section class="section" aria-labelledby="rw-ms"><div class="section-head"><h2 id="rw-ms">Milestones</h2></div>
        <ul class="activity">${raw(milestones.map((m) => html`<li><span>${(MS[m.type] || (() => m.type))(m)}</span><time datetime="${m.at}">${localDate(m.at)}</time></li>`).join(''))}</ul>
      </section>
    </div>
  </div>`;
}

export const actions = {
  equip: (el, api, ctx) => ctx.run('equip', { slot: el.dataset.slot, itemId: el.dataset.item || null }, el),
};
