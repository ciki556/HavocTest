/* The test stage page: pick a design, fire one of the three moments, read the meter.
   URL: ?d=N picks the design (0 is the current crack), ?seed=N fixes the seed,
        ?kind=pb|rank|duel&auto=1 plays at once (for headless checks).
   window.__shatter (tests): { ready, last, play(kind), skipTest(), state } */
import { DESIGN_NUMBERS, loadDesign } from './registry.js';
import { startMeter } from './meter.js';
import { setSlowmo, realSetTimeout, realNow } from './slowmo.js';
import { WORDS, KINDS, liveBags, prefersReducedMotion } from './lib.js';

const SLOWMO_RATE = 0.25;
const SKIP_TAP_AT_MS = 700;      // the skip test taps this long (real ms) after the start
const SKIP_OK_MS = 400;          // ... and the card must be settled within this (real ms, x4 in slow-mo)
const CLEANUP_WAIT_MS = 400;     // after Done: the overlay's fade-out (240 ms) plus slack
const IMPACT_OF = Object.freeze({ pb: '#liveSet .st-set-val', rank: '#liveRank', duel: '#liveDuel' });

const $ = (sel) => document.querySelector(sel);
const screen = $('#screen');
const meter = $('#meter');
const picker = $('#picker');
const idea = $('#idea');
const seedOut = $('#seed');

const params = new URLSearchParams(location.search);
const startSeed = Number(params.get('seed'));
const state = {
  design: DESIGN_NUMBERS.includes(Number(params.get('d'))) ? Number(params.get('d')) : 0,
  seed: Number.isFinite(startSeed) && params.has('seed') ? startSeed >>> 0 : 1,
  kind: KINDS.includes(params.get('kind')) ? params.get('kind') : 'pb',
  running: false
};
const metas = new Map();
const api = { ready: false, last: null, history: [], state };
window.__shatter = api;

/* ---------- the meter ---------- */
function showMeter(lines) {
  meter.replaceChildren();
  lines.forEach((l, i) => {
    if (i) meter.append('\n');
    const span = document.createElement('span');
    if (l.cls) span.className = l.cls;
    span.textContent = l.text;
    meter.append(span);
  });
  meter.hidden = false;
}

function describe(r) {
  const lines = [{ text: 'Design ' + r.design + ' ' + r.name + ' | ' + r.kind + ' | seed ' + r.seed + (r.slowmo ? ' | slow-mo x4' : '') + (r.reduced ? ' | reduced' : '') }];
  if (r.error) return lines.concat({ text: 'Failed: ' + r.error, cls: 'is-bad' });
  const s = r.stats;
  if (s) {
    const budget = r.slowmo ? 2500 / SLOWMO_RATE : 2500;
    lines.push({ text: s.avgFps + ' fps avg | worst ' + s.worstMs + ' ms | ' + s.longFrames + ' long', cls: s.worstMs > 34 ? 'is-bad' : '' });
    lines.push({ text: 'settled in ' + s.totalMs + ' ms', cls: s.totalMs > budget ? 'is-bad' : 'is-good' });
  }
  if (r.skip) lines.push({ text: r.skip.text, cls: r.skip.ok ? 'is-good' : 'is-bad' });
  if (r.cleanup) lines.push({ text: r.cleanup.text, cls: r.cleanup.ok ? 'is-good' : 'is-bad' });
  return lines;
}

/* ---------- picking a design ---------- */
function setDesign(n) {
  state.design = n;
  const url = new URL(location.href);
  url.searchParams.set('d', String(n));
  history.replaceState(null, '', url);
  picker.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.n) === n)));
  const m = metas.get(n);
  idea.replaceChildren();
  if (!m) { idea.textContent = 'Loading design ' + n + ' ...'; return; }
  const name = document.createElement('b');
  name.textContent = m.name;
  idea.append(name, ': ' + m.idea);
}

function buildPicker() {
  DESIGN_NUMBERS.forEach((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.n = String(n);
    b.textContent = n === 0 ? 'Now' : String(n);
    b.setAttribute('aria-label', n === 0 ? 'Design 0, the current crack' : 'Design ' + n);
    b.addEventListener('click', () => setDesign(n));
    picker.appendChild(b);
  });
}

async function loadAllMeta() {
  await Promise.all(DESIGN_NUMBERS.map(async (n) => {
    try {
      const d = await loadDesign(n);
      metas.set(n, d.meta);
      const b = picker.querySelector('[data-n="' + n + '"]');
      if (d.meta.placeholder && b) b.classList.add('is-empty');
    } catch (e) {
      console.warn('[stage] design ' + n + ' did not load', e);
      metas.set(n, { n, name: 'Did not load', idea: String(e && e.message || e) });
    }
  }));
  setDesign(state.design);
}

/* ---------- playing ---------- */
function impactFor(kind) {
  const el = $(IMPACT_OF[kind]);
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

const wait = (ms) => new Promise((r) => realSetTimeout(r, ms));

function bodyCounts() {
  return { children: document.body.childElementCount, canvases: document.querySelectorAll('canvas').length, bags: liveBags() };
}

/* Plays the picked design. Resolves with the result once it is closed (or failed). */
async function play(kind, { skipTest = false, autoClose = false } = {}) {
  if (state.running) return null;
  state.running = true;
  state.kind = kind;
  document.querySelectorAll('.st-btn').forEach((b) => { b.disabled = true; });
  const slowmo = $('#slowmo').checked;
  const reduced = $('#reduced').checked || prefersReducedMotion();
  const m = metas.get(state.design) || { name: '' };
  const result = { design: state.design, name: m.name, kind, seed: state.seed, slowmo, reduced };
  const before = bodyCounts();
  let closed = null;
  const closedP = new Promise((resolve) => { closed = resolve; });
  try {
    const design = await loadDesign(state.design);
    if (slowmo) setSlowmo(SLOWMO_RATE);
    const meterRun = startMeter();
    const opts = Object.assign({}, WORDS[kind], {
      kind, impact: impactFor(kind), seed: state.seed, reduced,
      onClose: () => closed('done')
    });
    delete opts.share;
    let tapAt = null;
    if (skipTest) {
      realSetTimeout(() => {
        const root = document.querySelector('[data-shatter-root]');
        if (!root) return;
        tapAt = realNow();
        const x = innerWidth / 2; const y = innerHeight / 2;
        const hit = document.elementFromPoint(x, y) || root;
        const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true };
        hit.dispatchEvent(new PointerEvent('pointerdown', init));
        hit.dispatchEvent(new PointerEvent('pointerup', init));
        hit.dispatchEvent(new MouseEvent('click', init));
      }, SKIP_TAP_AT_MS);
    }
    await design.play(screen, opts);
    result.stats = meterRun.stop();
    if (skipTest) {
      const limit = slowmo ? SKIP_OK_MS / SLOWMO_RATE : SKIP_OK_MS;
      if (tapAt === null) result.skip = { ok: false, text: 'skip: settled before the tap (' + result.stats.totalMs + ' ms)' };
      else {
        const after = Math.round(realNow() - tapAt);
        result.skip = { ok: after <= limit, text: 'skip: settled ' + after + ' ms after the tap' };
      }
    }
    api.last = result;
    showMeter(describe(result));
    if (autoClose) {
      const done = document.querySelector('[data-shatter-root] [data-shatter-done], [data-shatter-root] [data-crack-done]');
      if (done) done.click();
    }
    const how = await Promise.race([closedP, wait(60000).then(() => 'timeout')]);
    await wait(slowmo ? CLEANUP_WAIT_MS / SLOWMO_RATE : CLEANUP_WAIT_MS);
    const after = bodyCounts();
    const left = [];
    if (after.children !== before.children) left.push((after.children - before.children) + ' nodes');
    if (after.canvases !== before.canvases) left.push((after.canvases - before.canvases) + ' canvases');
    if (after.bags !== before.bags) left.push((after.bags - before.bags) + ' bags');
    result.cleanup = how === 'timeout'
      ? { ok: false, text: 'not closed within 60 s' }
      : { ok: left.length === 0, text: left.length ? 'after Done, left: ' + left.join(', ') : 'after Done: all released' };
  } catch (e) {
    console.warn('[stage] play failed', e);
    result.error = String(e && e.message || e);
  } finally {
    setSlowmo(1);
    state.running = false;
    document.querySelectorAll('.st-btn').forEach((b) => { b.disabled = false; });
  }
  api.last = result;
  api.history.push(result);
  showMeter(describe(result));
  return result;
}

api.play = (kind, o) => play(KINDS.includes(kind) ? kind : 'pb', o);
api.skipTest = (o) => play(state.kind, Object.assign({ skipTest: true }, o));

/* ---------- wiring ---------- */
function wire() {
  document.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => play(b.dataset.kind)));
  $('#replay').addEventListener('click', () => play(state.kind));
  $('#reseed').addEventListener('click', () => {
    state.seed = Math.floor(Math.random() * 4294967296) >>> 0;
    seedOut.textContent = String(state.seed);
    play(state.kind);
  });
  $('#skipTest').addEventListener('click', () => api.skipTest());
  if (matchMedia('(min-width: 1000px)').matches) $('#more').open = true;
  seedOut.textContent = String(state.seed);
}

buildPicker();
wire();
loadAllMeta().then(() => {
  api.ready = true;
  if (params.get('auto') === '1') play(state.kind, { autoClose: params.get('close') === '1' });
});
