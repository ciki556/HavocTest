/* Design 2 "Charge": the tick (about 520 ms, never holds a tap).
     0 ms     the check snaps in (squeeze, overshoot, settle) with a blue-white flash and a spark ring
              (the canvas sits above the rest veil, so the light stays bright as the screen dims)
     0 ms     a few sparks jump off the check; the row gives a tiny jolt sideways
     20 ms    a small arc leaves the check, drops to the row edge and runs along it to the left end
              (bottom edge, then top edge on the next tick, so the 20th set is not the 1st again)
     ~520 ms  the arc's tail has run out; everything is released
   The row is already .is-done when this runs: only light and a little transform are added. */
import { createBag, rng, range, ease, progress, CSS_EASE, isSlowDevice, settled } from '../../stage/lib.js';
import { overlay, strokeArc, strokeRing, glowDot, makeSparks, drawSparks, boxIn } from './draw.js';
import { edgeRoute, routeLength, arcPoints } from './geo.js';

export const TICK_MS = 520;
const SNAP_MS = 300;
const FLASH_MS = 260;
const RING_MS = 380;
const JOLT_MS = 180;
const ARC_START_MS = 20;
const ARC_RUN_MS = 250;          // the head runs the whole route in this
const ARC_TAIL_PX = 130;         // how much of the line is lit behind the head
const ARC_FADE_FROM_MS = 300;
const CATCH_UP_MS = TICK_MS - ARC_START_MS - ARC_RUN_MS - 30;   // the tail runs in to the end
const PAD_Y = 10;                // the canvas reaches past the row so the glow is not clipped
const PAD_X = 6;
const RESHAKE_EVERY = 2;         // a new set of kinks every 2 frames: the arc crackles
const SPARKS = 7;
const VEIL_Z = 57;               // the veil is 55 and the bar 60: over the one, under the other
const RING_FROM = 1.05;          // the spark ring, in check radii
const RING_TO = 1.85;
const SPARKS_SLOW = 4;

function snapCheck(bag, tick) {
  const flash = bag.node(document.createElement('span'));
  flash.className = 'c2-flash';
  tick.prepend(flash);
  const icon = tick.querySelector('svg');
  return [
    bag.anim(tick, [
      { transform: 'scale(.8)' },
      { transform: 'scale(1.1)', offset: 0.38 },
      { transform: 'scale(1)' }
    ], { duration: SNAP_MS, easing: CSS_EASE.kit, fill: 'none' }),
    icon && bag.anim(icon, [
      { transform: 'scale(.3) rotate(-18deg)', opacity: 0 },
      { transform: 'scale(1.18) rotate(4deg)', opacity: 1, offset: 0.5 },
      { transform: 'scale(1) rotate(0deg)', opacity: 1 }
    ], { duration: SNAP_MS, easing: 'ease-out', fill: 'none' }),
    bag.anim(flash, [
      { transform: 'scale(.35)', opacity: 1 },
      { transform: 'scale(1.5)', opacity: 0 }
    ], { duration: FLASH_MS, easing: CSS_EASE.expo })
  ];
}

function jolt(bag, row, dir) {
  return bag.anim(row, [
    { transform: 'translateX(0)' },
    { transform: 'translateX(' + (2 * dir) + 'px)', offset: 0.25 },
    { transform: 'translateX(' + (-1 * dir) + 'px)', offset: 0.6 },
    { transform: 'translateX(0)' }
  ], { duration: JOLT_MS, easing: 'ease-out', fill: 'none' });
}

/* Where the canvas goes: above the rest veil (the screen darkens as the rest starts, and the arc
   must stay bright), so in the veil's positioned parent; without a veil, in the row itself. */
function hostFor(row) {
  const app = row.closest('.wo');
  const veil = app && app.querySelector('.wo-veil');
  const host = veil && veil.offsetParent;
  return host ? { host, z: VEIL_Z } : { host: row, z: 3 };
}

/* the arc and the sparks on one canvas over the row; resolves when the tail has run out */
function runArc(bag, row, tick, ctxInfo) {
  const { host, z } = hostFor(row);
  const r = host === row ? { left: 0, top: 0, width: row.offsetWidth, height: row.offsetHeight } : boxIn(row, host);
  const lay = overlay(bag, host, { left: r.left - PAD_X, top: r.top - PAD_Y, width: r.width + PAD_X * 2, height: r.height + PAD_Y * 2 }, z);
  const local = { left: PAD_X, top: PAD_Y, width: r.width, height: r.height };
  const b = boxIn(tick, row);
  const btn = { left: b.left + PAD_X, top: b.top + PAD_Y, width: b.width, height: b.height };
  const ringAt = { x: btn.left + btn.width / 2, y: btn.top + btn.height / 2, r: btn.width / 2 };
  const edge = ctxInfo.index % 2 === 0 ? 'top' : 'bottom';
  const route = edgeRoute(local, btn, edge);
  const len = routeLength(route);
  const rnd = rng(ctxInfo.seed);
  const amp = range(rnd, 2.2, 3.4);
  const sparks = makeSparks(rnd, btn.left + btn.width / 2, btn.top + btn.height / 2, isSlowDevice() ? SPARKS_SLOW : SPARKS);
  let frame = 0;
  let shake = rng(ctxInfo.seed ^ 0x9e37);
  return new Promise((resolve) => {
    bag.loop((t) => {
      const { ctx } = lay;
      ctx.clearRect(0, 0, lay.width, lay.height);
      ctx.globalCompositeOperation = 'lighter';
      drawSparks(ctx, sparks, t);
      const rp = progress(t, 0, RING_MS);
      if (rp < 1) strokeRing(ctx, ringAt.x, ringAt.y, ringAt.r * (RING_FROM + (RING_TO - RING_FROM) * ease.outExpo(rp)), 1 - rp);
      const run = progress(t, ARC_START_MS, ARC_RUN_MS);
      const head = len * ease.outCubic(run);
      const lead = Math.max(0, head - ARC_TAIL_PX);
      const tail = lead + (head - lead) * ease.inQuad(progress(t, ARC_START_MS + ARC_RUN_MS, CATCH_UP_MS));
      const alpha = 1 - ease.inQuad(progress(t, ARC_FADE_FROM_MS, TICK_MS - ARC_FADE_FROM_MS));
      if (frame % RESHAKE_EVERY === 0) shake = rng((ctxInfo.seed + frame * 7919) >>> 0);
      frame += 1;
      if (t >= ARC_START_MS && head - tail > 1) {
        const pts = arcPoints(route, tail, head, shake, amp);
        strokeArc(ctx, pts, alpha);
        if (run < 1) glowDot(ctx, pts[pts.length - 1].x, pts[pts.length - 1].y, 7, alpha);
      }
      if (t >= TICK_MS) { ctx.clearRect(0, 0, lay.width, lay.height); resolve(); return false; }
      return true;
    });
    bag.add(resolve);               // a release before the end still settles the promise
  });
}

/* Plays the tick on `row`. Returns a promise that settles within TICK_MS (plus a frame). */
export function playTick(row, ctxInfo, track) {
  const tick = ctxInfo.tick || row.querySelector('.wo-tick');
  if (!tick) return Promise.resolve();
  const bag = createBag();
  const untrack = track(bag);
  const anims = snapCheck(bag, tick).concat([jolt(bag, row, ctxInfo.index % 2 === 0 ? -1 : 1)]);
  const arc = runArc(bag, row, tick, ctxInfo);
  return Promise.all([arc, settled(anims)]).then(() => { bag.release(); untrack(); });
}
