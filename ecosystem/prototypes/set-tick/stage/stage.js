/* The test stage page: pick a design, tick sets, watch the rest, read the meter.
   URL: ?d=N picks the design (0 is the app today), ?rest=10|90, ?seed=N, ?reduced=1, ?slowmo=1,
        ?auto=1 runs "Auto: tick 10 sets" once the page is ready (for headless checks).
   window.__setTick (tests): { ready, state, last, history, tick(i), skip(), plus15(), endSoon(),
        reset(), auto(n), nextTapTest(), leaks(), snapshot() } */
import { DESIGN_NUMBERS, loadDesign } from './registry.js';
import { createLogger } from './logger.js';
import { startMeter } from './meter.js';
import { setSlowmo, realNow, realSetTimeout } from './slowmo.js';
import { hashSeed, setReducedOverride, isReduced, TICK_BUDGET_MS, END_BUDGET_MS } from './lib.js';
import { createChecks } from './checks.js';

const SLOWMO_RATE = 0.25;
const GIVE_UP_MS = 4000;          // a moment whose promise has not resolved by then is reported
const PLUS_S = 15;

const $ = (sel) => document.querySelector(sel);
const screen = $('#screen');
const picker = $('#picker');
const meterOut = $('#meter');
const report = $('#report');
const panel = $('#panel');

const params = new URLSearchParams(location.search);
const startSeed = Number(params.get('seed'));
const state = {
  design: DESIGN_NUMBERS.includes(Number(params.get('d'))) ? Number(params.get('d')) : 0,
  seed: params.has('seed') && Number.isFinite(startSeed) ? startSeed >>> 0 : 1,
  slowmo: false
};
const metas = new Map();
let current = null;               // { meta, design } of the picked design
const api = { ready: false, last: null, history: [], state };
window.__setTick = api;

/* ---------- the meter ---------- */
function showMeter(parts) {
  meterOut.replaceChildren();
  parts.forEach((p, i) => {
    if (i) meterOut.append(' | ');
    const span = document.createElement('span');
    if (p.cls) span.className = p.cls;
    span.textContent = p.text;
    meterOut.append(span);
  });
}

function record(result) {
  api.last = result;
  api.history.push(result);
  if (api.history.length > 200) api.history.shift();
  const budget = (result.kind === 'tick' ? TICK_BUDGET_MS : END_BUDGET_MS) / (state.slowmo ? SLOWMO_RATE : 1);
  const s = result.stats;
  const label = result.kind === 'tick' ? 'tick set ' + result.set : 'rest ' + result.reason;
  if (result.error) { showMeter([{ text: label }, { text: 'failed: ' + result.error, cls: 'is-bad' }]); return; }
  showMeter([
    { text: label + (result.reduced ? ' (reduced)' : '') },
    { text: result.ms + ' ms', cls: result.ms > budget ? 'is-bad' : 'is-good' },
  ].concat(s.frames ? [
    { text: s.avgFps + ' fps, worst ' + s.worstMs + ' ms', cls: s.worstMs > 34 ? 'is-bad' : '' },
    { text: s.longFrames + ' long' }
  ] : [{ text: 'instant' }]));
}

/* Runs one design moment, measured in real time. Never awaited by the logger: the next tap is free. */
function measure(kind, run, extra) {
  const meter = startMeter();
  const t0 = realNow();
  const base = Object.assign({ kind, design: state.design, reduced: isReduced(), slowmo: state.slowmo }, extra);
  let p;
  try { p = Promise.resolve(run()); } catch (e) { p = Promise.reject(e); }
  const giveUp = new Promise((resolve) => realSetTimeout(() => resolve('timeout'), GIVE_UP_MS / (state.slowmo ? SLOWMO_RATE : 1)));
  return Promise.race([p.then(() => 'ok'), giveUp]).then((how) => {
    const result = Object.assign(base, { ms: Math.round(realNow() - t0), stats: meter.stop() });
    if (how === 'timeout') result.error = 'promise did not resolve';
    record(result);
    return result;
  }, (e) => {
    console.warn('[stage] design ' + state.design + ' ' + kind + ' failed', e);
    const result = Object.assign(base, { ms: Math.round(realNow() - t0), stats: meter.stop(), error: String(e && e.message || e) });
    record(result);
    return result;
  });
}

function safeCall(name, ...args) {
  if (!current) return undefined;
  try { return current.design[name](...args); } catch (e) {
    console.warn('[stage] design ' + state.design + ' ' + name + ' failed', e);
    return undefined;
  }
}

/* ---------- the logger, wired to the picked design ---------- */
const endWaiters = [];
const logger = createLogger(screen, {
  onTick(row, ctx) {
    if (!current) return;
    const full = Object.assign({}, ctx, { seed: hashSeed(state.seed + ':' + ctx.index), reduced: isReduced() });
    api.lastTick = { row, ctx: full };
    measure('tick', () => current.design.tick(row, full), { set: ctx.set, index: ctx.index });
  },
  onRestStart(bar, info) { safeCall('restStart', bar, Object.assign({ reduced: isReduced() }, info)); },
  onRestTick(bar, info) { safeCall('restTick', bar, Object.assign({ reduced: isReduced() }, info)); },
  onRestEnd(bar, info) {
    const full = Object.assign({ reduced: isReduced() }, info);
    const loud = info.reason === 'done' || info.reason === 'skip';
    const p = loud && current
      ? measure('end', () => current.design.restEnd(bar, full), { reason: info.reason })
      : Promise.resolve(safeCall('restEnd', bar, full)).catch((e) => console.warn('[stage] restEnd failed', e));
    p.then(() => { while (endWaiters.length) endWaiters.shift()(info.reason); });
  }
});

/* ---------- picking a design ---------- */
function showIdea() {
  const m = metas.get(state.design);
  const idea = $('#idea');
  idea.replaceChildren();
  if (!m) { idea.textContent = 'Loading design ' + state.design + ' ...'; return; }
  const name = document.createElement('b');
  name.textContent = state.design === 0 ? m.name : state.design + ', ' + m.name;
  idea.append(name, ': ' + m.idea);
}

async function setDesign(n) {
  logger.reset();                   // closes a running rest on the old design first
  safeCall('destroy');
  current = null;
  state.design = n;
  const url = new URL(location.href);
  url.searchParams.set('d', String(n));
  history.replaceState(null, '', url);
  picker.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.n) === n)));
  showIdea();
  try {
    current = await loadDesign(n);
    showMeter([{ text: 'Design ' + (n === 0 ? 'Now' : n) + ' ready. Tap a tick.' }]);
  } catch (e) {
    console.warn('[stage] design ' + n + ' did not load', e);
    showMeter([{ text: 'Design ' + n + ' did not load: ' + (e && e.message || e), cls: 'is-bad' }]);
  }
}

function buildPicker() {
  DESIGN_NUMBERS.forEach((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.n = String(n);
    b.textContent = n === 0 ? 'Now' : String(n);
    b.setAttribute('aria-label', n === 0 ? 'Design 0, the app today' : 'Design ' + n);
    b.addEventListener('click', () => { if (n !== state.design) setDesign(n); });
    picker.appendChild(b);
  });
}

async function loadAllMeta() {
  await Promise.all(DESIGN_NUMBERS.map(async (n) => {
    try { metas.set(n, (await loadDesign(n)).meta); } catch (e) {
      console.warn('[stage] design ' + n + ' did not load', e);
      metas.set(n, { n, name: 'Did not load', idea: String(e && e.message || e) });
    }
  }));
}

/* ---------- the switches ---------- */
function setRest(s) {
  logger.setRestLength(s);
  document.querySelectorAll('#restLen button').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.rest) === s)));
}

function setReduced(on) {
  $('#reduced').checked = on;
  setReducedOverride(on);
  if (on) document.documentElement.dataset.motion = 'off'; else delete document.documentElement.dataset.motion;
  logger.rebase(() => {});         // the ring re-syncs (steps once a second, or drains)
}

function setSlow(on) {
  $('#slowmo').checked = on;
  state.slowmo = on;
  logger.rebase(() => setSlowmo(on ? SLOWMO_RATE : 1));
}

function replay() {
  const last = api.lastTick;
  if (!last || !current || !last.row.isConnected) { showMeter([{ text: 'Tick a set first.' }]); return; }
  measure('tick', () => current.design.tick(last.row, last.ctx), { set: last.ctx.set, index: last.ctx.index, replay: true });
}

/* ---------- the checks (auto run, next-tap test, leaks) ---------- */
const checks = createChecks({
  logger, screen, report, api,
  waitRestEnd: () => new Promise((resolve) => endWaiters.push(resolve)),
  setRest,
  restLength: () => logger.restLength()
});

function wire() {
  $('#toolsBtn').addEventListener('click', () => {
    const open = !panel.classList.contains('is-open');
    panel.classList.toggle('is-open', open);
    $('#toolsBtn').setAttribute('aria-expanded', String(open));
  });
  document.querySelectorAll('#restLen button').forEach((b) => b.addEventListener('click', () => setRest(Number(b.dataset.rest))));
  $('#reduced').addEventListener('change', (e) => setReduced(e.target.checked));
  $('#slowmo').addEventListener('change', (e) => setSlow(e.target.checked));
  $('#restNow').addEventListener('click', () => logger.endSoon(300));
  $('#replay').addEventListener('click', replay);
  $('#resetBtn').addEventListener('click', () => { logger.reset(); safeCall('destroy'); report.textContent = ''; });
  $('#autoBtn').addEventListener('click', () => checks.auto(10));
  $('#blockBtn').addEventListener('click', () => checks.nextTapTest());
  $('#seed').textContent = String(state.seed);
}

Object.assign(api, {
  tick: (i) => logger.tickRow(i),
  skip: () => logger.skip(),
  plus15: () => logger.addTime(PLUS_S),
  endSoon: (ms) => logger.endSoon(ms),
  reset: () => { logger.reset(); safeCall('destroy'); },
  auto: (n) => checks.auto(n),
  nextTapTest: () => checks.nextTapTest(),
  leaks: () => checks.leaks(),
  snapshot: () => logger.snapshot(),
  setReduced, setSlow, setRest, setDesign
});

buildPicker();
wire();
setRest(params.get('rest') === '90' ? 90 : 10);
if (params.get('reduced') === '1') setReduced(true);
if (params.get('slowmo') === '1') setSlow(true);
loadAllMeta().then(() => setDesign(state.design)).then(() => {
  api.ready = true;
  if (params.get('auto') === '1') checks.auto(10);
});
