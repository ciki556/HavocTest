// The prototype's saved state, in this browser's localStorage only. Nothing is sent anywhere.
// update(fn) takes a function that returns a NEW state (no changes in place), saves it and
// tells listeners.

import { createCommunity } from './engine/community.js';
import { BOSS_RULES as R } from './engine/rules.js';

const KEY = 'havoc-boss-proto-v1';
const listeners = new Set();
let state = null;

export const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const ddmmyyyy = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
export const ddmm = (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; };

function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDay(new Date(y, m - 1, d + n));
}

function fresh() {
  const now = Date.now();
  return {
    v: 1,
    eventStart: isoDay(new Date()),
    dayShift: 0,
    standing: 'counted',          // counted | new | flagged (demo control)
    me: { days: {} },
    log: [],
    community: createCommunity({ now, rng: Math.random }),
    ended: null,                  // null, or { share, at } once the event is over
    seenPhase: 1,
    seenNotches: [],
    lastSet: null
  };
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.v === 1 && parsed.me && parsed.community ? parsed : null;
  } catch (e) {
    console.warn('Boss prototype: saved state could not be read, starting fresh.', e);
    return null;
  }
}

function write(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) {
    console.warn('Boss prototype: could not save (private mode or storage full).', e);
  }
}

export function get() {
  if (!state) { state = read() || fresh(); write(state); }
  return state;
}

export function update(fn) {
  const next = fn(get());
  if (!next || next === state) return state;
  state = next;
  write(state);
  listeners.forEach((l) => l(state));
  return state;
}

export function reset() {
  state = fresh();
  write(state);
  listeners.forEach((l) => l(state));
  return state;
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Which day of the event it is (0 to 6). The demo can move the clock forward.
export function dayIndex(s = get()) {
  const [y, m, d] = s.eventStart.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const real = Math.round((today - start) / 86400000);
  return Math.max(0, Math.min(R.eventDays - 1, real + s.dayShift));
}

export const today = (s = get()) => addDays(s.eventStart, dayIndex(s));
export const eventDates = (s = get()) => Array.from({ length: R.eventDays }, (_, i) => addDays(s.eventStart, i));
export const endDate = (s = get()) => addDays(s.eventStart, R.eventDays - 1);
