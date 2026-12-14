// Ranked climb, design 1: The tower.
// The nine ranks stacked bottom to top like floors. When the section comes on screen the
// floors rise in, a light climbs the rail and stops inside Gold, where the test member
// stands (Gold, 1,258 RP). Every floor is a button: pick one to read its line, its skip
// price and how far it is from the test member. Beside it the RP card ticks in row by row.
//
// Sources (rules, never made-up stats):
//   ladder, lines, skip_cost, workout_sets 8, workout_tick 1, kept_rp 20, kept_days 2,
//   kept_set_days 1, idle_skips 3, lock_days 7, placement 3, olympians 100
//                      supabase/schema.sql ranked_rules()
//   placement up to Platinum   place_scores has 4 steps: bronze .. platinum (schema.sql)
//   rank names                 js/ranks.js NAMES
//   wording                    js/ranked.js ("skipped training day", "Rest days never count")
//   300 sets a day             schema.sql guard_set_log_count(), sets_a_day = 300
//   Gold 1,258 RP, 542 to Platinum   assets/screens/ranked.webp (made-up test member Alex Mora)
//   badges                     photos/ranks/*.png, copied into ./badges/

export const meta = Object.freeze({
  key: 'ranked-climb',
  n: 1,
  name: 'The tower',
  idea: 'The nine ranks as floors of a tower, Bronze at the bottom. On entry the floors rise in, '
    + 'a light climbs the rail and stops inside Gold at the test member (1,258 RP); each floor is a '
    + 'button (tap, or arrow keys) that reads out its line, skip price and gap to the test member. '
    + 'Beside it the RP card ticks in row by row, plus in amber, minus in red.',
});

const RANKS = Object.freeze([
  { key: 'bronze', name: 'Bronze', from: 0, skip: 8 },
  { key: 'silver', name: 'Silver', from: 400, skip: 8 },
  { key: 'gold', name: 'Gold', from: 900, skip: 8 },
  { key: 'platinum', name: 'Platinum', from: 1800, skip: 8 },
  { key: 'emerald', name: 'Emerald', from: 2450, skip: 8 },
  { key: 'diamond', name: 'Diamond', from: 3000, skip: 16 },
  { key: 'master', name: 'Master', from: 3350, skip: 16 },
  { key: 'grandmaster', name: 'Grandmaster', from: 3750, skip: 16 },
  { key: 'universal', name: 'Universal', from: 4000, skip: 16 },
]);
const PLACEMENT_TOP = 3;          // Platinum: the highest rank a placement can give
const OLYMPIANS = 100;
const MEMBER = Object.freeze({ name: 'Alex Mora', rp: 1258 });

const RP_ROWS = Object.freeze([
  { sign: '+', n: 8, title: 'Workout day', sub: 'Sets logged. Once a day.' },
  { sign: '+', n: 1, title: 'Only ticked off', sub: 'A workout ticked, no sets.' },
  { sign: '+', n: 20, title: 'Kept week', sub: 'Train on 2 days, sets on at least 1.' },
  { sign: '-', n: 8, title: 'Skipped training day', sub: 'Bronze to Emerald. Rest days never count.' },
  { sign: '-', n: 16, title: 'Skipped training day', sub: 'From Diamond up.' },
  { sign: '=', n: 3, unit: 'skips', title: 'Week without training', sub: 'Counts as at least 3 skipped days.' },
]);
const FACTS = Object.freeze([
  { k: 'Placed', v: 'After 3 workouts', sub: 'From your lifts, up to Platinum.' },
  { k: 'Opens', v: 'Day 7', sub: 'Ranked opens a week after you join.' },
  { k: 'Seasons', v: 'One a year', sub: 'A new season starts everyone at 0.' },
]);

const ENTER_AT = 0.25;            // share of the section on screen before the climb starts
const FLOOR_STEP_MS = 60;
const FLOOR_MS = 520;
const CLIMB_DELAY_MS = 380;
const CLIMB_MS = 1500;
const ROW_DELAY_MS = 700;
const ROW_STEP_MS = 110;
const ROW_MS = 520;
const EASE = 'cubic-bezier(.16, 1, .3, 1)';
const EASE_IO = 'cubic-bezier(.65, 0, .35, 1)';

const fmt = (n) => n.toLocaleString('en-US');
const memberIndex = RANKS.findLastIndex((r) => MEMBER.rp >= r.from);
const memberLevel = (() => {
  const here = RANKS[memberIndex];
  const next = RANKS[memberIndex + 1];
  return memberIndex + (next ? (MEMBER.rp - here.from) / (next.from - here.from) : 0.5);
})();

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function badge(base, key, cls) {
  const img = el('img', cls);
  const dir = `${base}/variants/ranked-climb/1/badges/`;
  img.src = `${dir}${key}-sm.png`;
  img.srcset = `${dir}${key}-sm.png 96w, ${dir}${key}.png 256w`;
  img.sizes = '(min-width: 1024px) 56px, 44px';
  img.alt = '';
  img.width = 56;
  img.height = 56;
  img.decoding = 'async';
  img.loading = 'lazy';
  return img;
}

// ---- the readout for one floor -----------------------------------------------------
function readoutFor(i) {
  const r = RANKS[i];
  const lines = [`From ${fmt(r.from)} RP.`, `A skipped training day costs ${r.skip} RP here.`];
  if (i <= PLACEMENT_TOP) lines.push('Placement can start you here.');
  if (i < memberIndex) lines.push(`The test member passed it ${fmt(MEMBER.rp - r.from)} RP ago.`);
  if (i === memberIndex) lines.push(`The test member is here: ${fmt(MEMBER.rp)} RP, ${fmt(RANKS[i + 1].from - MEMBER.rp)} RP to ${RANKS[i + 1].name}.`);
  if (i > memberIndex) lines.push(`${fmt(r.from - MEMBER.rp)} RP above the test member.`);
  if (i === RANKS.length - 1) lines.push(`The best ${OLYMPIANS} Universals are Olympians.`);
  return { title: r.name, text: lines.join(' ') };
}

// ---- building ----------------------------------------------------------------------
function buildHead() {
  const head = el('header', 'rc1-head');
  head.append(
    el('p', 'rc1-eyebrow', 'Ranked'),
    el('h2', 'rc1-title', 'Climb nine ranks.'),
    el('p', 'rc1-lede', 'Every workout earns rank points (RP). Skip training and you lose them. The server keeps the score.'),
  );
  return head;
}

function buildFloor(base, r, i) {
  const li = el('li', 'rc1-floor');
  li.dataset.i = String(i);
  if (i < memberIndex) li.classList.add('is-passed');
  if (i === memberIndex) li.classList.add('is-here');
  if (i > memberIndex) li.classList.add('is-above');
  const btn = el('button', 'rc1-btn');
  btn.type = 'button';
  btn.tabIndex = i === memberIndex ? 0 : -1;
  btn.setAttribute('aria-pressed', String(i === memberIndex));
  btn.setAttribute('aria-label', `${r.name}, from ${fmt(r.from)} RP`);
  const art = el('span', 'rc1-art');
  art.append(el('i', 'rc1-halo'), badge(base, r.key, 'rc1-badge'));
  const name = el('span', 'rc1-name', r.name);
  const rp = el('span', 'rc1-rp');
  rp.append(el('b', null, fmt(r.from)), el('small', null, ' RP'));
  btn.append(art, name, rp);
  if (i === memberIndex) btn.append(buildMemberTag());
  li.append(btn);
  return li;
}

function buildMemberTag() {
  const tag = el('span', 'rc1-member');
  tag.append(
    el('span', 'rc1-member-who', `${MEMBER.name} (test)`),
    el('span', 'rc1-member-rp', `${fmt(MEMBER.rp)} RP`),
  );
  return tag;
}

function buildBrackets() {
  const box = el('div', 'rc1-brackets');
  box.setAttribute('aria-hidden', 'true');
  const spans = [
    { col: 1, from: 0, to: 4, label: 'Skip -8', cls: 'is-minus' },
    { col: 1, from: 5, to: 8, label: 'Skip -16', cls: 'is-minus is-hard' },
    { col: 2, from: 0, to: PLACEMENT_TOP, label: 'Placement', cls: 'is-place' },
  ];
  spans.forEach((s) => {
    const b = el('span', `rc1-bracket ${s.cls}`);
    b.style.setProperty('--col', String(s.col));
    b.style.setProperty('--from', String(s.from));
    b.style.setProperty('--span', String(s.to - s.from + 1));
    b.append(el('em', null, s.label));
    box.append(b);
  });
  return box;
}

function buildTower(base) {
  const wrap = el('div', 'rc1-tower-wrap');
  const olymp = el('div', 'rc1-olympian');
  olymp.append(badge(base, 'olympian', 'rc1-badge'), el('span', 'rc1-olymp-name', 'Olympian'),
    el('span', 'rc1-olymp-sub', `The best ${OLYMPIANS} Universals. A place, not a rank.`));

  const tower = el('div', 'rc1-tower');
  tower.style.setProperty('--level', memberLevel.toFixed(3));
  const rail = el('div', 'rc1-rail');
  rail.setAttribute('aria-hidden', 'true');
  const fill = el('i', 'rc1-fill');
  fill.append(el('i', 'rc1-shimmer'));
  const dot = el('i', 'rc1-dot');
  rail.append(fill, dot);

  const list = el('ol', 'rc1-floors');
  list.setAttribute('aria-label', 'The nine ranks, Bronze to Universal');
  RANKS.forEach((r, i) => list.append(buildFloor(base, r, i)));
  tower.append(rail, list, buildBrackets());

  const readout = el('div', 'rc1-readout');
  readout.setAttribute('aria-live', 'polite');
  const rTitle = el('p', 'rc1-readout-title');
  const rText = el('p', 'rc1-readout-text');
  readout.append(rTitle, rText);

  wrap.append(olymp, tower, readout,
    el('p', 'rc1-hint', 'Tap a rank, or use the arrow keys.'));
  return { wrap, tower, list, fill, dot, rTitle, rText };
}

function buildRow(row) {
  const li = el('li', `rc1-row ${row.sign === '+' ? 'is-plus' : row.sign === '-' ? 'is-minus' : 'is-equal'}`);
  const num = el('span', 'rc1-num');
  const clip = el('span', 'rc1-num-clip');
  const signText = row.sign === '-' ? '−' : row.sign === '=' ? '' : '+';
  clip.append(el('b', null, `${signText}${row.n}`), el('small', null, ` ${row.unit || 'RP'}`));
  num.append(clip);
  const words = el('span', 'rc1-words');
  words.append(el('span', 'rc1-row-title', row.title), el('span', 'rc1-row-sub', row.sub));
  li.append(num, words);
  return li;
}

function buildCard(base) {
  const card = el('aside', 'rc1-card');
  card.setAttribute('aria-label', 'How RP moves');
  const head = el('div', 'rc1-card-head');
  head.append(el('h3', 'rc1-card-title', 'How RP moves'), el('span', 'rc1-card-tag', 'Real rules'));
  const rows = el('ul', 'rc1-rows');
  RP_ROWS.forEach((row) => rows.append(buildRow(row)));
  const facts = el('dl', 'rc1-facts');
  FACTS.forEach((f) => {
    const d = el('div', 'rc1-fact');
    d.append(el('dt', null, f.k), el('dd', 'rc1-fact-v', f.v), el('dd', 'rc1-fact-sub', f.sub));
    facts.append(d);
  });
  const proof = el('figure', 'rc1-proof');
  const shot = el('img', 'rc1-shot');
  shot.src = `${base}/assets/screens/ranked.webp`;
  shot.alt = 'The Ranked screen in the app: Gold, 1,258 RP.';
  shot.width = 1170;
  shot.height = 1480;
  shot.loading = 'lazy';
  shot.decoding = 'async';
  const cap = el('figcaption', 'rc1-fair');
  cap.append(el('b', null, 'Fair play. '),
    document.createTextNode('The server works out RP from your logs, never your phone. Sets count only on the day, 300 a day at most.'));
  proof.append(shot, cap);
  card.append(head, rows, facts, proof);
  return card;
}

// ---- selecting a floor ------------------------------------------------------------------
function wireFloors(t) {
  const buttons = [...t.list.querySelectorAll('.rc1-btn')];
  const select = (i, focus) => {
    buttons.forEach((b, j) => {
      b.setAttribute('aria-pressed', String(j === i));
      b.tabIndex = j === i ? 0 : -1;
      b.parentElement.classList.toggle('is-picked', j === i);
    });
    const out = readoutFor(i);
    t.rTitle.textContent = out.title;
    t.rText.textContent = out.text;
    if (focus) buttons[i].focus();
  };
  const onClick = (e) => {
    const btn = e.target.closest('.rc1-btn');
    if (btn) select(Number(btn.parentElement.dataset.i), false);
  };
  const onKey = (e) => {
    const btn = e.target.closest('.rc1-btn');
    if (!btn) return;
    const i = Number(btn.parentElement.dataset.i);
    const moves = { ArrowUp: i + 1, ArrowRight: i + 1, ArrowDown: i - 1, ArrowLeft: i - 1, Home: 0, End: RANKS.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    select(Math.min(RANKS.length - 1, Math.max(0, moves[e.key])), true);
  };
  t.list.addEventListener('click', onClick);
  t.list.addEventListener('keydown', onKey);
  select(memberIndex, false);
  return () => {
    t.list.removeEventListener('click', onClick);
    t.list.removeEventListener('keydown', onKey);
  };
}

// ---- the entry ------------------------------------------------------------------------
function playEntry(root, t, card) {
  const anims = [];
  const play = (node, frames, opts) => anims.push(node.animate(frames, { easing: EASE, fill: 'backwards', ...opts }));
  const floors = [...t.list.children];

  floors.forEach((li, i) => play(li, [
    { opacity: 0, transform: 'translate3d(0,18px,0)' }, { opacity: 1, transform: 'none' },
  ], { duration: FLOOR_MS, delay: i * FLOOR_STEP_MS }));
  play(root.querySelector('.rc1-olympian'), [{ opacity: 0 }, { opacity: 1 }],
    { duration: 700, delay: floors.length * FLOOR_STEP_MS });

  play(t.fill, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
    { duration: CLIMB_MS, delay: CLIMB_DELAY_MS, easing: EASE_IO });
  const floorH = parseFloat(getComputedStyle(t.tower).getPropertyValue('--fh')) || 0;
  const rise = Math.round(floorH * memberLevel);
  play(t.dot, [
    { opacity: 0, transform: `translate3d(-50%, calc(50% + ${rise}px), 0)` },
    { opacity: 1, transform: 'translate3d(-50%, 50%, 0)' },
  ], { duration: CLIMB_MS, delay: CLIMB_DELAY_MS, easing: EASE_IO });

  // each floor lights as the light passes it
  floors.slice(0, memberIndex + 1).forEach((li, i) => {
    const at = CLIMB_DELAY_MS + CLIMB_MS * Math.min(1, (i + 0.5) / memberLevel);
    play(li.querySelector('.rc1-badge'), [{ opacity: 0.32 }, { opacity: 1 }], { duration: 360, delay: at });
  });
  const here = floors[memberIndex];
  const landAt = CLIMB_DELAY_MS + CLIMB_MS;
  play(here.querySelector('.rc1-halo'), [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }],
    { duration: 900, delay: landAt - 200 });
  play(here.querySelector('.rc1-badge'), [
    { transform: 'none' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'none' },
  ], { duration: 700, delay: landAt - 120, fill: 'none' });
  play(here.querySelector('.rc1-member'), [
    { opacity: 0, transform: 'translate3d(-8px,0,0)' }, { opacity: 1, transform: 'none' },
  ], { duration: 600, delay: landAt });

  const rows = [...card.querySelectorAll('.rc1-row')];
  rows.forEach((row, i) => {
    const delay = ROW_DELAY_MS + i * ROW_STEP_MS;
    play(row, [{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }], { duration: ROW_MS, delay });
    play(row.querySelector('.rc1-num-clip'), [{ transform: 'translate3d(0,105%,0)' }, { transform: 'none' }],
      { duration: ROW_MS, delay: delay + 80 });
  });
  const tail = [...card.querySelectorAll('.rc1-fact, .rc1-proof')];
  tail.forEach((node, i) => play(node, [{ opacity: 0, transform: 'translate3d(0,8px,0)' }, { opacity: 1, transform: 'none' }],
    { duration: 600, delay: ROW_DELAY_MS + rows.length * ROW_STEP_MS + i * 90 }));
  return anims;
}

function whenVisible(node, cb, threshold) {
  if (!('IntersectionObserver' in window)) { cb(true); return () => {}; }
  const io = new IntersectionObserver(([entry]) => cb(entry.isIntersecting), { threshold });
  io.observe(node);
  return () => io.disconnect();
}

// ---- mount ------------------------------------------------------------------------------
export function mount(slot, ctx = {}) {
  const base = ctx.base || '../../..';
  const reduced = Boolean(ctx.reducedMotion);
  const root = document.createElement('div');
  root.className = `v-ranked-climb-1${reduced ? ' is-reduced' : ''}`;

  const tower = buildTower(base);
  const card = buildCard(base);
  const grid = el('div', 'rc1-grid');
  grid.append(tower.wrap, card);
  root.append(buildHead(), grid);
  slot.append(root);

  const stops = [wireFloors(tower)];
  let anims = [];
  let entered = reduced;
  if (!reduced) root.classList.add('is-waiting');

  // start the climb once; keep the ambient shimmer running only while on screen
  stops.push(whenVisible(root, (seen) => {
    root.classList.toggle('is-live', seen && !reduced);
    if (seen && !entered) {
      entered = true;
      root.classList.remove('is-waiting');
      anims = playEntry(root, tower, card);
    }
  }, ENTER_AT));

  return {
    destroy() {
      stops.forEach((stop) => stop());
      anims.forEach((a) => a.cancel());
      root.remove();
    },
  };
}

// Standalone preview (preview.html): mounts itself into the marked slot. No inline script (CSP).
const previewSlot = document.querySelector('[data-variant-preview="ranked-climb-1"]');
if (previewSlot) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mount(previewSlot, { reducedMotion, base: '../../..' });
}
