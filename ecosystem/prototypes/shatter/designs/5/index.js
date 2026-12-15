/* Design 5: Implosion.
   Everything on the screen is pulled into the impact point: the pieces spiral in, stretch, shrink
   and heat up until only one bright point is left. One beat of total stillness. Then the blast: a
   flash, amber and blue rings with a colour fringe, the pieces fly back out at you with streaks
   and sparks, and the card is born out of the point and bounces into the centre.
   Canvas 2D only (no WebGL needed). Same seed + impact = the same break. See look.js for the
   timeline and what a seed changes. */
import { createRun, snapshot, useCss, isSlowDevice } from '../../stage/lib.js';
import { cellSize, cutVortex, buildAtlas } from './geometry.js';
import { T, RGB, makeLook, palette } from './look.js';
import { createRenderer } from './render.js';
import { cardBurst } from './card.js';

export const meta = Object.freeze({
  n: 5,
  name: 'Implosion',
  idea: 'The screen is pulled into one point of light, a beat of stillness, then a shockwave blasts it back out and the card bounces in.'
});

const here = (path) => new URL(path, import.meta.url).href;
const SHAKE_STEPS = 12;    // about 27 ms a step: a shake, not a wobble
const SHAKE_PX = 12;
const SHAKE_MS = 320;
const LEAN_IN = 1.035;     // the camera leans in while the screen falls into the hole
const HOLD_IN = 1.045;     // ... and a little more while the ring closes (the breath before the hit)
const PUNCH = 1.065;       // ... and is punched back at the blast

/* the screen cut into pieces and drawn into the atlas; null if it could not be copied */
async function cutScreen(run, target, look) {
  let shot = null;
  try {
    shot = await snapshot(target, { dpr: run.dpr });
    const r = shot.rect;
    const cut = cutVortex(r.width, r.height, run.impact.x - r.left, run.impact.y - r.top, run.rnd, look);
    const pieces = buildAtlas(run.bag, shot, cut.shards, run.dpr, RGB.heat);
    /* the pieces in viewport px: the atlas keeps target px, so only the pivots move */
    const shards = pieces.shards.map((s) => Object.freeze(Object.assign({}, s, { cx: s.cx + r.left, cy: s.cy + r.top })));
    return Object.freeze(Object.assign({}, pieces, { shards }));
  } catch (e) {
    console.warn('[shatter 5] could not copy the screen; the blast runs without its pieces', e);
    return null;
  } finally {
    if (shot) { shot.canvas.width = 0; shot.canvas.height = 0; }
  }
}

/* one animation on the layer: lean in, hold through the stillness, punch and shake at the blast */
function camera(run) {
  const total = T.BANG + SHAKE_MS;
  const frames = [
    { transform: 'scale(1)', offset: 0, easing: 'cubic-bezier(.5, 0, .9, .5)' },
    { transform: 'scale(' + LEAN_IN + ')', offset: T.IN_END / total },
    { transform: 'scale(' + LEAN_IN + ')', offset: (T.BANG - T.CHARGE) / total, easing: 'cubic-bezier(.6, 0, 1, 1)' },
    { transform: 'scale(' + HOLD_IN + ')', offset: T.BANG / total }
  ];
  for (let i = 0; i < SHAKE_STEPS; i += 1) {
    const left = Math.pow(1 - i / SHAKE_STEPS, 2.2);
    const x = (run.rnd() * 2 - 1) * SHAKE_PX * left;
    const y = (run.rnd() * 2 - 1) * SHAKE_PX * left;
    const s = 1 + (PUNCH - 1) * left;
    frames.push({ transform: 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) scale(' + s.toFixed(3) + ')',
      offset: (T.BANG + 8 + (i * (SHAKE_MS - 8)) / SHAKE_STEPS) / total });
  }
  frames.push({ transform: 'none', offset: 1 });
  run.fx.style.transformOrigin = run.impact.x.toFixed(1) + 'px ' + run.impact.y.toFixed(1) + 'px';
  run.bag.anim(run.fx, frames, { duration: total });
}

export async function play(target, opts = {}) {
  const run = createRun(target, opts, meta);
  if (run.reduced) return run.still();
  await useCss(here('implosion.css'));
  const slow = isSlowDevice();
  const r = run.rect;
  const look = makeLook(run.rnd, run.kind, cellSize(r.width, r.height, slow));
  const pieces = await cutScreen(run, target, look);

  const canvas = run.bag.canvas(run.vw, run.vh, run.dpr);
  run.fx.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return run.still();
  const frame = createRenderer({
    ctx, dpr: run.dpr, vw: run.vw, vh: run.vh, rect: r, impact: run.impact,
    look, pal: palette(run.kind), rnd: run.rnd, pieces, slow
  });
  frame(0);   // the first frame on screen is the screen itself, whole

  run.begin();
  frame.keepClear(run.card.card.getBoundingClientRect());   // measured before any card transform
  run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 60, easing: 'ease-in' });
  camera(run);
  run.bag.loop((t) => { frame(t); return t < T.END; });
  cardBurst(run, T.BANG, look.glint);
  run.bag.timeout(() => run.settle(), T.SETTLE);
  return run.done;
}
