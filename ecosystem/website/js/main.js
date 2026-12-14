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
    onReady() {
      page.classList.add('is-3d');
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
  start3d().catch((error) => {
    state.view = 'css';
    state.reason = 'three-failed';
    console.warn('HAVOC site: kept the CSS phone.', error && error.message);
  });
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
});
