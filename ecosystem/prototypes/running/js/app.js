// The running prototype: screens, taps and the live session. Hash routes, one page.

import * as store from './store.js';
import { createRun } from './run.js';
import { askMotion, listenMotion, watchGps, createWakeLock, simulate } from './sensors.js';
import { unlockSound, cue } from './cues.js';
import { ghostChoices, raceResult } from './engine/ghost.js';
import { stageById, followed, pathProgress, nextStage } from './engine/firstrun.js';
import { summarize } from './engine/session.js';
import { weekLedger } from './engine/economy.js';
import { renderHome, renderHistory } from './ui/home.js';
import { renderSetup, setupFrom } from './ui/setup.js';
import { renderLive, updateLive } from './ui/live.js';
import { renderDone } from './ui/done.js';
import { renderGhosts, renderFirstRun, renderExpedition } from './ui/ideas.js';
import { renderCheck, leaveCheck, checkMotion, checkGps, checkWake } from './ui/check.js';
import { hashParams, confirm, toast } from './ui/dom.js';

const LIVE_MS = 250;
const UNLOCK_HOLD_MS = 1200;
const MIN_SAVE_MS = 5000;

const app = document.getElementById('app');
const ctx = {
  data: store.ensureSeeded(store.load(), Date.now()),
  now: Date.now(),
  setup: null,
  startError: '',
  live: null,
};
store.save(ctx.data);

const route = () => (location.hash || '#/').slice(1).split('?')[0] || '/';

function render() {
  ctx.now = Date.now();
  const path = route();
  const params = hashParams(location.hash);
  if (ctx.live && path !== '/run') { location.replace('#/run'); return; }
  if (path !== '/check') leaveCheck();
  let html;
  switch (path) {
    case '/setup':
      ctx.setup = setupFrom(params, ctx.setup);
      html = renderSetup(ctx); break;
    case '/run':
      if (!ctx.live) { location.replace('#/'); return; }
      html = renderLive(ctx); break;
    case '/done': html = renderDone({ ...ctx, fromHistory: params.from === 'history' }, params.id); break;
    case '/history': html = renderHistory(ctx); break;
    case '/ghosts': html = renderGhosts(ctx); break;
    case '/firstrun': html = renderFirstRun(ctx); break;
    case '/expedition': html = renderExpedition(ctx); break;
    case '/check': html = renderCheck(ctx); break;
    default: html = renderHome(ctx);
  }
  app.innerHTML = html;
  if (path !== '/run' || !ctx.live?.drawn) window.scrollTo(0, 0);
  if (path === '/run' && ctx.live) { ctx.live.drawn = true; tickLive(); }
}

function persist(data) {
  ctx.data = data;
  if (!store.save(data)) toast('Could not save on this phone (storage is full or blocked).');
}

/* ---------- the live session ---------- */

function motionError(answer) {
  if (answer === 'insecure') return 'Motion needs HTTPS. Open this page over https, or pick Simulate.';
  if (answer === 'unsupported') return 'This browser gives no motion data. Pick Simulate.';
  return 'Motion access was refused. See Sensor check for how to turn it back on, or pick Simulate.';
}

let starting = false;

async function startRun() {
  if (starting || ctx.live) return;   // a double tap must not start two runs
  starting = true;
  try {
    // Sound, speech and the wake lock are asked for inside the tap, before any await:
    // iPhone may refuse them once the tap is over (the motion prompt ends it).
    unlockSound();
    const wake = createWakeLock((on) => { if (ctx.live) ctx.live.wakeOn = on; });
    wake.start();
    const setup = ctx.setup;
    if (setup.source === 'sensor') {
      const answer = await askMotion();
      if (answer !== 'granted') { wake.stop(); ctx.startError = motionError(answer); render(); return; }
    }
    beginRun(setup, wake);
  } finally {
    starting = false;
  }
}

function beginRun(setup, wake) {
  const ghost = setup.mode === 'ghost' ? ghostChoices(ctx.data.sessions).find((g) => g.key === setup.ghostKey) || null : null;
  const stage = setup.mode === 'firstrun' ? stageById(setup.stageId) : null;
  const history = ctx.data.sessions;
  const source = setup.source === 'sensor' ? 'sensor' : 'simulated';   // Council evidence words
  const run = createRun({ id: store.newId(), mode: setup.mode, ghost, stage, source, gps: setup.gps, history });
  const live = { run, ghost, stage, stops: [], sim: null, wake: null, timer: null, lastPlan: null, planDoneCued: false, drawn: false };
  if (setup.source === 'sensor') {
    live.stops.push(listenMotion(run.onSample, { onNoData: () => abortRun('No motion data arrived. A laptop or desktop has no motion sensor: pick Simulate.') }));
    if (setup.gps) live.stops.push(watchGps(run.onFix, (line) => { live.gpsLine = line; }));
  } else {
    live.sim = simulate({ kind: setup.mode === 'firstrun' && setup.followPlan ? 'walk' : setup.simKind, speed: setup.simSpeed, gps: setup.gps }, run.onSample, run.onFix);
    live.stops.push(live.sim.stop);
  }
  live.wake = wake;
  ctx.todayBefore = weekLedger(ctx.data.sessions, Date.now()).today.counted;
  ctx.startError = '';
  ctx.live = live;
  live.timer = setInterval(tickLive, LIVE_MS);
  location.hash = '#/run';
}

function stopSensors(live) {
  clearInterval(live.timer);
  live.stops.forEach((stop) => stop());
  if (live.wake) live.wake.stop();
}

function abortRun(message) {
  if (!ctx.live) return;
  stopSensors(ctx.live);
  ctx.live = null;
  ctx.startError = message;
  location.hash = `#/setup?mode=${ctx.setup.mode}`;
}

function handleEvents(live, snap) {
  live.run.takeEvents().forEach((ev) => {
    if (ev.type === 'ghost') cue(ev.change);
    if (ev.type === 'plan' && ev.kind !== 'done') cue(ev.kind);
  });
  if (snap.plan && snap.plan.done && !live.planDoneCued) { live.planDoneCued = true; cue('done'); }
  if (live.sim && ctx.setup.followPlan && snap.plan && snap.plan.kind !== live.lastPlan) {
    live.lastPlan = snap.plan.kind;
    live.sim.setKind(snap.plan.kind === 'run' ? 'run' : 'walk');
  }
}

function tickLive() {
  const live = ctx.live;
  if (!live || route() !== '/run') return;
  const snap = live.run.snapshot();
  handleEvents(live, snap);
  const wakeText = live.wake && live.wake.on() ? 'The screen stays on while you run.' : 'The screen may lock. Counting stops if it does: turn off Auto-Lock or keep tapping.';
  updateLive(snap, { setup: ctx.setup, todayBefore: ctx.todayBefore, sim: live.sim, wakeText: live.gpsLine ? `${wakeText} ${live.gpsLine}` : wakeText });
}

/** Stops the sensors and saves the live session. Returns its id, or null when too short. */
function saveRun() {
  const live = ctx.live;
  if (!live) return null;
  stopSensors(live);
  ctx.live = null;
  const session = live.run.session();
  if (session.durationMs < MIN_SAVE_MS && session.slots.every((n) => n === 0)) return null;
  const sum = summarize(session, ctx.data.sessions);
  const extra = {};
  if (live.ghost) {
    const res = raceResult(live.ghost, session.slots, session.durationMs);
    Object.assign(extra, { ghostWon: res.won, ghostTied: res.tied, ghostFinished: res.finished, ghostGapMinutes: res.gapMinutes });
  }
  if (live.stage) extra.followed = followed(live.stage, sum);
  let data = store.addRecord(ctx.data, store.toRecord(session, extra, ctx.data.sessions));
  if (live.stage && extra.followed) data = { ...data, stage: nextStage(pathProgress(data.sessions, live.stage.id)) };
  persist(data);
  return session.id;
}

function finishRun() {
  if (!ctx.live) return;
  const id = saveRun();
  if (!id) { toast('Too short to save.'); location.hash = '#/'; return; }
  location.hash = `#/done?id=${encodeURIComponent(id)}`;
}

// Leaving the page (closing the tab, going to another site): let go of the motion listener,
// GPS and the wake lock, and keep what was counted so far.
window.addEventListener('pagehide', () => { if (ctx.live) saveRun(); leaveCheck(); });

/* ---------- pocket lock ---------- */

function openLock() {
  const el = document.getElementById('lv-lock');
  if (!el) return;
  el.hidden = false;
  const btn = document.getElementById('lv-unlock');
  let timer = null;
  const clear = () => { clearTimeout(timer); btn.classList.remove('is-holding'); };
  btn.onpointerdown = (e) => {
    e.preventDefault();
    btn.classList.add('is-holding');
    timer = setTimeout(() => { clear(); el.hidden = true; }, UNLOCK_HOLD_MS);
  };
  btn.onpointerup = clear;
  btn.onpointercancel = clear;
  btn.onpointerleave = clear;
}

/* ---------- taps ---------- */

const pressed = (el, attr) => el.closest('.k-seg, .k-chips')?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === el.dataset[attr])));

const ACTIONS = {
  start: () => startRun(),
  source: (el) => { ctx.setup = { ...ctx.setup, source: el.dataset.source }; ctx.startError = ''; render(); },
  gps: () => { ctx.setup = { ...ctx.setup, gps: !ctx.setup.gps }; render(); },
  'sim-kind': (el) => { ctx.setup = { ...ctx.setup, simKind: el.dataset.kind }; },
  'sim-speed': (el) => { ctx.setup = { ...ctx.setup, simSpeed: Number(el.dataset.speed) }; pressed(el, 'speed'); },
  'follow-plan': () => { ctx.setup = { ...ctx.setup, followPlan: !ctx.setup.followPlan }; },
  'live-kind': (el) => { if (ctx.live?.sim) { ctx.live.sim.setKind(el.dataset.kind); ctx.setup = { ...ctx.setup, simKind: el.dataset.kind, followPlan: false }; } },
  'live-speed': (el) => { if (ctx.live?.sim) { ctx.live.sim.setSpeed(Number(el.dataset.speed)); ctx.setup = { ...ctx.setup, simSpeed: Number(el.dataset.speed) }; pressed(el, 'speed'); } },
  pause: () => { const r = ctx.live?.run; if (!r) return; if (r.isPaused()) r.resume(); else r.pause(); tickLive(); },
  stop: async () => { if (await confirm({ title: 'Finish this session?', body: 'It is saved on this phone.', confirm: 'Finish', cancel: 'Keep going' })) finishRun(); },
  lock: () => openLock(),
  'pick-stage': (el) => { persist({ ...ctx.data, stage: Number(el.dataset.stage) }); render(); },
  delete: async (el) => {
    if (!(await confirm({ title: 'Delete this session?', body: 'It goes from this phone. This cannot be undone.', confirm: 'Delete', cancel: 'Keep', danger: true }))) return;
    persist(store.removeRecord(ctx.data, el.dataset.id));
    if (route() === '/done') location.hash = '#/history'; else render();
  },
  'delete-all': async () => {
    if (!(await confirm({ title: 'Delete all sessions?', body: 'Every session on this phone goes, the samples too. This cannot be undone.', confirm: 'Delete all', cancel: 'Keep', danger: true }))) return;
    persist(store.clearAll());
    render();
  },
  'reset-sample': async () => {
    if (!(await confirm({ title: 'Reset the sample?', body: 'Your own sessions go and the made-up history comes back.', confirm: 'Reset', cancel: 'Keep', danger: true }))) return;
    persist(store.resetSample(Date.now()));
    render();
  },
  'check-motion': () => checkMotion(),
  'check-gps': () => checkGps(),
  'check-wake': () => checkWake(),
};

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || !app.contains(el)) return;
  const fn = ACTIONS[el.dataset.action];
  if (!fn) return;
  Promise.resolve(fn(el)).catch((err) => {
    console.error('Running mock: that tap failed.', err);
    toast('Something went wrong. Try again.');
  });
});

window.addEventListener('hashchange', render);
render();
