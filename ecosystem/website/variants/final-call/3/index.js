// Final call, design 3: "Split end".
// The page ends on a split. Left: the HAVOC logo under the lamp, LEVEL UP FOR REAL. again,
// the same Download as the hero (ui.js + config.js, "Soon" until a store link exists) and
// Contact. Right: the real Gold rank badge, built as a thick 3D object from stacked layers,
// turning slowly on rotateY. Drag it to spin it, let go and it settles back to its slow turn.
// A pause button stops it (it moves for longer than 5 s). Under it, the real ladder: Gold is
// rank 3 of 9, from 900 RP (ranked_rules in supabase/schema.sql). The footer is one thin line.
//
// Only transform and opacity move. The turn runs on requestAnimationFrame only while the
// block is on screen and the tab is visible. Reduced motion: no turn, no entry, badge at rest.

import { CONFIG } from '../../../js/config.js';
import { renderDownload } from '../../../js/ui.js';

export const meta = Object.freeze({
  key: 'final-call',
  n: 3,
  name: 'Split end',
  idea: 'Headline, Download and Contact on the left under the lamp; the real Gold badge turns '
    + 'slowly on the right as a thick 3D object you can drag to spin; the real 9-rank ladder '
    + 'under it with Gold lit; the footer is one thin line with a Credits drawer.',
});

const CLS = 'v-final-call-3';
const LAYERS = 12;            // stacked copies of the badge that make its thickness
const BASE_SPEED = 22.5;      // degrees a second: one turn in 16 s
const ENTRY_SPEED = 200;      // degrees a second when it lands, easing down to BASE_SPEED
const SETTLE_TAU = 0.7;       // seconds for the speed to fall most of the way back
const DRAG_GAIN = 0.55;       // degrees per dragged pixel
const MAX_SPEED = 720;        // fastest flick, degrees a second
const MAX_STEP = 0.05;        // longest frame step after a stall, seconds
const REST_ANGLE = -22;       // reduced motion and paused start: a little turned, so it reads as 3D
const CREDITS_HREF = (CONFIG.legal && CONFIG.legal.credits) || '/html/credits';

// Real rules only. ranked_rules() in supabase/schema.sql: ladder and "lines".
const LADDER = Object.freeze([
  ['Bronze', 0], ['Silver', 400], ['Gold', 900], ['Platinum', 1800], ['Emerald', 2450],
  ['Diamond', 3000], ['Master', 3350], ['Grandmaster', 3750], ['Universal', 4000],
]);
const GOLD = 2;
// Read off assets/screens/ranked.webp (test member Alex Mora).
const TEST_MEMBER = 'Test member Alex Mora: Gold, 1,258 RP, 542 RP to Platinum.';

// Same sources as the app's credits page (html/credits.html) and data/*-licence.txt.
const CREDITS = Object.freeze([
  ['Exercise names and steps', 'exercises-dataset by Hasan Emir Yıldırım, MIT licence.'],
  ['Exercise photos', 'free-exercise-db, public domain.'],
  ['Recipes', 'Adapted from UniTools World Recipes, CC BY-SA 4.0. Our adapted text is CC BY-SA 4.0 too.'],
  ['Food photos', 'Wikimedia Commons, each under its own licence.'],
  ['Nutrition', 'USDA FoodData Central (SR Legacy) and Anses Ciqual 2020.'],
]);

let uid = 0;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function buildLeft(base, ids) {
  const left = el('div', 'fc3-left');
  const logo = el('div', 'fc3-logo');
  const img = el('img');
  img.src = base + '/assets/havoc-logo.png';
  img.alt = 'HAVOC';
  img.width = 72;
  img.height = 72;
  img.decoding = 'async';
  logo.append(img);

  const head = el('h2', 'fc3-head');
  head.id = ids.head;
  const l1 = el('span', 'fc3-line');
  l1.append(el('span', 'fc3-in', 'Level up'));
  const l2 = el('span', 'fc3-line is-you');
  l2.append(el('span', 'fc3-in', 'for real.'));
  head.append(l1, l2);

  const text = el('p', 'fc3-text', 'Every workout earns rank. Everyone starts at Bronze. Gold starts at 900\u00a0RP.');
  const cta = el('div', 'fc3-cta');
  const row = el('div', 'fc3-row');
  const dl = el('div', 'fc3-dl dl-row');
  const contact = el('button', 'link fc3-contact', 'Contact');
  contact.type = 'button';
  contact.setAttribute('aria-haspopup', 'dialog');
  row.append(dl, contact);
  const sub = el('p', 'dl-sub fc3-sub');
  sub.id = ids.sub;
  const note = el('p', 'dl-note fc3-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  cta.append(row, sub, note);
  left.append(logo, head, text, cta);
  return { left, dl, sub, note, contact };
}

function buildBadge(base) {
  const fig = el('figure', 'fc3-badge');
  const stage = el('div', 'fc3-stage');
  stage.setAttribute('role', 'img');
  stage.setAttribute('aria-label', 'The Gold rank badge from the app, turning slowly.');
  const pool = el('i', 'fc3-pool');
  const shadow = el('i', 'fc3-shadow');
  const slide = el('div', 'fc3-slide');
  const spin = el('div', 'fc3-spin');
  const src = base + '/assets/ranks/gold.png';
  for (let i = 0; i < LAYERS; i += 1) {
    const layer = el('img', 'fc3-layer' + (i === LAYERS - 1 ? ' is-front' : i === 0 ? ' is-back' : ''));
    layer.src = src;
    layer.alt = '';
    layer.width = 256;
    layer.height = 256;
    layer.decoding = 'async';
    layer.draggable = false;
    layer.style.setProperty('--fc3-z', String(i - (LAYERS - 1) / 2));
    spin.append(layer);
  }
  const sheen = el('i', 'fc3-sheen');
  const band = el('i', 'fc3-band');
  sheen.append(band);
  spin.append(sheen);
  slide.append(spin);
  stage.append(pool, shadow, slide);

  const pause = el('button', 'pause fc3-pause');
  pause.type = 'button';
  pause.setAttribute('aria-pressed', 'false');
  pause.setAttribute('aria-label', 'Stop the badge turning');
  pause.append(el('i'));
  pause.firstChild.setAttribute('aria-hidden', 'true');

  fig.append(stage, buildCaption(), pause);
  return { fig, stage, spin, shadow, band, pause };
}

function buildCaption() {
  const cap = el('figcaption', 'fc3-cap');
  const name = el('p', 'fc3-name', 'Gold');
  const step = el('p', 'fc3-step', 'Rank 3 of 9 · from 900 RP');
  const ladder = el('ol', 'fc3-ladder');
  ladder.setAttribute('aria-label', 'The nine ranks, Bronze to Universal');
  LADDER.forEach(([rank, rp], i) => {
    const li = el('li', 'fc3-tick' + (i === GOLD ? ' is-gold' : '') + (i === 0 || i === GOLD || i === LADDER.length - 1 ? ' has-label' : ''));
    li.style.setProperty('--fc3-i', String(i));
    li.append(el('span', 'fc3-tick-name', rank));
    li.append(el('span', 'sr-only', ', from ' + rp.toLocaleString('en-US') + ' RP'));
    ladder.append(li);
  });
  const member = el('p', 'fc3-member', TEST_MEMBER);
  cap.append(name, step, ladder, member);
  return cap;
}

function buildFoot(ids) {
  const foot = el('footer', 'fc3-foot');
  const drawer = el('div', 'fc3-credits');
  drawer.id = ids.credits;
  drawer.hidden = true;
  const dl = el('dl', 'fc3-credit-list');
  CREDITS.forEach(([term, desc]) => dl.append(el('dt', null, term), el('dd', null, desc)));
  const more = el('a', 'fc3-credit-more', 'Every source, recipe and photo');
  more.href = CREDITS_HREF;
  drawer.append(dl, more);

  const line = el('div', 'fc3-footline');
  const rule = el('i', 'fc3-rule');
  rule.setAttribute('aria-hidden', 'true');
  const copy = el('span', 'fc3-copy', '© 2026 HAVOC');
  const links = el('nav', 'fc3-links');
  links.setAttribute('aria-label', 'Legal');
  const legal = CONFIG.legal || {};
  [['Privacy', legal.privacy], ['Terms', legal.terms]]
    .filter(([, href]) => typeof href === 'string' && href.length > 0)
    .forEach(([label, href]) => {
      const a = el('a', null, label);
      a.href = href;
      links.append(a);
    });
  const toggle = el('button', 'fc3-credit-btn', 'Credits');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', ids.credits);
  links.append(toggle);
  line.append(rule, copy, links);
  foot.append(drawer, line);
  return { foot, drawer, toggle };
}

function fallbackContact() {
  const dialog = el('dialog', 'contact fc3-dialog');
  const inner = el('div', 'contact-in');
  const close = el('button', 'contact-close', 'Close');
  close.type = 'button';
  inner.append(el('p', 'placeholder-tag', 'Placeholder'), el('h2', null, 'Contact'), el('p', null, 'Contact is not set up yet.'), close);
  dialog.append(inner);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  return dialog;
}

/** Fills the Download spot with the hero's own code: a stand-in root maps its ids to ours. */
function fillDownload(parts, ids) {
  const spare = el('span');
  const map = { dlTop: spare, dlHero: parts.dl, dlSub: parts.sub, dlNote: parts.note };
  renderDownload(CONFIG, { getElementById: (id) => map[id] || null });
  parts.dl.querySelectorAll('[aria-describedby]').forEach((node) => node.setAttribute('aria-describedby', ids.sub));
}

function createSpinner(parts, reduced) {
  const state = { angle: REST_ANGLE, speed: 0, target: BASE_SPEED, last: 0, frame: 0, running: false, drag: null };

  function paint() {
    const rad = state.angle * Math.PI / 180;
    parts.spin.style.transform = 'rotateY(' + state.angle.toFixed(2) + 'deg)';
    parts.shadow.style.transform = 'translateX(-50%) scaleX(' + (0.62 + 0.38 * Math.abs(Math.cos(rad))).toFixed(3) + ')';
    parts.band.style.transform = 'translateX(' + (-Math.sin(rad) * 140).toFixed(1) + '%) skewX(-18deg)';
  }

  function tick(now) {
    const dt = Math.min(MAX_STEP, state.last ? (now - state.last) / 1000 : 0);
    state.last = now;
    if (!state.drag) {
      state.speed += (state.target - state.speed) * (1 - Math.exp(-dt / SETTLE_TAU));
      state.angle = (state.angle + state.speed * dt) % 360;
    }
    paint();
    state.frame = requestAnimationFrame(tick);
  }

  function start() {
    if (reduced || state.running) return;
    state.running = true;
    state.last = 0;
    state.frame = requestAnimationFrame(tick);
  }

  function stop() {
    state.running = false;
    cancelAnimationFrame(state.frame);
  }

  return { state, paint, start, stop };
}

function bindDrag(stage, spinner, isLive) {
  const { state, paint } = spinner;
  const down = (event) => {
    if (!isLive()) return;
    state.drag = { x: event.clientX, t: performance.now(), v: 0 };
    stage.setPointerCapture(event.pointerId);
    stage.classList.add('is-dragging');
  };
  const move = (event) => {
    if (!state.drag) return;
    const now = performance.now();
    const dx = event.clientX - state.drag.x;
    const dt = Math.max(1, now - state.drag.t) / 1000;
    state.angle += dx * DRAG_GAIN;
    state.drag = { x: event.clientX, t: now, v: (dx * DRAG_GAIN) / dt };
    paint();
  };
  const up = () => {
    if (!state.drag) return;
    state.speed = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, state.drag.v));
    state.drag = null;
    stage.classList.remove('is-dragging');
  };
  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  return () => {
    stage.removeEventListener('pointerdown', down);
    stage.removeEventListener('pointermove', move);
    stage.removeEventListener('pointerup', up);
    stage.removeEventListener('pointercancel', up);
  };
}

export function mount(el0, ctx = {}) {
  const root = el0;
  const base = (ctx.base || '../../..').replace(/\/$/, '');
  const reduced = Boolean(ctx.reducedMotion);
  uid += 1;
  const ids = { head: 'fc3Head' + uid, sub: 'fc3Sub' + uid, credits: 'fc3Credits' + uid };

  root.classList.add(CLS);
  if (reduced) root.classList.add('is-reduced', 'is-in');
  root.setAttribute('aria-labelledby', ids.head);
  root.replaceChildren();

  const lamp = el('div', 'fc3-lamp');
  lamp.setAttribute('aria-hidden', 'true');
  lamp.append(el('i', 'fc3-cone'), el('i', 'fc3-head-light'));
  const grid = el('div', 'fc3-grid');
  const leftParts = buildLeft(base, ids);
  const badge = buildBadge(base);
  grid.append(leftParts.left, badge.fig);
  const foot = buildFoot(ids);
  const pageDialog = document.getElementById('contact');
  const dialog = pageDialog && typeof pageDialog.showModal === 'function' ? null : fallbackContact();
  root.append(lamp, grid, foot.foot);
  if (dialog) root.append(dialog);

  fillDownload(leftParts, ids);

  // Contact: the page's own placeholder panel when there is one, else ours.
  const openContact = () => {
    const target = dialog || pageDialog;
    if (target && typeof target.showModal === 'function') target.showModal();
  };
  leftParts.contact.addEventListener('click', openContact);

  foot.toggle.addEventListener('click', () => {
    const open = foot.drawer.hidden;
    foot.drawer.hidden = !open;
    foot.toggle.setAttribute('aria-expanded', String(open));
  });

  const spinner = createSpinner(badge, reduced);
  spinner.paint();
  let onScreen = false;
  let userPaused = false;
  const live = () => !reduced && !userPaused;
  const sync = () => {
    if (onScreen && live() && !document.hidden) spinner.start();
    else spinner.stop();
  };

  const seen = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    if (onScreen && !root.classList.contains('is-in')) {
      root.classList.add('is-in');
      spinner.state.speed = ENTRY_SPEED;   // lands spinning, eases down to the slow turn
    }
    sync();
  }, { threshold: 0.2 });
  seen.observe(root);
  document.addEventListener('visibilitychange', sync);

  const unbindDrag = bindDrag(badge.stage, spinner, live);

  if (reduced) badge.pause.hidden = true;
  badge.pause.addEventListener('click', () => {
    userPaused = !userPaused;
    badge.pause.setAttribute('aria-pressed', String(userPaused));
    badge.pause.setAttribute('aria-label', userPaused ? 'Turn the badge again' : 'Stop the badge turning');
    root.classList.toggle('is-still', userPaused);
    sync();
  });

  return {
    destroy() {
      spinner.stop();
      seen.disconnect();
      unbindDrag();
      document.removeEventListener('visibilitychange', sync);
      root.replaceChildren();
      root.classList.remove(CLS, 'is-in', 'is-reduced', 'is-still');
      root.removeAttribute('aria-labelledby');
    },
  };
}
