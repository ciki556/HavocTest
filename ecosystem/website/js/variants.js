// Which design of each new part shows, and mounting it.
//
// Each part ("thing") has 3 designs (the conveyor has 5) in variants/<key>/<n>/: an index.js
// that exports meta and mount(el, ctx) -> { destroy() }, and a style.css. The pick comes from
// the address (?conveyor=3&ranked-climb=2), then from localStorage, then the picked default
// (Andrija's picks, 2026-12-15: Hazard tape, Season track, Tabs, Split end; design 1 elsewhere).
// A wrong value (0, 9, "two") is ignored.
//
// The pure parts (THINGS, parseChoice, readChoices, writeSearch) have no DOM and are tested
// in tests/variants.test.mjs. createVariants() does the mounting in the browser.

export const STORAGE_KEY = 'havoc-site-designs-2'; // new key so old trial picks don't hide the chosen defaults
export const DEFAULT_CHOICE = 1;

// Page order. `where` says where the design's slot goes (see hostParent below).
// Names match each design's meta.name (a test checks this).
export const THINGS = Object.freeze([
  thing('rule-facts', 'Rule facts', 'hero', ['Spec row', 'Stacked ledger', 'Linked facts']),
  thing('chapter-badge', 'Chapter badge', 'hero', ['Pinned left', 'Edge stamp', 'Spec tag']),
  thing('conveyor', 'Conveyor', 'band', ['Industrial belt', 'Hazard tape', 'Floodlight marquee', 'Arena LED ticker', 'Cracked steel'], 2),
  thing('log-and-break', 'Log it, break it', 'lower', ['Set row zoom', 'Pinned phone', 'Glass pane']),
  thing('ranked-climb', 'Ranked climb', 'lower', ['The tower', 'Season track', 'Orbit'], 2),
  thing('duel-week', 'Duel week', 'lower', ['Split stage', 'Week board', 'VS card']),
  thing('streak-flames', 'Streak flames', 'lower', ['Evolution row', 'Day slider', 'Film strip']),
  thing('more-in-app', 'More in the app', 'lower', ['Bento', 'Tabs', 'Shelf'], 2),
  thing('final-call', 'Final call', 'lower', ['Lamp poster', 'Belt stop', 'Split end'], 3),
]);

function thing(key, label, where, names, def = DEFAULT_CHOICE) {
  return Object.freeze({ key, label, where, names: Object.freeze(names), count: names.length, def });
}

const BY_KEY = new Map(THINGS.map((t) => [t.key, t]));

export function findThing(key) {
  return BY_KEY.get(key) || null;
}

/** A design number from a raw value, or null when it is not a whole number from 1 to count. */
export function parseChoice(value, count) {
  if (typeof value === 'number') value = String(value);
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n >= 1 && n <= count ? n : null;
}

/** The pick for every thing: address first, then what was stored, then the thing's default. */
export function readChoices(search = '', stored = null) {
  const params = new URLSearchParams(search);
  const saved = stored && typeof stored === 'object' ? stored : {};
  const out = {};
  for (const t of THINGS) {
    out[t.key] = parseChoice(params.get(t.key), t.count)
      ?? parseChoice(saved[t.key], t.count)
      ?? t.def;
  }
  return Object.freeze(out);
}

/** The address search string with the picks written in. Other parameters are kept as they were.
 *  A default pick is left out, so a plain address means "all defaults". */
export function writeSearch(search, choices) {
  const params = new URLSearchParams(search);
  for (const t of THINGS) {
    const n = parseChoice(choices && choices[t.key], t.count);
    if (n && n !== t.def) params.set(t.key, String(n));
    else params.delete(t.key);
  }
  const text = params.toString();
  return text ? '?' + text : '';
}

/** Stored picks, or {} when storage is blocked or holds something else. */
export function loadStored(storage) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    const value = raw ? JSON.parse(raw) : null;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function saveStored(storage, choices) {
  try {
    if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // private mode or storage switched off: the address still carries the pick
  }
}

// ---- browser part ---------------------------------------------------------------------

const SITE_ROOT = new URL('../', import.meta.url);
const CSS_TIMEOUT_MS = 4000;

function variantUrl(key, n, file) {
  return new URL('variants/' + key + '/' + n + '/' + file, SITE_ROOT).href;
}

/** Where a design's slot goes. The hero designs say so in their meta.idea. */
function hostParent(t, n) {
  if (t.key === 'rule-facts') return document.querySelector('#main .copy');
  if (t.key === 'chapter-badge') return n === 2 ? document.getElementById('page') : document.getElementById('note');
  return document.getElementById(t.key);
}

/** Loads a design's style.css; resolves with the <link> once it applied (or failed). */
function loadCss(href) {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.variantCss = '';
    const done = () => { clearTimeout(timer); resolve(link); };
    const timer = setTimeout(done, CSS_TIMEOUT_MS);
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    document.head.append(link);
  });
}

/**
 * Mounts the picked design of every thing and swaps it on request.
 * ctx is handed to each design's mount(): { reducedMotion, base }.
 */
export function createVariants({ reducedMotion = false, storage = null, onChange = null } = {}) {
  let choices = readChoices(location.search, loadStored(storage));
  const mounted = new Map();   // key -> { n, host, link, handle }
  const pending = new Map();   // key -> token of the latest request
  const ctx = Object.freeze({ reducedMotion, base: '.' });

  async function mountThing(t, n) {
    const token = Symbol(t.key);
    pending.set(t.key, token);
    const parent = hostParent(t, n);
    if (!parent) return;
    try {
      const [mod, link] = await Promise.all([
        import(variantUrl(t.key, n, 'index.js')),
        loadCss(variantUrl(t.key, n, 'style.css')),
      ]);
      if (pending.get(t.key) !== token) { link.remove(); return; }   // a newer pick won
      unmount(t.key);
      const host = document.createElement('div');
      host.className = 'v-host v-host-' + t.key;
      host.dataset.variant = t.key + '-' + n;
      parent.append(host);
      const handle = mod.mount(host, ctx) || null;
      mounted.set(t.key, { n, host, link, handle });
      document.documentElement.dataset['v' + camel(t.key)] = String(n);
    } catch (error) {
      console.warn('HAVOC site: design ' + t.key + ' ' + n + ' did not load.', error && error.message);
    } finally {
      if (pending.get(t.key) === token) pending.delete(t.key);
      if (onChange) onChange(t.key, mounted.has(t.key) ? mounted.get(t.key).n : null);
    }
  }

  function unmount(key) {
    const was = mounted.get(key);
    if (!was) return;
    mounted.delete(key);
    try {
      if (was.handle && typeof was.handle.destroy === 'function') was.handle.destroy();
    } catch (error) {
      console.warn('HAVOC site: design ' + key + ' did not close cleanly.', error && error.message);
    }
    was.host.remove();
    was.link.remove();
  }

  return {
    get choices() { return choices; },
    /** Mounts the given things (all when left out) with the current picks. */
    mountAll(where = null) {
      const list = THINGS.filter((t) => !where || where.includes(t.where));
      return Promise.all(list.map((t) => mountThing(t, choices[t.key])));
    },
    /** Switches one thing to design n, writes the pick to the address and storage. */
    choose(key, n) {
      const t = findThing(key);
      const pick = t && parseChoice(n, t.count);
      if (!pick) return Promise.resolve();
      choices = Object.freeze({ ...choices, [key]: pick });
      saveStored(storage, choices);
      const url = location.pathname + writeSearch(location.search, choices) + location.hash;
      history.replaceState(history.state, '', url);
      return mountThing(t, pick);
    },
    isMounted: (key) => mounted.has(key),
  };
}

function camel(key) {
  return key.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase());
}
