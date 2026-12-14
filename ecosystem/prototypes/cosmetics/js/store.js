/* The prototype's state, kept in this browser only (localStorage). Nothing is sent anywhere.
   Every change replaces the state with a new object. */

import { startState, STATE_VERSION } from '../data/sample.js';

const KEY = 'havoc-cosmetics-mock-v1';

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: startState(), note: null };
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== STATE_VERSION) return { state: startState(), note: 'Saved sample was from an older version. Started again.' };
    return { state: parsed, note: null };
  } catch (e) {
    console.warn('[cosmetics] saved sample unreadable, starting again', e);
    return { state: startState(), note: 'Saved sample could not be read. Started again.' };
  }
}

function write(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('[cosmetics] could not save in this browser', e); }
}

export function createStore() {
  const first = read();
  let state = first.state;
  return {
    note: first.note,
    get: () => state,
    set(next) { state = next; write(state); return state; },
    update(fn) { state = fn(state); write(state); return state; },
    reset() { state = startState(); write(state); return state; }
  };
}
