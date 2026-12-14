// Guild: find (filters), profile, create (branding + join type), members and roles,
// Guild weeks kept, banner pieces, weekly objective, activity, report.

import { html, raw, icon, esc, localDate, localDayTime, avatar, rankBadge } from '../dom.js';
import { bannerSvg, SHAPE_NAMES } from '../banner.js';
import { myGuild, guildById, myRole, countedSize, liveScore, personName } from '../derive.js';
import { canJoin, canCreate, bannerPieces, validateDraft, cooldownLeft } from '../../ecosystem/guilds.js';
import { bandFor, bandLabel } from '../../ecosystem/wars.js';
import { GUILD, PERMISSIONS } from '../../ecosystem/config/ecosystem-rules.js';

const filters = { band: 'all', join: 'all', q: '' };
let draft = { name: '', motto: '', shape: 0, colour: 'amber', joinType: 'open' };
let draftErrors = {};
const JOIN_LABEL = { open: 'Open', request: 'Request', invite: 'Invite only' };
const JOIN_HELP = { open: 'Anyone 16+ can join at once.', request: 'People ask, an Officer or the Leader says yes.', invite: 'Only people a member invites.' };
const PERM_LABEL = { edit_branding: 'Edit name, motto, banner', set_join_type: 'Change how people join', promote: 'Make someone an Officer', demote: 'Make an Officer a Member', kick: 'Remove a member (3 a week)', accept_requests: 'Accept requests', invite: 'Invite people', toggle_wars: 'Switch wars on or off', opt_up_band: 'Move up one band', nudge: 'Send a nudge', leave: 'Leave' };

export const title = (api, params) => (params[0] && guildById(api, params[0]) ? guildById(api, params[0]).name : 'Guild');

const piecesOn = (g) => bannerPieces(g.weeksKeptTotal).filter((p) => p.unlocked).map((p) => p.id);
const banner = (g, size = 56) => raw(bannerSvg(g.banner, { pieces: piecesOn(g), trophies: g.record?.w || 0, size, label: g.name }));
const band = (g) => bandFor(countedSize(g), g.optUp);

function guildRow(api, g) {
  const mine = myGuild(api)?.id === g.id;
  const crew = g.members.length <= GUILD.crewMax;
  return html`<a class="row ${mine ? 'is-you' : ''}" href="#/guild/${g.id}">${banner(g, 48)}<div class="row-text"><b class="ellipsis">${g.name}</b><span class="ellipsis">${g.motto || JOIN_HELP[g.joinType]}</span>
    <span class="tiny">${g.members.length} members, band ${bandLabel(band(g))}, ${JOIN_LABEL[g.joinType]}${crew ? ', crew' : ''}</span></div>
    <div class="row-end"><b>${g.weeksKept}</b><span>weeks kept</span></div></a>`;
}

function discovery(api) {
  const me = api.state.eco.users[api.ME.id];
  const wait = cooldownLeft(me, api.clock());
  const q = filters.q.trim().toLowerCase();
  const list = api.state.eco.guilds
    .filter((g) => filters.band === 'all' || String(band(g)) === filters.band)
    .filter((g) => filters.join === 'all' || g.joinType === filters.join)
    .filter((g) => !q || g.name.toLowerCase().includes(q) || (g.motto || '').toLowerCase().includes(q) || g.country.toLowerCase().includes(q))
    .sort((a, b) => b.weeksKept - a.weeksKept || a.name.localeCompare(b.name));
  const seg = (key, value, label) => html`<button type="button" aria-pressed="${String(filters[key] === value)}" data-act="filter" data-key="${key}" data-value="${value}">${label}</button>`;
  const create = canCreate(api.state.eco, api.ME.id, api.clock(), api.me().snapshot.rank.placed);
  return html`
  <header class="screen-head"><h1>Find a guild</h1><p>3 to 30 people. Wars score averages, so a crew of 3 can beat a guild of 30.</p></header>
  ${raw(wait > 0 ? html`<div class="section" style="padding-top:16px"><div class="note warn">${icon('clock')}<span>You left a guild. You can join or start one on <b>${localDayTime(new Date(Date.parse(me.leftGuildAt) + GUILD.leaveCooldownDays * 86400000).toISOString())}</b>.</span></div></div>` : '')}
  ${raw(api.prefs.viewAs === 'under16' ? html`<div class="section" style="padding-top:16px"><div class="note warn">${icon('info')}<span>Viewing as under 16. You can only join invite-only guilds, through someone on your friends list.</span></div></div>` : '')}
  <section class="section" aria-label="Filters">
    <div class="filters">
      <label class="search">${icon('search')}<span class="sr-only">Search guilds</span><input type="search" placeholder="Search by name, motto or country" value="${filters.q}" data-input="q" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Band">${raw(seg('band', 'all', 'All sizes'))}${raw(seg('band', '0', '3-9'))}${raw(seg('band', '1', '10-19'))}${raw(seg('band', '2', '20-30'))}</div>
      <div class="seg" role="group" aria-label="How to join">${raw(seg('join', 'all', 'Any'))}${raw(seg('join', 'open', 'Open'))}${raw(seg('join', 'request', 'Request'))}${raw(seg('join', 'invite', 'Invite'))}</div>
    </div>
  </section>
  <section class="section" aria-labelledby="list-h" style="padding-top:16px">
    <div class="section-head"><h2 id="list-h">${list.length} guilds</h2><span class="label">Sorted by Guild weeks kept</span></div>
    <div class="group" id="guild-list">${raw(list.map((g) => guildRow(api, g)).join('') || html`<div class="empty"><p>No guild matches. Clear a filter, or start your own.</p></div>`)}</div>
  </section>
  <section class="section">
    <div class="empty"><h3>Start your own</h3><p>${create.ok ? 'A crew of 3 friends is enough. You become the Leader.' : create.reason}</p><a class="btn btn-primary" href="#/guild/new" ${raw(create.ok ? '' : 'aria-disabled="true"')}>Start a guild</a></div>
  </section>`;
}

function joinBlock(api, g) {
  const role = myRole(api, g);
  if (role) {
    return html`<div class="btn-row"><a class="btn btn-secondary" href="#/war">${icon('war')}This week's war</a><button type="button" class="btn btn-danger" data-act="leave-ask">Leave</button></div>`;
  }
  const check = canJoin(api.state.eco, api.ME.id, g.id, api.clock());
  if (check.pending) return html`<div class="stack-gap"><div class="note">${icon('clock')}<span>${check.reason}</span></div><button type="button" class="btn btn-secondary" data-act="accept-mine">Simulate: an Officer accepts</button></div>`;
  if (!check.ok) return html`<div class="note warn">${icon('lock')}<span>${check.reason}${check.until ? ` Open again ${localDayTime(check.until)}.` : ''}</span></div>`;
  return html`<button type="button" class="btn btn-primary btn-block" data-act="join" data-guild="${g.id}">${check.mode === 'request' ? 'Ask to join' : 'Join guild'}</button>`;
}

function profile(api, g) {
  const live = liveScore(api, g);
  const s = live.score;
  const objectiveShare = s.counted ? s.kept / s.counted : 0;
  const pieces = bannerPieces(g.weeksKeptTotal);
  const preview = [...g.members].sort((a, b) => (a.role === 'leader' ? -1 : b.role === 'leader' ? 1 : a.role === 'officer' ? -1 : 1)).slice(0, 5);
  const warFeed = (g.wars || []).slice(0, 4).map((w) => ({ at: `${w.weekStart}T12:00:00Z`, text: w.result === 'sat_out' ? 'Sat the war week out (under 3 counted)' : w.result === 'off' ? 'Wars switched off' : `${w.result === 'win' ? 'Won' : w.result === 'loss' ? 'Lost' : 'Drew'} against ${w.opponent === 'shadow' ? 'its Shadow' : guildById(api, w.opponent)?.name || 'a guild'}, ${w.score.total} to ${w.oppScore?.total ?? 0}${w.objective ? '. Guild week kept' : ''}` }));
  const feed = [...(g.activity || []), ...warFeed].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7);
  return html`
  <a class="back-link" href="#/guild/find" style="margin-left:12px">${icon('back', 18)}All guilds</a>
  <div class="cols">
    <div>
      <section class="guild-hero">${banner(g, 88)}<div><h1>${g.name}</h1><p>${g.motto || 'No motto yet.'}</p>
        <div class="btn-row" style="margin-top:10px"><span class="chip">${JOIN_LABEL[g.joinType]}</span><span class="chip">Band ${bandLabel(band(g))}${g.optUp ? ', moved up' : ''}</span><span class="chip">${g.country}</span>${raw(g.warsOn ? '' : '<span class="chip">Wars off</span>')}</div></div></section>
      <section class="section" style="padding-top:20px">${raw(joinBlock(api, g))}</section>
      <section class="section" aria-label="Guild numbers">
        <div class="facts"><div class="lead"><b>${g.weeksKept}</b><span>Guild weeks kept this season</span></div><div><b>${g.members.length}<span class="muted" style="display:inline;font-size:16px">/${GUILD.maxMembers}</span></b><span>Members</span></div><div><b>${g.record.w}-${g.record.d}-${g.record.l}</b><span>Won, drawn, lost</span></div></div>
      </section>
      <section class="section" aria-labelledby="obj-h">
        <div class="section-head"><h2 id="obj-h">This week</h2><span class="label">Goal: 70% keep their week</span></div>
        <div class="panel"><p><b class="num" style="font-size:28px">${s.kept}</b> of ${s.counted} counted have kept their week.</p>
          <div class="bar ${objectiveShare >= GUILD.objectiveShare ? 'ok' : ''}" style="margin-top:10px" role="progressbar" aria-label="Weekly objective" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(objectiveShare * 100)}"><i style="--fill:${Math.min(1, objectiveShare / GUILD.objectiveShare)}"></i></div>
          <p class="small muted" style="margin-top:8px">${objectiveShare >= GUILD.objectiveShare ? 'Met. One more Guild week kept at settle.' : `${Math.max(0, Math.ceil(s.counted * GUILD.objectiveShare) - s.kept)} more to meet it. Missing it costs nothing.`}</p></div>
      </section>
      <section class="section" aria-labelledby="pieces-h">
        <div class="section-head"><h2 id="pieces-h">Banner pieces</h2><span class="label">${g.weeksKeptTotal} weeks kept in all</span></div>
        <div class="pieces">${raw(pieces.map((p) => html`<span class="piece ${p.unlocked ? 'on' : ''}">${icon(p.unlocked ? 'check' : 'lock', 14)}${p.name}, ${p.at}</span>`).join(''))}</div>
        <p class="tiny muted" style="margin-top:8px">Cosmetic only. A trophy piece shows on the banner for each war won.</p>
      </section>
    </div>
    <div>
      <section class="section" aria-labelledby="mem-h">
        <div class="section-head"><h2 id="mem-h">Members</h2><a class="label" href="#/guild/${g.id}/members">All ${g.members.length}, roles</a></div>
        <div class="group">${raw(preview.map((m) => memberRow(api, g, m, false)).join(''))}</div>
      </section>
      <section class="section" aria-labelledby="act-h">
        <div class="section-head"><h2 id="act-h">Activity</h2><span class="label">Your local time</span></div>
        <ul class="activity">${raw(feed.map((a) => html`<li><span>${a.text}</span><time datetime="${a.at}">${localDate(a.at)}</time></li>`).join(''))}</ul>
      </section>
      <section class="section"><div class="note">${icon('info')}<span>No guild chat in this version. Members talk in the app's chats. </span><button type="button" class="btn-ghost btn btn-sm" data-act="report-open" data-guild="${g.id}">Report</button></div></section>
    </div>
  </div>`;
}

const ROLE_LABEL = { leader: 'Leader', officer: 'Officer', member: 'Member' };

function memberRow(api, g, m, manage) {
  const p = m.userId === api.ME.id ? { ...api.ME, name: 'You' } : api.person(m.userId);
  const snap = api.character(m.userId);
  const canManage = manage && myRole(api, g) === 'leader' && m.userId !== api.ME.id;
  const officerCanKick = manage && myRole(api, g) === 'officer' && m.role === 'member';
  const tools = canManage || officerCanKick ? html`<div class="btn-row" style="margin-top:8px">
      ${raw(canManage ? (m.role === 'member' ? html`<button type="button" class="btn btn-secondary btn-sm" data-act="role" data-user="${m.userId}" data-role="officer">Make Officer</button>` : m.role === 'officer' ? html`<button type="button" class="btn btn-secondary btn-sm" data-act="role" data-user="${m.userId}" data-role="member">Make Member</button>` : '') : '')}
      ${raw(m.role !== 'leader' ? html`<button type="button" class="btn btn-danger btn-sm" data-act="kick" data-user="${m.userId}">Remove</button>` : '')}</div>` : '';
  return html`<div class="row ${m.userId === api.ME.id ? 'is-you' : ''}">${avatar(p, { you: m.userId === api.ME.id })}
    <div class="row-text"><button type="button" data-act="inspect" data-user="${m.userId}" style="text-align:left"><b>${p.name}</b></button><span>${ROLE_LABEL[m.role]}, since ${localDate(m.joinedOn)}</span>${raw(tools)}</div>
    ${rankBadge(snap?.rank || 'unranked', 28)}</div>`;
}

function members(api, g) {
  const order = { leader: 0, officer: 1, member: 2 };
  const list = [...g.members].sort((a, b) => order[a.role] - order[b.role] || a.joinedOn.localeCompare(b.joinedOn));
  const roles = ['leader', 'officer', 'member'];
  const allPerms = Object.keys(PERM_LABEL);
  const mine = myRole(api, g);
  return html`
  <a class="back-link" href="#/guild/${g.id}" style="margin-left:12px">${icon('back', 18)}${g.name}</a>
  <header class="screen-head"><h1>Members</h1><p>${g.members.length} of ${GUILD.maxMembers}. One guild at a time. ${mine === 'leader' ? `Removals used this week: ${g.kicksThisWeek || 0} of ${GUILD.kicksPerWeek}.` : ''}</p></header>
  <div class="cols">
    <section class="section" aria-label="Member list">
      ${raw(mine === 'leader' && g.members.length < GUILD.minMembers ? html`<div class="note warn" style="margin-bottom:12px">${icon('info')}<span>A guild needs ${GUILD.minMembers} counted members to play a war week. </span><button type="button" class="btn btn-secondary btn-sm" data-act="invites">Simulate: 3 invites accepted</button></div>` : '')}
      <div class="group">${raw(list.map((m) => memberRow(api, g, m, true)).join(''))}</div>
    </section>
    <section class="section" aria-labelledby="perm-h">
      <div class="section-head"><h2 id="perm-h">Who can do what</h2></div>
      <div class="panel"><table class="perm-table"><thead><tr><th scope="col">Action</th>${raw(roles.map((r) => html`<th scope="col">${ROLE_LABEL[r]}</th>`).join(''))}</tr></thead>
      <tbody>${raw(allPerms.map((p) => html`<tr><td>${PERM_LABEL[p]}</td>${raw(roles.map((r) => (PERMISSIONS[r].includes(p) ? '<td class="yes">Yes</td>' : '<td class="no">No</td>')).join(''))}</tr>`).join(''))}</tbody></table></div>
      <p class="tiny muted" style="margin-top:8px">If the Leader is away 14 days, the longest-serving Officer takes over, then the longest-serving Member. A removed member cannot rejoin for 7 days.</p>
    </section>
  </div>`;
}

function createForm(api) {
  const check = canCreate(api.state.eco, api.ME.id, api.clock(), api.me().snapshot.rank.placed);
  const v = validateDraft(draft);
  const err = (k) => (draftErrors[k] ? html`<span class="err" id="err-${k}">${draftErrors[k]}</span>` : '');
  const inv = (k) => raw(draftErrors[k] ? `data-invalid aria-describedby="err-${k}"` : '');
  return html`
  <a class="back-link" href="#/guild/find" style="margin-left:12px">${icon('back', 18)}All guilds</a>
  <header class="screen-head"><h1>Start a guild</h1><p>Free. No paid boosts. You become the Leader.</p></header>
  ${raw(!check.ok ? html`<div class="section"><div class="note warn">${icon('lock')}<span>${check.reason}</span></div></div>` : '')}
  <div class="cols">
    <form class="section form" data-form="create" novalidate>
      <div class="field" ${inv('name')}><label for="g-name">Name</label><input id="g-name" name="name" maxlength="${GUILD.nameMax + 6}" value="${draft.name}" data-input="draft" autocomplete="off" required><span class="hint"><span>${GUILD.nameMin} to ${GUILD.nameMax} characters</span><span id="name-count">${draft.name.trim().length}/${GUILD.nameMax}</span></span>${raw(err('name'))}</div>
      <div class="field" ${inv('motto')}><label for="g-motto">Motto <span class="muted">(optional)</span></label><textarea id="g-motto" name="motto" maxlength="${GUILD.mottoMax + 10}" data-input="draft">${draft.motto}</textarea><span class="hint"><span>Shown on your guild page</span><span id="motto-count">${draft.motto.trim().length}/${GUILD.mottoMax}</span></span>${raw(err('motto'))}</div>
      <fieldset class="field"><legend>Banner</legend>
        <div class="seg" role="group" aria-label="Banner colour" style="max-width:260px">${raw(['amber', 'blue'].map((c) => html`<button type="button" aria-pressed="${String(draft.colour === c)}" data-act="colour" data-value="${c}">${c === 'amber' ? 'Amber' : 'Blue'}</button>`).join(''))}</div>
        <div class="shape-grid" role="group" aria-label="Banner shape">${raw(SHAPE_NAMES.map((n, i) => html`<button type="button" aria-pressed="${String(draft.shape === i)}" aria-label="${n}" data-act="shape" data-value="${i}">${raw(bannerSvg({ shape: i, colour: draft.colour }, { size: 64, label: n }))}</button>`).join(''))}</div>
        <span class="hint"><span>12 preset shapes. No uploads in this version.</span></span>${raw(err('shape'))}</fieldset>
      <fieldset class="field"><legend>How people join</legend>
        <div class="choice">${raw(['open', 'request', 'invite'].map((t) => html`<label><input type="radio" name="joinType" value="${t}" ${raw(draft.joinType === t ? 'checked' : '')} data-input="draft"><span><span>${JOIN_LABEL[t]}</span><small>${JOIN_HELP[t]}</small></span></label>`).join(''))}</div>${raw(err('joinType'))}</fieldset>
      <button type="submit" class="btn btn-primary btn-block" ${raw(check.ok ? '' : 'disabled')}>Start guild</button>
    </form>
    <aside class="section" aria-label="Preview">
      <div class="section-head"><h2>Preview</h2></div>
      <div class="preview-card" id="preview">${raw(bannerSvg({ shape: draft.shape, colour: draft.colour }, { size: 72 }))}<div><h3 id="pv-name">${v.clean.name || 'Your guild'}</h3><p class="small muted" id="pv-motto">${v.clean.motto || 'Your motto'}</p><span class="chip" style="margin-top:6px">${JOIN_LABEL[draft.joinType]}</span></div></div>
      <ul class="lines" style="margin-top:12px"><li>Needs an account 14+ days old, placed in Ranked, and age 16+.</li><li>3 to 30 members. A crew of 3 or 4 friends plays by the same rules.</li><li>Report flow and admin console handle names and mottos. Admins can reset them.</li></ul>
    </aside>
  </div>`;
}

export function render(api, params) {
  const [id, sub] = params;
  if (id === 'new') return createForm(api);
  if (id === 'find') return discovery(api);
  const g = id ? guildById(api, id) : myGuild(api);
  if (!g) return id ? html`<header class="screen-head"><h1>Guild not found</h1></header><div class="section"><div class="empty"><p>That guild is gone, or the link is wrong.</p><a class="btn btn-secondary" href="#/guild/find">All guilds</a></div></div>` : discovery(api);
  return sub === 'members' ? members(api, g) : profile(api, g);
}

function readDraft(form) {
  const fd = new FormData(form);
  return { ...draft, name: String(fd.get('name') || ''), motto: String(fd.get('motto') || ''), joinType: String(fd.get('joinType') || draft.joinType) };
}

function updatePreview() {
  const n = document.getElementById('pv-name');
  if (!n) return;
  const v = validateDraft(draft);
  n.textContent = v.clean.name || 'Your guild';
  document.getElementById('pv-motto').textContent = v.clean.motto || 'Your motto';
  document.getElementById('name-count').textContent = `${draft.name.trim().length}/${GUILD.nameMax}`;
  document.getElementById('motto-count').textContent = `${draft.motto.trim().length}/${GUILD.mottoMax}`;
}

export const inputs = {
  q: (el, api, ctx) => {
    filters.q = el.value;
    const list = document.getElementById('guild-list');
    const pos = el.selectionStart;
    ctx.render({ keepScroll: true });
    const again = document.querySelector('[data-input="q"]');
    if (again && list) { again.focus(); again.setSelectionRange(pos, pos); }
  },
  draft: (el) => {
    const form = el.closest('form');
    draft = readDraft(form);
    updatePreview();
  },
};

export const forms = {
  create: async (form, api, ctx) => {
    draft = readDraft(form);
    const v = validateDraft(draft);
    draftErrors = v.errors;
    if (!v.ok) { ctx.render({ keepScroll: true }); ctx.toast('Check the form.', true); return; }
    const res = await ctx.run('create', { draft: { ...draft } }, form.querySelector('[type="submit"]'));
    if (res.ok) { draft = { name: '', motto: '', shape: 0, colour: 'amber', joinType: 'open' }; draftErrors = {}; ctx.go(`#/guild/${res.guildId}/members`); return; }
    draftErrors = res.errors || {};
    ctx.render({ keepScroll: true });
  },
};

export const actions = {
  filter: (el, api, ctx) => { filters[el.dataset.key] = el.dataset.value; ctx.render({ keepScroll: true }); },
  shape: (el, api, ctx) => { draft = { ...readDraft(el.closest('form')), shape: Number(el.dataset.value) }; ctx.render({ keepScroll: true }); },
  colour: (el, api, ctx) => { draft = { ...readDraft(el.closest('form')), colour: el.dataset.value }; ctx.render({ keepScroll: true }); },
  join: (el, api, ctx) => ctx.run('join', { guildId: el.dataset.guild }, el),
  'accept-mine': (el, api, ctx) => ctx.run('acceptMine', {}, el),
  'leave-ask': (el, api, ctx) => ctx.openSheet('Leave this guild?', html`<p>You still count for this war week. After you leave, you wait <b>7 days</b> before you can join or start another guild.</p><div class="btn-row"><button type="button" class="btn btn-danger" data-act="leave">Leave guild</button><button type="button" class="btn btn-secondary" data-act="close-sheet">Stay</button></div>`),
  leave: async (el, api, ctx) => { ctx.closeSheet(true); const r = await ctx.run('leave', {}, el); if (r.ok) ctx.go('#/guild/find'); },
  invites: (el, api, ctx) => ctx.run('invitesAccepted', {}, el),
  role: (el, api, ctx) => ctx.run('setRole', { userId: el.dataset.user, role: el.dataset.role }, el),
  kick: (el, api, ctx) => ctx.openSheet('Remove this member?', html`<p>${personName(api, el.dataset.user)} cannot rejoin this guild for 7 days. They still count for this war week. Your guild can remove at most 3 people a week.</p><div class="btn-row"><button type="button" class="btn btn-danger" data-act="kick-do" data-user="${el.dataset.user}">Remove</button><button type="button" class="btn btn-secondary" data-act="close-sheet">Keep</button></div>`),
  'kick-do': async (el, api, ctx) => { ctx.closeSheet(true); await ctx.run('kick', { userId: el.dataset.user }, el); },
  'report-open': (el, api, ctx) => ctx.openSheet('Report this guild', html`<form data-form="report" class="form" style="gap:16px"><input type="hidden" name="guildId" value="${el.dataset.guild}">
      <fieldset class="field"><legend>What is wrong?</legend><div class="choice">${raw([['name', 'The name'], ['motto', 'The motto']].map(([v, l], i) => html`<label><input type="radio" name="what" value="${v}" ${raw(i === 0 ? 'checked' : '')}><span>${l}</span></label>`).join(''))}</div></fieldset>
      <fieldset class="field"><legend>Why?</legend><div class="choice">${raw([['offensive', 'Offensive'], ['hate', 'Hate or harassment'], ['impersonation', 'Pretends to be someone'], ['spam', 'Spam'], ['other', 'Something else']].map(([v, l], i) => html`<label><input type="radio" name="reason" value="${v}" ${raw(i === 0 ? 'checked' : '')}><span>${l}</span></label>`).join(''))}</div></fieldset>
      <p class="tiny muted">It goes to the admin console with its audit log. The Leader never sees who reported.</p>
      <button type="submit" class="btn btn-primary btn-block">Send report</button></form>`),
};

export const reportForm = async (form, api, ctx) => {
  const fd = new FormData(form);
  ctx.closeSheet(true);
  await ctx.run('report', { guildId: fd.get('guildId'), what: fd.get('what'), reason: fd.get('reason') });
};
forms.report = reportForm;
