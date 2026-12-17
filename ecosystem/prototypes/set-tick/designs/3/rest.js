/* Design 3, Glass stamp: the rest and its end.
   The rest: a floodlight beam lies along the bar's top edge and glows up into the dark. It
   clunks on with a short flicker as the bar rises, then narrows to the middle as the rest runs
   down (one linear scaleX, so the clock stays calm). A lens ring before "Rest" drains with it.
   The last 3 seconds: the beam runs hotter and a small bloom at its middle beats once a second.
   Rest over (time to lift): what is left of the beam flares out to full width and up, a soft
   shock ring leaves the Tick button, a glint runs over the bar and Tick pops once (about 760 ms).
   Skip: the beam just goes out (240 ms). Reduced motion: the beam and ring step once a second,
   nothing moves. */
import { restFraction, wholeSecondsLeft, settled } from '../../stage/lib.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LENS_R = 8;
const LENS_C = 2 * Math.PI * LENS_R;
const RISE_MS = 340;
const RISE_DELAY_MS = 60;
const LAMP_MS = 300;
const LAST_SECONDS = 3;
const PULSE_MS = 380;
const FLARE_MS = 720;
const SHOCK_MS = 640;
const SHOCK_GAP_MS = 90;
const SWEEP_MS = 460;
const POP_MS = 300;
const OFF_MS = 240;
const EXPO = 'cubic-bezier(.16, 1, .3, 1)';
const FLICKER = Object.freeze([0, 0.9, 0.25, 1, 0.8, 1]);

function el(cls, tag = 'span') {
  const n = document.createElement(tag);
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  return n;
}

function lensSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'gs3-lens');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  ['track', 'sweep'].forEach((part) => {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('class', 'gs3-' + part);
    c.setAttribute('cx', '10'); c.setAttribute('cy', '10'); c.setAttribute('r', String(LENS_R));
    if (part === 'sweep') {
      c.setAttribute('transform', 'rotate(-90 10 10)');
      c.setAttribute('stroke-dasharray', LENS_C.toFixed(2));
      c.setAttribute('data-ring', '');
    }
    svg.appendChild(c);
  });
  return svg;
}

function beamParts(cls) {
  const wrap = el(cls);
  const halo = el('gs3-halo');
  const core = el('gs3-core');
  wrap.append(halo, core);
  return { wrap, halo, core };
}

const lensOffset = (frac) => (LENS_C * (1 - frac)).toFixed(2);

/* The beam and lens for one rest. Returns { sync(info), frac() }. */
export function startRest(bag, bar, info) {
  const label = bar.querySelector('.rest-label');
  const lens = lensSvg();
  const sweep = lens.querySelector('[data-ring]');
  if (label) {
    label.insertBefore(lens, label.firstChild);
    bag.node(lens);
    label.classList.add('gs3-label');
    bag.add(() => label.classList.remove('gs3-label'));
  }
  const beam = beamParts('gs3-beam');
  const pulse = el('gs3-pulse');     // outside the beam: a fixed-width bloom, so it still reads
  bar.appendChild(bag.node(beam.wrap));   // when only a sliver of a long rest is left
  bar.appendChild(bag.node(pulse));
  const state = { drain: null, frac: restFraction(info.left, info.total), shown: -1, reduced: info.reduced };

  function stepTo(left, total) {         // reduced: the whole seconds, no movement in between
    const whole = wholeSecondsLeft(left);
    if (whole === state.shown) return;
    state.shown = whole;
    const f = restFraction(whole, total);
    beam.wrap.style.transform = 'scaleX(' + f.toFixed(4) + ')';
    sweep.style.strokeDashoffset = lensOffset(f);
    hot(whole);
  }

  function hot(whole) { beam.wrap.classList.toggle('is-hot', whole > 0 && whole <= LAST_SECONDS); }

  function drain(left, total) {
    if (state.drain) state.drain.cancel();
    const f = restFraction(left, total);
    beam.wrap.style.transform = 'scaleX(' + f.toFixed(4) + ')';
    state.drain = bag.anim(beam.wrap, [{ transform: 'scaleX(' + f.toFixed(4) + ')' }, { transform: 'scaleX(0)' }],
      { duration: Math.max(1, left * 1000), easing: 'linear', fill: 'forwards' });
  }

  function pulseOnce() {
    bag.anim(pulse, [{ opacity: 0, transform: 'scale(.6, .8)' }, { opacity: 1, transform: 'none', offset: 0.22 }, { opacity: 0, transform: 'scale(1.15, 1)' }], { duration: PULSE_MS, easing: 'ease-out', fill: 'none' });
  }

  if (info.reduced) stepTo(info.left, info.total);
  else {
    sweep.style.strokeDashoffset = lensOffset(state.frac);
    drain(info.left, info.total);
    bag.anim(bar, [{ transform: 'translateY(24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: RISE_MS, delay: RISE_DELAY_MS, easing: EXPO, fill: 'backwards' });
    bag.anim(beam.core, FLICKER.map((opacity) => ({ opacity })), { duration: LAMP_MS, delay: RISE_DELAY_MS + 120, fill: 'backwards' });
    bag.anim(beam.halo, [{ opacity: 0, transform: 'scaleY(.3)' }, { opacity: 1, transform: 'none' }], { duration: LAMP_MS + 160, delay: RISE_DELAY_MS + 160, easing: EXPO, fill: 'backwards' });
  }

  return {
    sync({ total, left, jump, reduced }) {
      state.frac = restFraction(left, total);
      if (reduced) {
        if (state.drain) { state.drain.cancel(); state.drain = null; }
        if (jump) state.shown = -1;
        stepTo(left, total);
        return;
      }
      sweep.style.strokeDashoffset = lensOffset(state.frac);
      if (jump || !state.drain) drain(left, total);
      const whole = wholeSecondsLeft(left);
      if (whole !== state.shown) {
        if (state.shown > 0 && whole > 0 && whole <= LAST_SECONDS) pulseOnce();
        state.shown = whole;
        hot(whole);
      }
    },
    frac: () => state.frac
  };
}

function shockAt(bag, bar) {
  const target = bar.querySelector('[data-tick], [data-finish]');
  const barBox = bar.getBoundingClientRect();
  const box = target ? target.getBoundingClientRect() : barBox;
  const x = box.left + box.width / 2 - barBox.left;
  const y = box.top + box.height / 2 - barBox.top;
  return ['gs3-shock', 'gs3-shock is-soft'].map((cls, i) => {
    const ring = bag.node(el(cls));
    ring.style.left = x.toFixed(1) + 'px';
    ring.style.top = y.toFixed(1) + 'px';
    bar.appendChild(ring);
    return bag.anim(ring, [{ transform: 'scale(.75)', opacity: i ? 0.6 : 0.95 }, { transform: 'scale(' + (i ? 4 : 3.1) + ')', opacity: 0 }],
      { duration: SHOCK_MS, delay: 40 + i * SHOCK_GAP_MS, easing: EXPO, fill: 'none' });
  });
}

function sweepBar(bag, bar) {
  const clip = bag.node(el('gs3-bar-clip'));
  const glint = el('gs3-glint');
  clip.appendChild(glint);
  bar.insertBefore(clip, bar.firstChild);
  return bag.anim(glint, [
    { transform: 'translateX(-120%) skewX(-18deg)', opacity: 0 },
    { opacity: 0.8, offset: 0.2 },
    { transform: 'translateX(310%) skewX(-18deg)', opacity: 0 }
  ], { duration: SWEEP_MS, delay: 80, easing: 'cubic-bezier(.45, .05, .25, 1)' });
}

/* Time to lift: the beam flares, a soft shock ring, a glint, Tick pops. */
export function playDone(bag, bar, fromFrac = 0.04) {
  const flare = beamParts('gs3-flare');
  bar.appendChild(bag.node(flare.wrap));
  const start = Math.max(0.03, Math.min(1, fromFrac)).toFixed(3);
  const tickBtn = bar.querySelector('[data-tick]');
  const anims = [
    bag.anim(flare.wrap, [
      { transform: 'scaleX(' + start + ')', opacity: 1 },
      { transform: 'scaleX(1)', opacity: 1, offset: 0.3 },
      { transform: 'scaleX(1)', opacity: 0 }
    ], { duration: FLARE_MS, easing: EXPO }),
    bag.anim(flare.halo, [{ transform: 'scaleY(.4)' }, { transform: 'scaleY(1.25)', offset: 0.35 }, { transform: 'scaleY(1)' }], { duration: FLARE_MS, easing: EXPO }),
    sweepBar(bag, bar)
  ].concat(shockAt(bag, bar));
  if (tickBtn) anims.push(bag.anim(tickBtn, [{ transform: 'none' }, { transform: 'scale(1.06)', offset: 0.4 }, { transform: 'none' }], { duration: POP_MS, delay: 120, easing: 'ease-out', fill: 'none' }));
  return settled(anims);
}

/* Skip: the beam goes out where it stood. */
export function playOff(bag, bar, fromFrac) {
  const off = beamParts('gs3-flare');
  bar.appendChild(bag.node(off.wrap));
  const f = Math.max(0.02, Math.min(1, fromFrac)).toFixed(3);
  return settled([bag.anim(off.wrap, [{ transform: 'scaleX(' + f + ')', opacity: 0.7 }, { transform: 'scaleX(0)', opacity: 0 }], { duration: OFF_MS, easing: 'ease-in' })]);
}
