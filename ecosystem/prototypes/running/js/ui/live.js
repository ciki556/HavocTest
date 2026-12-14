// The live session screen: drawn once, then updated a few times a second from run.snapshot().

import { esc, icon, fmt, clock, km, topBar } from './dom.js';
import { SIM_KINDS, SIM_SPEEDS } from './setup.js';
import { EXPEDITION_RULES } from '../engine/expedition.js';
import { ECONOMY_RULES } from '../engine/economy.js';

const STATUS = Object.freeze({
  idle: ['Waiting for steps', 'Start moving. The first 8 steps wait for a steady rhythm.'],
  warming: ['Finding your rhythm', 'Steps count once 8 in a row are steady.'],
  counting: ['Counting', 'Phone estimate. Keep the screen on.'],
  paused: ['No steps right now', 'Standing still is fine. Counting goes on when you move.'],
  shake: ['Shaking: not counted', 'That looked like a shake, not steps. Walk or run normally.'],
  too_even: ['Too even: not counted', 'Real steps vary a little. This rhythm is too even, like a machine.'],
});

const FLAG_TEXT = Object.freeze({
  shake: 'A shake was seen and not counted.',
  too_even: 'A rhythm too even for a person was not counted.',
  vehicle: 'GPS says this moved too fast for a person (a car or a bike). That distance is not counted.',
});

export function renderLive(ctx) {
  const { setup } = ctx;
  const sim = setup.source === 'simulate';
  const following = setup.mode === 'firstrun' && setup.followPlan;
  const kinds = SIM_KINDS.map(([k, label]) => `<button class="k-chip" type="button" data-action="live-kind" data-kind="${k}" aria-pressed="${!following && setup.simKind === k}">${esc(label)}</button>`).join('');
  const speeds = SIM_SPEEDS.map((s) => `<button type="button" data-action="live-speed" data-speed="${s}" aria-pressed="${setup.simSpeed === s}">${s}×</button>`).join('');
  return `${topBar(sim ? 'Simulated run' : 'Run', { actions: `<button class="icon-btn" type="button" data-action="lock" aria-label="Pocket lock">${icon('lock')}</button>` })}
    <div class="k-pad rn-live">
      <p class="rn-clock k-num" id="lv-clock">0:00</p>
      <div class="rn-big"><b class="k-num" id="lv-steps">0</b><span>phone steps</span></div>
      <div class="rn-grid">
        <div><b class="k-num" id="lv-cadence">–</b><span>steps / min</span></div>
        <div><b class="k-num" id="lv-active">0</b><span>active min</span></div>
        <div><b class="k-num" id="lv-dist">${setup.gps ? '0 m' : 'Off'}</b><span id="lv-pace">${setup.gps ? 'distance' : 'GPS'}</span></div>
      </div>
      <p class="rn-status" id="lv-status" aria-live="polite"><b>Waiting for steps</b><span></span></p>
      <div id="lv-plan"></div>
      <div id="lv-race"></div>
      <ul class="k-list is-surface rn-counts" id="lv-counts"></ul>
      <p class="k-small" id="lv-flags"></p>
      ${sim ? `<div class="k-stack rn-gap"><p class="k-small">${following ? 'Simulate: the made-up person follows the plan. Tap one to take over.' : 'Simulate: change what the made-up person does.'}</p>
        <div class="k-chips is-wrap" data-k-single>${kinds}</div>
        <div class="k-seg" role="group" aria-label="Simulation speed">${speeds}</div>
        <p class="k-small" id="lv-truth"></p></div>` : ''}
      <div class="k-btn-row rn-gap">
        <button class="k-btn" type="button" data-action="pause" id="lv-pause">${icon('hourglass')}Pause</button>
        <button class="k-btn is-danger" type="button" data-action="stop">${icon('check')}Finish</button>
      </div>
      <p class="k-small rn-gap" id="lv-wake"></p>
      <details class="rn-debug"><summary>Sensor details (for testing)</summary><dl id="lv-debug"></dl></details>
    </div>
    <div class="rn-lock" id="lv-lock" hidden>
      <p class="rn-lock-title">Pocket lock</p>
      <p class="k-small">Taps do nothing. Counting goes on.</p>
      <p class="rn-lock-steps k-num" id="lv-lock-steps">0</p>
      <button class="rn-hold" type="button" id="lv-unlock">Hold to unlock</button>
    </div>`;
}

const set = (id, html) => { const el = document.getElementById(id); if (el && el.innerHTML !== html) el.innerHTML = html; };

function planHtml(plan) {
  if (!plan) return '';
  if (plan.done) return `<div class="k-surface rn-plan is-done"><b>Plan done</b><span>Walk it off. Tap Finish when you are ready.</span></div>`;
  const now = plan.kind === 'run' ? 'Run, easy' : 'Walk';
  const next = plan.next ? `then ${plan.next}` : 'then done';
  return `<div class="k-surface rn-plan is-${plan.kind}"><b>${now}</b><span class="k-num">${clock(plan.leftMs)} left · ${next} · part ${plan.index + 1} of ${plan.count}</span></div>`;
}

function raceHtml(race) {
  if (!race) return '';
  const gapMin = Math.abs(race.gapS) / 60;
  const word = race.side === 'ahead' ? `Ahead by ${gapMin.toFixed(1)} active min` : race.side === 'behind' ? `Behind by ${gapMin.toFixed(1)} active min` : 'Level with your ghost';
  const span = Math.max(60, race.mineS, race.ghostS) * 1.1;
  const you = Math.min(100, (race.mineS / span) * 100);
  const ghost = Math.min(100, (race.ghostS / span) * 100);
  return `<div class="k-surface rn-race"><div class="rn-race-head"><b>${word}</b><span class="k-small">${race.ghostDone ? 'Ghost finished' : `${Math.round(race.progress * 100)}% of the race`}</span></div>
    <div class="rn-track"><span class="rn-dot is-them" style="left:${ghost}%" aria-hidden="true"></span><span class="rn-dot is-you" style="left:${you}%" aria-hidden="true"></span></div>
    <p class="k-small"><span class="k-you">You</span> ${(race.mineS / 60).toFixed(1)} · <span class="k-them">Ghost</span> ${(race.ghostS / 60).toFixed(1)} active min</p></div>`;
}

function countsHtml(snap, ctx) {
  const leg = EXPEDITION_RULES.legMinActive;
  const todayBefore = ctx.todayBefore || 0;
  const counted = Math.max(0, Math.min(ECONOMY_RULES.dailyActiveCap - todayBefore, snap.activeMinutes));
  const li = (title, end) => `<li><div class="k-row"><span class="k-row-text"><b>${title}</b></span><span class="k-row-end">${end}</span></div></li>`;
  return [
    li('Expedition leg', snap.activeMinutes >= leg ? '<b class="is-you">Moved</b>' : `${snap.activeMinutes}/${leg} active min`),
    li('Cardio day (END)', snap.activeMinutes >= ECONOMY_RULES.cardioMinActive ? '<b class="is-you">Yes</b>' : `${snap.activeMinutes}/${ECONOMY_RULES.cardioMinActive}`),
    li('Counts toward rewards today', `${counted}/${Math.max(0, ECONOMY_RULES.dailyActiveCap - todayBefore)} min`),
    li('RP', '+0'),
  ].join('');
}

function debugHtml(snap) {
  const d = snap.debug;
  const pair = (k, v) => `<dt>${k}</dt><dd class="k-num">${v}</dd>`;
  const intervalMs = d.interval == null ? '–' : d.interval < 1 ? `${(d.interval * 1000).toFixed(1)} ms (sent in s)` : `${d.interval.toFixed(1)} ms`;
  return [
    pair('Samples', fmt(d.samples)), pair('Rate', `${d.hz} a second`), pair('event.interval', intervalMs),
    pair('Acceleration', `${d.magnitude.toFixed(2)} m/s²`), pair('Peak needed', `${d.threshold.toFixed(2)} m/s²`),
    pair('Up-and-down share', d.signals.vertical.toFixed(2)), pair('Fast share', d.signals.fast.toFixed(2)),
    pair('Held (too even)', d.held), pair('Gaps left out', `${d.holes} (no motion for 2+ s)`), pair('Not counted', `shake ${d.rejected.shake}, fast ${d.rejected.fast}, even ${d.rejected.even}, weak ${d.rejected.weak}`),
    pair('GPS', snap.gpsAccuracy == null ? 'no fix' : `${snap.gpsVerdict}, ±${Math.round(snap.gpsAccuracy)} m`),
    pair('GPS fixes', `kept ${d.gps.accepted}, still ${d.gps.still}, poor ${d.gps.inaccurate}, settling ${d.gps.settling}, too fast ${d.gps.too_fast}`),
  ].join('');
}

export function updateLive(snap, ctx) {
  set('lv-clock', clock(snap.elapsedMs));
  set('lv-steps', fmt(snap.steps));
  set('lv-lock-steps', fmt(snap.steps));
  set('lv-cadence', snap.cadence ? String(snap.cadence) : '–');
  set('lv-active', String(snap.activeMinutes));
  if (ctx.setup.gps) {
    set('lv-dist', esc(km(snap.distanceM)));
    set('lv-pace', snap.vehicle ? 'not counted' : snap.pace ? `${snap.pace} /km` : esc(snap.gpsAccuracy == null ? 'waiting for GPS' : 'distance'));
  }
  const [head, line] = snap.paused ? ['Paused', 'Tap Resume to go on.'] : STATUS[snap.status] || STATUS.idle;
  set('lv-status', `<b>${head}</b><span>${line}</span>`);
  set('lv-plan', planHtml(snap.plan));
  set('lv-race', raceHtml(snap.race));
  set('lv-counts', countsHtml(snap, ctx));
  set('lv-flags', snap.flags.map((f) => esc(FLAG_TEXT[f] || f)).join(' '));
  set('lv-debug', debugHtml(snap));
  if (ctx.sim) set('lv-truth', `Real made-up steps so far: ${fmt(ctx.sim.truth())}. Counted: ${fmt(snap.steps)}.`);
  set('lv-wake', ctx.wakeText || '');
  set('lv-pause', snap.paused ? `${icon('play')}Resume` : `${icon('hourglass')}Pause`);
}
