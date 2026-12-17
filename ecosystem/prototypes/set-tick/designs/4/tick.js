/* Design 4, Pulse: the tick. One strong heartbeat (about 600 ms):
     0 ms     the check pops (lub) and the row thumps; a glowing pen starts a heartbeat line along the
              row's bottom edge (an underline, never through the numbers): a small bump, the tall
              spike in the gap between the set number and the weight (in time with the thump), a low bump
     ~300 ms  the pen runs into the check: a second, smaller beat (dub) and a ring goes out
     ~600 ms  the line has faded, everything is gone
   The state is already drawn (row .is-done, amber check). This only adds motion on top. */
import { createBag, rng, range, haptic, CSS_EASE, COLORS } from '../../stage/lib.js';
import { flick } from './ecg.js';

export const TICK_MS = 600;
const BEAT_MS = 480;
const DRAW_MS = 300;          // the pen reaches the check (the dub)
const FADE_MS = 260;
const LUB = 0.12;             // where in BEAT_MS the first, strong beat peaks
const DUB = DRAW_MS / BEAT_MS;
const BUZZ = Object.freeze([14, 70, 8]);
const PAD_X = 10;
const LINE_BOTTOM = 5;        // the line runs this far above the row's bottom edge, under the fields
const SPIKE_AMP = 0.62;       // the spike's height, as a share of the row
const DIP_SCALE = 0.3;        // the dips below the line stay small, inside the row
const RAT_FALLBACK = 0.13;

function span(cls) {
  const n = document.createElement('span');
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  return n;
}

const CHECK_BEAT = Object.freeze([
  { transform: 'scale(.8)' },
  { transform: 'scale(1.16)', offset: LUB + 0.02 },
  { transform: 'scale(.96)', offset: 0.36 },
  { transform: 'scale(1.07)', offset: DUB + 0.02 },
  { transform: 'none' }
]);
const ROW_BEAT = Object.freeze([
  { transform: 'none' },
  { transform: 'translateY(-2px) scale(1.022)', offset: LUB },
  { transform: 'scale(.997)', offset: 0.34 },
  { transform: 'scale(1.008)', offset: DUB },
  { transform: 'none' }
]);
const BEAT_OPTS = Object.freeze({ duration: BEAT_MS, easing: 'ease-out', fill: 'none' });

/* The rest veil dims the rows at once. The light of the beat (wash, line, a lit copy of the check)
   goes in a layer just above the veil, over the row, so it shines through and then sinks. */
function lightLayer(bag, row) {
  const veil = document.querySelector('.wo-veil');
  const host = veil && veil.parentElement;
  const r = row.getBoundingClientRect();
  const layer = bag.node(span('p4-layer'));
  if (host) {
    const v = veil.getBoundingClientRect();
    layer.style.position = getComputedStyle(veil).position === 'fixed' ? 'fixed' : 'absolute';
    layer.style.left = (r.left - v.left) + 'px';
    layer.style.top = (r.top - v.top) + 'px';
    veil.after(layer);
  } else {
    layer.style.left = '0px';
    layer.style.top = '0px';
    row.appendChild(layer);
  }
  layer.style.width = r.width + 'px';
  layer.style.height = r.height + 'px';
  return { layer, w: r.width, h: r.height, x: r.left, y: r.top };
}

function litCheck(bag, box, tick) {
  const t = tick.getBoundingClientRect();
  const ghost = span('p4-ghost');
  ghost.style.left = (t.left - box.x) + 'px';
  ghost.style.top = (t.top - box.y) + 'px';
  ghost.style.width = t.width + 'px';
  ghost.style.height = t.height + 'px';
  const core = span('p4-core');
  const ring = span('p4-ripple');
  const icon = tick.querySelector('svg');
  const mark = icon ? icon.cloneNode(true) : span('');
  ghost.append(ring, core, mark);
  box.layer.appendChild(ghost);
  bag.anim(ghost, CHECK_BEAT, BEAT_OPTS);
  bag.anim(ghost, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }],
    { duration: TICK_MS, easing: 'ease-in' });
  bag.anim(mark, [{ transform: 'scale(.3) rotate(-24deg)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 300, delay: 30, easing: CSS_EASE.spring, fill: 'backwards' });
  bag.anim(core, [{ transform: 'scale(.35)', opacity: 1 }, { transform: 'scale(1.3)', opacity: 0 }],
    { duration: 280, easing: CSS_EASE.expo });
  bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.95 }, { transform: 'scale(1.9)', opacity: 0 }],
    { duration: TICK_MS - DRAW_MS, delay: DRAW_MS - 20, easing: CSS_EASE.expo });
  return t;
}

function litRow(bag, box) {
  const wash = span('p4-wash');
  box.layer.appendChild(wash);
  bag.anim(box.layer, ROW_BEAT, BEAT_OPTS);
  bag.anim(wash, [
    { opacity: 0 }, { opacity: 1, offset: LUB }, { opacity: 0.35, offset: 0.4 },
    { opacity: 0.6, offset: DUB }, { opacity: 0 }
  ], { duration: TICK_MS, easing: 'ease-out' });
}

/* Where the spike goes: the gap between the set number and the weight field (0..1 along the line). */
function spikeAt(row, box, x0, x1) {
  const n = row.querySelector('.wo-set-n');
  const f = row.querySelector('.wo-field');
  if (!n || !f) return RAT_FALLBACK;
  const gap = (n.getBoundingClientRect().right + f.getBoundingClientRect().left) / 2 - box.x;
  return Math.min(0.4, Math.max(0.06, (gap - x0) / (x1 - x0)));
}

function line(bag, row, box, t, seed) {
  if (!box.w || !box.h) return;
  const rnd = rng(seed);
  const x0 = PAD_X;
  const x1 = Math.max(PAD_X + 40, t.left - box.x + 4);
  flick(bag, box.layer, {
    width: box.w, height: box.h, left: 0, top: 0, x0, x1,
    baseY: box.h - LINE_BOTTOM, amp: box.h * SPIKE_AMP * range(rnd, 0.92, 1), down: DIP_SCALE,
    rAt: spikeAt(row, box, x0, x1),
    drawMs: DRAW_MS, fadeMs: FADE_MS, tail: 0.6,
    coreRgb: '255, 236, 200', glowRgb: COLORS.youRgb
  });
}

/* Resolves after TICK_MS; the bag is released then (or earlier when the row ticks again). */
export function playTick(row, ctx, live) {
  const old = live.get(row);
  if (old) old.release();
  const bag = createBag();
  live.set(row, bag);
  const tick = ctx.tick || row.querySelector('.wo-tick');
  haptic(BUZZ);
  const box = lightLayer(bag, row);
  bag.anim(row, ROW_BEAT, BEAT_OPTS);
  if (tick) bag.anim(tick, CHECK_BEAT, BEAT_OPTS);
  litRow(bag, box);
  if (tick) line(bag, row, box, litCheck(bag, box, tick), ctx.seed >>> 0);
  return new Promise((resolve) => {
    const done = () => { if (live.get(row) === bag) live.delete(row); bag.release(); resolve(); };
    bag.add(resolve);           // released early (a new tick on this row, destroy): resolve at once
    bag.timeout(done, TICK_MS);
  });
}
