// Ranked climb, design 2: the season track.
// One long horizontal track, read left to right like a season pass: the "opens on day 7"
// gate, the placement bracket (first rank from your lifts, up to Platinum), the nine ranks
// on a rail, and Olympian as the end cap. On entry the rail fills from Bronze to the test
// member's 1,258 RP while the track glides along with it. Swipe it (touch), drag it (mouse)
// or walk it with the arrow keys; the rank you pick fills the panel below, and the RP sheet
// beside it prices a skipped day at that rank.
//
// Sources (real rules and one real test screen, nothing made up):
//   ladder, lines   ranked_rules() ladder + lines, supabase/schema.sql 7176-7177;
//                   names from js/ranks.js 37 (Olympian is a place, not a ladder rank)
//   skip_cost       [8,8,8,8,8,16,16,16,16]: -16 from Diamond up (schema.sql 7178)
//   workout_sets 8, workout_tick 1, kept_rp 20, kept_days 2, idle_skips 3, lock_days 7,
//   placement 3, place_scores length 4 = up to Platinum, olympians 100 (schema.sql 7179-7186)
//   rule wording    js/ranked.js renderRules() 556-570, seasonRule() 545
//   fair play       sets_a_day 300 (schema.sql 5653-5664); RP is worked out on the server
//   1,258 RP Gold   assets/screens/ranked.webp, the made-up test member Alex Mora
//                   (542 RP to Platinum). The place on the list is never shown.
//
// Only transform and opacity animate. The marker pulse runs only while on screen.

export const meta = {
  key: 'ranked-climb',
  n: 2,
  name: 'Season track',
  idea: 'Lower part, under the conveyor. A horizontal season-pass track: day-7 gate, placement '
    + 'bracket up to Platinum, the nine ranks on a rail and Olympian as the end cap. On entry the rail '
    + 'fills to the test member at Gold 1,258 RP and the track follows. Swipe, drag or use the arrow '
    + 'keys; the picked rank fills a detail panel and reprices the skip rows of the RP sheet.',
};

const FILL_MS = 1700;
const START_DELAY_MS = 250;
const NEAR_SCALE = 0.1;          // how much a card shrinks away from the centre of the track
const NEAR_FADE = 0.35;
const DRAG_THRESHOLD_PX = 6;
const ON_SCREEN = 0.3;

const TEST_MEMBER = { name: 'Alex Mora', rp: 1258 };

const RULES = {
  workoutSets: 8, workoutTick: 1, keptRp: 20, keptDays: 2, idleSkips: 3,
  lockDays: 7, placement: 3, olympians: 100, setsADay: 300,
};

const RANKS = [
  { key: 'bronze', name: 'Bronze', from: 0, skip: 8, note: 'Where every season starts. Everyone begins the year at 0.' },
  { key: 'silver', name: 'Silver', from: 400, skip: 8, note: 'The first step up: 400 RP above the start.' },
  { key: 'gold', name: 'Gold', from: 900, skip: 8, note: '' },
  { key: 'platinum', name: 'Platinum', from: 1800, skip: 8, note: 'The highest first rank your lifts can place you at.' },
  { key: 'emerald', name: 'Emerald', from: 2450, skip: 8, note: 'The last rank where a skipped training day costs 8 RP.' },
  { key: 'diamond', name: 'Diamond', from: 3000, skip: 16, note: 'From here up, a skipped training day costs 16 RP.' },
  { key: 'master', name: 'Master', from: 3350, skip: 16, note: 'The steps get shorter: 350 RP to the next rank.' },
  { key: 'grandmaster', name: 'Grandmaster', from: 3750, skip: 16, note: 'One step under the top: 250 RP to Universal.' },
  { key: 'universal', name: 'Universal', from: 4000, skip: 16, note: 'The top rank of the ladder.' },
];
const OLYMPIAN = { key: 'olympian', name: 'Olympian' };

const fmt = (n) => n.toLocaleString('en-US');
const badge = (key, small) => new URL(`./badges/${key}${small ? '-sm' : ''}.png`, import.meta.url).href;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

const memberIndex = RANKS.reduce((at, r, i) => (TEST_MEMBER.rp >= r.from ? i : at), 0);
const memberNext = RANKS[memberIndex + 1];
const memberShare = (TEST_MEMBER.rp - RANKS[memberIndex].from) / (memberNext.from - RANKS[memberIndex].from);

function tierHtml(r, i) {
  const isMember = i === memberIndex;
  return `<li class="rc2-col rc2-tier${isMember ? ' is-member' : ''}" data-i="${i}">
    <button type="button" class="rc2-pick" data-i="${i}" tabindex="${isMember ? 0 : -1}"
      aria-pressed="${isMember}" aria-label="${esc(`${r.name}, from ${fmt(r.from)} RP`)}">
      <span class="rc2-body">
        <span class="rc2-num">${String(i + 1).padStart(2, '0')}</span>
        <img class="rc2-badge" src="${badge(r.key, true)}" alt="" width="96" height="96" loading="lazy" draggable="false">
        <span class="rc2-name">${esc(r.name)}</span>
        <span class="rc2-from"><b>${fmt(r.from)}</b> RP</span>
      </span>
    </button>
  </li>`;
}

function trackHtml() {
  return `
    <li class="rc2-col rc2-cap rc2-gate" aria-hidden="true">
      <span class="rc2-cap-big">Day ${RULES.lockDays}</span>
      <span class="rc2-cap-text">Ranked opens ${RULES.lockDays} days after you join.</span>
    </li>
    ${RANKS.map(tierHtml).join('')}
    <li class="rc2-col rc2-cap rc2-olympian" data-i="${RANKS.length}">
      <button type="button" class="rc2-pick" data-i="${RANKS.length}" tabindex="-1" aria-pressed="false"
        aria-label="Olympian, the best ${RULES.olympians} Universals, a place, not a rank">
        <span class="rc2-body">
          <span class="rc2-num">Top ${RULES.olympians}</span>
          <img class="rc2-badge" src="${badge(OLYMPIAN.key, true)}" alt="" width="96" height="96" loading="lazy" draggable="false">
          <span class="rc2-name">Olympian</span>
          <span class="rc2-from">A place, not a rank</span>
        </span>
      </button>
    </li>`;
}

function sheetHtml() {
  return `
    <h3 class="rc2-sheet-title">How RP moves</h3>
    <ul class="rc2-rows">
      <li class="rc2-row is-plus"><span class="rc2-val">+${RULES.workoutSets}</span>
        <span class="rc2-what"><b>Workout day</b> with sets logged. Only ticked off: +${RULES.workoutTick}. Once a day.</span></li>
      <li class="rc2-row is-plus"><span class="rc2-val">+${RULES.keptRp}</span>
        <span class="rc2-what"><b>Kept week</b>: train on ${RULES.keptDays} days, with sets on at least one.</span></li>
      <li class="rc2-row is-minus"><span class="rc2-val" data-rc2="skip">-8</span>
        <span class="rc2-what"><b>Skipped training day</b> <span data-rc2="skip-at">at Gold</span>. <span data-rc2="skip-note">It is -16 from Diamond up.</span></span></li>
      <li class="rc2-row is-minus"><span class="rc2-val" data-rc2="idle">-24</span>
        <span class="rc2-what"><b>Idle week</b>: no workout counts as at least ${RULES.idleSkips} skipped days.</span></li>
    </ul>
    <p class="rc2-fine">Fall below a rank's start and you drop a rank. RP never goes under 0.</p>`;
}

function buildMarkup(root) {
  root.innerHTML = `
    <div class="rc2-head">
      <p class="rc2-eyebrow">02 &middot; Ranked</p>
      <h2 class="rc2-title">Nine ranks. <span>One season a year.</span></h2>
      <p class="rc2-lede">Every workout earns RP (rank points). Swipe the ladder to see where each rank starts.</p>
    </div>
    <div class="rc2-viewport">
      <ol class="rc2-track" role="group" aria-label="The ranks, Bronze to Olympian. Use the arrow keys.">
        <li class="rc2-rail" aria-hidden="true">
          <span class="rc2-rail-line"></span>
          <span class="rc2-rail-fill"></span>
          <span class="rc2-bracket"><span>First rank: set from your lifts after ${RULES.placement} workouts, up to Platinum</span></span>
          <span class="rc2-marker">
            <span class="rc2-pin"></span>
            <span class="rc2-tag"><span class="rc2-tag-n"><b data-rc2="count">0</b> RP</span><small>${esc(TEST_MEMBER.name)}, test member</small></span>
          </span>
        </li>
        ${trackHtml()}
      </ol>
    </div>
    <div class="rc2-controls">
      <button type="button" class="rc2-step" data-step="-1" aria-label="Previous rank"><span aria-hidden="true">&larr;</span></button>
      <ol class="rc2-dots" aria-hidden="true">
        ${RANKS.concat([OLYMPIAN]).map((r, i) => `<li data-i="${i}"></li>`).join('')}
      </ol>
      <button type="button" class="rc2-step" data-step="1" aria-label="Next rank"><span aria-hidden="true">&rarr;</span></button>
    </div>
    <div class="rc2-lower">
      <div class="rc2-detail" aria-live="polite"></div>
      <div class="rc2-sheet">${sheetHtml()}</div>
    </div>
    <p class="rc2-fair"><b>Fair play.</b> The server works out RP from your logs. Sets count only on the day
      they are done, up to ${RULES.setsADay} a day.</p>
    <p class="rc2-src">Ranks and RP rules from the app's code. 1,258 RP is the made-up test member on a real app screen.</p>`;
}

function detailHtml(i) {
  if (i >= RANKS.length) {
    return `<img class="rc2-d-badge" src="${badge(OLYMPIAN.key)}" alt="" width="256" height="256">
      <div class="rc2-d-text"><p class="rc2-d-kicker">A place, not a rank</p>
      <h3 class="rc2-d-name">Olympian</h3>
      <p class="rc2-d-line">The best ${RULES.olympians} Universals of the season. It is a place on the list, not a rank of its own.</p></div>`;
  }
  const r = RANKS[i];
  const next = RANKS[i + 1];
  const span = next ? `${fmt(next.from - r.from)} RP to ${next.name}` : 'Top of the ladder';
  const note = i === memberIndex
    ? `${esc(TEST_MEMBER.name)}, our made-up test member, is here: <b>${fmt(TEST_MEMBER.rp)} RP</b>, ${fmt(memberNext.from - TEST_MEMBER.rp)} RP to ${memberNext.name}.`
    : esc(r.note);
  return `<img class="rc2-d-badge" src="${badge(r.key)}" alt="" width="256" height="256">
    <div class="rc2-d-text"><p class="rc2-d-kicker">Rank ${i + 1} of ${RANKS.length} &middot; ${span}</p>
    <h3 class="rc2-d-name">${esc(r.name)} <span>from ${fmt(r.from)} RP</span></h3>
    <p class="rc2-d-line">${note}</p></div>`;
}

export function mount(el, ctx = {}) {
  const reduced = Boolean(ctx.reducedMotion);
  const root = document.createElement('div');
  root.className = 'v-ranked-climb-2';
  buildMarkup(root);
  el.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const viewport = $('.rc2-viewport');
  const track = $('.rc2-track');
  const fillEl = $('.rc2-rail-fill');
  const marker = $('.rc2-marker');
  const countEl = $('[data-rc2="count"]');
  const bracket = $('.rc2-bracket');
  const picks = Array.from(root.querySelectorAll('.rc2-pick'));
  const cols = picks.map((p) => p.closest('.rc2-col'));
  const bodies = picks.map((p) => p.querySelector('.rc2-body'));
  const dots = Array.from(root.querySelectorAll('.rc2-dots li'));
  const detail = $('.rc2-detail');

  let selected = memberIndex;
  let geo = null;
  let filled = reduced ? 1 : 0;
  let userMoved = false;
  let raf = 0;
  let fillRaf = 0;
  let startTimer = 0;
  let started = false;
  let drag = null;
  let suppressClick = false;

  const centerOf = (col) => col.offsetLeft + col.offsetWidth / 2;

  function measure() {
    const first = cols[0];
    const memberCol = cols[memberIndex];
    const pitch = cols[1].offsetLeft - first.offsetLeft;
    const start = centerOf(first);
    const end = centerOf(cols[RANKS.length - 1]);
    const markerX = centerOf(memberCol) + memberShare * pitch;
    geo = { start, end, markerX, pitch };
    const rail = $('.rc2-rail');
    rail.style.setProperty('--rail-l', `${start}px`);
    rail.style.setProperty('--rail-w', `${end - start}px`);
    bracket.style.setProperty('--br-l', `${start - first.offsetWidth / 2 + 6}px`);
    bracket.style.setProperty('--br-w', `${centerOf(cols[3]) + cols[3].offsetWidth / 2 - start + first.offsetWidth / 2 - 12}px`);
    paintFill();
  }

  function paintFill() {
    if (!geo) return;
    const total = geo.end - geo.start;
    const reach = (geo.markerX - geo.start) * filled;
    fillEl.style.transform = `scaleX(${(reach / total).toFixed(4)})`;
    marker.style.transform = `translateX(${(geo.start + reach).toFixed(1)}px)`;
    countEl.textContent = fmt(Math.round(TEST_MEMBER.rp * filled));
    const at = geo.start + reach;
    cols.slice(0, RANKS.length).forEach((col, i) => col.classList.toggle('is-lit', centerOf(col) <= at + 1));
  }

  // Cards near the middle of the track stand tall; the rest shrink and fade a little.
  function paintDepth() {
    raf = 0;
    const mid = viewport.scrollLeft + viewport.clientWidth / 2;
    const reach = Math.max(viewport.clientWidth / 2, 1);
    bodies.forEach((body, i) => {
      const d = Math.min(Math.abs(centerOf(cols[i]) - mid) / reach, 1);
      body.style.transform = `scale(${(1 - d * NEAR_SCALE).toFixed(3)})`;
      body.style.opacity = (1 - d * NEAR_FADE).toFixed(3);
    });
  }
  const queueDepth = () => { if (!raf) raf = requestAnimationFrame(paintDepth); };

  function scrollToCol(i, smooth) {
    const col = cols[i];
    const left = centerOf(col) - viewport.clientWidth / 2;
    viewport.scrollTo({ left: Math.max(0, left), behavior: smooth && !reduced ? 'smooth' : 'auto' });
  }

  function select(i, { focus = false, scroll = true } = {}) {
    selected = Math.max(0, Math.min(picks.length - 1, i));
    picks.forEach((p, k) => {
      p.setAttribute('aria-pressed', String(k === selected));
      p.tabIndex = k === selected ? 0 : -1;
      cols[k].classList.toggle('is-picked', k === selected);
    });
    dots.forEach((d, k) => d.classList.toggle('is-on', k === selected));
    detail.innerHTML = detailHtml(selected);
    if (!reduced) {
      detail.classList.remove('is-swap');
      void detail.offsetWidth;
      detail.classList.add('is-swap');
    }
    const rank = RANKS[Math.min(selected, RANKS.length - 1)];
    const name = selected >= RANKS.length ? 'Universal and Olympian' : rank.name;
    $('[data-rc2="skip"]').textContent = `-${rank.skip}`;
    $('[data-rc2="idle"]').textContent = `-${rank.skip * RULES.idleSkips}`;
    $('[data-rc2="skip-at"]').textContent = `at ${name}`;
    $('[data-rc2="skip-note"]').textContent = rank.skip > 8 ? 'It is -8 below Diamond.' : 'It is -16 from Diamond up.';
    root.querySelectorAll('.rc2-row.is-minus').forEach((row) => row.classList.toggle('is-steep', rank.skip > 8));
    if (scroll) scrollToCol(selected, true);
    if (focus) picks[selected].focus({ preventScroll: true });
  }

  function runFill() {
    started = true;
    if (reduced) { filled = 1; paintFill(); scrollToCol(memberIndex, false); return; }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min((now - t0) / FILL_MS, 1);
      filled = easeOut(t);
      paintFill();
      if (!userMoved && geo) {
        const follow = geo.start + (geo.markerX - geo.start) * filled - viewport.clientWidth / 2;
        viewport.scrollLeft = Math.max(0, follow);
      }
      if (t < 1) fillRaf = requestAnimationFrame(step);
      else { fillRaf = 0; root.classList.add('is-filled'); }
    };
    fillRaf = requestAnimationFrame(step);
  }

  // ---- input ----------------------------------------------------------------------------
  const onClick = (e) => {
    const pick = e.target.closest('.rc2-pick');
    if (!pick) return;
    if (suppressClick) { e.preventDefault(); suppressClick = false; return; }
    userMoved = true;
    select(Number(pick.dataset.i));
  };
  const onKey = (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (e.key in keys) { e.preventDefault(); userMoved = true; select(selected + keys[e.key], { focus: true }); }
    else if (e.key === 'Home') { e.preventDefault(); userMoved = true; select(0, { focus: true }); }
    else if (e.key === 'End') { e.preventDefault(); userMoved = true; select(picks.length - 1, { focus: true }); }
  };
  const onStep = (e) => {
    const btn = e.target.closest('.rc2-step');
    if (!btn) return;
    userMoved = true;
    select(selected + Number(btn.dataset.step));
  };
  // Mouse drag; touch and pens use the browser's own scrolling.
  const onDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, left: viewport.scrollLeft, moved: false, id: e.pointerId };
  };
  const onMove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > DRAG_THRESHOLD_PX) {
      drag.moved = true;
      userMoved = true;
      viewport.setPointerCapture(drag.id);
      viewport.classList.add('is-dragging');
    }
    if (drag.moved) viewport.scrollLeft = drag.left - dx;
  };
  const onUp = () => {
    if (!drag) return;
    if (drag.moved) {
      suppressClick = true;
      viewport.classList.remove('is-dragging');
      const mid = viewport.scrollLeft + viewport.clientWidth / 2;
      let best = 0;
      cols.forEach((c, i) => { if (Math.abs(centerOf(c) - mid) < Math.abs(centerOf(cols[best]) - mid)) best = i; });
      select(best);
      window.setTimeout(() => { suppressClick = false; }, 0);
    }
    drag = null;
  };
  const onWheel = () => { userMoved = true; };
  const onTouch = () => { userMoved = true; };

  track.addEventListener('click', onClick);
  track.addEventListener('keydown', onKey);
  root.querySelector('.rc2-controls').addEventListener('click', onStep);
  viewport.addEventListener('scroll', queueDepth, { passive: true });
  viewport.addEventListener('pointerdown', onDown);
  viewport.addEventListener('pointermove', onMove);
  viewport.addEventListener('pointerup', onUp);
  viewport.addEventListener('pointercancel', onUp);
  viewport.addEventListener('wheel', onWheel, { passive: true });
  viewport.addEventListener('touchstart', onTouch, { passive: true });

  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { measure(); queueDepth(); }) : null;
  if (resize) resize.observe(viewport);

  measure();
  select(memberIndex, { scroll: false });
  if (reduced) { root.classList.add('is-reduced', 'is-filled'); runFill(); }
  paintDepth();

  // Start the fill once the track is on screen; the marker pulse runs only while it is.
  let observer = null;
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        root.classList.toggle('is-onscreen', entry.isIntersecting);
        if (entry.isIntersecting && !started) startTimer = window.setTimeout(runFill, START_DELAY_MS);
      });
    }, { threshold: ON_SCREEN });
    observer.observe(viewport);
  } else if (!started) {
    root.classList.add('is-onscreen');
    runFill();
  }

  return {
    destroy() {
      window.clearTimeout(startTimer);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(fillRaf);
      if (observer) observer.disconnect();
      if (resize) resize.disconnect();
      track.removeEventListener('click', onClick);
      track.removeEventListener('keydown', onKey);
      viewport.removeEventListener('scroll', queueDepth);
      viewport.removeEventListener('pointerdown', onDown);
      viewport.removeEventListener('pointermove', onMove);
      viewport.removeEventListener('pointerup', onUp);
      viewport.removeEventListener('pointercancel', onUp);
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('touchstart', onTouch);
      root.remove();
    },
  };
}

// Standalone preview only (preview.html): mounts itself into the marked slot. No inline scripts (CSP).
const previewSlot = typeof document !== 'undefined' && document.querySelector('[data-v-preview="ranked-climb-2"]');
if (previewSlot) {
  mount(previewSlot, {
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    base: '../../..',
  });
}
