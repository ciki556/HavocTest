// Chapter badge, design 1: "Pinned left".
// A real app object sits just left of the callout text, under the pointer line, in the gap
// between the phone and the note. It rides the note in and scales 0.9 to 1 with it.
// Ranked shows the Gold rank badge (Alex Mora is Gold). Profile shows the Blaze flame
// (32 days; Blaze starts at 30 in js/streak.js). Other chapters show nothing.
// Desktop only: it lives inside #note, which the site hides under 1181px.

export const meta = Object.freeze({
  key: 'chapter-badge',
  n: 1,
  name: 'Pinned left',
  idea: 'Put the slot inside #note, as its last child. It places itself to the left of the '
    + 'callout text, hanging just under the pointer line in the gap between phone and note. '
    + 'It fades and rises with the note and scales 0.9 to 1 with it. Gold catches one slow '
    + 'light sweep, Blaze breathes. A tiny line under it gives the real step: rank 3 of 9, '
    + 'flame 3 of 5. Hidden under 1181px, like the note.',
});

const CLS = 'v-chapter-badge-1';
const SWEEP_EVERY_MS = 6500; // matches the CSS animation length

// Data only. Every value is a real rule: js/ranks.js has nine ranks, Gold is the third;
// js/streak.js has five flames, Blaze (from 30 days) is the third.
const OBJECTS = Object.freeze({
  ranked: Object.freeze({ kind: 'metal', src: 'assets/ranks/gold.png', name: 'Gold', step: 'Rank 3 of 9' }),
  profile: Object.freeze({ kind: 'fire', src: 'assets/flames/blaze.png', name: 'Blaze', step: 'Flame 3 of 5' }),
});

function build(el, base) {
  el.classList.add(CLS);
  el.setAttribute('aria-hidden', 'true');
  el.replaceChildren();
  const fig = document.createElement('div');
  fig.className = 'cb1-fig';
  const obj = document.createElement('div');
  obj.className = 'cb1-obj';
  const img = document.createElement('img');
  img.className = 'cb1-img';
  img.alt = '';
  img.width = 256;
  img.height = 256;
  img.decoding = 'async';
  const sheen = document.createElement('i');
  sheen.className = 'cb1-sheen';
  const band = document.createElement('i');
  band.className = 'cb1-band';
  sheen.append(band);
  obj.append(img, sheen);
  fig.append(obj);
  const step = document.createElement('p');
  step.className = 'cb1-step';
  el.append(fig, step);
  // warm both pictures so a swap never shows an empty frame
  const warm = Object.values(OBJECTS).map((o) => { const p = new Image(); p.src = base + '/' + o.src; return p; });
  return { img, sheen, step, warm };
}

export function mount(el, ctx = {}) {
  const base = (ctx.base || '../../..').replace(/\/$/, '');
  const reduced = Boolean(ctx.reducedMotion);
  const parts = build(el, base);
  const note = el.closest('#note') || document.getElementById('note');
  const page = document.getElementById('page');
  const pause = document.getElementById('pause');
  if (reduced) el.classList.add('is-reduced');

  let shown = null;
  let onScreen = true;

  function setRunning() {
    const paused = pause && pause.getAttribute('aria-pressed') === 'true';
    el.classList.toggle('is-paused', !onScreen || paused || document.hidden);
  }

  function fill(object) {
    if (shown === object) return;
    shown = object;
    if (!object) return;
    // absolute, because a url() inside a custom property resolves against style.css
    const url = new URL(base + '/' + object.src, document.baseURI).href;
    parts.img.src = url;
    parts.sheen.style.setProperty('--cb1-mask', 'url("' + url + '")');
    parts.step.textContent = object.step;
    el.dataset.kind = object.kind;
  }

  function sync() {
    const on = Boolean(note && note.classList.contains('is-on'));
    const id = page ? page.dataset.chapter : '';
    const object = OBJECTS[id] || null;
    if (!on) { el.classList.remove('is-on'); return; }
    fill(object);
    // restart the entry so the sweep or breath begins with the note, not mid-loop
    el.classList.remove('is-on');
    if (!object) return;
    void el.offsetWidth; // one reflow so the scale starts again from 0.9
    el.classList.add('is-on');
  }

  const watchNote = new MutationObserver(sync);
  if (note) watchNote.observe(note, { attributes: true, attributeFilter: ['class'] });
  const watchPause = new MutationObserver(setRunning);
  if (pause) watchPause.observe(pause, { attributes: true, attributeFilter: ['aria-pressed'] });
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    setRunning();
  });
  seen.observe(note || el);
  document.addEventListener('visibilitychange', setRunning);

  el.style.setProperty('--cb1-loop', SWEEP_EVERY_MS + 'ms');
  setRunning();
  sync();

  return {
    destroy() {
      watchNote.disconnect();
      watchPause.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', setRunning);
      el.replaceChildren();
      el.classList.remove(CLS, 'is-on', 'is-paused', 'is-reduced');
      el.removeAttribute('aria-hidden');
      delete el.dataset.kind;
    },
  };
}
