/* The prototype's saved state (localStorage only, this browser only, nothing is sent anywhere).
   { engine, loadout, prefs, swap }. engine is the drops engine state; the rest is UI. */

import { buildSample } from '../data/sample.js';

const KEY = 'havoc-drops-proto-v1';
const VERSION = 1;

/* Maya starts with her proudest three on the shelf: a Moment, her best rolled card, a Rival. */
function startingShelf(engine) {
  const pick = (fn) => engine.cards.filter(fn).slice(-1)[0];
  return [pick((c) => c.set === 'moment'), pick((c) => c.print === 'legendary'), pick((c) => c.set === 'rival')]
    .filter(Boolean).map((c) => c.id);
}

export function freshApp() {
  const engine = buildSample();
  return {
    v: VERSION,
    engine,
    loadout: { frame: null, title: null, banner: null, plate: 'plate-gold', shelf: startingShelf(engine) },
    prefs: { style: 'auto', motion: 'system' },
    swap: { used: 0, week: null, done: [] }
  };
}

function looksValid(data) {
  return data && data.v === VERSION && data.engine && Array.isArray(data.engine.drops) && Array.isArray(data.engine.cards) &&
    data.loadout && Array.isArray(data.loadout.shelf) && data.prefs && data.swap;
}

export function loadApp() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return freshApp();
    const data = JSON.parse(raw);
    if (looksValid(data)) return data;
    console.warn('[drops prototype] saved state was not readable, starting from the sample');
  } catch (err) {
    console.warn('[drops prototype] could not read saved state', err);
  }
  return freshApp();
}

export function saveApp(data) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    console.warn('[drops prototype] could not save', err);
    return false;
  }
}

export function clearApp() {
  try { window.localStorage.removeItem(KEY); } catch (err) { console.warn('[drops prototype] could not clear', err); }
}

/* A tiny store: get, set(updater) and listeners. set never changes the old object. */
export function createStore(initial) {
  let current = initial;
  const listeners = new Set();
  saveApp(current);
  return {
    get: () => current,
    set(updater) {
      const next = typeof updater === 'function' ? updater(current) : updater;
      if (next === current) return current;
      current = next;
      saveApp(current);
      listeners.forEach((fn) => fn(current));
      return current;
    },
    reset() {
      clearApp();
      current = freshApp();
      saveApp(current);
      listeners.forEach((fn) => fn(current));
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
}
