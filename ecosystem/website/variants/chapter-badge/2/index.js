// Chapter badge 2: Edge stamp.
// A large real app object sits low on the right, half cut by the window edge. When the phone
// reaches Ranked it stamps down the Gold badge (Alex Mora is Gold, 1,258 RP); on Profile it
// stamps the Blaze flame (32 days = Blaze, js/streak.js: Blaze from 30 days). Other chapters
// show nothing. The stamp lands with the callout. A short vertical tag beside it names it.
//
// Reads the chapter from data-chapter on the nearest [data-chapter] parent (the site's #page,
// set by js/reel.js) and follows .is-paused on it. Desktop only (CSS hides it under 1181px,
// the same width where the callout hides).

export const meta = {
  key: 'chapter-badge',
  n: 2,
  name: 'Edge stamp',
  idea: 'Put the slot as a direct child of #page (position: relative, overflow: hidden). It pins itself low on the right edge of the hero, under the callout column, just above the footer. A large Gold badge (Ranked) or Blaze flame (Profile) stamps down half cut by the window edge, with a thin vertical tag naming it. Hover peeks it out a little. Desktop only.',
};

const CLS = 'v-chapter-badge-2';
// Lands with the callout: js/chapters.js TIMING.calloutDelay (300) + reel.js extra (120).
const STAMP_DELAY_MS = 420;
const OUT_MS = 320;

// Only values read off the real app screens or rules from the app code.
const OBJECTS = Object.freeze({
  ranked: { src: 'assets/ranks/gold.png', name: 'Gold', line: 'Rank this season · 1,258 RP', kind: 'rank' },
  profile: { src: 'assets/flames/blaze.png', name: 'Blaze', line: '32 day streak · Blaze from 30', kind: 'flame' },
});

function make(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function buildItem(base, id, object) {
  const item = make('div', `${CLS}__item ${CLS}__item--${object.kind}`);
  item.dataset.for = id;
  const img = make('img', `${CLS}__img`);
  img.src = `${base}/${object.src}`;
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  const ink = make('i', `${CLS}__ink`);
  item.append(ink, img);
  return item;
}

function buildTag() {
  const tag = make('p', `${CLS}__tag`);
  const name = make('span', `${CLS}__tag-name`);
  const line = make('span', `${CLS}__tag-line`);
  tag.append(name, line);
  return { tag, name, line };
}

export function mount(el, ctx = {}) {
  const base = ctx.base || '../../..';
  const reduced = Boolean(ctx.reducedMotion);
  const host = el.closest('[data-chapter]') || document.getElementById('page');

  const root = make('div', `${CLS}${reduced ? ` ${CLS}--reduced` : ''}`);
  root.setAttribute('aria-hidden', 'true');
  const clip = make('div', `${CLS}__clip`);
  const peek = make('div', `${CLS}__peek`);
  const glow = make('i', `${CLS}__glow`);
  const items = new Map();
  Object.entries(OBJECTS).forEach(([id, object]) => {
    const item = buildItem(base, id, object);
    items.set(id, item);
    peek.append(item);
  });
  clip.append(glow, peek);
  const { tag, name, line } = buildTag();
  root.append(tag, clip);
  el.append(root);

  let current = null;
  let stampTimer = 0;
  const outTimers = new Set();

  function hideItem(item) {
    item.classList.remove('is-in');
    item.classList.add('is-out');
    const t = setTimeout(() => { item.classList.remove('is-out'); outTimers.delete(t); }, OUT_MS);
    outTimers.add(t);
  }

  function show(id) {
    if (id === current) return;
    clearTimeout(stampTimer);
    if (current && items.has(current)) hideItem(items.get(current));
    current = id;
    root.classList.remove('has-object');
    const object = OBJECTS[id];
    if (!object) return;
    stampTimer = setTimeout(() => {
      const item = items.get(id);
      item.classList.remove('is-out');
      item.classList.add('is-in');
      name.textContent = object.name;
      line.textContent = object.line;
      root.dataset.kind = object.kind;
      root.classList.add('has-object');
    }, reduced ? 0 : STAMP_DELAY_MS);
  }

  const syncPaused = () => root.classList.toggle('is-paused', Boolean(host && host.classList.contains('is-paused')));
  const sync = () => { if (host) show(host.dataset.chapter || null); syncPaused(); };

  const mutations = host ? new MutationObserver(sync) : null;
  if (mutations) mutations.observe(host, { attributes: true, attributeFilter: ['data-chapter', 'class'] });

  // The idle sway only runs while the badge is on screen.
  const seen = 'IntersectionObserver' in window
    ? new IntersectionObserver(([entry]) => root.classList.toggle('is-offscreen', !entry.isIntersecting))
    : null;
  if (seen) seen.observe(clip);

  sync();

  return {
    destroy() {
      clearTimeout(stampTimer);
      outTimers.forEach(clearTimeout);
      if (mutations) mutations.disconnect();
      if (seen) seen.disconnect();
      root.remove();
    },
  };
}
