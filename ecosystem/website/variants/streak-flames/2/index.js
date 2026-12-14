// Streak and the five flames, design 2: "Day slider".
// A real range input from 0 to 365 days. Moving it swaps the flame live, the way the app picks it
// (js/streak.js TIERS), and writes the same line the profile shows ("28 days to 60", from the
// server's milestone list in supabase/schema.sql streak_for). It starts on the test member Alex
// Mora's real 32-day streak (assets/screens/profile.webp). Only transform and opacity animate;
// the flicker pauses when the section is off screen.

export const meta = {
  key: 'streak-flames',
  n: 2,
  name: 'Day slider',
  idea: 'Drag a real 0 to 365 day slider and watch the flame change stage live, starting on Alex Mora at 32 days.',
};

const ROOT = 'v-streak-flames-2';
const MAX_DAYS = 365;
const ALEX_DAYS = 32;           // profile.webp: "32 DAY STREAK", Blaze
const ALEX_SAVERS = 1;          // profile.webp: "1 saver"
const INTRO_MS = 1400;          // first sweep from 0 up to Alex's 32
const PAGE_STEP = 10;           // matches the input's native Page Up / Page Down feel

// js/streak.js TIERS, lowest first.
const TIERS = [
  { from: 1, name: 'Ember', file: 'ember' },
  { from: 7, name: 'Flame', file: 'flame' },
  { from: 30, name: 'Blaze', file: 'blaze' },
  { from: 100, name: 'Inferno', file: 'inferno' },
  { from: 365, name: 'Eternal', file: 'eternal' },
];
// supabase/schema.sql streak_for(): milestones integer[]
const MILESTONES = [7, 14, 30, 60, 100, 200, 365, 500, 730];

const RULES = [
  ['Train or rest', 'A planned session done and a rest day in your plan both add a day.'],
  ['Miss a day', 'A saver covers a missed planned day. No saver, and it is back to zero.'],
  ['Free savers', 'Every ten planned sessions earns a free saver. You can hold two.'],
  ['No plan', 'Train at least every third day and the streak keeps going.'],
];

const tierIndex = (days) => {
  for (let i = TIERS.length - 1; i >= 0; i -= 1) if (days >= TIERS[i].from) return i;
  return -1;
};

// The profile's line under the number (js/streak.js noteText, without "Best").
function nextLine(days) {
  const next = MILESTONES.find((m) => m > days);
  if (!next) return '';
  if (days === 0) return `First stop: ${next} days`;
  const left = next - days;
  return left === 1 ? `1 day to ${next}` : `${left} days to ${next}`;
}

const flameSrc = (file) => new URL(`./flames/${file}.png`, import.meta.url).href;

function template(base) {
  const flames = TIERS.map((t, i) => `<img class="sf2-flame" data-i="${i}" src="${flameSrc(t.file)}" alt="" decoding="async" width="192" height="192">`).join('');
  const chips = TIERS.map((t, i) => `
    <li><button type="button" class="sf2-chip" data-i="${i}" data-days="${t.from}">
      <img src="${flameSrc(t.file)}" alt="" width="192" height="192" decoding="async">
      <b>${t.name}</b><span>${t.from === 1 ? '1 day' : `${t.from} days`}</span>
    </button></li>`).join('');
  const ticks = TIERS.map((t) => `<i class="sf2-tick" data-x="${t.from / MAX_DAYS}"></i>`).join('');
  const rules = RULES.map(([h, p]) => `<li><b>${h}</b><span>${p}</span></li>`).join('');
  return `
  <div class="${ROOT}">
    <header class="sf2-head">
      <p class="sf2-kicker">Streak</p>
      <h2 class="sf2-title">Five flames.<br>One streak.</h2>
      <p class="sf2-lede">Slide through a year of days. The flame next to your name changes as the streak grows.</p>
    </header>

    <div class="sf2-stage" aria-hidden="true">
      <div class="sf2-pool"></div>
      <div class="sf2-ring"></div>
      <div class="sf2-flicker">${flames}</div>
    </div>

    <div class="sf2-read">
      <p class="sf2-count"><output class="sf2-num" for="sf2-range">${ALEX_DAYS}</output><span class="sf2-unit">Day<br>streak</span></p>
      <p class="sf2-tier"><b class="sf2-tier-name">Blaze</b><span class="sf2-next">${nextLine(ALEX_DAYS)}</span></p>
      <p class="sf2-live sr-only" aria-live="polite"></p>
    </div>

    <div class="sf2-control">
      <label class="sf2-label" for="sf2-range">Streak length in days</label>
      <div class="sf2-track">
        <div class="sf2-rail" aria-hidden="true"><i class="sf2-fill"></i>${ticks}<i class="sf2-alex" data-x="${ALEX_DAYS / MAX_DAYS}"></i></div>
        <input id="sf2-range" class="sf2-range" type="range" min="0" max="${MAX_DAYS}" step="1" value="${ALEX_DAYS}">
      </div>
      <div class="sf2-scale" aria-hidden="true">${[0, 100, 200, 365].map((d) => `<span data-x="${d / MAX_DAYS}">${d}</span>`).join('')}</div>
      <ul class="sf2-chips" aria-label="Jump to a flame">${chips}</ul>
    </div>

    <aside class="sf2-proof">
      <div class="sf2-shot"><img src="${base}/assets/screens/profile.webp" alt="The app's profile screen for test member Alex Mora: 32 day streak, 28 days to 60, 1 saver." loading="lazy" decoding="async"></div>
      <div class="sf2-proof-text">
        <p class="sf2-proof-k">In the app today</p>
        <p class="sf2-proof-v">Alex Mora: ${ALEX_DAYS} days, Blaze, ${ALEX_SAVERS} saver, ${nextLine(ALEX_DAYS)}.</p>
        <button type="button" class="sf2-reset">Back to ${ALEX_DAYS} days</button>
      </div>
    </aside>

    <ul class="sf2-rules">${rules}</ul>
    <p class="sf2-foot">Test member Alex Mora is made up. Flames and rules are the app's own.</p>
  </div>`;
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  el.innerHTML = template(ctx.base || '../../..');
  const root = el.querySelector(`.${ROOT}`);
  const range = root.querySelector('.sf2-range');
  const num = root.querySelector('.sf2-num');
  const tierName = root.querySelector('.sf2-tier-name');
  const next = root.querySelector('.sf2-next');
  const live = root.querySelector('.sf2-live');
  const fill = root.querySelector('.sf2-fill');
  const ring = root.querySelector('.sf2-ring');
  const flames = [...root.querySelectorAll('.sf2-flame')];
  const chips = [...root.querySelectorAll('.sf2-chip')];

  // CSP has no 'unsafe-inline', so positions are set through the CSSOM, not style attributes.
  root.querySelectorAll('[data-x]').forEach((n) => n.style.setProperty('--x', n.dataset.x));

  let lastTier = null;
  let introFrame = 0;
  let touched = false;

  function show(days, announce) {
    const i = tierIndex(days);
    const name = i < 0 ? 'No streak yet' : TIERS[i].name;
    num.textContent = String(days);
    next.textContent = nextLine(days);
    tierName.textContent = name;
    range.setAttribute('aria-valuetext', `${days} ${days === 1 ? 'day' : 'days'}, ${name}`);
    fill.style.transform = `scaleX(${days / MAX_DAYS})`;
    root.classList.toggle('is-out', i < 0);
    if (i === lastTier) return;
    flames.forEach((f, k) => f.classList.toggle('is-on', k === Math.max(i, 0)));
    chips.forEach((c, k) => {
      c.classList.toggle('is-lit', k <= i);
      c.classList.toggle('is-now', k === i);
      c.setAttribute('aria-pressed', String(k === i));
    });
    if (lastTier !== null && !reducedMotion) {
      ring.classList.remove('is-pulse');
      void ring.offsetWidth; // restart the one-shot pulse
      ring.classList.add('is-pulse');
    }
    if (announce) live.textContent = name;
    lastTier = i;
  }

  function stopIntro() {
    if (introFrame) cancelAnimationFrame(introFrame);
    introFrame = 0;
  }

  function setDays(days, announce = true) {
    touched = true;
    stopIntro();
    range.value = String(days);
    show(days, announce);
  }

  // First time on screen: sweep up from 0 to Alex's 32 so the flame visibly grows.
  function intro() {
    if (reducedMotion || touched) return;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / INTRO_MS);
      const eased = 1 - (1 - k) ** 3;
      const days = Math.round(eased * ALEX_DAYS);
      range.value = String(days);
      show(days, false);
      introFrame = k < 1 ? requestAnimationFrame(step) : 0;
    };
    introFrame = requestAnimationFrame(step);
  }

  const onInput = () => { touched = true; stopIntro(); show(Number(range.value), true); };
  const onKey = (e) => {
    // Native ranges step by 1; Page keys get a bigger jump on every browser.
    if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
    e.preventDefault();
    const d = Number(range.value) + (e.key === 'PageUp' ? PAGE_STEP : -PAGE_STEP);
    setDays(Math.max(0, Math.min(MAX_DAYS, d)));
  };
  const onChip = (e) => {
    const btn = e.target.closest('.sf2-chip');
    if (btn) setDays(Number(btn.dataset.days));
  };
  const onReset = () => setDays(ALEX_DAYS);
  const resetBtn = root.querySelector('.sf2-reset');
  const chipList = root.querySelector('.sf2-chips');

  range.addEventListener('input', onInput);
  range.addEventListener('keydown', onKey);
  chipList.addEventListener('click', onChip);
  resetBtn.addEventListener('click', onReset);

  show(ALEX_DAYS, false);

  let seen = false;
  const io = new IntersectionObserver((entries) => {
    const on = entries.some((en) => en.isIntersecting);
    root.classList.toggle('is-paused', !on);
    if (on && !seen) {
      seen = true;
      intro();
    }
  }, { threshold: 0.25 });
  io.observe(root);

  return {
    destroy() {
      stopIntro();
      io.disconnect();
      range.removeEventListener('input', onInput);
      range.removeEventListener('keydown', onKey);
      chipList.removeEventListener('click', onChip);
      resetBtn.removeEventListener('click', onReset);
      el.innerHTML = '';
    },
  };
}
