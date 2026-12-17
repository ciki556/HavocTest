/* The test copy of the workout logger: one exercise card with its set rows, the workout bar
   (next set, rest, finish) and the rest timer. It draws the END state first, then tells the
   stage, which hands the moment to the picked design (the same order js/workout.js uses).

   const log = createLogger(root, hooks)
     hooks.onTick(row, ctx)          a set was ticked (row is already .is-done, the bar already painted)
     hooks.onRestStart(bar, info)    a rest started; bar is the painted .wo-bar.is-rest
     hooks.onRestTick(bar, info)     every 250 ms of a rest, after the clock text and drain are set
     hooks.onRestEnd(bar, info)      the rest is over; bar is the NEW bar (already repainted)
   info: { total, left, hold } in seconds (left can be fractional). hold: the seconds before the
   countdown starts (the rest clock waits 500 ms after the tick's moment, as js/workout.js; left
   stays at total until then). onRestTick adds jump: true when the numbers jumped (+15 s, slow-mo
   switched, Rest done now, the hold ended). onRestEnd: { reason, total } with
   reason 'done' (ran out), 'skip', 'restart' (a new tick started a new rest), 'cancel' (untick, reset).
   Every onRestStart is closed by exactly one onRestEnd.

   The clock reads performance.now() and steps with setTimeout, so Slow-mo x4 slows it too. */
import { clockText, restFraction, restHoldMs, isReduced } from './lib.js';

const TIMER_STEP_MS = 250;      // the app redraws the clock every 250 ms
const PLUS_S = 15;
const KG_STEP = 2.5;
const MAX_KG = 500;
const MAX_REPS = 50;
const DAY_TITLE = 'Push';
const EXERCISE = 'Bench press';
export const START_ROWS = Object.freeze([
  Object.freeze({ w: '75', r: '8' }),
  Object.freeze({ w: '75', r: '8' }),
  Object.freeze({ w: '75', r: '7' })
]);

const PATHS = Object.freeze({
  check: 'M9.5 16.2 4.8 11.5l-1.6 1.6 6.3 6.3L21 7.9l-1.6-1.6z',
  skip: 'M5 5v14l10-7zM16 5h2.5v14H16z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  minus: 'M4 11h16v2H4z',
  flag: 'M5 2h2v1h12l-3 5 3 5H7v9H5z'
});

export function icon(name, cls = '') {
  return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="' + PATHS[name] + '"/></svg>';
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const freshRows = () => START_ROWS.map((r) => ({ w: r.w, r: r.r, done: false }));
const replaceAt = (list, i, patch) => list.map((row, k) => (k === i ? Object.assign({}, row, patch) : row));

function rowHtml(row, si) {
  return '<div class="wo-set' + (row.done ? ' is-done' : '') + '" data-s="' + si + '">' +
    '<span class="wo-set-n">' + (si + 1) + '</span>' +
    '<label class="wo-cell"><input class="wo-field" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" data-f="w" value="' + esc(row.w) + '" placeholder="0" aria-label="Set ' + (si + 1) + ' weight in kilograms"><small>kg</small></label>' +
    '<label class="wo-cell"><input class="wo-field" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" data-f="r" value="' + esc(row.r) + '" placeholder="reps" aria-label="Set ' + (si + 1) + ' reps"><small>reps</small></label>' +
    '<button type="button" class="tick wo-tick" aria-pressed="' + row.done + '" aria-label="Set ' + (si + 1) + ' done">' + icon('check', 'ic-lg') + '</button>' +
    '</div>';
}

function stepperHtml(field, value, unit, label) {
  return '<div class="wo-stepper" role="group" aria-label="' + label + '">' +
    '<button type="button" class="wo-step" data-step="' + field + '" data-dir="-1" aria-label="Less">' + icon('minus') + '</button>' +
    '<span class="wo-step-val" aria-live="polite">' + esc(value || '0') + '<small>' + unit + '</small></span>' +
    '<button type="button" class="wo-step" data-step="' + field + '" data-dir="1" aria-label="More">' + icon('plus') + '</button>' +
    '</div>';
}

export function createLogger(root, hooks) {
  const $ = (sel) => root.querySelector(sel);
  const els = { sets: $('#woSets'), dock: $('#woBar'), veil: $('#woVeil'), count: $('#woCount'), segs: $('#woSegs'), scene: $('#woScene') };
  let rows = freshRows();
  let rest = null;           // { startsAt, endsAt (performance.now ms), total (s), counting }
  let timer = 0;
  let restLen = 10;
  let ticks = 0;
  let lastBarHtml = '';

  const nextIndex = () => rows.findIndex((r) => !r.done);
  const doneCount = () => rows.filter((r) => r.done).length;
  const rowEl = (i) => els.sets.querySelector('.wo-set[data-s="' + i + '"]');
  const bar = () => els.dock.querySelector('.wo-bar');
  /* before startsAt the clock shows the whole rest, standing still */
  const leftS = () => (rest ? Math.min(rest.total, Math.max(0, (rest.endsAt - performance.now()) / 1000)) : 0);
  const holdS = () => (rest ? Math.max(0, (rest.startsAt - performance.now()) / 1000) : 0);
  const restInfo = (extra) => Object.assign({ total: rest.total, left: leftS(), hold: holdS() }, extra);

  function paintRows() {
    els.sets.querySelectorAll('.wo-set').forEach((n) => n.remove());
    els.sets.insertAdjacentHTML('beforeend', rows.map(rowHtml).join(''));
  }

  function paintRow(i) {
    const el = rowEl(i);
    if (!el) return;
    el.classList.toggle('is-done', rows[i].done);
    el.classList.remove('is-failed');
    el.querySelector('.wo-tick').setAttribute('aria-pressed', String(rows[i].done));
  }

  function paintProgress() {
    const next = nextIndex();
    rows.forEach((r, i) => { const el = rowEl(i); if (el) el.classList.toggle('is-current', i === next); });
    els.count.textContent = 'Day 1 of 4 · ' + doneCount() + ' of ' + rows.length + ' sets';
    const segs = els.segs.querySelectorAll('i');
    segs.forEach((seg, i) => {
      seg.classList.toggle('is-done', Boolean(rows[i] && rows[i].done));
      seg.classList.toggle('is-current', i === next);
    });
    els.segs.setAttribute('aria-valuenow', String(Math.round((doneCount() / rows.length) * 100)));
    els.scene.classList.toggle('is-thin', doneCount() > 0);
  }

  function barHtml() {
    const next = nextIndex();
    if (next < 0) {
      return '<div class="wo-bar"><div class="wo-bar-txt"><b>' + rows.length + ' of ' + rows.length + '</b><span>sets</span></div>' +
        '<button type="button" class="k-btn is-primary wo-bar-btn" data-finish>' + icon('flag') + '<span>Finish workout</span></button></div>';
    }
    const row = rows[next];
    if (rest) {
      return '<div class="wo-bar is-rest">' +
        '<div class="rest-next"><span class="rest-next-label">Next: ' + EXERCISE + ', set ' + (next + 1) + '</span>' +
        '<div class="wo-steppers">' + stepperHtml('w', row.w, 'kg', 'Next set weight') + stepperHtml('r', row.r, 'reps', 'Next set reps') + '</div></div>' +
        '<div class="rest-top"><div class="wo-bar-txt" role="timer" aria-label="Rest left"><span class="rest-label">Rest</span><b class="rest-clock wo-clock"></b></div>' +
        '<div class="rest-acts"><button type="button" class="k-btn wo-more" data-more aria-label="Add 15 seconds">+15 s</button>' +
        '<button type="button" class="k-btn wo-skip" data-skip>' + icon('skip') + '<span>Skip</span></button></div></div>' +
        '<span class="wo-drain" aria-hidden="true"><i></i></span></div>';
    }
    return '<div class="wo-bar"><div class="wo-bar-txt"><b>' + esc(row.w) + ' kg × ' + esc(row.r) + '</b><span>' + EXERCISE + ', set ' + (next + 1) + ' of ' + rows.length + '</span></div>' +
      '<button type="button" class="k-btn is-primary wo-bar-btn" data-tick aria-label="Tick set ' + (next + 1) + ' of ' + EXERCISE + '">' + icon('check') + '<span>Tick</span></button></div>';
  }

  function paintBar() {
    const html = barHtml();
    if (html !== lastBarHtml) { lastBarHtml = html; els.dock.innerHTML = html; }
    els.dock.setAttribute('aria-label', nextIndex() < 0 ? 'Workout done' : rest ? 'Rest' : 'Next set');
    els.veil.classList.toggle('is-on', Boolean(rest));
    drawClock();
  }

  function drawClock() {
    if (!rest) return;
    const time = els.dock.querySelector('.wo-clock');
    const left = leftS();
    if (time) time.textContent = clockText(left);
    els.dock.style.setProperty('--left', (restFraction(left, rest.total) * 100).toFixed(2) + '%');
  }

  function step() {
    timer = 0;
    if (!rest) return;
    if (leftS() <= 0) { endRest('done'); return; }
    drawClock();
    const counting = holdS() <= 0;
    const jump = counting !== rest.counting;      // the hold ended: re-sync to the counting clock
    if (jump) rest = Object.assign({}, rest, { counting });
    hooks.onRestTick(bar(), restInfo(jump ? { jump: true } : {}));
    timer = setTimeout(step, nextStepMs());
  }

  /* the step that lands on the end of the hold comes early, so the countdown starts on time */
  function nextStepMs() {
    const holdMs = holdS() * 1000;
    return holdMs > 0 && holdMs < TIMER_STEP_MS ? Math.max(1, holdMs) : TIMER_STEP_MS;
  }

  function stopTimer() { clearTimeout(timer); timer = 0; }

  function startRest() {
    stopTimer();
    const startsAt = performance.now() + restHoldMs(isReduced());
    rest = { startsAt, endsAt: startsAt + restLen * 1000, total: restLen, counting: false };
    timer = setTimeout(step, nextStepMs());
  }

  function endRest(reason) {
    if (!rest) return;
    const total = rest.total;
    stopTimer();
    rest = null;
    paintBar();
    hooks.onRestEnd(bar(), { reason, total });
  }

  /* The numbers jumped: the clock and the design re-sync at once. */
  function jumped() {
    drawClock();
    hooks.onRestTick(bar(), restInfo({ jump: true }));
  }

  function tickRow(i) {
    const row = rows[i];
    if (!row) return false;
    if (row.done) {           // an untick: no motion, the bar goes back to this set
      rows = replaceAt(rows, i, { done: false });
      paintRow(i); paintProgress();
      if (rest) endRest('cancel'); else paintBar();
      return true;
    }
    if (!(Number(row.r) > 0)) {
      rowEl(i).classList.add('is-failed');
      rowEl(i).querySelector('[data-f="r"]').focus();
      return false;
    }
    rows = replaceAt(rows, i, { done: true });
    ticks += 1;
    paintRow(i); paintProgress();
    const next = nextIndex();
    const restarted = Boolean(rest);
    if (restarted) { stopTimer(); rest = null; }
    if (next >= 0) startRest();
    paintBar();
    if (restarted) hooks.onRestEnd(bar(), { reason: 'restart', total: restLen });
    const el = rowEl(i);
    hooks.onTick(el, {
      index: ticks, set: i + 1, of: rows.length, last: next < 0,
      tick: el.querySelector('.wo-tick'),
      bar: rest ? bar() : null,
      rest: rest ? restInfo() : null
    });
    if (rest) hooks.onRestStart(bar(), restInfo());
    return true;
  }

  function stepNext(field, dir) {
    const next = nextIndex();
    if (next < 0) return;
    const current = Number(rows[next][field]) || 0;
    const value = field === 'w'
      ? Math.min(MAX_KG, Math.max(0, current + dir * KG_STEP))
      : Math.min(MAX_REPS, Math.max(1, current + dir));
    rows = replaceAt(rows, next, { [field]: String(value) });
    const input = rowEl(next) && rowEl(next).querySelector('[data-f="' + field + '"]');
    if (input) input.value = String(value);
    paintBar();
  }

  function onClick(event) {
    const t = event.target;
    const tick = t.closest('.wo-tick');
    if (tick) { tickRow(Number(tick.closest('.wo-set').dataset.s)); return; }
    if (t.closest('[data-tick]')) { const n = nextIndex(); if (n >= 0) tickRow(n); return; }
    if (t.closest('[data-skip]')) { endRest('skip'); return; }
    if (t.closest('[data-more]')) { addTime(PLUS_S); return; }
    if (t.closest('[data-finish]')) { reset(); return; }
    const stepBtn = t.closest('[data-step]');
    if (stepBtn) stepNext(stepBtn.dataset.step, Number(stepBtn.dataset.dir));
  }

  function onInput(event) {
    const input = event.target.closest('.wo-field');
    if (!input) return;
    const i = Number(input.closest('.wo-set').dataset.s);
    rows = replaceAt(rows, i, { [input.dataset.f]: input.value.trim() });
    paintBar();
  }

  function addTime(s) {
    if (!rest) return;
    rest = Object.assign({}, rest, { endsAt: rest.endsAt + s * 1000, total: rest.total + s });
    jumped();
  }

  function reset() {
    if (rest) { stopTimer(); const total = rest.total; rest = null; rows = freshRows(); paintRows(); paintProgress(); paintBar(); hooks.onRestEnd(bar(), { reason: 'cancel', total }); return; }
    rows = freshRows();
    paintRows(); paintProgress(); paintBar();
  }

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  paintRows(); paintProgress(); paintBar();

  return Object.freeze({
    tickRow,
    reset,
    rowEl,
    bar,
    skip() { endRest('skip'); },
    addTime,
    setRestLength(s) { restLen = Math.max(1, Number(s) || 10); },
    restLength() { return restLen; },
    /* Test tool: the rest runs out in `ms`. */
    endSoon(ms = 300) { if (!rest) return; const t = performance.now(); rest = { startsAt: t, endsAt: t + ms, total: rest.total, counting: true }; jumped(); },
    /* Keeps the seconds left across a clock change (slow-mo on or off): fn changes the clock. */
    rebase(fn) {
      const left = Math.max(0, rest ? (rest.endsAt - performance.now()) / 1000 : 0);
      const hold = holdS();
      fn();
      if (!rest) return;
      const t = performance.now();
      rest = Object.assign({}, rest, { startsAt: t + hold * 1000, endsAt: t + left * 1000 });
      stopTimer();
      timer = setTimeout(step, nextStepMs());
      jumped();
    },
    resting() { return Boolean(rest); },
    nextIndex,
    snapshot() { return { rows: rows.map((r) => Object.assign({}, r)), resting: Boolean(rest), left: leftS(), hold: holdS(), total: rest ? rest.total : 0, ticks }; }
  });
}
