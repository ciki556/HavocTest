// Screen 5 and 6: the exercise camera and the set summary.
// Flow: setup -> camera permission -> model -> "Looking for you" -> body found -> 3-2-1 ->
// counting -> Done -> summary -> liveness prompt -> Send to the boss.
// Simulate mode swaps the camera for a made-up stick person and runs the same counter.

import * as store from '../store.js';
import { currentPhase, sendSet } from '../actions.js';
import { createRepCounter } from '../engine/reps.js';
import { createLivenessCheck, pickPrompt } from '../engine/liveness.js';
import { applySet, setLine } from '../engine/hits.js';
import { BOSS_RULES as R } from '../engine/rules.js';
import { cameraSupport, loadPose, openCamera, stopCamera, createLoop, preferredDelegate, keepAwake, cleanExit } from '../camera/pose.js';
import { createSim } from '../camera/sim.js';
import { drawFrame, clearCanvas } from '../camera/overlay.js';
import { setupView, liveView, summaryView, errorView } from '../camera/view.js';
import { standingNote } from '../ui/parts.js';
import { queueHit } from './home.js';

const MOVES = ['squat', 'pushup', 'plank'];
const COUNTDOWN = 3;
let cam = null;

const $ = (sel) => (cam && cam.root ? cam.root.querySelector(sel) : null);

function fresh(root, move) {
  return { root, move, sim: false, mode: 'setup', stream: null, loop: null, simCtl: null, landmarker: null,
    delegate: '', finder: null, counter: null, phase: 'finding', timers: [], slowSince: null, switched: false,
    liveCheck: null, prompt: null, summary: null, lastFrame: null, flashTimer: null, wake: null };
}

function stopAll() {
  if (!cam) return;
  if (cam.loop) cam.loop.stop();
  cleanExit();
  if (cam.simCtl) cam.simCtl.stop();
  stopCamera(cam.stream, $('video'));
  cam.timers.forEach(clearTimeout);
  clearTimeout(cam.flashTimer);
  if (cam.wake) cam.wake.release().catch((e) => console.warn('Wake lock release failed', e));
  cam.loop = null; cam.simCtl = null; cam.stream = null; cam.timers = []; cam.wake = null;
}

function setStatus(text, ok) {
  const el = $('[data-status]');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-ok', Boolean(ok));
  el.classList.toggle('is-warn', !ok);
}

function flash(text, tone = '') {
  const el = $('[data-flash]');
  if (!el) return;
  el.textContent = text;
  el.className = `bs-flash ${tone}`;
  el.hidden = false;
  clearTimeout(cam.flashTimer);
  cam.flashTimer = setTimeout(() => { el.hidden = true; }, 1400);
}

function setCount(n) {
  const el = $('[data-count] b');
  if (el && el.textContent !== String(n)) {
    el.textContent = String(n);
    el.parentElement.classList.remove('is-pop');
    void el.offsetWidth;
    el.parentElement.classList.add('is-pop');
  }
}

function startCountdown() {
  cam.phase = 'countdown';
  const el = $('[data-countdown]');
  let left = COUNTDOWN;
  const tickDown = () => {
    if (!cam || cam.phase !== 'countdown') return;
    if (left === 0) {
      el.hidden = true;
      cam.counter = createRepCounter(cam.move);
      cam.phase = 'counting';
      flash('Go');
      return;
    }
    el.hidden = false;
    el.textContent = String(left);
    left -= 1;
    cam.timers.push(setTimeout(tickDown, 800));
  };
  tickDown();
}

function onCountingEvents(events) {
  for (const e of events) {
    if (e.type === 'status') setStatus(e.message, e.status === 'ok');
    if (e.type === 'rep') {
      setCount(e.n);
      flash(`Rep ${e.n} · quality ${e.quality}`, 'is-good');
      const last = $('[data-lastrep]');
      if (last) last.textContent = `Rep ${e.n}: quality ${e.quality} of 100, ${(e.ms / 1000).toFixed(1)} s.`;
    }
    if (e.type === 'rejected') flash(e.message, 'is-miss');
    if (e.type === 'hint' || e.type === 'hold' || e.type === 'set-full') {
      const h = $('[data-hint]');
      if (h) h.textContent = e.message;
    }
  }
}

function onFrame(frame) {
  if (!cam) return;
  cam.lastFrame = frame;
  const canvas = $('[data-canvas]');
  if (canvas) drawFrame(canvas, frame, { sim: cam.sim, dark: cam.simCtl && cam.simCtl.flags.dark });
  if (cam.mode === 'summary' && cam.liveCheck) return onLiveness(frame);
  if (cam.mode !== 'live') return;
  if (cam.phase === 'counting') {
    onCountingEvents(cam.counter.push(frame));
    const snap = cam.counter.snapshot();
    const depth = $('[data-depth]');
    if (depth) depth.style.height = `${Math.round(snap.depth * 100)}%`;
    if (cam.move === 'plank') setCount(Math.floor(snap.holdMs / 1000));
    return;
  }
  cam.finder.push(frame);
  const snap = cam.finder.snapshot();
  setStatus(snap.status === 'ok' ? 'Whole body found' : snap.message, snap.status === 'ok');
  if (snap.status === 'ok' && cam.phase === 'finding') startCountdown();
  if (snap.status !== 'ok' && cam.phase === 'countdown') {
    cam.phase = 'finding';
    const el = $('[data-countdown]');
    if (el) el.hidden = true;
  }
}

function onFps(fps) {
  if (!cam) return;
  const chip = $('[data-fps]');
  if (chip) chip.textContent = cam.sim ? `SIM · ${fps} fps` : `${fps} fps · ${cam.delegate}`;
  if (cam.sim || cam.mode !== 'live') return;
  const now = performance.now();
  if (fps >= R.camera.minFps) { cam.slowSince = null; return; }
  if (cam.slowSince === null) cam.slowSince = now;
  if (now - cam.slowSince < R.camera.slowFpsSeconds * 1000) return;
  cam.slowSince = null;
  if (!cam.switched) { cam.switched = true; switchDelegate(); return; }
  const slow = $('[data-slow]');
  if (slow) {
    slow.hidden = false;
    slow.innerHTML = 'Under 12 detections a second on this phone, so reps may be missed. Slower reps count better, or <a class="k-link" href="#/fight">type your reps in</a>: it counts the same.';
  }
}

async function switchDelegate() {
  const other = cam.delegate === 'GPU' ? 'CPU' : 'GPU';
  try {
    const { landmarker, delegate } = await loadPose(other);
    if (!cam || !cam.stream) return;
    cam.loop.stop();
    cam.landmarker = landmarker; cam.delegate = delegate;
    cam.loop = createLoop($('video'), landmarker, { onFrame, onFps, onFail });
    flash(`Slow: switched to ${delegate}`);
  } catch (e) {
    console.warn('Could not switch the pose delegate', e);
  }
}

function onFail() {
  showError('Pose detection stopped', 'This browser could not run the pose model (it needs WebGL). Simulate, or type your reps in: it counts the same.');
}

function showLive() {
  cam.root.innerHTML = `<div data-cam-host>${liveView(cam.move, cam.sim)}</div><div data-cam-panel></div>`;
  cam.mode = 'live';
  cam.phase = 'finding';
  cam.finder = createRepCounter(cam.move);
  cam.root.querySelector('[data-done]').addEventListener('click', finish);
  cam.root.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => cam.simCtl && cam.simCtl.act(b.getAttribute('data-act'))));
  // The kit also flips any .k-chip[aria-pressed] on a document click; stop it, so the chip shows the sim's own flag.
  cam.root.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (cam.simCtl) b.setAttribute('aria-pressed', String(cam.simCtl.toggle(b.getAttribute('data-toggle'))));
  }));
}

async function startCamera() {
  const me = cam;                      // this screen; if the user leaves, cam changes
  cam.sim = false;
  showLive();
  setStatus('Starting the camera…', false);
  const video = $('video');
  let stream = null;
  try {
    stream = await openCamera(video);
  } catch (e) {
    if (cam !== me) return;
    console.warn('Camera did not start', e);
    const refused = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    return showError(refused ? 'No camera permission' : 'The camera did not start',
      refused ? 'Camera permission was refused. You can allow it in Safari settings, simulate, or type your reps in.' : 'Another app may be using it. Simulate, or type your reps in.');
  }
  // The user left (or the tab was hidden) while Safari was asking: turn the camera off again.
  if (cam !== me || cam.mode !== 'live') { stopCamera(stream, video); return; }
  cam.stream = stream;
  cam.wake = await keepAwake();
  if (cam !== me || !cam.stream) { if (me.wake) me.wake.release().catch(() => {}); return; }
  const stage = $('[data-stage]');
  if (stage && video.videoWidth) stage.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  setStatus(`Loading the pose model (about 17 MB, only the first time)…`, false);
  try {
    const { landmarker, delegate } = await loadPose(preferredDelegate());
    if (cam !== me || !cam.stream) return;
    cam.landmarker = landmarker; cam.delegate = delegate;
  } catch (e) {
    if (cam !== me) return;
    console.error('Pose model failed to load', e);
    stopAll();
    return showError('The pose model did not load', 'Check the connection and try again. You can also simulate, or type your reps in.');
  }
  setStatus('Looking for you…', false);
  cam.loop = createLoop(video, cam.landmarker, { onFrame, onFps, onFail });
}

function startSim() {
  stopAll();
  cam.sim = true;
  showLive();
  cam.simCtl = createSim(cam.move, { onFrame, onFps });
}

function showError(title, line) {
  stopAll();
  cam.mode = 'error';
  cam.root.innerHTML = errorView(title, line);
  cam.root.querySelector('[data-sim]').addEventListener('click', startSim);
}

function finish() {
  const summary = cam.counter ? cam.counter.summary() : createRepCounter(cam.move).summary();
  const amount = cam.move === 'plank' ? Math.floor(summary.holdMs / 1000) : summary.counted;
  const s = store.get();
  const preview = applySet(s.me, { date: store.today(s), move: cam.move, amount, kind: 'camera', phase: currentPhase(s), abilities: s.community.abilities, standing: s.standing }).result;
  const capNote = preview.notes.includes('cap') || preview.notes.includes('part-done') ? "You've done your part today. More still goes in your own log." :
    preview.notes.includes('days-full') ? 'Your boss days are full this week. Showing up still counts.' : '';
  cam.summary = summary;
  cam.prompt = pickPrompt();
  cam.liveCheck = amount > 0 ? createLivenessCheck(cam.prompt) : null;
  cam.mode = 'summary';
  cam.root.querySelector('[data-cam-host]').classList.add('is-summary');
  const panel = cam.root.querySelector('[data-cam-panel]');
  panel.innerHTML = summaryView({ move: cam.move, summary, line: setLine(preview), prompt: cam.prompt, sim: cam.sim,
    standingNote: standingNote(s.standing), capNote });
  panel.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => cam.simCtl && cam.simCtl.act(b.getAttribute('data-act'))));
  const send = panel.querySelector('[data-send]');
  if (send) send.addEventListener('click', () => submit('camera'));
  const typed = panel.querySelector('[data-send-typed]');
  if (typed) typed.addEventListener('click', () => submit('self'));
  panel.querySelector('[data-again]').addEventListener('click', again);
  window.scrollTo(0, 0);
}

function onLiveness(frame) {
  const res = cam.liveCheck.push(frame);
  const line = $('[data-live-state]');
  if (res === 'pass') {
    if (line) line.textContent = 'Got it. Thank you.';
    const send = $('[data-send]');
    if (send) send.disabled = false;
    cam.liveCheck = null;
  } else if (res === 'fail') {
    if (line) line.textContent = 'Did not catch that. Try again: it only means the camera missed it.';
    cam.liveCheck = createLivenessCheck(cam.prompt);
  }
}

function submit(kind) {
  const amount = cam.move === 'plank' ? Math.floor(cam.summary.holdMs / 1000) : cam.summary.counted;
  const details = { simulated: cam.sim, avgQuality: cam.summary.avgQuality, rejected: cam.summary.rejected, flags: cam.summary.flags, reps: cam.summary.reps.length };
  const r = sendSet({ move: cam.move, amount, kind, details });
  stopAll();
  if (r && r.credited > 0) queueHit(r.credited);
  window.HavocUI.toast(setLine(r));
  location.hash = '#/';
}

function again() {
  if (!cam.sim && !cam.stream) return startCamera();   // the camera was stopped: ask again
  const keepSim = cam.sim;
  cam.root.querySelector('[data-cam-host]').classList.remove('is-summary');
  cam.root.querySelector('[data-cam-panel]').innerHTML = '';
  cam.mode = 'live'; cam.phase = 'finding'; cam.counter = null; cam.liveCheck = null;
  cam.finder = createRepCounter(cam.move);
  setCount(0);
  if (keepSim && !cam.simCtl) cam.simCtl = createSim(cam.move, { onFrame, onFps });
}

function onHidden() {
  if (!cam || document.visibilityState !== 'hidden') return;
  if (!cam.stream && !cam.simCtl) return;
  if (cam.mode === 'summary') {
    // Keep the counted set: only the camera stops. It can still be sent as typed in.
    stopAll();
    cam.liveCheck = null;
    const line = $('[data-live-state]');
    if (line) line.textContent = 'The camera stopped when you left. You can still send the set as typed in.';
    return;
  }
  showError('Camera paused', 'The camera stops when you leave the page, so nothing runs in the background.');
}

function render({ arg }) {
  const move = MOVES.includes(arg) ? arg : 'squat';
  return `<div class="bs-cam" data-cam>${setupView(move, cameraSupport())}</div>`;
}

function mount(root, { arg }) {
  stopAll();
  const host = root.querySelector('[data-cam]');
  cam = fresh(host, MOVES.includes(arg) ? arg : 'squat');
  const start = host.querySelector('[data-start]');
  if (start) start.addEventListener('click', startCamera);
  host.querySelector('[data-sim]').addEventListener('click', startSim);
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', stopAll);
}

function unmount() {
  stopAll();
  document.removeEventListener('visibilitychange', onHidden);
  window.removeEventListener('pagehide', stopAll);
  const canvas = cam && $('[data-canvas]');
  if (canvas) clearCanvas(canvas);
  cam = null;
}

export default { title: 'Camera', back: '#/fight', render, mount, unmount };
