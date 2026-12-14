// Conveyor 2: Hazard tape. Two diagonal tape bands cross like a fight-night barrier.
// The amber band (you) carries HAVOC with flame and rank glyphs and runs left;
// the blue band (them) carries the real rank ladder from js/ranks.js and runs right.
// Each track holds two identical halves and slides by exactly -50%, so the loop never jumps.

export const meta = {
  key: 'conveyor',
  n: 2,
  name: 'Hazard tape',
  idea: 'Two crossing tape bands, amber and blue, run in opposite directions: HAVOC with flame and rank marks on one, the real rank ladder on the other.',
};

// The nine ranks a member can hold (js/ranks.js; Olympian is a place, not a rank).
const RANK_LADDER = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Universal'];
const SPEED_PX_PER_S = 60;
const RESIZE_DEBOUNCE_MS = 150;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CLS = 'v-conveyor-2';

const FLAME_PATH = 'M12 2c1 3.4 4.6 5.6 4.6 10.2A4.6 4.6 0 0 1 12 17a4.6 4.6 0 0 1-4.6-4.8c0-2 1-3.4 2.2-4.4.1 1.7.9 2.8 2 3.3C11.2 8.4 11.3 5 12 2z';
const RANK_PATH = 'M12 2l7 3v6.2c0 4.4-3 8-7 10.8-4-2.8-7-6.4-7-10.8V5l7-3zm0 5.2l-3.6 3.6L12 14.4l3.6-3.6L12 7.2z';

function glyph(path, kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `${CLS}__glyph ${CLS}__glyph--${kind}`);
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  p.setAttribute('fill-rule', 'evenodd');
  svg.appendChild(p);
  return svg;
}

function word(text, extra) {
  const span = document.createElement('span');
  span.className = `${CLS}__word${extra ? ` ${CLS}__word--${extra}` : ''}`;
  span.textContent = text;
  return span;
}

// One repeating unit of each band.
function amberUnit() {
  const unit = document.createElement('span');
  unit.className = `${CLS}__unit`;
  unit.append(word('HAVOC'), glyph(FLAME_PATH, 'flame'), word('HAVOC'), glyph(RANK_PATH, 'rank'));
  return unit;
}

function blueUnit() {
  const unit = document.createElement('span');
  unit.className = `${CLS}__unit`;
  RANK_LADDER.forEach((rank) => {
    unit.append(word(rank, 'rank'), glyph(RANK_PATH, 'rank'));
  });
  unit.append(word('HAVOC'), glyph(FLAME_PATH, 'flame'));
  return unit;
}

function makeBand(tone, makeUnit) {
  const band = document.createElement('div');
  band.className = `${CLS}__band ${CLS}__band--${tone}`;
  const track = document.createElement('div');
  track.className = `${CLS}__track`;
  band.appendChild(track);
  return { band, track, makeUnit };
}

// Fill one half with enough units to cover the band, then copy it once.
function fillTrack({ band, track, makeUnit }) {
  track.replaceChildren();
  const half = document.createElement('div');
  half.className = `${CLS}__half`;
  half.appendChild(makeUnit());
  track.appendChild(half);
  const unitWidth = half.firstChild.offsetWidth || 1;
  const needed = Math.max(1, Math.ceil(band.offsetWidth / unitWidth));
  for (let i = 1; i < needed; i += 1) half.appendChild(makeUnit());
  const copy = half.cloneNode(true);
  track.appendChild(copy);
  const halfWidth = unitWidth * needed;
  track.style.setProperty('--dur', `${(halfWidth / SPEED_PX_PER_S).toFixed(2)}s`);
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  el.classList.add(CLS);
  if (reducedMotion) el.classList.add(`${CLS}--still`);

  const stage = document.createElement('div');
  stage.className = `${CLS}__stage`;
  stage.setAttribute('aria-hidden', 'true');
  const label = document.createElement('p');
  label.className = 'sr-only';
  label.textContent = 'HAVOC';

  const blue = makeBand('them', blueUnit);
  const amber = makeBand('you', amberUnit);
  stage.append(blue.band, amber.band);
  el.replaceChildren(label, stage);

  const bands = [blue, amber];
  const build = () => bands.forEach(fillTrack);
  build();

  let destroyed = false;
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { if (!destroyed) build(); }).catch(() => {});
  }

  let resizeTimer = 0;
  let lastWidth = el.getBoundingClientRect().width;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const width = el.getBoundingClientRect().width;
      if (Math.abs(width - lastWidth) < 1) return;
      lastWidth = width;
      build();
    }, RESIZE_DEBOUNCE_MS);
  };
  window.addEventListener('resize', onResize, { passive: true });

  let observer = null;
  if (!reducedMotion && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => el.classList.toggle(`${CLS}--running`, entry.isIntersecting));
    }, { rootMargin: '80px 0px' });
    observer.observe(el);
  } else if (!reducedMotion) {
    el.classList.add(`${CLS}--running`);
  }

  return {
    destroy() {
      destroyed = true;
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      if (observer) observer.disconnect();
      el.classList.remove(CLS, `${CLS}--still`, `${CLS}--running`);
      el.replaceChildren();
    },
  };
}
