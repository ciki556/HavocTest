// One live session: sensor samples in, engine state out. No DOM here; the run screen polls
// snapshot() a few times a second. The clock is the motion clock: when motion stops arriving
// (screen locked, app in the background), the session clock stops too. A hole longer than
// HOLE_MS is left out of the time, and GPS settles again so the hole adds no distance.

import { createStepState, stepSample, cadenceOf, statusOf, shakeSignalsOf } from './engine/steps.js';
import { createGpsState, addFix, restartFixes, rollingSpeed, paceText } from './engine/gps.js';
import { createSession, addSteps, addMetres, addFlag, tick, summarize } from './engine/session.js';
import { raceState, sideChange, liveActiveSeconds } from './engine/ghost.js';
import { planAt } from './engine/firstrun.js';

const FLAG_FOR = Object.freeze({ shake: 'shake', too_even: 'too_even' });
export const HOLE_MS = 2000;   // no motion for this long: the phone was locked or the page hidden

export function createRun({ id, mode, ghost = null, stage = null, source, gps, history }) {
  let session = createSession({ id, startedAt: Date.now(), mode, ghostId: ghost ? ghost.sessionId : null, stage: stage ? stage.id : null, source, gps });
  let steps = createStepState();
  let route = createGpsState();
  let t0 = null;
  let lastT = null;
  let offset = 0;
  let paused = false;
  let resumeGap = false;
  let lastSide = null;
  let lastPlanIndex = -1;
  let events = [];
  let samples = 0;
  let lastInterval = null;
  let lastMag = 0;
  let fixAt = 0;
  let holes = 0;

  const elapsed = () => (lastT == null ? 0 : lastT - t0 - offset);
  const push = (type, detail) => { events = [...events, { type, ...detail }]; };

  function onSample(sample) {
    if (paused) return;
    if (t0 == null) { t0 = sample.t; lastT = sample.t; }
    const gap = sample.t - lastT;
    if (resumeGap || gap > HOLE_MS) {
      offset += Math.max(0, gap);
      if (!resumeGap) holes += 1;
      resumeGap = false;
      route = restartFixes(route);
    }
    lastT = sample.t;
    samples += 1;
    lastInterval = sample.interval ?? lastInterval;
    lastMag = Math.hypot(sample.x, sample.y, sample.z);
    const r = stepSample(steps, sample);
    steps = r.state;
    const now = elapsed();
    session = r.newSteps > 0 ? addSteps(session, r.newSteps, now) : tick(session, now);
    const flag = FLAG_FOR[steps.status];
    if (flag && !session.flags.includes(flag)) { session = addFlag(session, flag); push('flag', { flag }); }
    watchIdeas(now);
  }

  function watchIdeas(now) {
    if (ghost) {
      const race = raceState(ghost, session.slots, now);
      if (race.side !== 'level') {
        const change = sideChange(lastSide, race.side);
        if (change) push('ghost', { change });
        lastSide = race.side;
      }
    }
    if (stage) {
      const plan = planAt(stage, now);
      if (plan.index !== lastPlanIndex) {
        if (lastPlanIndex !== -1 || plan.index > 0) push('plan', { kind: plan.kind });
        lastPlanIndex = plan.index;
      }
    }
  }

  function onFix(fix) {
    if (paused) return;
    const r = addFix(route, fix);
    route = r.state;
    fixAt = fix.t;
    if (r.addedM > 0) session = addMetres(session, r.addedM, elapsed());
    if (route.vehicle && !session.flags.includes('vehicle')) { session = addFlag(session, 'vehicle'); push('flag', { flag: 'vehicle' }); }
  }

  function snapshot() {
    const now = elapsed();
    const sum = summarize({ ...session, durationMs: now }, history);
    const speed = rollingSpeed(route, fixAt);
    return Object.freeze({
      elapsedMs: now,
      steps: steps.steps,
      cadence: cadenceOf(steps),
      status: statusOf(steps),
      activeMinutes: sum.activeMinutes,
      activeSeconds: liveActiveSeconds(session.slots, now),
      runMinutes: sum.runMinutes,
      distanceM: Math.round(route.distanceM),
      pace: paceText(speed),
      gpsVerdict: route.lastVerdict,
      gpsAccuracy: route.lastAccuracy,
      vehicle: route.vehicle,
      race: ghost ? raceState(ghost, session.slots, now) : null,
      plan: stage ? planAt(stage, now) : null,
      flags: session.flags,
      paused,
      debug: Object.freeze({
        samples, hz: now > 0 ? Math.round((samples / now) * 1000) : 0, interval: lastInterval,
        magnitude: lastMag, threshold: steps.lastThreshold, peakAvg: steps.peakAvg, held: steps.held,
        rejected: steps.rejected, signals: shakeSignalsOf(steps), gps: route.counts, holes,
      }),
    });
  }

  return Object.freeze({
    onSample,
    onFix,
    snapshot,
    takeEvents() { const out = events; events = []; return out; },
    pause() { paused = true; },
    resume() { paused = false; resumeGap = true; route = restartFixes(route); },
    isPaused: () => paused,
    session: () => tick(session, elapsed()),
  });
}
