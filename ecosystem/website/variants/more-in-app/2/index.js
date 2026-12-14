// More in the app, design 2: Tabs.
// One flat phone and five tabs: Forms, Plans, Food, Calendar, Achievements. Each tab has two to
// four points. While a point is on, the phone shows its real screen and a viewfinder (four corner
// brackets) slides to the part of the screen the point talks about. The tabs run on their own:
// a hairline fills under the live tab, points step every few seconds, then the next tab comes.
// Any touch or click stops the run (Play starts it again); hover or keyboard focus holds it;
// it also holds while the section is off screen or the tab is hidden.
//
// Sources (real app screens and rules, nothing made up). Screens are the made-up test member
// Alex Mora, captured from html/zz-violet-*.html at 390x844:
//   1,328 exercises, search, body-part chips      assets/screens/exercises.webp
//   start and end photos, numbered steps          ./screens/exercise-sheet.webp (zz-violet-exercises, first row)
//   your plan, 4 days a week, Building muscle     assets/screens/toolbox.webp; questions: js/plan-questions.js
//   build your own days                           ./screens/workout-builder.webp (zz-violet-workout-builder)
//   swap and form buttons, filled in from last    assets/screens/workout.webp; swaps: js/workout.js
//   3,140 kcal and 165 g protein, Day/Week/List   assets/screens/food-plan.webp
//   cook mode with steps and timers               js/food-cook.js
//   missed, weigh-in 82 kg                        assets/screens/calendar.webp
//   move a session: tap it, then a rest day       html/calendar.html (cal-edit-text)
//   2 of 22, next up Hundred days 32 of 100       assets/screens/achievements.webp
//   badges pay no points                          js/xp-system.js line 10
//   credits                                       data/exercise-licence.txt, data/recipe-licence.txt

export const meta = Object.freeze({
  key: 'more-in-app',
  n: 2,
  name: 'Tabs',
  idea: 'One flat phone and five tabs (Forms, Plans, Food, Calendar, Achievements). Each tab steps '
    + 'through two to four points; the phone crossfades to the real screen and a corner-bracket '
    + 'viewfinder slides to the part the point is about. Runs on its own with a filling hairline; '
    + 'touch stops it, hover or focus holds it, off screen it waits.',
});

const POINT_MS = 2800;         // how long one point stays on while the tabs run
const ENTER_AT = 0.35;         // share of the section on screen before the run starts
const IMAGE_W = 416;           // the region numbers below are in this 416x900 frame
const IMAGE_H = 900;

// Region: [left, top, right, bottom] in the 416x900 frame of the screen picture.
const TABS = Object.freeze([
  {
    key: 'forms', label: 'Forms', title: 'Exercise forms',
    points: [
      { screen: 'exercises', box: [16, 402, 400, 448], head: '1,328 exercises', line: 'The whole library, counted on the screen.' },
      { screen: 'exercises', box: [16, 246, 400, 380], head: 'Search or pick a body part', line: 'Type a name, or tap Back, Chest, Cardio and the rest.' },
      { screen: 'exercise-sheet', box: [18, 270, 398, 590], head: 'Start and end photos', line: 'Flip between the two to see where the move begins and ends.' },
      { screen: 'exercise-sheet', box: [16, 610, 400, 896], head: 'Steps, one by one', line: 'Numbered steps under the photos for every exercise.' },
    ],
  },
  {
    key: 'plans', label: 'Plans', title: 'Workout plans',
    points: [
      { screen: 'toolbox', box: [16, 60, 300, 168], head: 'A few questions, then a week', line: 'Your plan is built from your answers. Here: 4 days a week, building muscle.' },
      { screen: 'workout-builder', box: [16, 388, 400, 522], head: 'Or build your own days', line: 'Pick 2 to 6 days and fill each one with the exercises you want.' },
      { screen: 'workout', box: [290, 622, 400, 806], head: 'Swap an exercise', line: 'Every exercise has a swap button and a link to its form.' },
      { screen: 'workout', box: [180, 576, 400, 610], head: 'Filled in from last time', line: 'Your last weights and reps are already there.' },
    ],
  },
  {
    key: 'food', label: 'Food', title: 'Food plan',
    points: [
      { screen: 'food-plan', box: [16, 214, 278, 244], head: '3,140 kcal and 165 g protein', line: 'The test member’s daily targets, with a meal for each part of the day.' },
      { screen: 'food-plan', box: [16, 654, 400, 718], head: 'Day, Week, Shopping list', line: 'One day at a time, the whole week, or the list for the shop.' },
      { screen: 'food-plan', box: [16, 378, 400, 482], head: 'Cook mode', line: 'Start cooking goes step by step, with timers for the steps that need them.' },
    ],
  },
  {
    key: 'calendar', label: 'Calendar', title: 'Calendar',
    points: [
      { screen: 'calendar', box: [16, 494, 400, 640], head: 'Your week by day', line: 'Done, missed and rest days in one list.' },
      { screen: 'calendar', box: [16, 642, 400, 800], head: 'Move a missed session', line: 'Tap a training day, then a rest day to move it there.' },
      { screen: 'calendar', box: [90, 738, 260, 788], head: 'Weigh-ins on the day', line: 'Your weight sits on the day you logged it. Here: 82 kg.' },
    ],
  },
  {
    key: 'achievements', label: 'Achievements', title: 'Achievements',
    points: [
      { screen: 'achievements', box: [16, 362, 400, 476], head: '22 badges', line: 'The test member has 2 of 22 so far.' },
      { screen: 'achievements', box: [16, 92, 400, 256], head: 'Next up', line: 'The closest badge and how far to go: 32 of 100 days.' },
      { screen: 'achievements', box: [16, 540, 400, 688], head: 'Badges, not points', line: 'Badges pay no points. Rank points only come from training.' },
    ],
  },
]);

const SCREENS = Object.freeze({
  exercises: { src: 'site', file: 'exercises.webp', alt: 'Exercise forms screen: a search box, body-part chips and a list headed All exercises, 1,328.' },
  'exercise-sheet': { src: 'own', file: 'exercise-sheet.webp', alt: 'Barbell Bench Press form: a photo with Start and End buttons, then numbered steps.' },
  toolbox: { src: 'site', file: 'toolbox.webp', alt: 'Tools screen: Your plan, 4 days a week, building muscle, with Exercise forms, Workout plan, Workout builder and Calendar.' },
  'workout-builder': { src: 'own', file: 'workout-builder.webp', alt: 'Workout builder: pick 2 to 6 days a week, four empty days to fill.' },
  workout: { src: 'site', file: 'workout.webp', alt: 'Push day: exercises filled in from last time, each with a form and a swap button.' },
  'food-plan': { src: 'site', file: 'food-plan.webp', alt: 'Food plan: 3,140 kcal and 165 g protein a day, breakfast, Start cooking, and Day, Week, Shopping list.' },
  calendar: { src: 'site', file: 'calendar.webp', alt: 'Calendar week: Legs done, Pull missed, a rest day with a weigh-in of 82 kg.' },
  achievements: { src: 'site', file: 'achievements.webp', alt: 'Achievements: next up Hundred days, 32 of 100; 2 of 22 earned.' },
});

const CREDITS = Object.freeze([
  { text: 'Exercise photos: free-exercise-db (public domain).', href: 'https://github.com/yuhonas/free-exercise-db' },
  { text: 'Exercise data: exercises-dataset (MIT).', href: 'https://github.com/hasaneyldrm/exercises-dataset' },
  { text: 'Recipes adapted from UniTools World Recipes (CC BY-SA 4.0).', href: 'https://theunitools.com/en/data' },
]);

const pad2 = (n) => String(n).padStart(2, '0');

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function screenUrl(name, base) {
  const s = SCREENS[name];
  return s.src === 'own'
    ? new URL(`./screens/${s.file}`, import.meta.url).href
    : `${base}/assets/screens/${s.file}`;
}

// ---- building the DOM ---------------------------------------------------------------

function buildHead() {
  const head = el('header', 'mia2-head');
  head.append(
    el('p', 'mia2-kicker', 'More in the app'),
    el('h2', 'mia2-title', 'The rest of the toolbox'),
    el('p', 'mia2-sub', 'Forms, plans, food, a calendar and badges. Every screen here is the app, '
      + 'with the made-up test member Alex Mora.'),
  );
  return head;
}

function buildTabs(uid) {
  const list = el('div', 'mia2-tabs');
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'More in the app');
  const tabs = TABS.map((t, i) => {
    const b = el('button', 'mia2-tab');
    b.type = 'button';
    b.id = `${uid}-tab-${t.key}`;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', `${uid}-panel`);
    b.dataset.index = String(i);
    const fill = el('span', 'mia2-tab-fill');
    fill.setAttribute('aria-hidden', 'true');
    b.append(el('span', 'mia2-tab-n', pad2(i + 1)), el('span', 'mia2-tab-label', t.label), fill);
    list.append(b);
    return { button: b, fill };
  });
  return { list, tabs };
}

function buildPhone(base) {
  const phone = el('div', 'mia2-phone');
  const screen = el('div', 'mia2-screen');
  screen.setAttribute('role', 'img');
  const layers = Object.keys(SCREENS).map((name) => {
    const img = el('img', 'mia2-shot');
    img.src = screenUrl(name, base);
    img.alt = '';
    img.width = 390;
    img.height = 844;
    img.decoding = 'async';
    img.loading = 'lazy';
    img.dataset.screen = name;
    screen.append(img);
    return img;
  });
  const finder = el('div', 'mia2-finder');
  finder.setAttribute('aria-hidden', 'true');
  const wash = el('span', 'mia2-wash');
  const corners = ['tl', 'tr', 'bl', 'br'].map((c) => el('span', `mia2-corner mia2-corner-${c}`));
  finder.append(wash, ...corners);
  screen.append(finder);
  const label = el('p', 'sr-only');
  label.setAttribute('aria-live', 'polite');
  phone.append(screen);
  return { phone, screen, layers, wash, corners, label };
}

function buildPanel(uid) {
  const panel = el('div', 'mia2-panel');
  panel.id = `${uid}-panel`;
  panel.setAttribute('role', 'tabpanel');
  const title = el('h3', 'mia2-panel-title');
  const list = el('ol', 'mia2-points');
  panel.append(title, list);
  return { panel, title, list };
}

function buildControls() {
  const wrap = el('div', 'mia2-controls');
  const toggle = el('button', 'mia2-toggle');
  toggle.type = 'button';
  const count = el('span', 'mia2-count');
  count.setAttribute('aria-hidden', 'true');
  wrap.append(toggle, count);
  return { wrap, toggle, count };
}

function buildCredits() {
  const p = el('p', 'mia2-credits');
  CREDITS.forEach((c, i) => {
    const a = el('a', null, c.text);
    a.href = c.href;
    a.rel = 'noopener';
    a.target = '_blank';
    p.append(a);
    if (i < CREDITS.length - 1) p.append(' ');
  });
  return p;
}

// ---- mounting -----------------------------------------------------------------------

let uidSeed = 0;

export function mount(el0, ctx = {}) {
  const reduced = Boolean(ctx.reducedMotion);
  const base = ctx.base || '../../..';
  const uid = `mia2-${++uidSeed}`;

  const root = el('div', 'v-more-in-app-2');
  if (reduced) root.classList.add('is-still');
  const tabs = buildTabs(uid);
  const phone = buildPhone(base);
  const panel = buildPanel(uid);
  const controls = buildControls();

  const left = el('div', 'mia2-left');
  left.append(buildHead(), tabs.list, controls.wrap);
  const stage = el('div', 'mia2-stage');
  stage.append(el('div', 'mia2-lamp'), phone.phone);
  const body = el('div', 'mia2-body');
  body.append(left, stage, panel.panel);
  root.append(body, buildCredits(), phone.label);
  el0.append(root);

  const state = { tab: 0, point: 0, elapsed: 0, stopped: reduced, hover: false, focus: false, onscreen: false, started: false };
  let raf = 0;
  let last = 0;
  let pointButtons = [];

  function placeFinder(box) {
    const w = phone.screen.clientWidth;
    const h = phone.screen.clientHeight;
    if (!w || !h) return;
    const sx = w / IMAGE_W;
    const sy = h / IMAGE_H;
    const [l, t, r, b] = box;
    const x0 = l * sx; const y0 = t * sy; const x1 = r * sx; const y1 = b * sy;
    phone.wash.style.transform = `translate(${x0}px, ${y0}px) scale(${(x1 - x0) / w}, ${(y1 - y0) / h})`;
    const at = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
    phone.corners.forEach((c, i) => { c.style.transform = `translate(${at[i][0]}px, ${at[i][1]}px)`; });
  }

  function showPoint() {
    const t = TABS[state.tab];
    const p = t.points[state.point];
    phone.layers.forEach((img) => img.classList.toggle('is-on', img.dataset.screen === p.screen));
    placeFinder(p.box);
    pointButtons.forEach((b, i) => {
      b.classList.toggle('is-on', i === state.point);
      b.setAttribute('aria-current', i === state.point ? 'true' : 'false');
    });
    // Speak only changes the visitor made, not every step of the run.
    if (state.stopped) phone.label.textContent = `${t.title}: ${p.head}.`;
    controls.count.textContent = `${pad2(state.tab + 1)} / ${pad2(TABS.length)}`;
    phone.screen.setAttribute('aria-label', SCREENS[p.screen].alt);
  }

  function renderPanel() {
    const t = TABS[state.tab];
    panel.title.textContent = t.title;
    panel.panel.setAttribute('aria-labelledby', tabs.tabs[state.tab].button.id);
    const items = t.points.map((p, i) => {
      const li = el('li', 'mia2-point');
      const b = el('button', 'mia2-point-btn');
      b.type = 'button';
      b.dataset.point = String(i);
      b.append(el('span', 'mia2-point-n', pad2(i + 1)), el('span', 'mia2-point-head', p.head), el('span', 'mia2-point-line', p.line));
      li.append(b);
      return li;
    });
    panel.list.replaceChildren(...items);
    pointButtons = items.map((li) => li.firstChild);
    panel.panel.classList.remove('is-in');
    if (!reduced) {
      void panel.panel.offsetWidth; // restart the fade-in
      panel.panel.classList.add('is-in');
    }
  }

  function selectTab(i, point = 0) {
    state.tab = (i + TABS.length) % TABS.length;
    state.point = point;
    state.elapsed = 0;
    tabs.tabs.forEach(({ button, fill }, k) => {
      const on = k === state.tab;
      button.setAttribute('aria-selected', on ? 'true' : 'false');
      button.tabIndex = on ? 0 : -1;
      button.classList.toggle('is-on', on);
      fill.style.transform = 'scaleX(0)';
    });
    renderPanel();
    showPoint();
    keepTabInView();
  }

  // The phone tab row scrolls sideways; keep the live tab in it without moving the page.
  function keepTabInView() {
    const row = tabs.list;
    if (row.scrollWidth <= row.clientWidth) return;
    const b = tabs.tabs[state.tab].button;
    const left = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' });
  }

  function tabTotal() { return TABS[state.tab].points.length * POINT_MS; }

  function paintFill() {
    const f = tabs.tabs[state.tab].fill;
    f.style.transform = `scaleX(${Math.min(1, state.elapsed / tabTotal())})`;
  }

  function running() { return state.onscreen && !state.stopped && !state.hover && !state.focus && !document.hidden; }

  function tick(now) {
    raf = 0;
    if (!running()) return;
    const dt = last ? Math.min(100, now - last) : 0;
    last = now;
    state.elapsed += dt;
    if (state.elapsed >= tabTotal()) {
      selectTab(state.tab + 1);
    } else {
      const p = Math.floor(state.elapsed / POINT_MS);
      if (p !== state.point) { state.point = p; showPoint(); }
      paintFill();
    }
    raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (raf || !running()) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  }

  function syncToggle() {
    const on = !state.stopped;
    controls.toggle.textContent = on ? 'Pause' : 'Play';
    controls.toggle.setAttribute('aria-pressed', on ? 'false' : 'true');
    controls.toggle.setAttribute('aria-label', on ? 'Pause the tour' : 'Play the tour');
    root.classList.toggle('is-stopped', state.stopped);
  }

  function stop() {
    state.stopped = true;
    syncToggle();
  }

  // ---- events -----------------------------------------------------------------------

  function onTabClick(e) {
    const b = e.target.closest('.mia2-tab');
    if (!b) return;
    stop();
    selectTab(Number(b.dataset.index));
  }

  function onTabKey(e) {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next = null;
    if (e.key in keys) next = state.tab + keys[e.key];
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    stop();
    selectTab(next);
    tabs.tabs[state.tab].button.focus();
  }

  function onPointClick(e) {
    const b = e.target.closest('.mia2-point-btn');
    if (!b) return;
    stop();
    state.point = Number(b.dataset.point);
    state.elapsed = state.point * POINT_MS;
    paintFill();
    showPoint();
  }

  function onToggle() {
    state.stopped = !state.stopped;
    state.hover = false;
    state.focus = false;
    if (!state.stopped && state.elapsed >= tabTotal()) state.elapsed = 0;
    syncToggle();
    wake();
  }

  // Any touch on the section stops the run, as on a phone the hover hold never ends.
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' || e.target.closest('.mia2-toggle')) return;
    stop();
  }

  // Hover (mouse) and keyboard focus hold the run while they last. Pressing Play clears both,
  // so the tour starts at once even with the mouse still over it and the button focused.
  function onEnter(e) { if (e.pointerType === 'mouse') { state.hover = true; } }
  function onLeave(e) { if (e.pointerType === 'mouse') { state.hover = false; wake(); } }
  function onFocusIn(e) { if (!body.contains(e.relatedTarget) && !e.target.closest('.mia2-toggle')) state.focus = true; }
  function onFocusOut(e) { if (!body.contains(e.relatedTarget)) { state.focus = false; wake(); } }
  function onVisibility() { wake(); }

  tabs.list.addEventListener('click', onTabClick);
  tabs.list.addEventListener('keydown', onTabKey);
  panel.list.addEventListener('click', onPointClick);
  controls.toggle.addEventListener('click', onToggle);
  root.addEventListener('pointerdown', onPointerDown);
  body.addEventListener('pointerenter', onEnter);
  body.addEventListener('pointerleave', onLeave);
  body.addEventListener('focusin', onFocusIn);
  body.addEventListener('focusout', onFocusOut);
  document.addEventListener('visibilitychange', onVisibility);

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const on = entry.isIntersecting && entry.intersectionRatio >= ENTER_AT;
      state.onscreen = on;
      root.classList.toggle('is-onscreen', entry.isIntersecting);
      if (on && !state.started) { state.started = true; root.classList.add('is-started'); }
      wake();
    });
  }, { threshold: [0, ENTER_AT] });
  io.observe(root);

  const ro = new ResizeObserver(() => {
    const p = TABS[state.tab].points[state.point];
    root.classList.add('is-sizing');
    placeFinder(p.box);
    requestAnimationFrame(() => root.classList.remove('is-sizing'));
  });
  ro.observe(phone.screen);

  selectTab(0);
  syncToggle();

  return {
    destroy() {
      io.disconnect();
      ro.disconnect();
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      root.remove();
    },
  };
}

// Preview page only: mount into the slot it marks.
const previewSlot = typeof document !== 'undefined'
  ? document.querySelector('[data-variant-preview="more-in-app-2"]') : null;
if (previewSlot) {
  const still = new URLSearchParams(window.location.search).has('still');
  mount(previewSlot, {
    reducedMotion: still || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    base: '../../..',
  });
}
