// Starts the site. The CSS phone shows at once; the 3D phone loads after and fades in over it.
//
// Address options (for testing and store pictures):
//   ?chapter=duels   open on a chapter (ranked, workout, duels, profile, home, stat-builder)
//   ?still=1         freeze all motion
//   ?flat=1          use the CSS phone even when WebGL works
//   ?yaw=180         hold the 3D phone at an angle in degrees (to check the back)
//   ?force3d=1       keep the 3D phone even if it runs slowly

import { CONFIG } from './config.js';
import { CHAPTERS } from './chapters.js';
import { createReel } from './reel.js';
import { createCssPhone } from './phone-css.js';
import { renderDownload, renderLegal, setupContact } from './ui.js';
import { createIntro } from './intro.js';
import { createVariants } from './variants.js';

// The phone waits this long for the 3D view before it slides in as the CSS phone.
const INTRO_WAIT_MS = 900;

const params = new URLSearchParams(location.search);
const still = params.get('still') === '1';
const flat = params.get('flat') === '1';
const force3d = params.get('force3d') === '1';
const yawParam = params.has('yaw') ? Number(params.get('yaw')) : null;
const startYaw = Number.isFinite(yawParam) ? yawParam : null;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

renderDownload(CONFIG);
renderLegal(CONFIG);
setupContact();

const intro = createIntro({ page: document.getElementById('page'), reducedMotion, still: still || startYaw !== null });
intro.showCopy();

let reel = null;
const cssView = createCssPhone({ clock: () => (reel ? reel.elapsed() : 0), reducedMotion, still });
reel = createReel({ view: cssView, still, startId: params.get('chapter'), reducedMotion });
reel.start();

const state = { view: 'css', reason: flat ? 'flat' : reducedMotion ? 'reduced-motion' : 'loading', phone3d: null };

async function start3d() {
  const page = document.getElementById('page');
  const { createPhone3d, webglWorks } = await import('./phone3d.js');
  if (!webglWorks()) { state.reason = 'no-webgl'; return; }
  const view = createPhone3d({
    canvas: document.getElementById('phone3d'),
    slot: document.getElementById('slot'),
    clock: () => reel.elapsed(),
    still,
    startYaw,
    allChapters: CHAPTERS,
    entryProgress: (now) => intro.progress(now),
    onReady() {
      // ready before the slide: switch to 3D at once (no crossfade), so the slide shows one phone
      if (!intro.begun) page.classList.add('intro-swap');
      page.classList.add('is-3d');
      if (!intro.begun) { void page.offsetWidth; page.classList.remove('intro-swap'); }
      intro.begin();
      state.view = '3d';
      state.reason = 'ok';
    },
    onSlow(median) {
      if (force3d && Number.isFinite(median)) return;
      page.classList.remove('is-3d');
      view.stop();
      reel.useView(cssView);
      state.view = 'css';
      state.reason = Number.isFinite(median) ? 'slow' : 'webgl-failed';
    },
  });
  state.phone3d = view;
  reel.useView(view);
}

if (!flat && !reducedMotion) {
  setTimeout(intro.begin, INTRO_WAIT_MS);
  start3d().then(() => {
    if (state.reason === 'no-webgl') intro.begin();
  }).catch((error) => {
    state.view = 'css';
    state.reason = 'three-failed';
    intro.begin();
    console.warn('HAVOC site: kept the CSS phone.', error && error.message);
  });
} else {
  intro.begin();
}

// ---- below the hero: the HAVOC band and the feature blocks (js/variants.js) ----
const page = document.getElementById('page');
// the hero off screen: the lamp stops breathing and the arrow keys leave the reel alone
if (typeof IntersectionObserver === 'function') {
  new IntersectionObserver((entries) => {
    page.classList.toggle('is-offstage', !entries[entries.length - 1].isIntersecting);
  }).observe(page);
}

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}
const variants = createVariants({ reducedMotion: reducedMotion || still, storage: safeStorage() });
variants.mountAll(['hero', 'band']);
// the lower blocks wait until the page is idle, so the hero and its phone load first
const whenIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
whenIdle(() => variants.mountAll(['lower']), { timeout: 1500 });

// DESIGN PICKER (review only). Remove before launch: set showDesignPicker to false in
// js/config.js (or delete js/design-picker.js, css/design-picker.css and these lines).
if (CONFIG.showDesignPicker) {
  import('./design-picker.js')
    .then(({ createDesignPicker }) => createDesignPicker({ variants, storage: safeStorage() }))
    .catch((error) => console.warn('HAVOC site: the design picker did not load.', error && error.message));
}

// read-only hooks for the test scripts
window.havocSite = Object.freeze({
  get view() { return state.view; },
  get reason() { return state.reason; },
  get chapter() { return reel.chapter.id; },
  get fps() { return state.phone3d ? state.phone3d.fps : null; },
  get textures() { return state.phone3d ? state.phone3d.textures : null; },
  goTo: (i) => reel.goTo(i, { user: true }),
  renderDownload,
  get designs() { return variants.choices; },
  chooseDesign: (key, n) => variants.choose(key, n),
});
