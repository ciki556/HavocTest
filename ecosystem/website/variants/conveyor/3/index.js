// Conveyor 3: "Floodlight marquee".
// A huge outlined HAVOC band. A lamp sits in the middle; letters inside its cone are
// filled amber. The band runs on its own, speeds up with page scroll and turns around
// when the page is scrolled up. Still frame (one lit HAVOC, centred) for reduced motion.

export const meta = {
  key: 'conveyor',
  n: 3,
  name: 'Floodlight marquee',
  idea: 'Outlined HAVOC runs under a lamp; letters fill amber in the cone. Scroll faster, it runs faster; scroll up, it runs back.',
};

const WORD = 'HAVOC';
const BASE_SPEED_PER_PX = 0.55;   // idle speed in px/s per px of band height
const SCROLL_PUSH = 0.4;          // how much page scroll speed adds to the band
const MAX_SPEED_X = 12;           // cap: times the idle speed
const EASE_RATE = 6;              // how fast the band catches its target speed (1/s)
const SCROLL_DECAY = 5;           // how fast a scroll push fades (1/s)
const MAX_SKEW_DEG = 10;
const FAST_X = 3;                 // above this many times idle speed the cone brightens
const MAX_DT = 0.05;              // clamp long frames (tab switch, jank)

function unitNode() {
  const frag = document.createDocumentFragment();
  const word = document.createElement('span');
  word.className = 'v-c3-word';
  word.textContent = WORD;
  const dot = document.createElement('i');
  dot.className = 'v-c3-dot';
  frag.append(word, dot);
  return frag;
}

function buildRow(lit) {
  const row = document.createElement('div');
  row.className = lit ? 'v-c3-row is-lit' : 'v-c3-row';
  row.setAttribute('aria-hidden', 'true');
  const track = document.createElement('div');
  track.className = 'v-c3-track';
  row.append(track);
  return { row, track };
}

function fillTrack(track, units) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < units; i += 1) frag.append(unitNode());
  track.replaceChildren(frag);
}

const wrap = (value, size) => ((value % size) + size) % size;
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const cls = 'v-conveyor-3';
  el.classList.add(cls);
  el.setAttribute('aria-label', WORD);

  const sr = document.createElement('span');
  sr.className = 'v-c3-sr';
  sr.textContent = WORD;
  const cone = document.createElement('i');
  cone.className = 'v-c3-cone';
  cone.setAttribute('aria-hidden', 'true');
  const head = document.createElement('i');
  head.className = 'v-c3-head';
  head.setAttribute('aria-hidden', 'true');
  const dim = buildRow(false);
  const lit = buildRow(true);
  el.replaceChildren(sr, cone, dim.row, lit.row, head);
  const tracks = [dim.track, lit.track];

  const state = {
    setWidth: 0, offset: 0, speed: 0, base: 0, dir: 1,
    scrollVel: 0, lastY: window.scrollY, lastScrollT: performance.now(),
    visible: false, raf: 0, lastT: 0, fast: false, destroyed: false,
  };

  function paint(skew) {
    const x = -wrap(state.offset, state.setWidth || 1);
    const t = `translate3d(${x.toFixed(2)}px,0,0) skewX(${skew.toFixed(2)}deg)`;
    tracks[0].style.transform = t;
    tracks[1].style.transform = t;
  }

  // Measure one HAVOC unit, then fill each track with two copies of a set that is
  // wider than the band, so shifting by one set width is a seamless loop.
  function layout() {
    fillTrack(dim.track, 1);
    const unitW = dim.track.getBoundingClientRect().width;
    const bandW = el.clientWidth;
    if (!unitW || !bandW) return;
    const perSet = Math.ceil(bandW / unitW) + 1;
    fillTrack(dim.track, perSet * 2);
    fillTrack(lit.track, perSet * 2);
    state.setWidth = perSet * unitW;
    state.base = el.clientHeight * BASE_SPEED_PER_PX;
    // Start with one HAVOC centred under the lamp.
    const word = dim.track.children[2];
    const centre = word.offsetLeft + word.offsetWidth / 2;
    state.offset = wrap(centre - bandW / 2, state.setWidth);
    paint(0);
  }

  function onScroll() {
    const now = performance.now();
    const y = window.scrollY;
    const dt = Math.max((now - state.lastScrollT) / 1000, 1 / 120);
    const dy = y - state.lastY;
    state.lastY = y;
    state.lastScrollT = now;
    if (dy !== 0) state.dir = dy > 0 ? 1 : -1;
    // keep the strongest recent push, so a flick is felt even with sparse events
    const vel = dy / dt;
    if (Math.abs(vel) > Math.abs(state.scrollVel) || Math.sign(vel) !== Math.sign(state.scrollVel)) {
      state.scrollVel = vel;
    }
  }

  function frame(now) {
    state.raf = 0;
    if (!state.visible || state.destroyed) return;
    const dt = Math.min((now - (state.lastT || now)) / 1000, MAX_DT);
    state.lastT = now;
    const idle = state.base * state.dir;
    const cap = state.base * MAX_SPEED_X;
    const target = clamp(idle + state.scrollVel * SCROLL_PUSH, -cap, cap);
    state.speed += (target - state.speed) * Math.min(1, dt * EASE_RATE);
    state.scrollVel *= Math.exp(-dt * SCROLL_DECAY);
    state.offset = wrap(state.offset + state.speed * dt, state.setWidth || 1);

    const extra = (state.speed - idle) / (cap || 1);
    paint(clamp(-extra * MAX_SKEW_DEG * 1.6, -MAX_SKEW_DEG, MAX_SKEW_DEG));

    const fast = Math.abs(state.speed) > state.base * FAST_X;
    if (fast !== state.fast) {
      state.fast = fast;
      el.classList.toggle('is-fast', fast);
    }
    state.raf = requestAnimationFrame(frame);
  }

  function start() {
    if (reducedMotion || state.raf || !state.visible || document.hidden) return;
    state.lastT = 0;
    state.raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  let relayoutQueued = 0;
  const relayout = () => {
    if (relayoutQueued) return;
    relayoutQueued = requestAnimationFrame(() => { relayoutQueued = 0; if (!state.destroyed) layout(); });
  };

  layout();
  const resizeObs = new ResizeObserver(relayout);
  resizeObs.observe(el);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout).catch(() => {});

  const onVisibility = () => (document.hidden ? stop() : start());
  let io = null;
  if (!reducedMotion) {
    io = new IntersectionObserver((entries) => {
      state.visible = entries.some((e) => e.isIntersecting);
      if (state.visible) start(); else stop();
    });
    io.observe(el);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
  }

  return {
    destroy() {
      state.destroyed = true;
      stop();
      if (relayoutQueued) cancelAnimationFrame(relayoutQueued);
      resizeObs.disconnect();
      if (io) io.disconnect();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      el.replaceChildren();
      el.classList.remove(cls, 'is-fast');
      el.removeAttribute('aria-label');
    },
  };
}

// Standalone preview: preview.html marks its section with data-v-preview.
// In the real site no element carries this, so nothing happens on import.
const previewHost = typeof document !== 'undefined' && document.querySelector('[data-v-preview="conveyor-3"]');
if (previewHost) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || new URLSearchParams(location.search).has('still');
  mount(previewHost, { reducedMotion: reduce, base: '../../..' });
}
