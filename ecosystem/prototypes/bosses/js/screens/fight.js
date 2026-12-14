// Screen 4: pick a move and a way to add it: camera, type it in, or a logged set (simulated).

import * as store from '../store.js';
import { currentPhase, sendSet } from '../actions.js';
import { emptyDay, curve, setLine, multiplier } from '../engine/hits.js';
import { BOSS_RULES as R } from '../engine/rules.js';
import { esc, fmt, icon, section, moveName } from '../ui/parts.js';
import { queueHit } from './home.js';

const MOVES = [
  { id: 'squat', note: 'Start here: the easiest move for the camera.', unit: 'reps' },
  { id: 'pushup', note: 'Side-on to the camera. Knee push-ups count the same.', unit: 'reps' },
  { id: 'plank', note: '1 hit for every 5 seconds in good form.', unit: 'seconds' },
  // Council decision 14: an adapted move typed in counts, so ability is never a gate.
  { id: 'adapted', note: 'Any move that works for your body. Type the reps in.', unit: 'reps', typedOnly: true }
];
const pick = () => MOVES.find((m) => m.id === chosen) || MOVES[0];

let chosen = 'squat';

function render({ state: s }) {
  const phase = currentPhase(s);
  const day = s.me.days[store.today(s)] || emptyDay();
  const volume = curve(day.raw);
  const maxToday = s.standing === 'new' ? R.newAccountVolumeCap : R.fullHits + R.halfHits * R.halfWeight;
  if (s.ended) {
    return `<div class="k-empty"><h2>The event is over</h2><p>New hits no longer count. See your rewards.</p><a class="k-cta" href="#/rewards">Rewards</a></div>`;
  }
  return `
  <div class="k-title"><h1>Fight</h1><p>Pick a move, then how to add it. Stop if something hurts.</p></div>
  <div class="k-pad"><div class="k-surface bs-today"><p class="bs-today-line"><b>${fmt(Math.min(day.raw, R.fullHits))}</b> of ${R.fullHits} full today · ${fmt(Math.min(volume, maxToday))} of ${maxToday} max</p>
    ${day.raw >= R.fullHits + R.halfHits ? '<p class="k-small">You\'ve done your part today. Rest counts too. More sets still go in your own log.</p>' : ''}</div></div>
  ${section('Move', `<ul class="k-list bs-moves">${MOVES.map((m) => {
    const mult = multiplier(phase, m.id, s.community.abilities);
    return `<li><button type="button" class="k-row bs-move${chosen === m.id ? ' is-on' : ''}" data-move="${m.id}" aria-pressed="${chosen === m.id}">
      <span class="k-row-icon">${icon(chosen === m.id ? 'check' : 'barbell')}</span>
      <span class="k-row-text"><b>${esc(moveName(m.id))}</b><span>${esc(m.note)}</span></span>
      ${mult > 1 ? `<span class="k-badge is-you">Weak x${mult}</span>` : ''}</button></li>`;
  }).join('')}</ul>`)}
  ${section('Add it', `<div class="bs-ways">
    ${pick().typedOnly ? '<p class="k-small">The camera does not know your own move, so type it in. It counts the same.</p>' : `<a class="k-cta" href="#/camera/${chosen}" data-way="camera">${icon('camera')} Count with the camera</a>
    <p class="k-small">On your phone only. No video is saved or sent. Same hits as typing; you get a "camera-counted" mark.</p>`}
    <form class="k-form bs-type" data-type>
      <div class="k-field"><label class="k-label" for="bs-amount">Type it in (${pick().unit})</label>
        <div class="k-unit"><input class="k-input" id="bs-amount" name="amount" type="number" inputmode="numeric" min="1" max="${chosen === 'plank' ? 600 : 200}" placeholder="${chosen === 'plank' ? '45' : '20'}" required>
        <span class="k-unit-label">${chosen === 'plank' ? 's' : 'reps'}</span></div>
        <p class="k-hint">For no camera, a dark room, a slow phone, or a move adapted to you. It counts the same.</p>
        <p class="k-error" hidden data-error>${icon('warning')} Type a number from 1 to ${chosen === 'plank' ? 600 : 200}.</p></div>
      <div class="k-btn-row"><button class="k-btn is-primary" type="submit" data-kind="self">Send typed</button>
        <button class="k-btn" type="button" data-logged>Log a set (simulated)</button></div>
    </form></div>`)}
  <p class="k-small k-pad bs-foot">Stop if something hurts. Knee push-ups count the same. No calorie counts, no promises.</p>`;
}

function send(root, kind) {
  const input = root.querySelector('#bs-amount');
  const max = chosen === 'plank' ? 600 : 200;
  const n = Math.floor(Number(input.value));
  const err = root.querySelector('[data-error]');
  if (!(n >= 1 && n <= max)) { err.hidden = false; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  const r = sendSet({ move: chosen, amount: n, kind });
  window.HavocUI.toast(setLine(r));
  if (r.credited > 0) queueHit(r.credited);
  location.hash = '#/';
}

function mount(root) {
  root.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => {
    chosen = b.getAttribute('data-move');
    window.dispatchEvent(new Event('bs:render'));
  }));
  const form = root.querySelector('[data-type]');
  if (!form) return;
  form.addEventListener('submit', (e) => { e.preventDefault(); send(root, 'self'); });
  root.querySelector('[data-logged]').addEventListener('click', () => send(root, 'logged'));
}

export default { title: 'Fight', render, mount };
