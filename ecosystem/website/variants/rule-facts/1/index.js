// Rule facts, design 1: Spec row.
// Three real rules from the app, set like a spec sheet: one Anton number each, a small
// Hanken label, hairline dividers. After the phone's entry the row draws in and the
// numbers count up once. Then everything stays still.
//
// Sources (rules, never member stats):
//   +8   supabase/schema.sql ranked_rules() "workout_sets": 8 (a workout day with sets logged)
//   9    ranked_rules() "ladder": bronze .. universal, names from js/ranks.js
//   1v1  docs/findings/app.md Duels: one Monday-to-Sunday week vs one friend

export const meta = Object.freeze({
  key: 'rule-facts',
  n: 1,
  name: 'Spec row',
  idea: 'In the hero, in the left copy column right under the Download button and its sub-line, '
    + 'filling the empty space down to the floor line. Desktop and tablet only (hidden at 860px wide '
    + 'and below, and on short screens). Three hairline-divided cells: +8 RP a logged workout day, '
    + '9 ranks Bronze to Universal (a 9-step ladder lights as it counts), 1v1 one week one friend '
    + '(amber you meets blue them). Counts up once after the phone has slid in. '
    + 'Needs Andrija\'s OK: the council said no other marketing text in the hero.',
});

const RANKS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Universal'];
const RP_A_WORKOUT_DAY = 8;

const ENTRY_WAIT_MS = 900;        // after the phone's slide starts (its slide is 1300 ms)
const FALLBACK_WAIT_MS = 400;     // no site intro on the page (the preview)
const FAILSAFE_MS = 4000;         // the site shows everything after 4 s anyway
const DRAW_MS = 700;              // hairlines draw
const CELL_STEP_MS = 160;         // cells come in one after another
const COUNT_MS = 1100;            // each count-up
const COUNT_DELAY_MS = 260;       // count starts this long after its cell appears
const EASE = 'cubic-bezier(.16, 1, .3, 1)';

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function buildCell({ srText, label, numberNode, extra }) {
  const li = el('li', 'rf1-cell');
  const sr = el('span', 'rf1-sr', srText);
  const visual = el('span', 'rf1-visual');
  visual.setAttribute('aria-hidden', 'true');
  visual.append(numberNode);
  if (extra) visual.append(extra);
  visual.append(el('span', 'rf1-label', label));
  li.append(sr, visual);
  return li;
}

function buildRp() {
  const num = el('span', 'rf1-num');
  const plus = el('span', 'rf1-plus', '+');
  const digit = el('span', 'rf1-digit', String(RP_A_WORKOUT_DAY));
  num.append(plus, digit);
  const cell = buildCell({
    srText: `${RP_A_WORKOUT_DAY} RP for each workout day with sets logged.`,
    label: 'RP a logged workout day',
    numberNode: num,
  });
  return { cell, digit, plus };
}

function buildRanks() {
  const num = el('span', 'rf1-num');
  const digit = el('span', 'rf1-digit', String(RANKS.length));
  num.append(digit);
  const ladder = el('span', 'rf1-ladder');
  const steps = RANKS.map((name) => {
    const step = el('i', 'rf1-step');
    step.title = name;
    ladder.append(step);
    return step;
  });
  const cell = buildCell({
    srText: `${RANKS.length} ranks, from ${RANKS[0]} to ${RANKS[RANKS.length - 1]}.`,
    label: `Ranks, ${RANKS[0]} to ${RANKS[RANKS.length - 1]}`,
    numberNode: num,
    extra: ladder,
  });
  return { cell, digit, steps };
}

function buildDuel() {
  const num = el('span', 'rf1-num rf1-duel');
  const you = el('span', 'rf1-you', '1');
  const vs = el('span', 'rf1-vs', 'v');
  const them = el('span', 'rf1-them', '1');
  num.append(you, vs, them);
  const cell = buildCell({
    srText: 'Duels: one versus one, one week, one friend.',
    label: 'One week, one friend',
    numberNode: num,
  });
  return { cell, you, vs, them };
}

/** Runs `onFrame(t)` with t from 0 to 1 over `ms`, starting after `delay`. Returns a stop. */
function tween(ms, delay, onFrame) {
  let raf = 0;
  let start = -1;
  const timer = setTimeout(() => {
    const frame = (now) => {
      if (start < 0) start = now;
      const t = Math.min(1, (now - start) / ms);
      onFrame(t);
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }, delay);
  return () => { clearTimeout(timer); cancelAnimationFrame(raf); };
}

/** Calls `go` once the site's phone entry has begun (or at once when there is no site intro). */
function whenEntryBegins(go) {
  const page = document.getElementById('page');
  if (!page || !page.classList.contains('intro-phone-wait')) {
    const t = setTimeout(go, FALLBACK_WAIT_MS);
    return () => clearTimeout(t);
  }
  let done = false;
  let wait = 0;
  const fire = () => {
    if (done) return;
    done = true;
    observer.disconnect();
    clearTimeout(failsafe);
    wait = setTimeout(go, ENTRY_WAIT_MS);
  };
  const observer = new MutationObserver(() => {
    if (!page.classList.contains('intro-phone-wait')) fire();
  });
  observer.observe(page, { attributes: true, attributeFilter: ['class'] });
  const failsafe = setTimeout(fire, FAILSAFE_MS);
  return () => { done = true; observer.disconnect(); clearTimeout(failsafe); clearTimeout(wait); };
}

/** Calls `go` the first time `node` is on screen. */
function whenVisible(node, go) {
  if (typeof IntersectionObserver !== 'function') { go(); return () => {}; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); go(); }
  }, { threshold: 0.4 });
  io.observe(node);
  return () => io.disconnect();
}

export function mount(section, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const root = el('div', 'v-rule-facts-1');
  const list = el('ul', 'rf1-row');
  list.setAttribute('aria-label', 'How HAVOC works, in three rules');
  const rp = buildRp();
  const ranks = buildRanks();
  const duel = buildDuel();
  const cells = [rp.cell, ranks.cell, duel.cell];
  list.append(...cells);
  const rule = el('span', 'rf1-rule');
  rule.setAttribute('aria-hidden', 'true');
  root.append(rule, list);
  section.append(root);

  const stops = [];
  const anims = [];

  if (reducedMotion || typeof root.animate !== 'function') {
    root.classList.add('is-shown', 'is-done');
    return { destroy() { root.remove(); } };
  }

  // start state: numbers at zero, ladder dark, duel digits apart
  rp.digit.textContent = '0';
  ranks.digit.textContent = '1';
  root.classList.add('is-waiting');

  function countUp() {
    // +8: 0 -> 8, the plus lands last
    stops.push(tween(COUNT_MS, COUNT_DELAY_MS, (t) => {
      rp.digit.textContent = String(Math.round(easeOutCubic(t) * RP_A_WORKOUT_DAY));
      if (t === 1) rp.plus.classList.add('is-on');
    }));
    // 9: 1 -> 9, one ladder step per rank
    const ranksDelay = COUNT_DELAY_MS + CELL_STEP_MS;
    stops.push(tween(COUNT_MS, ranksDelay, (t) => {
      const lit = 1 + Math.round(easeOutCubic(t) * (RANKS.length - 1));
      ranks.digit.textContent = String(lit);
      ranks.steps.forEach((step, i) => step.classList.toggle('is-lit', i < lit));
    }));
    // 1v1: you from the left, them from the right, then the v
    const duelDelay = COUNT_DELAY_MS + 2 * CELL_STEP_MS;
    const meet = { duration: COUNT_MS * 0.8, delay: duelDelay, easing: EASE, fill: 'backwards' };
    anims.push(duel.you.animate([{ transform: 'translate3d(-14px,0,0)', opacity: 0 }, { transform: 'none', opacity: 1 }], meet));
    anims.push(duel.them.animate([{ transform: 'translate3d(14px,0,0)', opacity: 0 }, { transform: 'none', opacity: 1 }], meet));
    anims.push(duel.vs.animate([{ opacity: 0 }, { opacity: 1 }], { ...meet, delay: duelDelay + COUNT_MS * 0.45, duration: 300 }));
    const lastEnd = duelDelay + COUNT_MS;
    const t = setTimeout(() => root.classList.add('is-done'), lastEnd);
    stops.push(() => clearTimeout(t));
  }

  function enter() {
    root.classList.remove('is-waiting');
    root.classList.add('is-shown');
    anims.push(rule.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      { duration: DRAW_MS, easing: EASE, fill: 'backwards' }));
    cells.forEach((cell, i) => {
      anims.push(cell.animate(
        [{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }],
        { duration: 600, delay: i * CELL_STEP_MS, easing: EASE, fill: 'backwards' },
      ));
    });
    countUp();
  }

  // start once the phone has come in AND the row is on screen
  let entryDone = false;
  let seen = false;
  let started = false;
  const tryStart = () => { if (!started && entryDone && seen) { started = true; enter(); } };
  stops.push(whenEntryBegins(() => { entryDone = true; tryStart(); }));
  stops.push(whenVisible(root, () => { seen = true; tryStart(); }));

  return {
    destroy() {
      stops.forEach((stop) => stop());
      anims.forEach((a) => a.cancel());
      root.remove();
    },
  };
}

// Standalone preview (preview.html): mounts itself into the marked slot. No inline script (CSP).
const previewSlot = document.querySelector('[data-variant-preview="rule-facts-1"]');
if (previewSlot) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mount(previewSlot, { reducedMotion, base: '../../..' });
}
