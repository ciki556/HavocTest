// Character: Level, radar, the ten stats, rank and RP, recent growth, equipped items.
// Reads the character snapshot (Progression) and the loadout (Ecosystem).

import { html, raw, icon, g1, plus, rankBadge, RANK_NAMES, localDate, weekLabel } from '../dom.js';
import { radar } from '../radar.js';
import { myGuild } from '../derive.js';

let showGhost = false;
const SLOT_NAMES = { title: 'Title', frame: 'Frame', nameplate: 'Nameplate', badge: 'Badge', bannerPiece: 'Banner piece' };

export const title = () => 'Character';

export function itemName(api, id) {
  if (!id) return null;
  return api.ownedItems().find((o) => o.id === id)?.name || null;
}

export function frameClass(id) {
  return `frame-${(id || 'frame.plain').split('.')[1]}`;
}

function statRow(s) {
  const unrated = s.rated === false;
  const grown = Math.max(0, s.value - s.baseline);
  return html`<div class="stat-row">
    <span class="name">${s.name}</span>
    <span class="val ${unrated ? 'unrated' : ''}" aria-label="${unrated ? 'Not rated yet' : `${g1(s.value)} out of 100`}">${unrated ? '?' : g1(s.value)}</span>
    <span class="track" aria-hidden="true"><b style="width:${s.baseline}%"></b><i style="left:${s.baseline}%;width:${grown}%"></i></span>
    <span class="meta"><span class="gain ${s.monthGain > 0 ? '' : 'zero'}">${plus(s.monthGain)} this month</span><span>${unrated ? `? until 4 weeks of evidence (${s.evidenceWeeks} so far)` : s.source}</span></span>
  </div>`;
}

export function render(api) {
  const { character: c, snapshot } = api.me();
  const loadout = api.state.loadout;
  const guild = myGuild(api);
  const stats = Object.values(c.stats);
  const ghost = showGhost ? api.ME_LATER_RUN.stats : null;
  const lastWeek = [...c.history].reverse().find((h) => h.items.length);
  const nameplate = loadout.nameplate ? `nameplate-${loadout.nameplate.split('.')[1]}` : '';
  const elig = snapshot.eligibility;
  const standing = elig.underReview ? html`<span class="chip chip-warn">Under review</span>` : elig.competitive ? html`<span class="chip chip-ok">Competitive</span>` : html`<span class="chip">Casual</span>`;

  return html`
  <div class="cols wide-left">
    <div>
      <h1 class="sr-only">Character</h1>
      <section class="hero" aria-labelledby="char-name">
        <div class="hero-id">
          <span class="framed ${frameClass(loadout.frame)}"><span class="av av-you" style="--av:64px" aria-hidden="true">${api.ME.initials}</span></span>
          <div class="who"><b id="char-name" class="${nameplate}">${api.ME.name}</b><span>${itemName(api, loadout.title) || 'No title equipped'}</span>
          <span class="tiny muted">${guild ? guild.name : 'No guild yet'}</span></div>
        </div>
        <div class="level-block">
          <span class="level-num" aria-label="Level ${c.level}">${c.level}</span>
          <div class="level-side">
            <span class="label">Level</span>
            <div class="bar" role="progressbar" aria-label="Progress to the next Level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(c.levelProgress * 100)}"><i style="--fill:${c.levelProgress}"></i></div>
            <p class="small muted">${g1(c.toNext)} growth to Level ${c.level + 1}. Lifetime, never resets, never ranks anyone.</p>
          </div>
        </div>
        <div class="radar-wrap">${raw(radar(c.stats, { ghost }))}</div>
        <div class="legend"><span><i></i>Trained</span><span><i class="base"></i>Baseline (frozen)</span>
          <span><i class="ghost"></i><button type="button" data-act="ghost" aria-pressed="${String(showGhost)}">${showGhost ? 'Hide' : 'Show'} later run</button></span></div>
        <p class="tiny muted" style="text-align:center;margin-top:6px">Baseline from your Stat Builder run on ${localDate(api.seed.createdAt)}. Self-reported, not a test.${showGhost ? ` Blue: later run on ${localDate(api.ME_LATER_RUN.completedAt)}, for comparison only.` : ''}</p>
      </section>

      <section class="section" aria-labelledby="rank-h">
        <div class="section-head"><h2 id="rank-h">Rank</h2><span class="label">Ranked, unchanged</span></div>
        <div class="group">
          <div class="row">${rankBadge(snapshot.rank.key, 40)}<div class="row-text"><b>${RANK_NAMES[snapshot.rank.key]}</b><span>Season ${snapshot.season.id}, ${snapshot.season.keptWeeks} kept weeks</span></div><div class="row-end"><b>${snapshot.rp}</b><span>RP</span></div></div>
          <a class="row" href="#/standing">${icon('shieldCheck')}<div class="row-text"><b>Standing</b><span>Who can see you on boards and in wars</span></div>${standing}</a>
          <a class="row" href="#/rewards">${icon('gift')}<div class="row-text"><b>Rewards</b><span>Titles, honours, banner pieces, drops</span></div>${icon('chevron')}</a>
        </div>
      </section>
    </div>

    <div>
      <section class="section" aria-labelledby="stats-h">
        <div class="section-head"><h2 id="stats-h">Stats</h2><span class="label">Never goes down</span></div>
        <div class="group">
          <div class="domain-head"><h3>Body</h3><span class="label">Logged training and habits</span></div>
          ${raw(stats.filter((s) => s.domain === 'body').map(statRow).join(''))}
        </div>
        <div class="group" style="margin-top:12px">
          <div class="domain-head"><h3>Life</h3><span class="label">Logic, Charisma, Creativity: self-ticked habit</span></div>
          ${raw(stats.filter((s) => s.domain === 'life').map(statRow).join(''))}
        </div>
      </section>

      <section class="section" aria-labelledby="growth-h">
        <div class="section-head"><h2 id="growth-h">Last week</h2><span class="label">${lastWeek ? weekLabel(lastWeek.weekStart) : ''}</span></div>
        ${raw(lastWeek ? html`<ul class="lines">${raw(lastWeek.items.map((i) => html`<li><b>${i.line.split(':')[0]}</b>:${i.line.slice(i.line.indexOf(':') + 1)}${raw(i.source === 'self-ticked habit' ? '<span class="src">self-ticked habit</span>' : '')}</li>`).join(''))}</ul>` : html`<div class="empty"><p>No growth yet. Keep a week (2 workouts) and it shows here.</p></div>`)}
      </section>

      <section class="section" aria-labelledby="loadout-h">
        <div class="section-head"><h2 id="loadout-h">Equipped</h2><span class="label">Cosmetic only</span></div>
        <div class="loadout">
          ${raw(Object.keys(SLOT_NAMES).map((slot) => {
            const name = itemName(api, loadout[slot]);
            return html`<button type="button" class="slot" data-act="equip-open" data-slot="${slot}"><span class="label">${SLOT_NAMES[slot]}</span><b class="${name ? '' : 'is-empty'}">${name || 'Empty'}</b></button>`;
          }).join(''))}
          <a class="slot" href="#/rewards"><span class="label">All items</span><b>Open rewards</b></a>
        </div>
      </section>
    </div>
  </div>`;
}

function equipSheet(api, slot, ctx) {
  const owned = api.ownedItems().filter((o) => o.slot === slot);
  const locked = api.LOCKED_ITEMS.filter((o) => o.slot === slot);
  const on = api.state.loadout[slot];
  const rows = owned.map((o) => html`<button type="button" class="row ${o.id === on ? 'is-you' : ''}" data-act="equip" data-slot="${slot}" data-item="${o.id}" aria-pressed="${String(o.id === on)}">
      <div class="row-text"><b>${o.name}</b><span>${o.how}. From ${o.from}.</span></div>${raw(o.id === on ? '<span class="chip chip-you">On</span>' : '<span class="chip">Equip</span>')}</button>`).join('');
  const lockedRows = locked.map((o) => html`<div class="row" aria-disabled="true">${icon('lock')}<div class="row-text"><b class="muted">${o.name}</b><span>${o.how}. From ${o.from}.</span></div></div>`).join('');
  const none = slot === 'bannerPiece' && owned.length === 0 ? html`<div class="note">${icon('info')}<span>Banner pieces come from your guild's Guild weeks kept. Join a guild to unlock them.</span></div>` : '';
  ctx.openSheet(`Equip ${SLOT_NAMES[slot].toLowerCase()}`, html`${raw(none)}<div class="group">${raw(rows)}${raw(on ? html`<button type="button" class="row" data-act="equip" data-slot="${slot}" data-item=""><div class="row-text"><b>Take it off</b></div></button>` : '')}${raw(lockedRows)}</div>`);
}

export const actions = {
  ghost: (el, api, ctx) => { showGhost = !showGhost; ctx.render({ keepScroll: true }); },
  'equip-open': (el, api, ctx) => equipSheet(api, el.dataset.slot, ctx),
  equip: async (el, api, ctx) => {
    ctx.closeSheet(true);
    await ctx.run('equip', { slot: el.dataset.slot, itemId: el.dataset.item || null }, el);
  },
};
