// Markup for the camera screen. No logic here: screens/camera.js decides what to show.

import { MOVE_RULES } from '../engine/moves.js';
import { esc, icon, moveName, fmt } from '../ui/parts.js';
import { SIM_ACTIONS, SIM_TOGGLES } from './sim.js';

const PRIVACY = 'The camera runs only on your phone. No video is saved or sent. Pose detection runs on this device.';

function person(move) {
  const s = 'stroke="var(--you)" stroke-width="5" stroke-linecap="round" fill="none"';
  if (move === 'squat') {
    return `<circle cx="214" cy="40" r="9" fill="var(--you)"/><path d="M214 50 V96 M214 60 L234 80 M214 96 L204 124 L212 150 M214 96 L224 124 L232 150" ${s}/>`;
  }
  if (move === 'pushup') {
    return `<circle cx="262" cy="104" r="9" fill="var(--you)"/><path d="M252 110 L150 132 M246 112 L248 146 M150 132 L118 146" ${s}/>`;
  }
  return `<circle cx="262" cy="114" r="9" fill="var(--you)"/><path d="M252 120 L150 136 M246 122 L246 146 L268 146 M150 136 L118 146" ${s}/>`;
}

export function setupDrawing(move) {
  const phone = move === 'squat'
    ? '<rect x="38" y="70" width="16" height="28" rx="3" fill="var(--them)"/><path d="M46 98 V150 M34 150 H58" stroke="var(--muted-2)" stroke-width="3"/>'
    : '<rect x="40" y="122" width="14" height="26" rx="3" fill="var(--them)" transform="rotate(-14 47 135)"/>';
  return `<svg class="bs-setup-art" viewBox="0 0 300 170" role="img" aria-label="Where to put the phone for ${esc(moveName(move).toLowerCase())}">
    <path d="M10 150 H290" stroke="rgba(243,241,236,.25)" stroke-width="2"/>
    ${phone}${person(move)}
    <path d="M64 162 H${move === 'squat' ? 200 : 110}" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4"/>
    <text x="${move === 'squat' ? 132 : 88}" y="168" fill="var(--muted)" font-size="11" text-anchor="middle" font-family="Hanken Grotesk, sans-serif">${move === 'squat' ? '2 to 3 m' : '1.5 to 2 m'}</text>
  </svg>`;
}

export function setupView(move, support) {
  return `<div class="k-title bs-cam-title"><h1>${esc(moveName(move))}</h1><p>Counted by the camera. A good guess, not proof.</p></div>
  <div class="k-pad">
    <p class="k-banner is-info bs-privacy">${icon('lock')} ${esc(PRIVACY)}</p>
    <div class="k-surface bs-setup">${setupDrawing(move)}
      <p class="k-body"><b>${esc(MOVE_RULES[move].setup)}</b></p>
      <p class="k-small">Whole body in view, head to feet. Good light in front of you. One person in the frame.</p>
    </div>
    ${support.ok ? '' : `<p class="bs-unavailable">${icon('info')} ${esc(support.reason)}</p>`}
    <button class="k-cta" type="button" data-start ${support.ok ? '' : 'disabled'}>${icon('camera')} Turn on the camera</button>
    <button class="k-btn is-block bs-sim-btn" type="button" data-sim>${icon('play')} Simulate (no camera)</button>
    <a class="k-ghost" href="#/fight">Type it in instead</a>
    <p class="k-small">Safari asks for permission first. You can say no and type your reps in. It counts the same.</p>
  </div>`;
}

export function loadingView(line) {
  return `<div class="k-empty bs-cam-loading"><div class="k-empty-light">${icon('camera')}</div><h2>Getting ready</h2><p data-loading-line>${esc(line)}</p></div>`;
}

export function errorView(title, line) {
  return `<div class="k-empty"><div class="k-empty-light">${icon('warning')}</div><h2>${esc(title)}</h2><p>${esc(line)}</p>
    <button class="k-cta" type="button" data-sim>${icon('play')} Simulate instead</button><a class="k-ghost" href="#/fight">Type it in instead</a></div>`;
}

export function liveView(move, sim) {
  const controls = sim ? `<div class="bs-sim-controls" aria-label="Simulate controls">
      <div class="k-chips is-wrap">${SIM_ACTIONS[move].map(([k, n]) => `<button type="button" class="k-chip" data-act="${k}">${esc(n)}</button>`).join('')}</div>
      <div class="k-chips is-wrap">${SIM_TOGGLES.filter(([k]) => move !== 'plank' || k !== 'auto').map(([k, n]) => `<button type="button" class="k-chip" data-toggle="${k}" aria-pressed="${k === 'auto' && move !== 'plank'}">${esc(n)}</button>`).join('')}</div>
    </div>` : '';
  return `<div class="bs-cam-live">
    <div class="bs-stage-cam${sim ? ' is-sim' : ''}" data-stage>
      <div class="bs-mirror">${sim ? '' : '<video class="bs-video" playsinline muted autoplay></video>'}<canvas class="bs-canvas" data-canvas></canvas></div>
      <p class="bs-status" data-status role="status">Looking for you…</p>
      <span class="bs-fps" data-fps>${sim ? 'SIM' : '…'}</span>
      <div class="bs-count" data-count aria-live="polite"><b class="k-num">0</b><span>${move === 'plank' ? 'seconds' : 'camera-counted'}</span></div>
      <div class="bs-depth${move === 'plank' ? ' is-hidden' : ''}" aria-hidden="true"><span data-depth></span></div>
      <p class="bs-countdown" data-countdown hidden></p>
      <p class="bs-flash" data-flash hidden></p>
    </div>
    <div class="k-pad bs-cam-under">
      <p class="bs-hint" data-hint>${{ plank: 'Get into your plank, side-on.', pushup: 'Start at the top of a push-up, side-on.', squat: 'Stand tall to start, then go.' }[move]}</p>
      <p class="k-small" data-lastrep>${sim ? 'Simulated: a made-up person, no camera.' : esc(PRIVACY)}</p>
      <p class="k-banner is-info" data-slow hidden></p>
      ${controls}
      <div class="k-btn-row bs-cam-actions"><a class="k-btn" href="#/fight">Cancel</a><button class="k-btn is-primary" type="button" data-done>Done</button></div>
    </div>
  </div>`;
}

const REASONS = { shallow: 'half reps (go lower)', 'too-fast': 'too fast', 'no-move': 'without the whole body moving', form: 'with the body not straight' };

export function summaryView({ move, summary, line, prompt, sim, standingNote, capNote }) {
  const amount = move === 'plank' ? Math.floor(summary.holdMs / 1000) : summary.counted;
  const unit = move === 'plank' ? 'seconds in good form' : `${moveName(move).toLowerCase()} camera-counted`;
  const missed = Object.entries(summary.rejected).filter(([, n]) => n > 0)
    .map(([k, n]) => `<li><div class="k-row"><span class="k-row-icon">${icon('x')}</span><span class="k-row-text"><b>${fmt(n)} not counted</b><span>${esc(REASONS[k])}</span></span></div></li>`).join('');
  const flags = summary.flags.map((f) => `<p class="k-small">${f === 'too-even' ? 'Your reps were very even in time. That is fine, it is only noted.' : 'Your reps were very quick on average. That is only noted.'}</p>`).join('');
  return `<div class="k-title bs-cam-title"><h1>Set done</h1><p>${sim ? 'Simulated set.' : 'Camera-counted: a good guess, not proof.'}</p></div>
  <div class="k-pad bs-big-num"><b class="k-num k-you">${fmt(amount)}</b><span>${esc(unit)}</span></div>
  <div class="k-pad">
    ${summary.avgQuality !== null ? `<p class="k-small">Average rep quality ${fmt(summary.avgQuality)} of 100 (depth, how well you were seen, body line, tempo).</p>` : ''}
    ${move === 'plank' && summary.holdPauses ? `<p class="k-small">The clock paused ${fmt(summary.holdPauses)} times for form.</p>` : ''}
    ${missed ? `<ul class="k-list">${missed}</ul>` : ''}
    ${flags}
    <p class="k-surface bs-line">${esc(line)}</p>
    ${capNote ? `<p class="k-small">${esc(capNote)}</p>` : ''}
    ${standingNote ? `<p class="k-banner is-info">${esc(standingNote)}</p>` : ''}
  </div>
  ${amount > 0 ? `<div class="k-pad bs-liveness" data-liveness>
    <h2 class="bs-live-title">Before you send</h2>
    <p class="k-body"><b>${esc(prompt.text)}.</b></p>
    <p class="k-small" data-live-state>Waiting for you…</p>
    ${sim ? `<div class="k-chips is-wrap"><button class="k-chip" type="button" data-act="raise-left">Raise left hand</button><button class="k-chip" type="button" data-act="raise-right">Raise right hand</button></div>` : ''}
    <button class="k-cta" type="button" data-send disabled>${icon('swords')} Send to the boss</button>
    <button class="k-ghost" type="button" data-send-typed>Skip the check and send as typed in</button>
  </div>` : `<div class="k-pad"><p class="k-body">Nothing counted yet.</p></div>`}
  <div class="k-pad"><div class="k-btn-row"><button class="k-btn" type="button" data-again>Count another set</button><a class="k-btn" href="#/fight">Back</a></div></div>`;
}
