/* The stage's checks:
   auto(n)        "Auto: tick 10 sets": ticks n sets for real (2 s rests that run out), a fresh card
                  after every third set, then reports every tick's time, the frames and what was left.
   nextTapTest()  ticks set 1, and 100 ms later checks that set 2's tick and Skip are the top
                  element under the finger, then ticks set 2 (the tick must never block the next tap).
   leaks()        bags not released, running animations, canvases and nodes in the screen.
   Waits use setTimeout, so they stretch with Slow-mo x4 like everything else. */
import { startMeter } from './meter.js';
import { liveBags, TICK_BUDGET_MS, END_BUDGET_MS } from './lib.js';

const AUTO_REST_S = 2;
const AFTER_REST_MS = 500;     // the lifter's pause between the rest running out and the next tick
const AFTER_LAST_MS = 900;     // after the last set (no rest follows)
const NEW_CARD_MS = 400;
const NEXT_TAP_AT_MS = 100;
const SETTLE_MS = 500;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const avg = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0);

function centerHit(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return Boolean(hit && el.contains(hit));
}

export function createChecks({ logger, screen, report, api, setRest, restLength, waitRestEnd }) {
  let running = false;

  function leaks() {
    const anims = document.getAnimations ? document.getAnimations() : [];
    return {
      bags: liveBags(),
      /* the page's own CSS transitions (row colour, segments) are not a design's */
      running: anims.filter((a) => a.playState === 'running' && !(typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)).length,
      canvases: document.querySelectorAll('canvas').length,
      nodes: screen.querySelectorAll('*').length,
      body: document.body.childElementCount
    };
  }

  function lock(on) {
    running = on;
    document.querySelectorAll('.st-btn').forEach((b) => { b.disabled = on; });
  }

  function leftOver(before, after) {
    return Object.keys(before).filter((k) => after[k] !== before[k]).map((k) => k + ' ' + (after[k] - before[k] > 0 ? '+' : '') + (after[k] - before[k]));
  }

  async function oneSet(k, results) {
    if (logger.nextIndex() < 0) { logger.reset(); await wait(NEW_CARD_MS); }
    const i = logger.nextIndex();
    const from = api.history.length;
    logger.rowEl(i).querySelector('.wo-tick').click();
    if (logger.resting()) { await waitRestEnd(); await wait(AFTER_REST_MS); } else await wait(AFTER_LAST_MS);
    const mine = api.history.slice(from);
    results.push({
      n: k + 1,
      tick: mine.find((r) => r.kind === 'tick') || null,
      end: mine.find((r) => r.kind === 'end') || null
    });
  }

  function summary(results, frames, before, after) {
    const ticks = results.map((r) => r.tick).filter(Boolean);
    const ends = results.map((r) => r.end).filter(Boolean);
    const tickMs = ticks.map((t) => t.ms);
    const errors = results.flatMap((r) => [r.tick, r.end]).filter((r) => r && r.error).map((r) => r.kind + ' ' + r.error);
    const missing = results.filter((r) => !r.tick).length;
    const left = leftOver(before, after);
    const slow = ticks.some((t) => t.slowmo);
    const tickBudget = slow ? TICK_BUDGET_MS * 4 : TICK_BUDGET_MS;
    const endBudget = slow ? END_BUDGET_MS * 4 : END_BUDGET_MS;
    const ok = !errors.length && !missing && !left.length &&
      tickMs.every((ms) => ms <= tickBudget) && ends.every((e) => e.ms <= endBudget);
    return {
      ok, sets: results.length, missing, errors, left,
      tickMs, tickAvg: avg(tickMs), tickMax: tickMs.length ? Math.max(...tickMs) : 0,
      firstThree: avg(tickMs.slice(0, 3)), lastThree: avg(tickMs.slice(-3)),
      endMs: ends.map((e) => e.ms),
      fps: frames.avgFps, worstMs: frames.worstMs, longFrames: frames.longFrames, totalMs: frames.totalMs,
      before, after
    };
  }

  function show(s) {
    report.textContent = [
      'Auto ' + s.sets + ' sets: ' + (s.ok ? 'PASS' : 'FAIL'),
      'tick ms: ' + s.tickMs.join(' ') + ' (avg ' + s.tickAvg + ', max ' + s.tickMax + ')',
      'first 3 avg ' + s.firstThree + ' ms, last 3 avg ' + s.lastThree + ' ms',
      'rest done ms: ' + (s.endMs.join(' ') || 'none'),
      s.fps + ' fps avg, worst frame ' + s.worstMs + ' ms, ' + s.longFrames + ' frames over 20 ms',
      'left after: ' + (s.left.length ? s.left.join(', ') : 'nothing'),
      s.errors.length ? 'errors: ' + s.errors.join('; ') : ''
    ].filter(Boolean).join('\n');
  }

  async function auto(n = 10) {
    if (running) return null;
    lock(true);
    const keepRest = restLength();
    try {
      setRest(AUTO_REST_S);
      logger.reset();
      await wait(SETTLE_MS);
      const before = leaks();
      const meter = startMeter();
      const results = [];
      for (let k = 0; k < n; k += 1) await oneSet(k, results);
      const frames = meter.stop();
      logger.reset();
      await wait(SETTLE_MS);
      const s = summary(results, frames, before, leaks());
      api.autoResult = s;
      show(s);
      return s;
    } catch (e) {
      console.warn('[stage] auto run failed', e);
      report.textContent = 'Auto run failed: ' + (e && e.message || e);
      return { ok: false, error: String(e && e.message || e) };
    } finally {
      setRest(keepRest);
      lock(false);
    }
  }

  async function nextTapTest() {
    if (running) return null;
    lock(true);
    try {
      logger.reset();
      await wait(SETTLE_MS);
      /* on a short phone (320x568) set 2 starts under the bar: scroll it up first, as a lifter would */
      logger.rowEl(1).scrollIntoView({ block: 'center' });
      logger.rowEl(0).querySelector('.wo-tick').click();
      await wait(NEXT_TAP_AT_MS);
      const nextTick = logger.rowEl(1).querySelector('.wo-tick');
      const skip = logger.bar() && logger.bar().querySelector('[data-skip]');
      const r = { tickHit: centerHit(nextTick), skipHit: centerHit(skip) };
      nextTick.click();
      r.ticked = logger.snapshot().rows[1].done;
      r.ok = r.tickHit && r.skipHit && r.ticked;
      await wait(AFTER_LAST_MS);
      logger.reset();
      report.textContent = 'Next-tap test: ' + (r.ok ? 'PASS' : 'FAIL') + '\nset 2 tick on top at 100 ms: ' + r.tickHit +
        '\nSkip on top at 100 ms: ' + r.skipHit + '\nset 2 ticked: ' + r.ticked;
      api.nextTapResult = r;
      return r;
    } finally {
      lock(false);
    }
  }

  return Object.freeze({ auto, nextTapTest, leaks });
}
