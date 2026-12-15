/* Design 0: the crack the app has today (js/motion/crack.js and crack-geometry.js, copied
   unchanged into this folder), wrapped in the stage's play() contract so it can be compared
   with the new five. See SOURCE.md. */
import { words, copyText, LOGO_URL, useCss } from '../../stage/lib.js';
import { setReduced } from './hm-shim.js';

export const meta = Object.freeze({
  n: 0,
  name: 'Current',
  idea: 'The app today: a one-sided fan of cracks, the screen splits into shards that fly at you, then the card slams in.'
});

const here = (path) => new URL(path, import.meta.url).href;
let ready = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('could not load ' + src));
    document.head.appendChild(s);
  });
}

function ensure() {
  if (!ready) {
    ready = Promise.all([useCss(here('crack.css')), loadScript(here('crack-geometry.js'))])
      .then(() => loadScript(here('crack.js')))
      .then(() => { if (!window.HM.get('crack')) throw new Error('crack.js did not register'); })
      .catch((e) => { ready = null; throw e; });
  }
  return ready;
}

export async function play(target, opts = {}) {
  await ensure();
  setReduced(opts.reduced);
  const info = words(opts.kind, opts);
  const settled = window.HM.play('crack', target, {
    kind: info.kind,
    kicker: info.kicker,
    title: info.title,
    value: info.value,
    line: info.line,
    impact: opts.impact,
    seed: opts.seed,
    logo: LOGO_URL,
    shareText: info.share,
    /* Share just copies the text here */
    onShare: async (text) => {
      const ok = await copyText(text);
      const status = document.querySelector('[data-shatter-root="0"] .m-crack-status');
      if (status) status.textContent = ok ? 'Copied. Paste it anywhere.' : text;
    },
    onClose: opts.onClose
  });
  /* crack.js appends its overlay synchronously: mark it the way every design's overlay is marked */
  const roots = document.querySelectorAll('body > .m-crack');
  const root = roots[roots.length - 1];
  if (root) root.setAttribute('data-shatter-root', '0');
  return settled;
}
