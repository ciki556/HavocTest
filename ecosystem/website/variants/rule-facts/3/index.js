// rule-facts, design 3: Linked facts.
// Three rules of the app sit under Download. The one that matches the chapter on the phone
// lights amber and sends a thin line, with a ring, into the phone (the mirror of the note on
// the right). The others rest at 50%. Click a fact to jump the reel to its chapter.
// Rules only, never a member's numbers. Sources:
//   +8 RP     ranked_rules().workout_sets = 8, once a day (supabase/schema.sql ~7179, js/ranked.js 559)
//   9 ranks   ranked_rules().ladder, bronze..universal (schema.sql ~7177, js/ranks.js 37)
//   1v1       one Monday-to-Sunday week vs one friend (ecosystem/docs/findings/app.md, Duels)

export const meta = Object.freeze({
  key: 'rule-facts',
  n: 3,
  name: 'Linked facts',
  idea: 'Sits in the hero left column, right under Download (inside .copy, after .cta). Desktop and tablet only, hidden under 861px wide and under 680px tall. The fact that matches the chapter on the phone lights amber and draws a line with a ring into the phone, the mirror of the note on the right; the others rest at 50%. Ranked lights 9 ranks, Workout and Home light +8 RP, Duels lights 1v1 (amber and blue). Profile and Stat Builder light none. Clicking a fact opens its chapter. Council said no other hero marketing text: needs Andrija\'s OK.',
});

const FACTS = Object.freeze([
  { id: 'rp', key: [{ t: '+8 RP' }], label: 'every workout day', chapters: ['workout', 'home'], jump: 'Workout' },
  { id: 'ranks', key: [{ t: '9 ranks' }], label: 'Bronze to Universal', chapters: ['ranked'], jump: 'Ranked' },
  { id: 'duel', key: [{ t: '1', c: 'you' }, { t: 'v', c: 'vs' }, { t: '1', c: 'them' }], label: 'one week, one friend', chapters: ['duels'], jump: 'Duels' },
]);

// Names as in js/chapters.js, for the small 'On screen' line.
const CHAPTER_NAMES = Object.freeze({ ranked: 'Ranked', workout: 'Workout', duels: 'Duels', profile: 'Profile', home: 'Home', 'stat-builder': 'Stat Builder' });

const ENTRY_DELAY_MS = 900;     // after the hero entrance (phone slide, headline)
const RING_INSET = 0.12;        // the ring lands this share of the phone's width inside it
const MIN_REACH_PX = 28;
const MAX_REACH_PX = 420;
const FALLBACK_REACH_PX = 72;   // no phone on the page (preview)

function span(cls, text) {
  const el = document.createElement('span');
  el.className = cls;
  if (text) el.textContent = text;
  return el;
}

function buildRow(fact, onPick) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'vrf3-row';
  row.dataset.fact = fact.id;
  row.setAttribute('aria-label', fact.key.map((k) => k.t).join('') + ', ' + fact.label + '. Show the ' + fact.jump + ' screen.');
  const key = span('vrf3-key');
  key.setAttribute('aria-hidden', 'true');
  fact.key.forEach((part) => key.append(span(part.c ? 'vrf3-k-' + part.c : 'vrf3-k', part.t)));
  const label = span('vrf3-label', fact.label);
  label.setAttribute('aria-hidden', 'true');
  const link = span('vrf3-link');
  link.setAttribute('aria-hidden', 'true');
  row.append(key, label, link);
  row.addEventListener('click', () => onPick(fact));
  return row;
}

/** The fact lit for a chapter id, or -1. */
export function factIndexFor(chapterId) {
  return FACTS.findIndex((fact) => fact.chapters.includes(chapterId));
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const page = el.closest('[data-chapter]') || document.getElementById('page');
  const root = document.createElement('div');
  root.className = 'v-rule-facts-3';
  if (reducedMotion) root.classList.add('is-still');

  const head = document.createElement('p');
  head.className = 'vrf3-head';
  const now = span('vrf3-now');
  now.setAttribute('aria-hidden', 'true');
  head.append(span('vrf3-title', 'How it works'), now);

  const list = document.createElement('div');
  list.className = 'vrf3-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'How HAVOC works');
  const dot = span('vrf3-dot');
  dot.setAttribute('aria-hidden', 'true');
  const rows = FACTS.map((fact) => buildRow(fact, pick));
  list.append(dot, ...rows);
  root.append(head, list);
  el.replaceChildren(root);

  function tickFor(name) {
    const ticks = document.querySelectorAll('#strip .tick');
    return [...ticks].find((t) => (t.getAttribute('aria-label') || '').startsWith(name + ':')) || null;
  }

  function pick(fact) {
    const tick = tickFor(fact.jump);
    if (tick) tick.click();
  }

  function reach() {
    const slot = document.getElementById('slot');
    const box = slot ? slot.getBoundingClientRect() : null;
    rows.forEach((row) => {
      const link = row.querySelector('.vrf3-link');
      const from = link.getBoundingClientRect().left;
      const px = box && box.width
        ? Math.round(box.left + box.width * RING_INSET - from)
        : FALLBACK_REACH_PX;
      const clamped = Math.min(MAX_REACH_PX, Math.max(MIN_REACH_PX, px));
      link.style.setProperty('--reach', clamped + 'px');
    });
  }

  function light() {
    const id = page ? page.dataset.chapter || '' : '';
    const index = factIndexFor(id);
    root.dataset.lit = index < 0 ? 'none' : FACTS[index].id;
    rows.forEach((row, i) => row.classList.toggle('is-lit', i === index));
    if (index >= 0) list.style.setProperty('--i', String(index));
    now.textContent = id ? 'On screen: ' + (CHAPTER_NAMES[id] || id) : '';
  }

  light();
  const watcher = page ? new MutationObserver(light) : null;
  if (watcher) watcher.observe(page, { attributes: true, attributeFilter: ['data-chapter'] });

  const resize = () => reach();
  window.addEventListener('resize', resize, { passive: true });
  let entryTimer = 0;
  const reveal = () => { root.classList.add('is-in'); reach(); };
  if (reducedMotion) reveal();
  else entryTimer = window.setTimeout(reveal, ENTRY_DELAY_MS);
  // The phone settles after its slide: measure once more then.
  const settleTimer = window.setTimeout(reach, ENTRY_DELAY_MS + 900);

  return {
    destroy() {
      if (watcher) watcher.disconnect();
      window.removeEventListener('resize', resize);
      window.clearTimeout(entryTimer);
      window.clearTimeout(settleTimer);
      el.replaceChildren();
    },
  };
}
