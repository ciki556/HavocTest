// More in the app, design 3: "Shelf".
// A sideways row of small phones standing on a lit shelf. Swipe on a phone (scroll snap),
// arrow buttons and a counter on desktop. The phone nearest the start is "on": it sits in
// the lamp and its glass catches one sweep of light. Phones slide in from the right once.
// Every screen is a real app capture (test member Alex Mora); every number is read off it.
// Only transform and opacity animate. Nothing runs while the shelf is off screen.

export const meta = {
  key: 'more-in-app',
  n: 3,
  name: 'Shelf',
  idea: 'A sideways scroll-snap shelf of small real-screen phones with labels: swipe on a phone, arrows and a counter on desktop, the front phone sits in the lamp.',
};

const ROOT = 'v-more-in-app-3';
const SCREEN_W = 1170;            // every capture is 390 x 844 at scale 3
const SCREEN_H = 2532;
const ENTER_STAGGER_MS = 70;      // gap between phones sliding in
const ENTER_MAX_STAGGERED = 6;    // later phones are off screen anyway, they come in together
const MOBILE_QUERY = '(max-width: 767px)';

// Read off the screens in assets/screens/ (see notes.json there).
const SHELF = Object.freeze([
  Object.freeze({
    file: 'exercises.webp', group: 'Exercise forms', title: 'Every exercise',
    big: '1,328', unit: 'exercises',
    line: 'Search by name or pick a body part.',
    alt: 'Exercise forms screen: a search box, body part chips and the list of all 1,328 exercises.',
  }),
  Object.freeze({
    file: 'exercise-form.webp', group: 'Exercise forms', title: 'How to do it',
    big: '2', unit: 'photos, start and end',
    line: 'Then the steps, one short line each.',
    alt: 'Barbell Bench Press form: muscles, a photo with Start and End buttons, and numbered steps.',
  }),
  Object.freeze({
    file: 'workout.webp', group: 'Plans', title: 'Your week',
    big: '4', unit: 'days a week',
    line: 'Answer a few questions, get a training week. Swap any exercise.',
    alt: 'Workout screen for Push: about 36 minutes, 6 exercises, the week, and each exercise with a swap button.',
  }),
  Object.freeze({
    file: 'builder.webp', group: 'Plans', title: 'Build your own',
    big: '2 to 6', unit: 'days',
    line: 'Pick the exercises for each day, or start from a preset.',
    alt: 'Workout builder: days a week from 2 to 6, session 1 set to Push with 6 exercises.',
  }),
  Object.freeze({
    file: 'food-plan.webp', group: 'Food plan', title: 'A day of food',
    big: '3,140', unit: 'kcal, 165 g protein',
    line: 'The test member’s day. Day, Week and Shopping list.',
    alt: 'Food plan: 3,140 kcal and 165 g protein a day, breakfast with Start cooking, and Day, Week, Shopping list tabs.',
  }),
  Object.freeze({
    file: 'cook-mode.webp', group: 'Food plan', title: 'Cook mode',
    big: '1 of 5', unit: 'steps',
    line: 'One step at a time, with what you need for it.',
    alt: 'Cook mode: step 1 of 5 with the ingredients for this step and a Next step button.',
  }),
  Object.freeze({
    file: 'calendar.webp', group: 'Calendar', title: 'Your week by day',
    big: '82', unit: 'kg weigh-in',
    line: 'Done, missed and rest days. Move a missed session.',
    alt: 'Calendar: Monday Legs done, Tuesday Pull missed, Wednesday rest day with a weigh-in of 82 kg.',
  }),
  Object.freeze({
    file: 'achievements.webp', group: 'Achievements', title: 'Badges',
    big: '22', unit: 'to earn',
    line: 'Streaks and milestones. Badges only, no points.',
    alt: 'Achievements: next up Hundred days, 2 of 22 earned, and the ones still to earn.',
  }),
]);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');

function itemHtml(item, i, base) {
  return `
    <li class="mi3-item" data-i="${i}">
      <figure class="mi3-fig">
        <div class="mi3-phone">
          <div class="mi3-glass">
            <img class="mi3-shot" src="${esc(base)}/assets/screens/${esc(item.file)}" alt="${esc(item.alt)}"
              width="${SCREEN_W}" height="${SCREEN_H}" loading="lazy" decoding="async" draggable="false">
            <span class="mi3-sheen" aria-hidden="true"></span>
          </div>
        </div>
        <figcaption class="mi3-cap">
          <span class="mi3-group">${esc(item.group)}</span>
          <span class="mi3-title">${esc(item.title)}</span>
          <span class="mi3-stat"><b class="mi3-big">${esc(item.big)}</b> <span class="mi3-unit">${esc(item.unit)}</span></span>
          <span class="mi3-line">${esc(item.line)}</span>
        </figcaption>
      </figure>
    </li>`;
}

function shellHtml(base) {
  const total = SHELF.length;
  return `
    <div class="${ROOT}">
      <header class="mi3-head">
        <div class="mi3-copy">
          <p class="mi3-kicker">More in the app</p>
          <h2 class="mi3-h">The rest of the toolbox</h2>
          <p class="mi3-lede">Forms, plans, food, a calendar and badges. Real screens, a made-up test member.</p>
        </div>
        <div class="mi3-ctrl">
          <p class="mi3-count" aria-live="polite"><b class="mi3-now">01</b><span class="mi3-of"> / ${pad2(total)}</span></p>
          <button class="mi3-arrow mi3-prev" type="button" aria-label="Previous screen" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
          </button>
          <button class="mi3-arrow mi3-next" type="button" aria-label="Next screen">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
          </button>
        </div>
      </header>
      <div class="mi3-stage">
        <ol class="mi3-track" tabindex="0" aria-label="App screens, scroll sideways">
          ${SHELF.map((item, i) => itemHtml(item, i, base)).join('')}
        </ol>
        <div class="mi3-ledge" aria-hidden="true"></div>
      </div>
      <div class="mi3-rail" aria-hidden="true"><span class="mi3-rail-fill"></span></div>
      <p class="mi3-swipe" aria-hidden="true">Swipe the shelf</p>
      <p class="mi3-credits">
        Exercise photos: free-exercise-db (public domain). Exercise data: exercises-dataset (MIT).
        Recipes adapted from UniTools World Recipes (CC BY-SA 4.0), some are HAVOC's own.
      </p>
    </div>`;
}

// Which phone is nearest the start of the track (the snap point).
function nearestIndex(track, items) {
  const start = track.getBoundingClientRect().left + parseFloat(getComputedStyle(track).scrollPaddingLeft || '0');
  let best = 0;
  let bestDist = Infinity;
  items.forEach((item, i) => {
    const dist = Math.abs(item.getBoundingClientRect().left - start);
    if (dist < bestDist) { bestDist = dist; best = i; }
  });
  return best;
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const base = ctx.base || '.';
  el.innerHTML = shellHtml(base);

  const root = el.querySelector(`.${ROOT}`);
  const track = root.querySelector('.mi3-track');
  const items = Array.from(root.querySelectorAll('.mi3-item'));
  const prev = root.querySelector('.mi3-prev');
  const next = root.querySelector('.mi3-next');
  const now = root.querySelector('.mi3-now');
  const fill = root.querySelector('.mi3-rail-fill');
  const mobile = window.matchMedia(MOBILE_QUERY);
  if (reducedMotion) root.classList.add('is-still');
  // Set through the CSSOM: the site's CSP blocks style attributes written as HTML.
  items.forEach((item, i) => {
    item.style.setProperty('--mi3-delay', `${Math.min(i, ENTER_MAX_STAGGERED) * ENTER_STAGGER_MS}ms`);
  });

  let active = -1;
  let frame = 0;

  function setActive(i) {
    if (i === active) return;
    if (active >= 0) items[active].classList.remove('is-on');
    active = i;
    items[i].classList.add('is-on');
    now.textContent = pad2(i + 1);
  }

  function update() {
    frame = 0;
    const max = track.scrollWidth - track.clientWidth;
    const progress = max > 0 ? track.scrollLeft / max : 0;
    // The fill is a quarter of the rail and slides along it.
    fill.style.transform = `translateX(${(progress * 300).toFixed(2)}%)`;
    prev.disabled = track.scrollLeft <= 2;
    next.disabled = track.scrollLeft >= max - 2;
    // At the far end the last phones cannot reach the snap point: count the last one as on.
    setActive(track.scrollLeft >= max - 2 ? items.length - 1 : nearestIndex(track, items));
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

  function stepSize() {
    const a = items[0].getBoundingClientRect();
    const b = items[1] ? items[1].getBoundingClientRect() : a;
    const pitch = Math.max(1, b.left - a.left);
    // On a phone one at a time; on a wide screen move by what is fully in view, less one.
    const inView = Math.max(1, Math.floor(track.clientWidth / pitch) - 1);
    return pitch * (mobile.matches ? 1 : inView);
  }
  const go = (dir) => track.scrollBy({ left: dir * stepSize(), behavior: reducedMotion ? 'auto' : 'smooth' });
  const onPrev = () => go(-1);
  const onNext = () => go(1);

  // A tap on a phone that is not the front one brings it to the front.
  function onClick(e) {
    const item = e.target.closest('.mi3-item');
    if (!item) return;
    const i = Number(item.dataset.i);
    if (i === active) return;
    const delta = item.getBoundingClientRect().left - items[active].getBoundingClientRect().left;
    track.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' });
  }

  // Slide in once, and run the sheen and lamp only while the shelf is on screen.
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      root.classList.toggle('is-live', entry.isIntersecting);
      if (entry.isIntersecting) root.classList.add('is-in');
    });
  }, { threshold: 0.18 });
  seen.observe(root);

  track.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  track.addEventListener('click', onClick);
  prev.addEventListener('click', onPrev);
  next.addEventListener('click', onNext);
  update();

  return {
    destroy() {
      seen.disconnect();
      if (frame) cancelAnimationFrame(frame);
      track.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      track.removeEventListener('click', onClick);
      prev.removeEventListener('click', onPrev);
      next.removeEventListener('click', onNext);
      el.innerHTML = '';
    },
  };
}
