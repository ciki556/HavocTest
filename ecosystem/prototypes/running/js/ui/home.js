// Home (the running hub) and History.

import { esc, icon, fmt, km, clock, dayText, topBar, row, section } from './dom.js';
import { weekLedger, FAKE_PROFILE } from '../engine/economy.js';
import { ghostChoices } from '../engine/ghost.js';
import { pathProgress, STAGES } from '../engine/firstrun.js';
import { expeditionState } from '../engine/expedition.js';
import { isSimulated } from '../store.js';

export function ledgerRows(led) {
  const lv = led.level;
  return `<ul class="k-list is-surface">
    ${row({ iconName: 'clock', title: 'Active minutes today', sub: 'At most 60 a day count toward rewards.', end: `<b class="is-you">${led.today.counted}</b>/${led.today.cap}` })}
    ${row({ iconName: 'heart', title: 'Cardio days (END habit)', sub: `A day with a 20+ active-minute session. ${led.habitDays} days keep the habit: +1.0 END.`, end: `<b>${led.cardioDays}</b>/${led.habitDays}` })}
    ${row({ iconName: 'target', title: 'Quest: beat a ghost twice', sub: '+0.5 END when done, inside the quest cap of 2.0.', end: led.questDone ? '<b class="is-you">Done</b>' : `<b>${led.ghostWins}</b>/${led.questGoal}` })}
    ${row({ iconName: 'trendUp', title: 'END growth from running', sub: `Inside the END cap of ${led.endCap.toFixed(1)} a week (${led.endUsedByLogs.toFixed(1)} already from logged workouts, sample).`, end: `<b>+${led.endGrowth.toFixed(1)}</b>` })}
    ${row({ iconName: 'star', title: `Level ${lv.level}`, sub: `Level comes from growth only. ${lv.progress.toFixed(1)} of ${lv.cost.toFixed(1)} to the next.`, end: '' })}
    ${row({ iconName: 'gift', title: 'Training drops from runs', sub: `A 20+ active-minute day is a drop day. It shares the Training limit of 3 a week (${led.dropRoom} left, sample).`, end: `<b>${led.drops}</b>` })}
    ${row({ iconName: 'calendar', title: 'Kept week', sub: `Needs ${led.keptWeek.needed} workouts. A 20+ active-minute run counts as one, at most 2 a week (mock rule, needs Andrija's yes).`, end: led.keptWeek.kept ? '<b class="is-you">Kept</b>' : `<b>${led.keptWeek.workouts + led.keptWeek.runs}</b>/${led.keptWeek.needed}` })}
    ${row({ iconName: 'crown', title: 'RP', sub: 'Phone steps pay no RP. RP stays with logged workouts and duels.', end: `<b>+${led.rp}</b>` })}
    ${row({ iconName: 'swords', title: 'Boss hits today (later)', sub: 'The Strider is idea 4, not built. 1 active minute = 1 hit. The first 40 hits count in full, then half. One daily cap of 90 with the Rally hit.', end: `<b>${led.bossHitsToday}</b>/${led.bossCap}` })}
  </ul>
  <p class="k-small rn-note">Sample numbers. The profile behind them is made up (${esc(FAKE_PROFILE.name)}, ${fmt(FAKE_PROFILE.rp)} RP).</p>`;
}

export function renderHome(ctx) {
  const { data, now } = ctx;
  const led = weekLedger(data.sessions, now);
  const ghosts = ghostChoices(data.sessions);
  const path = pathProgress(data.sessions, data.stage);
  const cur = path.stages.find((s) => s.id === path.current);
  const exp = expeditionState(data.sessions);
  const ideas = `<ul class="k-list is-surface">
    ${row({ href: '#/ghosts', iconName: 'swap', title: '1 · Ghost Run', sub: ghosts.length ? `Race your own past self. ${ghosts.length} ghost${ghosts.length > 1 ? 's' : ''} ready.` : 'Race your own past self. Do one session first.' })}
    ${row({ href: '#/firstrun', iconName: 'flag', title: '2 · First Run', sub: `From walking to 30 minutes of easy running. Stage ${cur.id} of ${STAGES.length}: ${cur.count}/3 sessions.` })}
    ${row({ href: '#/expedition', iconName: 'mapPin', title: '3 · Expedition', sub: exp.finished ? 'Route finished.' : `Leg ${exp.leg} of ${exp.legs}. Next: ${exp.next.name}, ${exp.legsToNext} session${exp.legsToNext > 1 ? 's' : ''} away.` })}
  </ul>`;
  return `${topBar('Run', { actions: `<a class="icon-btn" href="#/check" aria-label="Sensor check">${icon('sliders')}</a>` })}
    <div class="k-title"><h1>Run</h1><p>Phone steps, counted while this page is open. Nothing leaves your phone.</p></div>
    <div class="k-pad"><a class="k-cta" href="#/setup?mode=free">${icon('play')}Start a run</a></div>
    ${section('Three ways to run', ideas)}
    ${section('This week', ledgerRows(led))}
    ${section('More', `<ul class="k-list is-surface">
      ${row({ href: '#/history', iconName: 'clock', title: 'Your sessions', sub: `${data.sessions.length} saved on this phone only.` })}
      ${row({ href: '#/check', iconName: 'sliders', title: 'Sensor check', sub: 'Motion, GPS and keep-awake, with a live readout.' })}
      ${row({ action: 'reset-sample', iconName: 'swap', title: 'Reset the sample', sub: 'Back to the made-up history. Your own sessions go.' })}
    </ul>`)}
    <p class="k-small k-pad rn-foot">A test mock for HAVOC. Steps are a phone estimate, never "measured". Made-up people are marked as samples.</p>`;
}

function sourceLabel(s) {
  if (s.sample) return 'Sample';
  return isSimulated(s) ? 'Simulated' : 'Phone';
}

export function renderHistory(ctx) {
  const list = [...ctx.data.sessions].sort((a, b) => b.startedAt - a.startedAt);
  const rows = list.map((s) => `<li class="rn-hist">
      <a class="k-row" href="#/done?id=${encodeURIComponent(s.id)}&from=history">
        <span class="k-row-text"><b>${esc(dayText(s.startedAt))} · ${esc(sourceLabel(s))}</b>
        <span>${fmt(s.steps)} steps · ${s.activeMinutes} active min · ${esc(clock(s.durationMs))}${s.distanceM ? ` · ${esc(km(s.distanceM))}` : ''}${s.mode === 'firstrun' ? ` · First Run ${s.stage}` : ''}${s.ghostId ? (s.ghostWon ? ' · beat the ghost' : ' · ghost race') : ''}</span></span>
        <span class="k-row-end">${icon('caretRight')}</span></a>
      <button class="icon-btn" type="button" data-action="delete" data-id="${esc(s.id)}" aria-label="Delete this session">${icon('trash')}</button>
    </li>`).join('');
  const body = list.length
    ? `<ul class="k-list">${rows}</ul><div class="k-pad rn-gap"><button class="k-btn is-danger is-block" type="button" data-action="delete-all">${icon('trash')}Delete all sessions</button></div>`
    : '<div class="k-empty"><p class="k-body">No sessions on this phone.</p></div>';
  return `${topBar('Your sessions', { back: '#/' })}
    <div class="k-title"><h1>Sessions</h1><p>Saved in this browser only, with the step curve per 10 seconds. Delete any time.</p></div>
    <div class="rn-list-wrap">${body}</div>`;
}
