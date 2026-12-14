// The end of a session: what it was, and how it counts for the three ideas and the economy.

import { esc, icon, fmt, clock, km, dayText, topBar, section, row } from './dom.js';
import { summarize } from '../engine/session.js';
import { sessionGain } from '../engine/economy.js';
import { expeditionState, sessionEffect } from '../engine/expedition.js';
import { pathProgress, stageById, FIRST_RUN_RULES } from '../engine/firstrun.js';
import { isSimulated } from '../store.js';

const FLAG_TEXT = Object.freeze({
  shake: 'Part of this session looked like shaking, not steps. That part was not counted.',
  too_even: 'Part of this session had a rhythm too even for a person (like a machine). That part was not counted.',
  vehicle: 'GPS saw speeds no person runs (a car or a bike). Those minutes and that distance were not counted.',
});

function minuteChart(sum) {
  if (!sum.minutes.length) return '<p class="k-small">Under a minute: no whole minutes to show.</p>';
  const max = Math.max(60, ...sum.minutes.map((m) => m.steps));
  const bars = sum.minutes.map((m, i) => {
    const cls = m.vehicle ? 'is-vehicle' : m.run ? 'is-run' : m.active ? 'is-active' : '';
    return `<li class="${cls}" style="height:${Math.max(4, (m.steps / max) * 100)}%" title="Minute ${i + 1}: ${m.steps} steps"></li>`;
  }).join('');
  return `<ul class="rn-bars" aria-label="Steps per minute">${bars}</ul>
    <p class="k-small"><span class="k-you">Amber</span>: active minute (60+ steps). Bright: a run minute, above your walk of about ${sum.walkCadence} steps a minute.</p>`;
}

function ideaRows(rec, ctx) {
  const others = ctx.data.sessions.filter((s) => s.id !== rec.id);
  const before = expeditionState(others);
  const effect = sessionEffect(before, expeditionState(ctx.data.sessions));
  const ghost = rec.ghostId
    ? rec.ghostWon
      ? `You beat your ghost by ${rec.ghostGapMinutes} active min. It counts toward the weekly quest.`
      : rec.ghostTied ? 'A draw: you and your ghost were level at the end. Try again next time.'
      : rec.ghostFinished ? `Your ghost was ${rec.ghostGapMinutes} active min ahead. Something you did well: ${rec.activeMinutes} active minutes.` : 'Race not finished. Your ghost waits for next time.'
    : 'No ghost this time. This session is now a ghost you can race.';
  let first = 'Not a First Run session.';
  if (rec.mode === 'firstrun') {
    const stage = stageById(rec.stage);
    const p = pathProgress(ctx.data.sessions, rec.stage).stages.find((s) => s.id === stage.id);
    first = rec.followed
      ? `Stage ${stage.id} (${esc(stage.name)}): ${p.count} of ${FIRST_RUN_RULES.sessionsPerStage} sessions.${p.card ? ' Stage card earned.' : ''}`
      : `Stage ${stage.id}: this one did not count (it needs the whole plan, with ${Math.round(FIRST_RUN_RULES.followShare * 100)}% of its minutes active). Repeating is normal.`;
  }
  const exp = effect.moved
    ? `You moved 1 leg.${effect.landmarks.length ? ` Landmark reached: ${effect.landmarks.map((l) => esc(l.name)).join(', ')} (card earned).` : ''}`
    : rec.activeMinutes >= 10 ? 'No leg: you already moved 2 legs that day.' : `No leg: a leg needs 10 active minutes (you had ${rec.activeMinutes}).`;
  return `<ul class="k-list is-surface">
    ${row({ iconName: 'swap', title: 'Ghost Run', sub: ghost })}
    ${row({ iconName: 'flag', title: 'First Run', sub: first })}
    ${row({ iconName: 'mapPin', title: 'Expedition', sub: exp })}
  </ul>`;
}

function economyRows(rec, ctx) {
  const before = ctx.data.sessions.filter((s) => s.id !== rec.id && s.startedAt < rec.startedAt);
  const g = sessionGain(before, rec, rec.startedAt + rec.durationMs);
  const yes = (on, text) => (on ? `<b class="is-you">${text}</b>` : 'No');
  return `<ul class="k-list is-surface">
    ${row({ iconName: 'clock', title: 'Active minutes that count', sub: g.capped ? 'The daily cap of 60 was reached. More movement pays nothing more.' : 'At most 60 a day.', end: `<b>${g.countedMinutes}</b>` })}
    ${row({ iconName: 'heart', title: 'Cardio day for the END habit', sub: '20+ active minutes in one session.', end: yes(g.cardioDay, 'Yes') })}
    ${row({ iconName: 'trendUp', title: 'END growth', sub: 'Paid when the week keeps the habit (4 days) or the ghost quest is done. Capped.', end: `<b>+${g.endGrowth.toFixed(1)}</b>` })}
    ${row({ iconName: 'star', title: 'Level', sub: `Level ${g.after.level.level}: ${g.after.level.progress.toFixed(1)} of ${g.after.level.cost.toFixed(1)}.`, end: yes(g.levelUp, 'Up') })}
    ${row({ iconName: 'gift', title: 'Training drop', sub: 'A 20+ active-minute day, inside the limit of 3 a week.', end: yes(g.drop, 'Drop day') })}
    ${row({ iconName: 'calendar', title: 'Kept week', sub: 'Counts as one workout (at most 2 runs a week, mock rule).', end: g.keptWeekNow ? '<b class="is-you">Week kept</b>' : yes(g.keptWeekRun, '+1 workout') })}
    ${row({ iconName: 'crown', title: 'RP', sub: 'Phone steps pay no RP.', end: '<b>+0</b>' })}
    ${row({ iconName: 'swords', title: 'Boss hits (later)', sub: 'If The Strider were live: 1 active minute = 1 hit. The first 40 count in full, then half. 90 a day at most.', end: `<b>${g.bossHits}</b>` })}
  </ul>`;
}

export function renderDone(ctx, id) {
  const rec = ctx.data.sessions.find((s) => s.id === id);
  if (!rec) {
    return `${topBar('Session', { back: '#/' })}<div class="k-empty"><p class="k-body">This session is not on this phone any more.</p><a class="k-cta" href="#/">Back to Run</a></div>`;
  }
  const history = ctx.data.sessions.filter((s) => s.startedAt < rec.startedAt);
  const sum = summarize(rec, history);
  const flags = (rec.flags || []).map((f) => `<div class="k-banner is-info">${icon('info')}<span>${esc(FLAG_TEXT[f] || f)}</span></div>`).join('');
  const tag = rec.sample ? 'Sample session (made up)' : isSimulated(rec) ? 'Simulated session' : 'Phone estimate';
  return `${topBar('Session', { back: ctx.fromHistory ? '#/history' : '#/' })}
    <div class="k-title"><h1>${rec.activeMinutes} active min</h1><p>${esc(dayText(rec.startedAt))} · ${esc(tag)}</p></div>
    <div class="k-pad"><div class="rn-grid is-four">
      <div><b class="k-num">${fmt(sum.steps)}</b><span>steps</span></div>
      <div><b class="k-num">${esc(clock(sum.durationMs))}</b><span>time</span></div>
      <div><b class="k-num">${sum.avgCadence || '–'}</b><span>steps / min</span></div>
      <div><b class="k-num">${rec.gps ? esc(km(sum.distanceM)) : 'Off'}</b><span>${rec.gps ? 'distance' : 'GPS'}</span></div>
    </div>${flags ? `<div class="k-stack rn-gap">${flags}</div>` : ''}</div>
    ${section('Minute by minute', `<div>${minuteChart(sum)}</div>`)}
    ${section('The three ideas', ideaRows(rec, ctx))}
    ${section('How it counts', economyRows(rec, ctx))}
    <div class="k-pad rn-gap k-stack">
      <a class="k-cta" href="#/">Done</a>
      <button class="k-btn is-danger is-block" type="button" data-action="delete" data-id="${esc(rec.id)}">${icon('trash')}Delete this session</button>
    </div>`;
}
