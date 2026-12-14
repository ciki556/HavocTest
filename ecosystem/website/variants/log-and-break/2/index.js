// log-and-break, design 2: Pinned phone.
// One phone stays pinned (sticky) while three short lines scroll past it. The screen follows the
// line in front: today's Push day, then logging a bench set, then the records, where the real
// HAVOC crack plays and lands on "New personal best, 100 kg".
//
// Sources (all real):
//   assets/screens/workout.webp          Push, day 1 of 4, about 36 min, 6 exercises, +8 RP, swap icon
//   assets/screens/workout-logging.webp  Barbell Bench Press 75 kg x 7, last time 22/10, set 1 of 2, Tick
//   frames/crack-01..11.webp             captured with zz-part3-tools/chrome.py from
//     html/zz-violet-workout.html: the profile's records (profile-tall.webp, Back Squat 100 kg x 4,
//     26/10) shown full screen, then the app's own HavocCrack.play({kind:'pb'}) with the words
//     workout.js gives a squat best ("Back Squat, 4 reps", "100 kg"), shot at 60, 200, 330, 600,
//     750, 900, 1050, 1150, 1250, 1400 and 2400 ms. No app code is imported here.
//   The crack is only for a personal best, a rank up and a duel won (js/workout.js, js/duels.js).

export const meta = Object.freeze({
  key: 'log-and-break',
  n: 2,
  name: 'Pinned phone',
  idea: 'The phone stays pinned (right on desktop, top on phones) while three short lines scroll '
    + 'past with a rail that fills. Line 1 shows the Push day, line 2 logging a bench set with the '
    + 'tick ringed, line 3 the records screen, where the real crack (captured frames) breaks it '
    + 'and lands on New personal best 100 kg. Replay button; reduced motion shows the last frame.',
});

const CRACK_TIMES_MS = [0, 140, 270, 540, 690, 840, 990, 1090, 1190, 1340, 2340];
const CRACK_HOLD_MS = 650;        // the clean record shows this long before it breaks
const CRACK_FADE_MAX_MS = 170;    // each captured frame fades over the one before, at most this long
const IMPACT_FRAME = 1;           // the frame with the first hit: the phone gives a small jolt
const SWAP_MS = 520;
const RING_DELAY_MS = 380;
const BAND_PHONE = 0.7;           // a line is "in front" once its top passes 70% of the screen
const BAND_DESK = 0.5;
const DESK_QUERY = '(min-width: 860px)';
const EASE = 'cubic-bezier(.16, 1, .3, 1)';

const STEPS = Object.freeze([
  {
    kicker: 'Your plan',
    title: 'Today is ready',
    text: [['b', 'Push, day 1 of 4.'], ' Six exercises, about 36 minutes, all from your plan. Not a fan of one? Swap it.'],
    facts: [['6 exercises'], ['About 36 min'], ['', '+8 RP']],
    screen: 'workout',
    label: 'App screen: Push, day 1 of 4. About 36 minutes, 6 exercises, plus 8 RP.',
    rings: [{ x: 80.5, y: 47.2, wide: true }, { x: 87, y: 73.4 }],
  },
  {
    kicker: 'Logging',
    title: 'Tick it. It’s saved.',
    text: ['Last time’s numbers are already in: ', ['b', 'bench press, 75 kg × 7.'],
      ' Change them or just tick. Every set is saved the moment you tick it.'],
    facts: [['Set 1 of 2'], ['Filled in from 22/10'], ['Finish: ', '+8 RP']],
    screen: 'logging',
    label: 'App screen: Barbell Bench Press, set 1 of 2, 75 kg by 7 filled in from last time.',
    rings: [{ x: 87, y: 60.6 }, { x: 83.7, y: 95.3, wide: true }],
  },
  {
    kicker: 'Personal best',
    title: 'Beat it. The screen breaks.',
    text: ['A new record cracks the whole screen. ', ['b', 'Back squat, 100 kg × 4.'],
      ' It only breaks for three things: a new personal best, a rank up, a duel won.'],
    facts: [['', 'PB'], ['Rank up'], ['Duel won']],
    screen: 'crack',
    label: 'App screen: personal records, Back Squat 100 kg by 4. The screen cracks: New personal best, 100 kg.',
    rings: [],
  },
]);

/* ---------- building ---------- */
function h(tag, cls, kids) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  (kids || []).forEach((kid) => node.append(kid));
  return node;
}
function rich(parts) {
  return parts.map((p) => (typeof p === 'string' ? p : h(p[0], '', [p[1]])));
}
function fact([plain, hot]) {
  const li = h('li', '', plain ? [plain] : []);
  if (hot) li.append(h('em', '', [hot]));
  return li;
}

function buildStep(step, i) {
  const li = h('li', 'lb2-step', [h('div', 'lb2-step-in', [
    h('i', 'lb2-dot'),
    h('p', 'lb2-step-k', [`0${i + 1} · ${step.kicker}`]),
    h('h3', '', [step.title]),
    h('p', '', rich(step.text)),
    h('ul', 'lb2-facts', step.facts.map(fact)),
  ])]);
  li.querySelector('.lb2-dot').setAttribute('aria-hidden', 'true');
  return li;
}

function buildScreen(src, cls) {
  const img = h('img', cls);
  img.alt = '';
  img.decoding = 'async';
  img.loading = 'lazy';
  img.width = 1170;
  img.height = 2532;
  img.src = src;
  return img;
}

function buildPhone(base) {
  const screens = {
    workout: buildScreen(`${base}/assets/screens/workout.webp`, 'lb2-screen'),
    logging: buildScreen(`${base}/assets/screens/workout-logging.webp`, 'lb2-screen'),
  };
  const frames = CRACK_TIMES_MS.map((_, i) => {
    const img = h('img', 'lb2-frame');
    img.alt = '';
    img.decoding = 'async';
    img.width = 780;
    img.height = 1688;
    img.dataset.src = new URL(`./frames/crack-${String(i + 1).padStart(2, '0')}.webp`, import.meta.url).href;
    return img;
  });
  const film = h('div', 'lb2-film', frames);
  const rings = STEPS.map((step) => step.rings.map((r) => {
    const ring = h('i', r.wide ? 'lb2-ring is-wide' : 'lb2-ring');
    ring.style.left = `${r.x}%`;
    ring.style.top = `${r.y}%`;
    return ring;
  }));
  const glass = h('div', 'lb2-glass', [screens.workout, screens.logging, film, ...rings.flat()]);
  const phone = h('div', 'lb2-phone', [glass, h('i', 'lb2-island')]);
  phone.setAttribute('role', 'img');
  return { phone, screens: { ...screens, crack: film }, frames, film, rings };
}

function buildReplay() {
  const btn = h('button', 'lb2-replay');
  btn.type = 'button';
  btn.hidden = true;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M3 1.5v9l7.5-4.5z');
  svg.append(path);
  btn.append(svg, 'Play the crack again');
  return btn;
}

function build(el, base) {
  const titleId = `lb2-title-${Math.random().toString(36).slice(2, 8)}`;
  const kicker = h('p', 'lb2-kicker', [h('span', 'lb2-num', ['01']), h('i'), 'Workouts']);
  const title = h('h2', 'lb2-title', ['Log it. ', h('span', '', ['Break it.'])]);
  title.id = titleId;
  const parts = buildPhone(base);
  const replay = buildReplay();
  const pin = h('div', 'lb2-pin', [parts.phone, h('div', 'lb2-under', [h('p', 'lb2-cap', ['Real app screens · test member Alex Mora']), replay])]);
  const fill = h('i');
  const rail = h('span', 'lb2-rail', [fill]);
  rail.setAttribute('aria-hidden', 'true');
  const steps = STEPS.map(buildStep);
  const list = h('ol', 'lb2-steps', [rail, ...steps]);
  el.classList.add('v-log-and-break-2');
  el.setAttribute('aria-labelledby', titleId);
  el.append(h('header', 'lb2-head', [kicker, title]), h('div', 'lb2-body', [pin, list]));
  return { ...parts, replay, fill, list, steps };
}

/* ---------- motion ---------- */
function makeCrack(ui, reduced) {
  let timers = [];
  let anims = [];
  let loaded = null;

  const clear = () => {
    timers.forEach(clearTimeout);
    anims.forEach((a) => a.cancel());
    timers = [];
    anims = [];
  };
  const show = (upTo) => ui.frames.forEach((f, i) => f.classList.toggle('is-shown', i <= upTo));

  function load() {
    if (!loaded) {
      loaded = Promise.all(ui.frames.map((f) => {
        f.src = f.dataset.src;
        return f.decode().catch(() => null);
      }));
    }
    return loaded;
  }

  function frameIn(i) {
    const gap = i > 0 ? CRACK_TIMES_MS[i] - CRACK_TIMES_MS[i - 1] : 0;
    ui.frames[i].classList.add('is-shown');
    anims.push(ui.frames[i].animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: Math.min(gap, CRACK_FADE_MAX_MS), easing: 'linear', fill: 'backwards' }));
    if (i === IMPACT_FRAME) {
      anims.push(ui.phone.animate([
        { transform: 'none' }, { transform: 'translate3d(-4px, 2px, 0) rotate(-.6deg)' },
        { transform: 'translate3d(3px, -2px, 0) rotate(.4deg)' }, { transform: 'none' },
      ], { duration: 260, easing: 'ease-out' }));
    }
  }

  return {
    load,
    reset() { clear(); show(0); },
    finish() { clear(); show(ui.frames.length - 1); },
    play() {
      clear();
      show(0);
      if (reduced) { load().then(() => show(ui.frames.length - 1)); return; }
      load().then(() => {
        CRACK_TIMES_MS.forEach((t, i) => {
          if (i > 0) timers.push(setTimeout(() => frameIn(i), CRACK_HOLD_MS + t));
        });
      });
    },
    destroy: clear,
  };
}

function makeRings(ui, reduced) {
  let anims = [];
  return {
    show(index) {
      anims.forEach((a) => a.cancel());
      anims = [];
      ui.rings[index].forEach((ring, k) => {
        if (reduced) {
          anims.push(ring.animate([{ opacity: 1, transform: 'none' }], { duration: 0, fill: 'forwards' }));
          return;
        }
        anims.push(ring.animate([
          { opacity: 0, transform: 'scale(1.6)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.35 },
          { opacity: 1, transform: 'scale(1.08)', offset: 0.6 },
          { opacity: 1, transform: 'scale(1)' },
        ], { duration: 1400, delay: RING_DELAY_MS + k * 220, easing: EASE, fill: 'both' }));
      });
    },
    destroy() { anims.forEach((a) => a.cancel()); },
  };
}

function makeScreens(ui, reduced) {
  let current = null;
  let anim = null;
  return {
    show(name) {
      if (name === current) return;
      const prev = current ? ui.screens[current] : null;
      const next = ui.screens[name];
      if (anim) anim.finish();
      current = name;
      next.classList.add('is-on');
      if (!prev || reduced) {
        if (prev) prev.classList.remove('is-on');
        return;
      }
      next.style.zIndex = '3';
      anim = next.animate([
        { opacity: 0, transform: 'translate3d(0, 4%, 0) scale(.98)' },
        { opacity: 1, transform: 'none' },
      ], { duration: SWAP_MS, easing: EASE });
      anim.onfinish = () => { prev.classList.remove('is-on'); next.style.zIndex = ''; anim = null; };
      anim.oncancel = anim.onfinish;
    },
    destroy() { if (anim) anim.cancel(); },
  };
}

/* ---------- which line is in front ---------- */
function frontIndex(steps, band) {
  let found = 0;
  steps.forEach((s, i) => { if (s.getBoundingClientRect().top <= band) found = i; });
  return found;
}
function railProgress(list, band) {
  const r = list.getBoundingClientRect();
  return Math.min(1, Math.max(0, (band - r.top) / Math.max(1, r.height)));
}

export function mount(el, ctx = {}) {
  const reduced = Boolean(ctx.reducedMotion);
  const base = ctx.base || '../../..';
  const ui = build(el, base);
  const desk = window.matchMedia(DESK_QUERY);
  const crack = makeCrack(ui, reduced);
  const rings = makeRings(ui, reduced);
  const screens = makeScreens(ui, reduced);
  let front = -1;
  let frame = 0;
  let inView = false;

  function setFront(i) {
    if (i === front) return;
    front = i;
    ui.steps.forEach((s, k) => {
      s.classList.toggle('is-front', k === i);
      s.classList.toggle('is-past', k < i);
    });
    screens.show(STEPS[i].screen);
    ui.phone.setAttribute('aria-label', STEPS[i].label);
    rings.show(i);
    const onCrack = STEPS[i].screen === 'crack';
    ui.replay.hidden = !onCrack || reduced;
    if (onCrack) crack.play(); else crack.reset();
  }

  function update() {
    frame = 0;
    const band = window.innerHeight * (desk.matches ? BAND_DESK : BAND_PHONE);
    setFront(frontIndex(ui.steps, band));
    ui.fill.style.transform = `scaleY(${railProgress(ui.list, band).toFixed(4)})`;
  }
  const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };

  // scroll work only while the block is on screen; frames start loading a screen early
  const near = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { crack.load(); near.disconnect(); }
  }, { rootMargin: '100% 0px' });
  near.observe(el);
  const seen = new IntersectionObserver((entries) => {
    const now = entries[entries.length - 1].isIntersecting;
    if (now === inView) return;
    inView = now;
    if (inView) {
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll);
      update();
    } else {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (front >= 0 && STEPS[front].screen === 'crack') crack.finish();   // never run off screen
    }
  });
  seen.observe(el);

  const onReplay = () => crack.play();
  ui.replay.addEventListener('click', onReplay);
  setFront(0);

  return {
    destroy() {
      near.disconnect();
      seen.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
      ui.replay.removeEventListener('click', onReplay);
      crack.destroy();
      rings.destroy();
      screens.destroy();
      el.replaceChildren();
      el.classList.remove('v-log-and-break-2');
      el.removeAttribute('aria-labelledby');
    },
  };
}

// Standalone preview (preview.html): mounts itself into the marked slot. No inline script (CSP).
const previewSlot = document.querySelector('[data-variant-preview="log-and-break-2"]');
if (previewSlot) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mount(previewSlot, { reducedMotion, base: '../../..' });
}
