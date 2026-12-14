/* Conveyor 5 of 5: Cracked steel.
   A thick dark steel band. The word HAVOC rides along it, stamped into the plates.
   Every few seconds one letter near the middle takes the app's crack hit (the crack look from
   css/havoc-motion.css: a black gap with a thin hot rim, a burst of your light, a short quake),
   splits into three shards, then reforms. The band edges catch the floodlight.

   Cheap on a phone: the belt is one CSS transform loop (translate 0 to -50% over two identical
   halves, so it never jumps). The crack is three small clipped copies of one letter moved with
   the Web Animations API, transform and opacity only, then removed. Off screen or in a hidden
   tab, the belt and the hits stop. Reduced motion: the band stands still with one letter shown
   cracked. */

export const meta = {
  key: 'conveyor',
  n: 5,
  name: 'Cracked steel',
  idea: 'A heavy steel band carries HAVOC; every few seconds one letter takes the app\'s crack hit and reforms.',
};

const P = 'v-conveyor-5';
const WORD = 'HAVOC';
const SPEED_PER_PX_OF_HEIGHT = 0.42;  // belt speed in px a second, per px of band height
const HIT_EVERY_MS = 2800;
const FIRST_HIT_MS = 1100;
const HIT_MS = 1150;                 // the whole crack: hit, split, hold, reform
const QUAKE_MS = 180;
const HIT_ZONE = [0.22, 0.78];       // only letters in this part of the screen width take a hit
const STILL_CRACK = [[52, 0], [44, 22], [57, 41], [47, 63], [55, 82], [49, 100]];
const STILL_BRANCH = { k: 2, y: 30 };

/* ---------- small helpers ---------- */
function make(tag, cls, attrs) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
  return n;
}
function svgNode(tag, attrs) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
  return n;
}
const rand = (a, b) => a + Math.random() * (b - a);
const polyCss = (pts) => 'polygon(' + pts.map(([x, y]) => x.toFixed(1) + '% ' + y.toFixed(1) + '%').join(',') + ')';
const ptsAttr = (pts) => pts.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' ');

/* ---------- the band ---------- */
function makeLetter(ch) {
  const l = make('span', P + '-l', { 'data-ch': ch });
  const g = make('span', P + '-g');
  g.textContent = ch;
  l.appendChild(g);
  return l;
}
function makeUnit(i) {
  const u = make('span', P + '-u');
  const w = make('span', P + '-w');
  [...WORD].forEach((ch) => w.appendChild(makeLetter(ch)));
  const bolt = make('span', P + '-bolt');
  bolt.style.setProperty('--turn', ((i * 47) % 180) + 'deg');
  u.append(w, bolt);
  return u;
}
function makeHalf(count) {
  const half = make('span', P + '-half');
  for (let i = 0; i < count; i += 1) half.appendChild(makeUnit(i));
  return half;
}

/* ---------- one crack ---------- */
/* a jagged line from the top edge to the bottom edge, plus a branch to the right edge */
function crackPlan() {
  const pts = [[rand(38, 62), 0]];
  [20, 40, 60, 80].forEach((y) => pts.push([rand(36, 64), y + rand(-5, 5)]));
  pts.push([rand(38, 62), 100]);
  return { pts, branch: { k: 2, y: rand(18, 46) } };
}
function shardShapes({ pts, branch }) {
  const { k, y } = branch;
  const left = [[0, 0], ...pts, [0, 100]];
  const top = [pts[0], [100, 0], [100, y], ...pts.slice(1, k + 1).reverse()];
  const low = [pts[k], [100, y], [100, 100], ...pts.slice(k + 1).reverse()];
  return [left, top, low];
}
/* where each shard goes while split: [x %, y %, turn deg] */
const SPLIT = [[-14, 3, -7], [15, -11, 9], [12, 9, -5]];

function crackSvg({ pts, branch }) {
  const svg = svgNode('svg', { class: P + '-cr', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const mid = [(pts[branch.k][0] + 100) / 2, (pts[branch.k][1] + branch.y) / 2 + 4];
  const lines = [pts, [pts[branch.k], mid, [100, branch.y]], [pts[3], [pts[3][0] - 14, pts[3][1] + 9]]];
  ['glow', 'core'].forEach((kind) => lines.forEach((line) => {
    svg.appendChild(svgNode('polyline', { class: P + '-cr-' + kind, points: ptsAttr(line), 'vector-effect': 'non-scaling-stroke' }));
  }));
  return svg;
}

function buildCrack(letter, plan) {
  const ch = letter.getAttribute('data-ch');
  const shards = shardShapes(plan).map((shape) => {
    const s = make('span', P + '-shard', { 'aria-hidden': 'true' });
    s.textContent = ch;
    s.style.clipPath = polyCss(shape);
    s.style.webkitClipPath = polyCss(shape);
    const sheen = make('span', P + '-sheen');
    sheen.textContent = ch;
    s.appendChild(sheen);
    return { s, sheen };
  });
  const burst = make('span', P + '-burst');
  const [bx, by] = plan.pts[plan.branch.k];
  burst.style.left = bx + '%';
  burst.style.top = by + '%';
  const svg = crackSvg(plan);
  letter.classList.add('is-hit');
  letter.append(...shards.map((x) => x.s), svg, burst);
  return { shards, svg, burst, parts: [...shards.map((x) => x.s), svg, burst] };
}

function clearCrack(letter, built) {
  built.parts.forEach((n) => n.remove());
  letter.classList.remove('is-hit');
}

function splitFrames([x, y, r], hold) {
  const out = `translate(${x}%, ${y}%) rotate(${r}deg)`;
  return [
    { transform: 'none', offset: 0 },
    { transform: 'none', offset: 0.07 },
    { transform: out, offset: 0.3, easing: 'cubic-bezier(.16,1,.3,1)' },
    { transform: out, offset: hold },
    { transform: 'none', offset: 1, easing: 'cubic-bezier(.65,0,.35,1)' },
  ];
}

function playCrack(letter, quakeEl) {
  const built = buildCrack(letter, crackPlan());
  const timing = { duration: HIT_MS, fill: 'both' };
  const anims = [];
  built.shards.forEach(({ s, sheen }, i) => {
    anims.push(s.animate(splitFrames(SPLIT[i], 0.62), { ...timing, easing: 'linear' }));
    anims.push(sheen.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { opacity: 0.15, offset: 0.5 }, { opacity: 0 }], timing));
  });
  anims.push(built.svg.animate([{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 0.8, offset: 0.6 }, { opacity: 0, offset: 0.92 }, { opacity: 0 }], timing));
  anims.push(built.burst.animate([
    { opacity: 0, transform: 'translate(-50%,-50%) scale(.3)' },
    { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.08 },
    { opacity: 0, transform: 'translate(-50%,-50%) scale(1.6)', offset: 0.45 },
    { opacity: 0, transform: 'translate(-50%,-50%) scale(1.6)' },
  ], timing));
  anims.push(quakeEl.animate([
    { transform: 'none' }, { transform: 'translate3d(0,3px,0)', offset: 0.2 },
    { transform: 'translate3d(0,-1.5px,0)', offset: 0.55 }, { transform: 'none' },
  ], { duration: QUAKE_MS }));
  const done = anims[0].finished.catch(() => null).then(() => clearCrack(letter, built));
  return { anims, letter, built, done };
}

function showStillCrack(letter) {
  const plan = { pts: STILL_CRACK, branch: STILL_BRANCH };
  const built = buildCrack(letter, plan);
  built.shards.forEach(({ s }, i) => {
    const [x, y, r] = SPLIT[i];
    s.style.transform = `translate(${x * 0.35}%, ${y * 0.35}%) rotate(${r * 0.35}deg)`;
  });
  built.svg.style.opacity = '0.9';
  return built;
}

/* ---------- mount ---------- */
export function mount(el, ctx = {}) {
  const reduced = Boolean(ctx.reducedMotion);
  const root = make('div', P + (reduced ? ' is-still' : ''), { role: 'separator', 'aria-label': 'HAVOC' });
  const quake = make('div', P + '-quake', { 'aria-hidden': 'true' });
  const track = make('div', P + '-track');
  const light = make('div', P + '-light', { 'aria-hidden': 'true' });
  quake.appendChild(track);
  root.append(quake, light);
  el.appendChild(root);

  const state = { count: 0, timer: 0, visible: false, live: null, lastLetter: null, destroyed: false };

  function unitWidth() {
    const probe = track.querySelector('.' + P + '-u');
    return probe ? probe.getBoundingClientRect().width : 0;
  }

  function layout() {
    if (state.destroyed) return;
    if (!track.firstChild) track.append(makeHalf(1));
    const uw = unitWidth();
    if (!uw) return;
    const need = Math.ceil(root.clientWidth / uw) + 1;
    if (need !== state.count) {
      stopHit();
      state.count = need;
      track.replaceChildren(makeHalf(need), makeHalf(need));
      track.lastChild.setAttribute('aria-hidden', 'true');
      if (reduced) showStillCrack(stillLetter());
      else setRunning();             // the rebuild stopped the hits; start them again if on screen
    }
    const speed = root.clientHeight * SPEED_PER_PX_OF_HEIGHT;
    track.style.setProperty('--' + P + '-dur', ((need * uw) / speed).toFixed(2) + 's');
  }

  function stillLetter() {
    const letters = [...track.querySelectorAll('.' + P + '-l')];
    const mid = root.getBoundingClientRect().left + root.clientWidth / 2;
    const vs = letters.filter((l) => l.getAttribute('data-ch') === 'V');
    return vs.reduce((best, l) => {
      const r = l.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - mid);
      return d < best.d ? { l, d } : best;
    }, { l: vs[0], d: Infinity }).l;
  }

  function pickLetter() {
    const box = root.getBoundingClientRect();
    const lo = box.left + box.width * HIT_ZONE[0];
    const hi = box.left + box.width * HIT_ZONE[1];
    const options = [...track.querySelectorAll('.' + P + '-l')].filter((l) => {
      if (l === state.lastLetter) return false;
      const r = l.getBoundingClientRect();
      return r.left > lo && r.right < hi;
    });
    return options.length ? options[Math.floor(Math.random() * options.length)] : null;
  }

  function hit() {
    state.timer = 0;
    if (!state.visible || document.hidden || state.destroyed) return;
    state.timer = window.setTimeout(hit, HIT_EVERY_MS);
    const letter = pickLetter();
    if (!letter) return;
    state.lastLetter = letter;
    const live = playCrack(letter, quake);
    state.live = live;
    live.done.then(() => { if (state.live === live) state.live = null; });
  }

  function stopHit() {
    if (state.timer) window.clearTimeout(state.timer);
    state.timer = 0;
    if (state.live) {
      state.live.anims.forEach((a) => a.cancel());
      clearCrack(state.live.letter, state.live.built);
      state.live = null;
    }
  }

  function setRunning() {
    const run = state.visible && !document.hidden && !reduced;
    root.classList.toggle('is-paused', !run);
    if (!run) { stopHit(); return; }
    if (!state.timer) state.timer = window.setTimeout(hit, FIRST_HIT_MS);
  }

  const io = new IntersectionObserver((entries) => {
    state.visible = entries[entries.length - 1].isIntersecting;
    setRunning();
  });
  const ro = new ResizeObserver(() => layout());
  const onVis = () => setRunning();

  layout();
  io.observe(root);
  ro.observe(root);
  document.addEventListener('visibilitychange', onVis);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { state.count = 0; layout(); }).catch(() => null);
  }

  return {
    destroy() {
      state.destroyed = true;
      stopHit();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      root.remove();
    },
  };
}

/* standalone preview only: preview.html has this hook; the real site does not */
const previewEl = document.querySelector('[data-v-preview="conveyor-5"]');
if (previewEl) {
  const still = new URLSearchParams(location.search).has('still');
  const reducedMotion = still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  mount(previewEl, { reducedMotion, base: '../../..' });
}
