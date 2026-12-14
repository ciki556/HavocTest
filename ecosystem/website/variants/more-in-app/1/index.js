// More in the app, design 1: Bento.
// A grid of mixed-size tiles. Each tile is a tight crop of a real app screen (assets/screens/,
// test member Alex Mora) with a small label, one Anton figure and one line. Tiles rise in one
// after another when the grid comes on screen; an amber ring then draws round the one thing
// in the crop the line talks about. On desktop a tile tilts up to 2 degrees under the pointer
// and its screen slides up a little to show more. Nothing loops, so nothing runs off screen.
//
// Every figure is read off a screen or the app's data:
//   1,328          exercises.webp, "ALL EXERCISES 1,328"
//   start/end photos, steps   js/exercise-library.js Start / End switch; data/exercise-licence.txt
//   3,140 kcal, 165 g protein food-plan.webp header (test member's day)
//   Day / Week / Shopping list, Start cooking   food-plan.webp
//   82 kg weigh-in, Missed, move a session      calendar.webp; app text "a rest day to move it"
//   22 badges, no points       achievements.webp "2 of 22"; docs/v3-plan.md
//   Workout builder, swap      toolbox.webp row, workout.webp swap button

export const meta = Object.freeze({
  key: 'more-in-app',
  n: 1,
  name: 'Bento',
  idea: 'A bento grid of mixed-size tiles, each a tight crop of a real app screen with one line: '
    + 'Exercise forms (1,328), Plans (questions to a week, builder, swap), Food plan (3,140 kcal, '
    + '165 g protein), Calendar (weigh-ins, move a missed session), Achievements (22 badges, no points), '
    + 'plus a small credits tile. Tiles rise in a stagger, then an amber ring marks the detail. '
    + 'Desktop: 2 degree tilt and the crop peeks further on hover.',
});

const MAX_TILT_DEG = 2;
const STAGGER_MS = 90;
const RING_DELAY_MS = 520;      // ring draws after its tile has risen
const SHOT_W = 1170;
const SHOT_H = 2532;

// Crops are fractions of the 1170 x 2532 screen: x, y = top-left, w = share of the width shown.
// 'wide' is an optional second crop used from 1024 px up.
// Rings are boxes in the same fractions: [left, top, right, bottom].
const TILES = Object.freeze([
  {
    id: 'forms', label: 'Exercise forms', figure: '1,328', unit: 'exercises',
    line: 'Search any of them. Each has start and end photos, then the steps.',
    shots: [{ file: 'exercises.webp', alt: 'Exercise forms screen: search, body-part chips and the list of all 1,328 exercises with photos.',
      x: 0, y: 0.268, w: 1, rings: [[0.84, 0.458, 0.962, 0.498]] }],
  },
  {
    id: 'food', label: 'Food plan', figure: '3,140', unit: 'kcal a day',
    line: '165 g protein for the test member. Day, Week and a Shopping list, and a cook mode.',
    shots: [{ file: 'food-plan.webp', alt: 'Food plan screen: 3,140 kcal and 165 g protein a day, breakfast, Start cooking, and Day, Week, Shopping list tabs.',
      x: 0, y: 0.405, w: 1, rings: [[0.045, 0.728, 0.955, 0.8]] }],
  },
  {
    id: 'achievements', label: 'Achievements', figure: '22', unit: 'badges',
    line: 'From your first plan to a full-year streak. Just badges, no points.',
    shots: [{ file: 'achievements.webp', alt: 'Achievements screen: 2 of 22 earned, with A new beginning and Getting into it.',
      x: 0, y: 0.388, w: 0.56, rings: [[0.04, 0.405, 0.235, 0.468]] }],
  },
  {
    id: 'calendar', label: 'Calendar', figure: '82', unit: 'kg weigh-in',
    line: 'Done, missed and rest days. Move a missed session to a rest day.',
    shots: [{ file: 'calendar.webp', alt: 'Calendar screen: this week with Legs done, Pull missed, and a rest day with a weigh-in of 82 kg.',
      x: 0.2, y: 0.772, w: 0.5, wide: { x: 0.16, y: 0.735, w: 0.84 }, rings: [[0.722, 0.738, 0.893, 0.781], [0.222, 0.842, 0.478, 0.876]] }],
  },
  {
    id: 'plans', label: 'Plans', figure: 'Your week', unit: '',
    line: 'Answer a few questions and get a week. Build your own days, or swap any exercise.',
    shots: [
      { file: 'workout.webp', alt: 'Workout screen: the week strip and exercises, each with a form button and a swap button.',
        x: 0, y: 0.505, w: 1, wide: { x: 0, y: 0.648, w: 1 }, rings: [[0.835, 0.716, 0.91, 0.754]] },
      { file: 'toolbox.webp', alt: 'Tools screen: Exercise forms, Workout plan, Workout builder and Calendar.',
        x: 0, y: 0.36, w: 1, wide: { x: 0, y: 0.44, w: 1 }, rings: [[0.045, 0.515, 0.955, 0.6]] },
    ],
  },
]);

const CREDITS = Object.freeze([
  ['Exercise data', 'MIT licence, exercises-dataset by Hasan Emir Yıldırım.'],
  ['Start and end photos', 'Public domain, free-exercise-db.'],
  ['Recipes', 'Adapted from UniTools World Recipes, CC BY-SA 4.0.'],
]);

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function buildShot(shot, base) {
  const frame = el('div', 'mia1-shot');
  const pan = el('div', 'mia1-pan');
  const wide = shot.wide || shot;
  pan.style.setProperty('--x', String(shot.x));
  pan.style.setProperty('--y', String(shot.y));
  pan.style.setProperty('--w', String(shot.w));
  pan.style.setProperty('--xw', String(wide.x));
  pan.style.setProperty('--yw', String(wide.y));
  pan.style.setProperty('--ww', String(wide.w));
  const img = el('img', 'mia1-img');
  img.src = `${base}/assets/screens/${shot.file}`;
  img.alt = shot.alt;
  img.width = SHOT_W;
  img.height = SHOT_H;
  img.loading = 'lazy';
  img.decoding = 'async';
  pan.append(img);
  shot.rings.forEach(([l, t, r, b]) => {
    const ring = el('i', 'mia1-ring');
    ring.setAttribute('aria-hidden', 'true');
    ring.style.left = `${l * 100}%`;
    ring.style.top = `${t * 100}%`;
    ring.style.width = `${(r - l) * 100}%`;
    ring.style.height = `${(b - t) * 100}%`;
    pan.append(ring);
  });
  frame.append(pan);
  return frame;
}

function buildTile(tile, index, base) {
  const li = el('li', `mia1-tile mia1-${tile.id}`);
  li.style.setProperty('--i', String(index));
  const inner = el('article', 'mia1-inner');
  const text = el('div', 'mia1-text');
  text.append(el('p', 'mia1-label', tile.label));
  const fig = el('p', 'mia1-fig');
  fig.append(el('span', 'mia1-num', tile.figure));
  if (tile.unit) fig.append(el('span', 'mia1-unit', tile.unit));
  text.append(fig, el('p', 'mia1-line', tile.line));
  const shots = el('div', 'mia1-shots');
  tile.shots.forEach((shot) => shots.append(buildShot(shot, base)));
  inner.append(text, shots);
  li.append(inner);
  return li;
}

function buildCredits(index) {
  const li = el('li', 'mia1-tile mia1-credits');
  li.style.setProperty('--i', String(index));
  const inner = el('article', 'mia1-inner');
  inner.append(el('p', 'mia1-label', 'Where the data comes from'));
  const dl = el('dl', 'mia1-dl');
  CREDITS.forEach(([term, desc]) => dl.append(el('dt', null, term), el('dd', null, desc)));
  inner.append(dl, el('p', 'mia1-note', 'All screens are from the app, with a made-up test member.'));
  li.append(inner);
  return li;
}

function attachTilt(tile) {
  const inner = tile.querySelector('.mia1-inner');
  let frame = 0;
  let px = 0;
  let py = 0;
  const paint = () => {
    frame = 0;
    inner.style.setProperty('--rx', `${(-py * MAX_TILT_DEG).toFixed(2)}deg`);
    inner.style.setProperty('--ry', `${(px * MAX_TILT_DEG).toFixed(2)}deg`);
  };
  const onMove = (e) => {
    const r = tile.getBoundingClientRect();
    px = ((e.clientX - r.left) / r.width) * 2 - 1;
    py = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const onLeave = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    inner.style.setProperty('--rx', '0deg');
    inner.style.setProperty('--ry', '0deg');
  };
  tile.addEventListener('pointermove', onMove);
  tile.addEventListener('pointerleave', onLeave);
  return () => {
    onLeave();
    tile.removeEventListener('pointermove', onMove);
    tile.removeEventListener('pointerleave', onLeave);
  };
}

export function mount(el0, ctx = {}) {
  const base = ctx.base || '../../..';
  const reducedMotion = Boolean(ctx.reducedMotion);
  const root = el('div', 'v-more-in-app-1');
  root.style.setProperty('--ring-delay', `${RING_DELAY_MS}ms`);
  root.style.setProperty('--stagger', `${STAGGER_MS}ms`);
  if (reducedMotion) root.classList.add('is-still');

  const head = el('header', 'mia1-head');
  head.append(
    el('p', 'mia1-kicker', 'More in the app'),
    el('h2', 'mia1-title', 'The rest of the toolbox.'),
    el('p', 'mia1-sub', 'Cut straight from the app. The numbers are the test member’s.'),
  );
  const grid = el('ul', 'mia1-grid');
  grid.setAttribute('role', 'list');
  TILES.forEach((tile, i) => grid.append(buildTile(tile, i, base)));
  grid.append(buildCredits(TILES.length));
  root.append(head, grid);
  el0.append(root);

  const stops = [];
  if (reducedMotion || !('IntersectionObserver' in window)) {
    root.classList.add('is-in');
  } else {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        root.classList.add('is-in');
        io.disconnect();
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.05 });
    io.observe(grid);
    stops.push(() => io.disconnect());
  }

  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (finePointer && !reducedMotion) {
    grid.querySelectorAll('.mia1-tile').forEach((tile) => stops.push(attachTilt(tile)));
  }

  return {
    destroy() {
      stops.forEach((stop) => stop());
      root.remove();
    },
  };
}

// Standalone preview (preview.html): mounts itself into the marked slot. No inline script (CSP).
const previewSlot = document.querySelector('[data-variant-preview="more-in-app-1"]');
if (previewSlot) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mount(previewSlot, { reducedMotion, base: '../../..' });
}
