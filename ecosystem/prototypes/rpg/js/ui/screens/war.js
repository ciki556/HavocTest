// War: this week's war live, both sides, member contributions (kept or not, never lifts),
// fairness, rewards, past wars and the Shadow war state.

import { html, raw, esc, icon, g1, localDayTime, weekLabel, avatar } from '../dom.js';
import { bannerSvg } from '../banner.js';
import { myGuild, guildById, liveWar, livePairing } from '../derive.js';
import { canNudge, warHonours, bandLabel } from '../../ecosystem/wars.js';
import { WAR } from '../../ecosystem/config/ecosystem-rules.js';

const FEATURED = 'g_lantern';
export const title = () => 'War';

const STATE_TEXT = { kept: 'Kept', not_yet: 'Not yet', excused: 'Excused', not_counted: 'Not counted' };
const RESULT = { win: 'Win', loss: 'Loss', draw: 'Draw', sat_out: 'Sat out', off: 'Off' };

function sideName(g) {
  return g ? raw(`${bannerSvg(g.banner, { size: 28, label: g.name })}<span class="ellipsis">${esc(g.name)}</span>`) : raw('<span class="shadow-mark" style="width:28px;height:28px;font-size:13px">S</span><span>Shadow</span>');
}

function memberRows(api, war, members, rowsById, mine, side = mine ? 'left' : 'right') {
  return members.map((m) => {
    const row = rowsById[m.userId];
    const p = m.userId === api.ME.id ? { ...api.ME, name: 'You' } : api.person(m.userId);
    const detail = m.state === 'not_yet' ? `${row?.soFar || 0} of 2 workouts so far` : m.state === 'kept' ? (m.beating?.neutral ? 'Kept. Scores 25 on the lift half: too little lift history or no weighted sets' : 'Kept their week') : m.why;
    const target = { userId: m.userId, state: m.state, muted: row?.muted };
    const nudge = mine && m.userId !== api.ME.id ? canNudge({ senderId: api.ME.id, target, sent: api.state.nudges, weekStart: war.weekStart }) : null;
    const nudged = api.state.nudges.some((n) => n.to === m.userId && n.weekStart === war.weekStart);
    const btn = nudge && (nudge.ok || nudged) ? html`<button type="button" class="btn btn-secondary btn-sm" data-act="nudge" data-user="${m.userId}" ${raw(nudge.ok ? '' : 'disabled')}>${icon('bell', 16)}${nudged ? 'Nudged' : 'Nudge'}</button>` : '';
    return html`<div class="row war-member">${avatar(p, { you: m.userId === api.ME.id, them: side === 'right' })}<div class="row-text"><button type="button" data-act="inspect" data-user="${m.userId}" style="text-align:left"><b>${p.name}</b></button><span>${detail}${row?.muted && m.state === 'not_yet' ? '. Has nudges muted' : ''}</span></div>${raw(btn)}<span class="member-state ${m.state}">${STATE_TEXT[m.state]}</span></div>`;
  }).join('');
}

function halves(mine, them) {
  const t = them?.score || { showingUp: null, beating: null };
  const shadow = them?.shadow;
  const cell = (label, a, b, max) => html`<div><span class="label">${label}</span><div class="pair"><b class="you-text">${g1(a)}</b><b class="them-text">${b === null ? '-' : g1(b)}</b></div>
    <div class="bar" style="margin-top:8px"><i style="--fill:${a / max}"></i></div>${raw(b === null ? '' : html`<div class="bar them" style="margin-top:4px"><i style="--fill:${b / max}"></i></div>`)}</div>`;
  if (shadow !== undefined) return html`<div class="halves">${raw(cell('Showing up, of 50', mine.showingUp, null, 50))}${raw(cell('Beating your usual, of 50', mine.beating, null, 50))}</div>`;
  return html`<div class="halves">${raw(cell('Showing up, of 50', mine.showingUp, t.showingUp, 50))}${raw(cell('Beating your usual, of 50', mine.beating, t.beating, 50))}</div>`;
}

function fairness() {
  return html`<div class="panel stack-gap"><h3>Half for showing up, half for beating your own usual.</h3>
    <ul class="small" style="margin:0;padding-left:18px;color:var(--muted)">
      <li><b style="color:var(--text)">Showing up, 50:</b> the share of counted members who keep their week (2 workouts in their own Monday to Sunday).</li>
      <li><b style="color:var(--text)">Beating your usual, 50:</b> the average, over members who kept their week, of how each one did against their own recent lifts. 5% under your usual scores 0, your usual scores 25, 5% over scores 50.</li>
      <li>Averages, never totals, so a crew of 3 can beat a guild of 30. New to lifting? You score 25 for that half.</li>
      <li>Holidays and streak savers take you out of the count. Accounts under 7 days and people under review are not counted.</li>
      <li>Guilds meet guilds of a similar size (bands 3-9, 10-19, 20-30) with a similar recent score, never the same guild twice in 4 weeks.</li>
    </ul></div>`;
}

function liveView(api, g, spectating) {
  const w = liveWar(api, g);
  const mine = w.mine.score;
  const theirTotal = w.them?.shadow !== undefined ? w.them.shadow : w.them?.score.total || 0;
  const share = mine.total + theirTotal > 0 ? (mine.total / (mine.total + theirTotal)) * 100 : 50;
  const bandInfo = livePairing(api)[`band${w.pairing.band}`];
  const rowsMine = Object.fromEntries(w.mine.rows.map((r) => [r.userId, r]));
  const rowsThem = w.them?.rows ? Object.fromEntries(w.them.rows.map((r) => [r.userId, r])) : {};
  const honours = warHonours(0);
  let status = '';
  if (w.pairing.off) status = html`<div class="note">${icon('info')}<span>This guild has wars switched off. It still plays for its weekly objective.</span></div>`;
  else if (mine.status === 'sat_out') status = html`<div class="note warn">${icon('info')}<span>Fewer than ${WAR.minCounted} counted members this week, so the guild sits this war out. No result, nothing lost.</span></div>`;
  else if (mine.status === 'void') status = html`<div class="note warn">${icon('info')}<span>Half or more of the counted roster is under review, so this war is void and the other side gets the win.</span></div>`;
  else if (w.pairing.opponent === 'shadow') status = html`<div class="note">${icon('moon')}<span><b>Shadow war.</b> ${w.pairing.waitingForBand ? `Only ${bandInfo.eligible} guild${bandInfo.eligible === 1 ? '' : 's'} in band ${bandLabel(w.pairing.band)} had 3+ counted last week. Real pairing starts at ${WAR.pairingMinGuilds}.` : 'No opponent was free in your band this week.'} You play your own last 4 weeks' average, ${g1(w.them.shadow)}. Beat it by 1 to win; within 1 is a draw.</span></div>`;
  const youInfo = !spectating && rowsMine[api.ME.id]?.joinedThisWeek ? html`<div class="note">${icon('clock')}<span>You joined after this week's settle, so you count from next week. The roster is fixed at settle.</span></div>` : '';

  return html`
  <header class="screen-head"><h1>${spectating ? 'Watch a war' : 'This week'}</h1><p>${weekLabel(w.weekStart)}. Settles ${localDayTime(w.settleAt)}, your time, when every time zone has finished Sunday.</p></header>
  ${raw(spectating ? html`<div class="section" style="padding-top:14px"><div class="note">${icon('guild')}<span>You are not in a guild, so here is ${g.name}'s war. </span><a class="btn btn-primary btn-sm note-action" href="#/guild/find">Find a guild</a></div></div>` : '')}
  <div class="cols wide-left">
    <div>
      <section class="war-poster" aria-label="Scoreboard">
        <div class="war-sides">
          <div class="war-side left"><span class="g-name">${sideName(g)}</span><span class="score" aria-label="${g.name} ${g1(mine.total)}">${g1(mine.total)}</span><span class="kept">${mine.kept} of ${mine.counted} have kept their week</span></div>
          <span class="war-vs" aria-hidden="true">VS</span>
          <div class="war-side right"><span class="g-name">${sideName(w.them?.guild || null)}</span><span class="score">${w.them ? g1(theirTotal) : '-'}</span><span class="kept">${w.them?.score ? `${w.them.score.kept} of ${w.them.score.counted} have kept their week` : w.them ? 'Average of its last 4 weeks' : 'No war'}</span></div>
        </div>
        <div class="seam" style="--share:${share.toFixed(1)}%" aria-hidden="true"></div>
        <div class="war-foot"><span>Score so far</span><span>Band <b>${bandLabel(w.pairing.band)}</b></span></div>
      </section>
      <section class="section" style="padding-top:12px">${raw(status)}${raw(youInfo)}</section>
      <section class="section" style="padding-top:12px">${raw(halves(mine, w.them))}</section>
      <section class="section" aria-labelledby="mine-h">
        <div class="section-head"><h2 id="mine-h">${spectating ? g.name : 'Your guild'}</h2><span class="label">Kept or not. Never lifts.</span></div>
        <div class="group">${raw(memberRows(api, w, mine.members, rowsMine, !spectating, 'left'))}</div>
        <p class="tiny muted" style="margin-top:8px">One nudge per person per week: "Your guild is counting on you this week". Never to anyone excused or already kept. Anyone can mute nudges.</p>
      </section>
      ${raw(w.them?.score ? html`<section class="section" aria-labelledby="them-h"><div class="section-head"><h2 id="them-h">${w.them.guild.name}</h2><span class="label">The other side</span></div><div class="group">${raw(memberRows(api, w, w.them.score.members, rowsThem, false))}</div></section>` : '')}
    </div>
    <div>
      <section class="section" aria-labelledby="fair-h"><div class="section-head"><h2 id="fair-h">How it is fair</h2></div>${raw(fairness())}</section>
      <section class="section" aria-labelledby="rew-h">
        <div class="section-head"><h2 id="rew-h">Rewards</h2><span class="label">No RP. No stat growth.</span></div>
        <div class="group">
          <div class="row">${raw(bannerSvg(g.banner, { size: 40, trophies: 1 }))}<div class="row-text"><b>A trophy piece on a win</b><span>Shows on the guild banner</span></div></div>
          <div class="row"><div class="row-text"><b>War record</b><span>On the guild page</span></div><div class="record"><span><b>${g.record.w}</b> W</span><span><b>${g.record.d}</b> D</span><span><b>${g.record.l}</b> L</span></div></div>
          ${raw(honours.map((h) => html`<div class="row">${icon('lock')}<div class="row-text"><b>${h.name}</b><span>Personal war honour, a title</span></div></div>`).join(''))}
        </div>
      </section>
      <section class="section" aria-labelledby="past-h">
        <div class="section-head"><h2 id="past-h">Past wars</h2><span class="label">${(g.wars || []).length} weeks</span></div>
        <div class="group">${raw((g.wars || []).map((pw) => html`<a class="row" href="#/war/${encodeURIComponent(pw.id)}"><div class="row-text"><b>${pw.opponent === 'shadow' ? 'Shadow' : pw.opponent ? guildById(api, pw.opponent)?.name || 'A guild' : 'No war'}</b><span>${weekLabel(pw.weekStart)}${pw.objective ? ', Guild week kept' : ''}</span></div><div class="row-end"><span class="result ${pw.result}">${RESULT[pw.result]}</span><span>${pw.score.status === 'scored' ? `${g1(pw.score.total)} to ${g1(pw.oppScore?.total ?? 0)}` : pw.score.status === 'void' ? 'Void' : 'Under 3 counted'}</span></div></a>`).join('') || html`<div class="empty"><p>No past wars yet. The first one settles on Monday.</p></div>`)}</div>
      </section>
    </div>
  </div>`;
}

function pastView(api, warId) {
  const gid = warId.split(':')[1];
  const g = guildById(api, gid);
  const pw = g?.wars?.find((w) => w.id === warId);
  if (!pw) return html`<header class="screen-head"><h1>War not found</h1></header><div class="section"><div class="empty"><p>That war is not in the record.</p><a class="btn btn-secondary" href="#/war">This week</a></div></div>`;
  const og = pw.opponent && pw.opponent !== 'shadow' ? guildById(api, pw.opponent) : null;
  const ow = og?.wars?.find((w) => w.weekStart === pw.weekStart);
  const list = (members, mine) => members.map((m) => {
    const p = m.userId === api.ME.id ? { ...api.ME, name: 'You' } : api.person(m.userId);
    return html`<div class="row">${avatar(p, { them: !mine })}<div class="row-text"><b>${p.name}</b><span>${m.why || (m.state === 'kept' ? 'Kept their week' : 'Did not keep the week')}</span></div><span class="member-state ${m.state === 'not_yet' ? 'not_yet' : m.state}">${m.state === 'not_yet' ? 'Missed' : STATE_TEXT[m.state]}</span></div>`;
  }).join('');
  return html`
  <a class="back-link" href="#/war" style="margin-left:12px">${icon('back', 18)}War</a>
  <header class="screen-head"><h1>${RESULT[pw.result]}</h1><p>${g.name} against ${og ? og.name : pw.opponent === 'shadow' ? 'its Shadow' : 'nobody'}, ${weekLabel(pw.weekStart)}. Settled ${localDayTime(new Date(Date.parse(`${pw.weekStart}T12:00:00Z`) + 7 * 86400000).toISOString())}.</p></header>
  <div class="cols">
    <div>
      <section class="war-poster" aria-label="Final score"><div class="war-sides">
        <div class="war-side left"><span class="g-name">${sideName(g)}</span><span class="score">${g1(pw.score.total)}</span><span class="kept">${pw.score.kept} of ${pw.score.counted} kept</span></div>
        <span class="war-vs" aria-hidden="true">VS</span>
        <div class="war-side right"><span class="g-name">${sideName(og)}</span><span class="score">${g1(pw.oppScore?.total ?? 0)}</span><span class="kept">${ow ? `${ow.score.kept} of ${ow.score.counted} kept` : 'Its last 4 weeks'}</span></div>
      </div><div class="seam" style="--share:${pw.score.total + (pw.oppScore?.total || 0) > 0 ? ((pw.score.total / (pw.score.total + (pw.oppScore?.total || 0))) * 100).toFixed(1) : 50}%" aria-hidden="true"></div></section>
      <section class="section" style="padding-top:12px">${raw(halves(pw.score, ow ? { score: ow.score } : { shadow: pw.oppScore?.total }))}</section>
      <section class="section"><div class="section-head"><h2>${g.name}</h2><span class="label">${pw.objective ? 'Guild week kept' : 'Objective missed, nothing lost'}</span></div><div class="group">${raw(list(pw.score.members, true))}</div></section>
    </div>
    <div>${raw(ow ? html`<section class="section"><div class="section-head"><h2>${og.name}</h2></div><div class="group">${raw(list(ow.score.members, false))}</div></section>` : html`<section class="section"><div class="note">${icon('moon')}<span>A Shadow war: the guild played its own average of its last 4 settled weeks.</span></div></section>`)}</div>
  </div>`;
}

export function render(api, params) {
  if (params[0]) return pastView(api, params[0]);
  const g = myGuild(api);
  if (g) return liveView(api, g, false);
  return liveView(api, guildById(api, FEATURED) || api.state.eco.guilds[0], true);
}

export const actions = {
  nudge: (el, api, ctx) => {
    const g = myGuild(api);
    const w = liveWar(api, g);
    const m = w.mine.score.members.find((x) => x.userId === el.dataset.user);
    const row = w.mine.rows.find((r) => r.userId === el.dataset.user);
    return ctx.run('nudge', { userId: el.dataset.user, row: { userId: m.userId, state: m.state, muted: row?.muted } }, el);
  },
};

