// Saved sessions, in this browser only (localStorage). Nothing is sent anywhere.
// Steps stay on the phone (Council decision 12), with a delete button on the History screen.

import { createSession, addSteps, summarize } from './engine/session.js';

const KEY = 'havoc-running-proto-v1';
const DAY = 86400000;

const empty = () => ({ sessions: [], stage: 1, seeded: false });

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.sessions)) return empty();
    return { ...empty(), ...data };
  } catch (err) {
    console.warn('Running mock: saved data could not be read, starting fresh.', err);
    return empty();
  }
}

export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    console.warn('Running mock: could not save (storage full or blocked).', err);
    return false;
  }
}

/** A session record for the list: the raw slots plus the numbers the screens show. */
export function toRecord(session, extra = {}, history = []) {
  const sum = summarize(session, history);
  return Object.freeze({
    id: session.id, startedAt: session.startedAt, durationMs: session.durationMs,
    slots: session.slots, metres: session.metres, flags: session.flags,
    mode: session.mode, stage: session.stage, ghostId: session.ghostId, source: session.source, gps: session.gps,
    steps: sum.steps, activeMinutes: sum.activeMinutes, runMinutes: sum.runMinutes, distanceM: sum.distanceM,
    ...extra,
  });
}

/** A made-up session from steps per minute (for the sample history). */
function sampleSession(id, startedAt, perMinute, extra) {
  let s = createSession({ id, startedAt, mode: extra.mode || 'free', stage: extra.stage || null, source: 'simulated' });
  perMinute.forEach((steps, m) => {
    for (let k = 0; k < 6; k += 1) s = addSteps(s, Math.round(steps / 6 + ((m + k) % 3) - 1), m * 60000 + k * 10000 + 5000);
  });
  s = addSteps(s, 0, perMinute.length * 60000);
  return toRecord(s, { sample: true, ...extra });
}

const walk = (n, base = 108) => Array.from({ length: n }, (_, i) => base + (i % 4) * 2);

/** Three made-up earlier sessions, so there are ghosts to race on the first visit. */
export function sampleHistory(now) {
  const at = (daysAgo, hour) => { const d = new Date(now - daysAgo * DAY); d.setHours(hour, 0, 0, 0); return d.getTime(); };
  return [
    sampleSession('sample-1', at(6, 18), [...walk(12), 0, 0, ...walk(4)], {}),
    sampleSession('sample-2', at(3, 7), [...walk(5), 150, 152, 112, 150, 155, 110, ...walk(8), 148, 150, 108, 110], {}),
    sampleSession('sample-3', at(1, 19), walk(20, 104), { mode: 'firstrun', stage: 1, followed: true }),
  ];
}

export function ensureSeeded(data, now) {
  if (data.seeded) return data;
  return { ...data, seeded: true, sessions: [...sampleHistory(now), ...data.sessions] };
}

export function addRecord(data, record) {
  return { ...data, sessions: [...data.sessions, record] };
}

export function removeRecord(data, id) {
  return { ...data, sessions: data.sessions.filter((s) => s.id !== id) };
}

export function clearAll() {
  return { ...empty(), seeded: true };
}

export function resetSample(now) {
  return ensureSeeded(empty(), now);
}

/** Simulate mode. Older saves used 'simulate'; the Council word is 'simulated'. */
export const isSimulated = (record) => record.source === 'simulated' || record.source === 'simulate';

export const newId = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
