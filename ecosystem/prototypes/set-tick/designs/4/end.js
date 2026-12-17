/* Design 4, Pulse: the rest is over, time to lift (about 760 ms, on the NEW bar with Tick).
     0 ms     a heartbeat line runs along the bar's top edge, its spike just before the Tick button
     200 ms   a ring snaps full around Tick (it draws itself in 200 ms) and Tick beats once
     400 ms   the ring lets go: it swells and fades; a warm wash from Tick fades with it
   Skip gets only one soft beat on Tick. Reduced motion: a buzz where the phone allows it, no movement. */
import { createBag, haptic, CSS_EASE, COLORS } from '../../stage/lib.js';
import { flick } from './ecg.js';

export const END_MS = 760;
const SKIP_MS = 260;
const SNAP_DELAY_MS = 200;
const SNAP_MS = 200;
const LET_GO_MS = 340;
const LINE_MS = 240;
const LINE_FADE_MS = 300;
const LINE_ABOVE = 30;        // the line's canvas reaches this far above the bar (for the spike)
const LINE_BELOW = 12;
const RING_PAD = 4;
const RING_RX = 14;
const BUZZ = Object.freeze([16, 50, 24]);
const SVG_NS = 'http://www.w3.org/2000/svg';

function snapRing(bag, bar, btn) {
  const w = btn.offsetWidth + RING_PAD * 2;
  const h = btn.offsetHeight + RING_PAD * 2;
  const svg = bag.node(document.createElementNS(SVG_NS, 'svg'));
  svg.setAttribute('class', 'p4-snap');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.style.left = (btn.offsetLeft - RING_PAD) + 'px';
  svg.style.top = (btn.offsetTop - RING_PAD) + 'px';
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '1.5'); rect.setAttribute('y', '1.5');
  rect.setAttribute('width', String(w - 3)); rect.setAttribute('height', String(h - 3));
  rect.setAttribute('rx', String(RING_RX));
  rect.setAttribute('pathLength', '100');
  rect.setAttribute('stroke-dasharray', '100');
  svg.appendChild(rect);
  bar.appendChild(svg);
  return [
    bag.anim(rect, [{ strokeDashoffset: '100' }, { strokeDashoffset: '0' }],
      { duration: SNAP_MS, delay: SNAP_DELAY_MS, easing: CSS_EASE.expo }),
    bag.anim(svg, [
      { transform: 'none', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.01 },
      { transform: 'none', opacity: 1, offset: SNAP_MS / (SNAP_MS + LET_GO_MS) },
      { transform: 'scale(1.14, 1.3)', opacity: 0 }
    ], { duration: SNAP_MS + LET_GO_MS, delay: SNAP_DELAY_MS, easing: 'ease-out' })
  ];
}

function wash(bag, bar, btn) {
  const n = bag.node(document.createElement('span'));
  n.className = 'p4-endwash';
  n.setAttribute('aria-hidden', 'true');
  n.style.setProperty('--x', (btn.offsetLeft + btn.offsetWidth / 2) + 'px');
  n.style.setProperty('--y', (btn.offsetTop + btn.offsetHeight / 2) + 'px');
  bar.insertBefore(n, bar.firstChild);
  return bag.anim(n, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }],
    { duration: END_MS - SNAP_DELAY_MS, delay: SNAP_DELAY_MS, easing: 'ease-out' });
}

function beat(bag, btn, delay, strong) {
  const up = strong ? 1.08 : 1.04;
  return bag.anim(btn, [
    { transform: 'none' }, { transform: 'scale(' + up + ')', offset: 0.28 },
    { transform: 'scale(.985)', offset: 0.6 }, { transform: 'none' }
  ], { duration: strong ? 340 : SKIP_MS, delay, easing: 'ease-out', fill: 'none' });
}

function edgeLine(bag, bar, btn) {
  const w = bar.clientWidth;
  if (!w) return;
  flick(bag, bar, {
    width: w, height: LINE_ABOVE + LINE_BELOW, left: 0, top: -LINE_ABOVE,
    x0: 0, x1: btn.offsetLeft + 6, baseY: LINE_ABOVE, amp: LINE_ABOVE * 0.82, rAt: 0.84,
    drawMs: LINE_MS, fadeMs: LINE_FADE_MS, tail: 0.7,
    coreRgb: '255, 236, 200', glowRgb: COLORS.youRgb
  });
}

/* reason 'done' or 'skip'. Resolves when the moment is over; the bag goes then. */
export function playEnd(bar, info, track) {
  const done = info.reason === 'done';
  if (done) haptic(BUZZ);
  const btn = bar && bar.querySelector('.wo-bar-btn');
  if (!btn || info.reduced) return Promise.resolve();
  const bag = createBag();
  track(bag);
  if (done) {
    edgeLine(bag, bar, btn);
    snapRing(bag, bar, btn);
    wash(bag, bar, btn);
    beat(bag, btn, SNAP_DELAY_MS + 20, true);
  } else {
    beat(bag, btn, 0, false);
  }
  return new Promise((resolve) => {
    bag.add(resolve);
    bag.timeout(() => bag.release(), done ? END_MS : SKIP_MS);
  });
}
