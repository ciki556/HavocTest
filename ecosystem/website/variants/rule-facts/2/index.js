// Rule facts, design 2: the stacked ledger.
// Three receipt lines under Download. They tick in one after another, each with a short
// underline that draws from the left. Hover or focus a line and the fine-print row under
// the ledger shows that rule's small print. Rules only, never member stats.
//
// Sources (all real rules from the app's code):
//   +8 RP      ranked_rules().workout_sets = 8, workout_tick = 1 (supabase/schema.sql 7169),
//              "Log a workout: 8 RP. Only ticked off: 1 RP. Once a day." (js/ranked.js 559)
//   9 ranks    ranked_rules().ladder bronze..universal (schema.sql 7176), names in js/ranks.js
//   1v1        duels: one Monday-to-Sunday week vs one friend, points for beating your own
//              average (ecosystem/docs/findings/app.md, Duels)
//
// Only transform and opacity animate. The tick-in starts once the ledger is on screen.

export const meta = {
  key: 'rule-facts',
  n: 2,
  name: 'Stacked ledger',
  idea: 'Left column of the hero, right under the Download row (below the "Coming to the App Store" line), '
    + 'left-aligned with the headline. Three receipt lines with dotted leaders tick in one after another, '
    + 'each underline draws once; hovering a line swaps the fine print below. Desktop and tablet only '
    + '(hidden at 860 px wide and below, and on short screens). Needs Andrija\'s OK: the council said no '
    + 'other marketing text in the hero, and these are rules, not claims.',
};

const START_DELAY_MS = 900;    // after the hero copy has come in (js/intro.js copy stagger)
const LINE_STEP_MS = 180;      // one line after another
const LINE_MS = 520;
const RULE_DELAY_MS = 160;     // the underline starts a moment after its line
const RULE_MS = 640;
const EASE = 'cubic-bezier(.16, 1, .3, 1)';
const RISE_PX = 8;

const DEFAULT_NOTE = 'Rules from the app. Point at a line for the small print.';

const FACTS = [
  {
    id: 'rp',
    label: 'Every workout day',
    value: '+8 RP',
    note: 'One logged workout a day. Only ticked off, no sets: 1 RP.',
  },
  {
    id: 'ranks',
    label: 'Ranks to climb',
    value: '9',
    unit: 'Bronze to Universal',
    note: 'Bronze, Silver, Gold, Platinum, Emerald, Diamond, Master, Grandmaster, Universal.',
  },
  {
    id: 'duel',
    label: 'One week, one friend',
    value: '1v1',
    note: 'Monday to Sunday. Points come from beating your own average.',
  },
];

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function buildLine(fact, index, cls) {
  const li = el('li', cls + '-line');
  li.tabIndex = 0;
  li.dataset.fact = fact.id;
  li.setAttribute('aria-describedby', cls + '-note');

  const row = el('span', cls + '-row');
  row.append(
    el('span', cls + '-num', String(index + 1).padStart(2, '0')),
    el('span', cls + '-label', fact.label),
    el('span', cls + '-leader'),
  );
  const value = el('span', cls + '-value');
  value.append(el('span', cls + '-big', fact.value));
  if (fact.unit) value.append(el('span', cls + '-unit', fact.unit));
  row.append(value);

  const rule = el('span', cls + '-rule');
  rule.setAttribute('aria-hidden', 'true');
  li.append(row, rule);
  return li;
}

function build(cls) {
  const wrap = el('div', cls);
  const head = el('p', cls + '-head');
  head.append(el('span', null, 'The rules'), el('span', cls + '-head-rule'));
  const list = el('ol', cls + '-list');
  FACTS.forEach((fact, i) => list.append(buildLine(fact, i, cls)));
  const foot = el('p', cls + '-foot');
  foot.id = cls + '-note';
  foot.setAttribute('aria-live', 'off');
  const noteText = el('span', cls + '-foot-text', DEFAULT_NOTE);
  foot.append(noteText);
  wrap.append(head, list, foot);
  return { wrap, list, foot, noteText };
}

/** Plays the tick-in once. Returns the running animations so destroy() can cancel them. */
function playEntry(wrap, cls, reducedMotion) {
  const lines = [...wrap.querySelectorAll('.' + cls + '-line')];
  const rules = [...wrap.querySelectorAll('.' + cls + '-rule')];
  const edges = [wrap.querySelector('.' + cls + '-head'), wrap.querySelector('.' + cls + '-foot')];
  const running = [];
  const opts = (delay, duration) => ({ delay, duration, easing: EASE, fill: 'backwards' });

  if (reducedMotion) {
    [...edges, ...lines].forEach((node) => running.push(node.animate([{ opacity: 0 }, { opacity: 1 }], opts(0, 300))));
    return running;
  }
  running.push(edges[0].animate([{ opacity: 0 }, { opacity: 1 }], opts(0, LINE_MS)));
  lines.forEach((line, i) => {
    const at = LINE_STEP_MS * (i + 1);
    running.push(line.animate(
      [{ opacity: 0, transform: 'translate3d(0,' + RISE_PX + 'px,0)' }, { opacity: 1, transform: 'none' }],
      opts(at, LINE_MS),
    ));
    running.push(rules[i].animate(
      [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      opts(at + RULE_DELAY_MS, RULE_MS),
    ));
  });
  running.push(edges[1].animate([{ opacity: 0 }, { opacity: 1 }], opts(LINE_STEP_MS * (lines.length + 1), LINE_MS)));
  return running;
}

/** Swaps the fine print with a short fade (opacity only). */
function makeNoteSwapper(noteText, reducedMotion) {
  let current = DEFAULT_NOTE;
  let fade = null;
  return function show(text) {
    if (text === current) return;
    current = text;
    if (fade) fade.cancel();
    noteText.textContent = text;
    if (reducedMotion) return;
    fade = noteText.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
  };
}

export function mount(slot, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const cls = 'v-rule-facts-2';
  const { wrap, list, noteText } = build(cls);
  wrap.classList.add('is-waiting');
  slot.append(wrap);

  const showNote = makeNoteSwapper(noteText, reducedMotion);
  const factById = new Map(FACTS.map((f) => [f.id, f]));
  let active = null;

  function setActive(line) {
    if (active === line) return;
    if (active) active.classList.remove('is-active');
    active = line;
    if (line) line.classList.add('is-active');
    showNote(line ? factById.get(line.dataset.fact).note : DEFAULT_NOTE);
  }
  const lineFrom = (event) => event.target.closest('.' + cls + '-line');
  const onOver = (event) => setActive(lineFrom(event));
  const onLeave = () => { if (!list.contains(document.activeElement)) setActive(null); };
  const onFocus = (event) => setActive(lineFrom(event));
  const onBlur = (event) => { if (!list.contains(event.relatedTarget)) setActive(null); };
  list.addEventListener('pointerover', onOver);
  list.addEventListener('pointerleave', onLeave);
  list.addEventListener('focusin', onFocus);
  list.addEventListener('focusout', onBlur);

  let running = [];
  let timer = 0;
  let played = false;
  function start() {
    if (played) return;
    played = true;
    timer = window.setTimeout(() => {
      wrap.classList.remove('is-waiting');
      running = playEntry(wrap, cls, reducedMotion);
    }, reducedMotion ? 0 : START_DELAY_MS);
  }

  // The tick-in waits until the ledger is on screen (it is display:none on phones, so it never plays there).
  let observer = null;
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      start();
      observer.disconnect();
    }, { threshold: 0.4 });
    observer.observe(wrap);
  } else {
    start();
  }

  return {
    destroy() {
      window.clearTimeout(timer);
      if (observer) observer.disconnect();
      running.forEach((a) => a.cancel());
      list.removeEventListener('pointerover', onOver);
      list.removeEventListener('pointerleave', onLeave);
      list.removeEventListener('focusin', onFocus);
      list.removeEventListener('focusout', onBlur);
      wrap.remove();
    },
  };
}

// Standalone preview only (preview.html): mounts itself into the marked slot. No inline scripts (CSP).
const previewSlot = typeof document !== 'undefined' && document.querySelector('[data-v-preview="rule-facts-2"]');
if (previewSlot) {
  mount(previewSlot, {
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    base: '../../..',
  });
}
