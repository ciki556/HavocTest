// Setup: what to run (free, a ghost, a First Run stage), sensors or Simulate, GPS on or off.

import { esc, icon, clock, topBar, section, sensorLine } from './dom.js';
import { support, motionLine, gpsLine, wakeLine } from '../sensors.js';
import { stageById, planMs, runMinutesIn } from '../engine/firstrun.js';
import { ghostChoices } from '../engine/ghost.js';

export const SIM_KINDS = Object.freeze([
  ['walk', 'Walk'], ['slowWalk', 'Slow walk'], ['run', 'Run'], ['shake', 'Shake the phone'],
  ['car', 'In a car'], ['still', 'Stand still'], ['machine', 'Too even (machine)'],
]);
export const SIM_SPEEDS = Object.freeze([1, 10, 30]);

/** A sensible first choice: real sensors on a touch phone over HTTPS, Simulate elsewhere. */
export function defaultSource() {
  const sup = support();
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return sup.secure && sup.motion && touch ? 'sensor' : 'simulate';
}

export function setupFrom(params, prev) {
  const mode = ['free', 'ghost', 'firstrun'].includes(params.mode) ? params.mode : 'free';
  return {
    source: prev?.source || defaultSource(),
    gps: prev?.gps || false,
    simKind: prev?.simKind || 'walk',
    simSpeed: prev?.simSpeed || 1,
    followPlan: prev?.followPlan ?? true,
    mode,
    ghostKey: params.ghost || prev?.ghostKey || 'last',
    stageId: Number(params.stage) || prev?.stageId || 1,
  };
}

function modeBlock(setup, data) {
  if (setup.mode === 'ghost') {
    const ghost = ghostChoices(data.sessions).find((g) => g.key === setup.ghostKey);
    if (!ghost) return '<p class="k-body k-pad">No ghost yet. Do one session of 3+ active minutes first.</p>';
    return `<div class="k-pad"><div class="k-surface rn-pick">${icon('swap')}<div><b>${esc(ghost.label)}</b>
      <span>${ghost.activeMinutes} active minutes in ${esc(clock(ghost.durationMs))}. The bar shows ahead or behind in active minutes, never pace.</span></div></div></div>`;
  }
  if (setup.mode === 'firstrun') {
    const stage = stageById(setup.stageId);
    const blocks = stage.blocks.map((b) => `<li class="rn-block is-${b.kind}" style="flex-grow:${b.ms / 60000}" title="${b.kind} ${b.ms / 60000} min"></li>`).join('');
    return `<div class="k-pad"><div class="k-surface">
      <p class="k-kicker">Stage ${stage.id} · ${esc(stage.name)}</p>
      <p class="k-body">${Math.round(planMs(stage) / 60000)} minutes, ${runMinutesIn(stage)} of them easy running. Sound and screen tell you when to run and walk.</p>
      <ul class="rn-blocks" aria-label="The plan: amber is run, grey is walk">${blocks}</ul>
      <p class="k-small">Go at an easy pace. Walk whenever you need to.</p></div></div>`;
  }
  return '<p class="k-body k-pad">A free session. Every session counts toward all three ideas.</p>';
}

function simBlock(setup) {
  const kinds = SIM_KINDS.map(([k, label]) => `<button class="k-chip" type="button" data-action="sim-kind" data-kind="${k}" aria-pressed="${setup.simKind === k}">${esc(label)}</button>`).join('');
  const speeds = SIM_SPEEDS.map((s) => `<button type="button" data-action="sim-speed" data-speed="${s}" aria-pressed="${setup.simSpeed === s}">${s}×</button>`).join('');
  const follow = setup.mode === 'firstrun'
    ? `<button class="k-toggle" type="button" data-action="follow-plan"><span class="k-row-text"><b>Follow the plan</b><span>The made-up runner runs and walks when the plan says.</span></span><span class="k-switch" role="switch" aria-checked="${setup.followPlan}"></span></button>`
    : '';
  return `<div class="k-pad k-stack">
    <p class="k-small">Simulate makes up a person moving the phone. The real step counter counts it, so you can see what it accepts and rejects.</p>
    <div class="k-chips is-wrap" data-k-single>${kinds}</div>
    ${follow}
    <div class="k-seg" role="group" aria-label="Simulation speed">${speeds}</div></div>`;
}

export function renderSetup(ctx) {
  const { setup, data, startError } = ctx;
  const sup = support();
  const title = setup.mode === 'ghost' ? 'Race a ghost' : setup.mode === 'firstrun' ? 'First Run' : 'Free run';
  const sensorLines = setup.source === 'sensor'
    ? [sensorLine(motionLine(sup), 'warn'), sensorLine(wakeLine(sup)), setup.gps ? sensorLine(gpsLine(sup), 'warn') : ''].join('')
    : '';
  const back = setup.mode === 'ghost' ? '#/ghosts' : setup.mode === 'firstrun' ? '#/firstrun' : '#/';
  return `${topBar(title, { back })}
    <div class="k-title"><h1>${esc(title)}</h1></div>
    ${modeBlock(setup, data)}
    ${section('Steps from', `<div class="k-seg" role="group" aria-label="Steps from">
        <button type="button" data-action="source" data-source="sensor" aria-pressed="${setup.source === 'sensor'}">Phone sensors</button>
        <button type="button" data-action="source" data-source="simulate" aria-pressed="${setup.source === 'simulate'}">Simulate</button>
      </div>${sensorLines}`)}
    ${setup.source === 'simulate' ? simBlock(setup) : '<p class="k-small k-pad rn-gap">Keep this page open and the screen on. Counting stops if you lock the phone. iPhone asks for motion access when you tap Start.</p>'}
    ${section('Distance', `<ul class="k-list is-surface"><li><button class="k-toggle" type="button" data-action="gps">
        <span class="k-row-icon">${icon('mapPin')}</span>
        <span class="k-row-text"><b>Use GPS for distance</b><span>Off by default. The route stays on this phone and is never saved.</span></span>
        <span class="k-switch" role="switch" aria-checked="${setup.gps}"></span></button></li></ul>`)}
    ${startError ? `<div class="k-pad rn-gap"><div class="k-banner">${icon('warning')}<span>${esc(startError)}</span></div></div>` : ''}
    <div class="k-pad rn-gap"><button class="k-cta" type="button" data-action="start"${setup.mode === 'ghost' && !ghostChoices(data.sessions).length ? ' disabled' : ''}>${icon('play')}Start</button></div>`;
}
