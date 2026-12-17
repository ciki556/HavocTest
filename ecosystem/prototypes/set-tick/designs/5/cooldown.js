/* Design 5: the rest is a cooldown, like an ability cooling down in a game.
   restStart: the bar rises into place and a cooldown ring (a bolt in a ring) appears before
              "Rest". The ring CHARGES clockwise as the rest runs out; the big clock is never moved.
   last 3 s:  the ring gives one small pulse a second (almost ready).
   rest over: "READY": the bar flashes amber and fades to its dark look, a light runs across the
              Tick button, a ring blooms off it and off the next set's check, the word READY rises
              over the button and goes (about 780 ms). Skip: a short quiet fade, nothing more.
   Reduced motion: the ring is drawn at once and steps once a second; no rise, pulse or flash. */
import { createBag, settled, haptic, restFraction, wholeSecondsLeft } from '../../stage/lib.js';
import { part, classFor, EXPO, SPRING } from './dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const R = 12;
const C = 2 * Math.PI * R;
const BOLT = 'M13.5 2 4 13.5h6.5L9 22l11-12.5h-6.5z';
const RISE_MS = 380;
const RISE_PX = 26;
const RING_IN_MS = 300;
const RING_IN_DELAY_MS = 120;
const PULSE_MS = 300;
const PULSE_FROM_S = 3;
const FLASH_MS = 420;
const SHEEN_MS = 520;
const BLOOM_MS = 540;
const WORD_MS = 780;
const SKIP_MS = 200;
const READY_BUZZ = Object.freeze([18, 50, 30]);
/* The ring moves under 1 px a second on a 90 s rest, so it is drawn 8 times a second, not 60:
   a stroke is painted on the main thread, and this runs the whole rest. */
const RING_STEPS_PER_S = 8;

const svg = (name, attrs, parent) => {
  const n = document.createElementNS(SVG_NS, name);
  Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k]));
  if (parent) parent.appendChild(n);
  return n;
};

function ringSvg() {
  const root = svg('svg', { class: 'm5-cool', viewBox: '0 0 32 32', 'aria-hidden': 'true', focusable: 'false' });
  svg('circle', { class: 'm5-cool-core', cx: 16, cy: 16, r: 9 }, root);
  svg('circle', { class: 'm5-cool-track', cx: 16, cy: 16, r: R }, root);
  const charge = svg('circle', {
    class: 'm5-cool-charge', cx: 16, cy: 16, r: R, transform: 'rotate(-90 16 16)',
    'stroke-dasharray': C.toFixed(2), 'data-ring': ''
  }, root);
  svg('path', { d: BOLT, transform: 'translate(8.8 8.8) scale(.6)' }, root);
  return { root, charge };
}

/* the arc still to charge: the whole ring at the start, none at the end */
const offsetFor = (left, total) => (C * restFraction(left, total)).toFixed(2);

export function createCooldown() {
  let rest = null;     // { bag, bar, root, charge, drain, shown, total }

  function drain(left, total, reduced) {
    if (!rest) return;
    if (rest.drain) { rest.drain.cancel(); rest.drain = null; }
    if (reduced) {
      rest.shown = wholeSecondsLeft(left);
      rest.charge.style.strokeDashoffset = offsetFor(rest.shown, total);
      return;
    }
    rest.charge.style.strokeDashoffset = offsetFor(left, total);
    rest.drain = rest.charge.animate(
      [{ strokeDashoffset: offsetFor(left, total) }, { strokeDashoffset: '0' }],
      { duration: Math.max(1, left * 1000), easing: 'steps(' + Math.max(1, Math.ceil(left * RING_STEPS_PER_S)) + ', end)', fill: 'forwards' }
    );
  }

  function start(bar, info) {
    stop();
    const label = bar && bar.querySelector('.rest-label');
    if (!label) return;
    const bag = createBag();
    const { root, charge } = ringSvg();
    bag.node(label.insertBefore(root, label.firstChild));
    classFor(bag, label, 'm5-label-row');
    const r = { bag, bar, root, charge, drain: null, shown: wholeSecondsLeft(info.left), total: info.total };
    rest = r;
    bag.add(() => { if (r.drain) r.drain.cancel(); r.drain = null; });
    drain(info.left, info.total, info.reduced);
    if (info.reduced) return;
    const intro = createBag();
    bag.add(() => intro.release());
    settled([
      intro.anim(bar, [{ transform: 'translateY(' + RISE_PX + 'px)' }, { transform: 'none' }], { duration: RISE_MS, easing: EXPO }),
      intro.anim(root, [{ transform: 'scale(.3) rotate(-90deg)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: RING_IN_MS, delay: RING_IN_DELAY_MS, easing: SPRING })
    ]).then(() => intro.release());
  }

  function tick(bar, info) {
    if (!rest || !rest.root.isConnected) return;
    if (info.jump) { rest.total = info.total; drain(info.left, info.total, info.reduced); return; }
    const shown = wholeSecondsLeft(info.left);
    if (shown === rest.shown) return;
    rest.shown = shown;
    if (info.reduced) { rest.charge.style.strokeDashoffset = offsetFor(shown, info.total); return; }
    if (shown > 0 && shown <= PULSE_FROM_S) pulse();
  }

  function pulse() {
    const p = createBag();
    rest.bag.add(() => p.release());
    settled([p.anim(rest.root, [
      { transform: 'scale(1)' }, { transform: 'scale(1.24)', offset: .35 }, { transform: 'scale(1)' }
    ], { duration: PULSE_MS, easing: 'ease-out' })]).then(() => p.release());
  }

  function stop() {
    if (rest) rest.bag.release();
    rest = null;
  }

  return Object.freeze({ start, tick, stop });
}

/* ---------- rest over ---------- */
function bloomAt(bag, host, target, round) {
  if (!host || !target) return null;
  const ring = bag.node(part('span', 'm5-ring' + (round ? ' is-round' : ''), host));
  if (!round) {
    ring.style.left = target.offsetLeft + 'px';
    ring.style.top = target.offsetTop + 'px';
    ring.style.width = target.offsetWidth + 'px';
    ring.style.height = target.offsetHeight + 'px';
  }
  return bag.anim(ring, [{ transform: 'scale(1)', opacity: 1 }, { transform: round ? 'scale(1.8)' : 'scale(1.25, 1.6)', opacity: 0 }],
    { duration: BLOOM_MS, delay: round ? 90 : 40, easing: EXPO });
}

function readyWord(bag, bar, btn) {
  const word = bag.node(part('span', 'm5-word', bar));
  word.textContent = 'READY';
  word.style.right = Math.max(0, bar.clientWidth - btn.offsetLeft - btn.offsetWidth) + 'px';
  return bag.anim(word, [
    { transform: 'translateY(10px) scale(.7)', opacity: 0, easing: SPRING },
    { transform: 'translateY(0) scale(1)', opacity: 1, offset: .22 },
    { transform: 'translateY(-2px) scale(1)', opacity: 1, offset: .66, easing: 'ease-in' },
    { transform: 'translateY(-10px) scale(.96)', opacity: 0 }
  ], { duration: WORD_MS });
}

/* The rest ran out: time to lift. Resolves once every part has gone (under 900 ms). */
export function playReady(bar, bag) {
  if (!bar) return Promise.resolve();
  haptic(READY_BUZZ.slice());
  classFor(bag, bar, 'm5-bar-host');            // the flash goes under the bar's text and button
  const anims = [];
  const flash = bag.node(part('span', 'm5-bar-flash', bar));
  anims.push(bag.anim(flash, [{ opacity: .92 }, { opacity: 0 }], { duration: FLASH_MS, easing: 'ease-out' }));
  const btn = bar.querySelector('[data-tick]');
  if (btn) {
    classFor(bag, btn, 'm5-ready');
    const sheen = bag.node(part('span', 'm5-sheen', btn));
    anims.push(
      bag.anim(sheen, [{ transform: 'translateX(-120%) skewX(-16deg)', opacity: 1 }, { transform: 'translateX(260%) skewX(-16deg)', opacity: 1 }],
        { duration: SHEEN_MS, delay: 80, easing: 'cubic-bezier(.4, 0, .2, 1)' }),
      bag.anim(btn, [{ transform: 'scale(1)' }, { transform: 'scale(1.07)', offset: .4 }, { transform: 'scale(1)' }],
        { duration: 320, delay: 60, easing: 'ease-out' }),
      bloomAt(bag, bar, btn, false),
      readyWord(bag, bar, btn)
    );
  }
  const root = bar.closest('.wo') || document;
  const next = root.querySelector('.wo-set.is-current .wo-tick');
  if (next) {
    classFor(bag, next, 'm5-host');
    anims.push(bloomAt(bag, next, next, true));
  }
  return settled(anims);
}

/* Skip: the rest's amber fades off the bar, quietly. */
export function playSkip(bar, bag) {
  if (!bar) return Promise.resolve();
  classFor(bag, bar, 'm5-bar-host');
  const flash = bag.node(part('span', 'm5-bar-flash', bar));
  return settled([bag.anim(flash, [{ opacity: .45 }, { opacity: 0 }], { duration: SKIP_MS, easing: 'ease-out' })]);
}
