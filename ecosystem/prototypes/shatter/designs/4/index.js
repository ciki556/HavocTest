/* Design 4: Floodlight glass. The screen is a pane of tempered glass under a stadium floodlight.
   A glint runs over it, the pane bows in at the hit, cracks race out, a short freeze (hit-stop),
   then it bursts into triangles that spin in real 3D, each catching amber and blue rim light.
   A short burst of light comes through the hole and glass dust flies; shards near you go soft
   (depth of field). Then the floodlight clunks on: glass and dust that cross its beam light up,
   the rest falls out of frame, and the card lands in the beam (glass behind it goes clear).
   WebGL draws it (gl.js); without WebGL, Canvas 2D draws the same break (flat.js).
   Add ?gl=0 to the page to see the 2D path. */
import {
  createRun, cardIn, snapshot, useCss, supportsWebGL, isSlowDevice, progress, ease, lerp, COLORS
} from '../../stage/lib.js';
import { buildShards, buildDust, rayPattern } from './geometry.js';
import { createGl } from './gl.js';
import { createFlat } from './flat.js';

export const meta = Object.freeze({
  n: 4,
  name: 'Floodlight glass',
  idea: 'The screen is glass under a stadium light: it bursts into spinning 3D shards that catch amber and blue light, rays blast through the hole, and the card lands in the beam.'
});

/* the timeline, ms from begin() */
const T = Object.freeze({
  sheen: 0,          // a glint runs over the pane
  dent: 30,          // the pane bows in
  impact: 130,       // the hit: flash, cracks race out, shake
  crackRun: 80,      // how long the cracks take to reach the edges
  release: 220,      // after the hit-stop the glass lets go
  bg: 220,           // the rest of the page goes black over this long
  cone: 430,         // the floodlight clunks on while the glass is still in the air
  coneMs: 420,       // the flicker's length
  card: 640,         // the card lands in the beam
  clearMs: 180,      // glass behind the card goes clear over this long, so the words read
  glOut: 860,        // the break fades ...
  glOutMs: 280,      // ... over this long
  settleMin: 1540
});
/* the floodlight's flicker (opacity keyframes): the CSS lamp and the light on the glass share it */
const FLICK = Object.freeze([[0, 0], [0.12, 0.9], [0.24, 0.15], [0.4, 1], [0.55, 0.72], [1, 1]]);
const NO_BOX = Object.freeze([0, 0, 0, 0]);
const MAX_PIXELS = 3.3e6;     // a canvas never draws more than this many pixels
const THICK_PX = 3.5;           // tempered glass, seen edge on
const DENT_PX = 14;
const SHAKE_PX = 9;
const BEAM_SLOPE = 0.404;       // tan(22 deg): the CSS cone's half angle (.fl4-cone)
const BEAM_APEX = -0.06;       // the cone's apex, as a share of the screen height above the top
const here = (p) => new URL(p, import.meta.url).href;

function looks(kind, vw, vh) {
  const focal = Math.max(vw, vh) * 1.15;
  const keyRgb = COLORS.youRgb; const fillRgb = COLORS.themRgb;
  if (kind === 'duel') return { key: COLORS.you, fill: COLORS.them, keyRgb, fillRgb, focal, rays: 0.85, split: 1 };
  if (kind === 'rank') return { key: COLORS.you, fill: '#4F63B8', keyRgb, fillRgb, focal, rays: 1.0, split: 0 };
  return { key: COLORS.you, fill: '#56689F', keyRgb, fillRgb, focal, rays: 0.9, split: 0 };
}

function wantsGl() {
  try { if (new URLSearchParams(location.search).get('gl') === '0') return false; } catch (e) { /* no location */ }
  return supportsWebGL();
}

/* the flicker's level at p (0..1 through it), the same curve the CSS lamp runs */
function flickAt(p) {
  for (let i = 1; i < FLICK.length; i += 1) {
    const [p1, v1] = FLICK[i];
    if (p <= p1) {
      const [p0, v0] = FLICK[i - 1];
      return lerp(v0, v1, (p - p0) / (p1 - p0));
    }
  }
  return 1;
}

/* every uniform of frame t (ms from begin) */
function frameAt(t, run, look, pattern, reach, box = NO_BOX) {
  const crackP = progress(t, T.impact, T.crackRun);
  const after = t - T.release;
  const flash = t < T.impact ? 0 : 1.7 * Math.exp(-(t - T.impact) / 60);
  /* light through the hole: a short burst, gone before the card lands */
  const rays = after <= 0 ? 0
    : look.rays * ease.outCubic(progress(after, 0, 70)) * (1 - ease.outQuad(progress(after, 50, 420)));
  return {
    time: after / 1000,
    impact: run.impact,
    sheen: lerp(-0.35, 1.7, ease.inOutCubic(progress(t, T.sheen, T.impact + 20))),
    dent: t < T.release ? DENT_PX * ease.inCubic(progress(t, T.dent, T.impact - T.dent)) : 0,
    thick: t < T.impact ? 0 : THICK_PX,
    crack: t < T.impact ? 0 : lerp(1, 0.14, ease.outQuad(progress(after, 0, 200))),
    crackR: reach * ease.outQuart(crackP) + 1,
    flash,
    core: after <= 0 ? 0 : 1.4 * Math.exp(-after / 170),
    rays,
    reach: 160 + 420 * ease.outCubic(progress(after, 0, 360)),
    turn: pattern.turn * (t / 1000),
    dim: lerp(1, 0.74, progress(after, 0, 420)),
    beam: flickAt(progress(t, T.cone, T.coneMs)) * (t >= T.cone ? 1 : 0),
    clear: box,
    clearK: ease.outQuad(progress(t, T.card, T.clearMs)),
    beamApex: run.vh * BEAM_APEX,
    beamSlope: BEAM_SLOPE,
    split: look.split
  };
}

/* the push-in before the hit, then the shake: on the whole break layer */
function shakeFrames(run) {
  const r = run.rnd;
  const frames = [
    { transform: 'scale(1)', offset: 0 },
    { transform: 'scale(0.984)', offset: T.impact / 600, easing: 'cubic-bezier(.2, 0, .2, 1)' }
  ];
  const steps = 7;
  for (let i = 1; i <= steps; i += 1) {
    const a = SHAKE_PX * Math.pow(1 - i / (steps + 1), 1.6);
    const ang = r() * Math.PI * 2;
    frames.push({
      transform: 'translate3d(' + (Math.cos(ang) * a).toFixed(1) + 'px,' + (Math.sin(ang) * a).toFixed(1) + 'px,0) scale(' + (1 + 0.012 * (1 - i / steps)).toFixed(4) + ')',
      offset: (T.impact + i * 32) / 600
    });
  }
  frames.push({ transform: 'none', offset: 1 });
  return frames;
}

function floodlight(run) {
  const make = (cls) => {
    const n = document.createElement('span');
    n.className = cls;
    n.setAttribute('aria-hidden', 'true');
    return n;
  };
  const parts = { cone: make('fl4-cone'), lamp: make('fl4-lamp'), streak: make('fl4-streak'), floor: make('fl4-floor') };
  run.root.insertBefore(parts.floor, run.pool);
  run.root.insertBefore(parts.cone, run.pool);
  run.root.insertBefore(parts.lamp, run.pool.nextSibling);
  run.root.insertBefore(parts.streak, parts.lamp.nextSibling);
  return parts;
}

/* the floodlight clunks on: a flicker, then full */
function lightOn(run, parts) {
  const a = (el, frames, o) => run.bag.anim(el, frames, o);
  const flick = FLICK.map(([offset, opacity]) => ({ opacity, offset }));
  a(parts.lamp, flick, { duration: T.coneMs, delay: T.cone });
  a(parts.streak, [{ opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'scaleX(1.15)', offset: 0.4 }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 520, delay: T.cone + 40, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  a(parts.cone, flick.map((f) => Object.assign({}, f, { transform: 'scaleY(' + (0.92 + 0.08 * f.opacity).toFixed(3) + ')' })), { duration: T.coneMs, delay: T.cone });
  a(parts.floor, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 520, delay: T.card + 60, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}

/* the card and its buttons at rest (measured before their entrance starts), as [x0, y0, x1, y1] px */
function cardBox(run) {
  const rects = [run.card.card, run.card.actions].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
  if (!rects.length) return NO_BOX;
  return Object.freeze([
    Math.min(...rects.map((r) => r.left)), Math.min(...rects.map((r) => r.top)),
    Math.max(...rects.map((r) => r.right)), Math.max(...rects.map((r) => r.bottom))
  ]);
}

function canvasSize(run) {
  const px = run.vw * run.vh;
  return Math.min(run.dpr, Math.sqrt(MAX_PIXELS / px));
}

async function prepare(run, target) {
  const dpr = canvasSize(run);
  const shot = await snapshot(target, { dpr: Math.min(2, run.dpr) });
  run.bag.add(() => { shot.canvas.width = 0; shot.canvas.height = 0; });
  const canvas = run.bag.canvas(run.vw, run.vh, dpr);
  const look = looks(run.kind, run.vw, run.vh);
  const pattern = rayPattern(run.seed);
  const base = { seed: run.seed, impact: run.impact, rect: shot.rect, kind: run.kind };
  const common = { bag: run.bag, canvas, shot: shot.canvas, pattern, vw: run.vw, vh: run.vh, dpr, look, rect: shot.rect };
  let painter = null;
  let level = 'full';
  if (wantsGl()) {
    try {
      const shards = buildShards(Object.assign({ level: 'full' }, base));
      painter = createGl(Object.assign({ shards, dust: buildDust({ seed: run.seed, impact: run.impact, level: isSlowDevice() ? 'lite' : 'full' }) }, common));
    } catch (e) {
      console.warn('[shatter 4] WebGL did not start; drawing in 2D', e);
      painter = null;
    }
  }
  if (!painter) {
    level = 'lite';
    const ctxCanvas = run.bag.canvas(run.vw, run.vh, dpr);   // a canvas that had a webgl try cannot give 2D
    canvas.remove();
    painter = createFlat(Object.assign({}, common, {
      canvas: ctxCanvas,
      shards: buildShards(Object.assign({ level: 'lite' }, base)),
      dust: buildDust({ seed: run.seed, impact: run.impact, level: 'lite' })
    }));
    return { painter, canvas: ctxCanvas, look, pattern, rect: shot.rect, level };
  }
  return { painter, canvas, look, pattern, rect: shot.rect, level };
}

export async function play(target, opts = {}) {
  const run = createRun(target, opts, meta);
  if (run.reduced) return run.still();
  await useCss(here('floodlight.css'));
  let scene;
  try {
    scene = await prepare(run, target);
  } catch (e) {
    console.warn('[shatter 4] the break could not be built; showing the card', e);
    return run.still();
  }
  const { painter, canvas, look, pattern, rect } = scene;
  const reach = Math.hypot(rect.width, rect.height);
  const back = document.createElement('span');
  back.className = 'fl4-back';
  back.style.cssText = 'left:' + rect.left + 'px;top:' + rect.top + 'px;width:' + rect.width + 'px;height:' + rect.height + 'px';
  run.fx.append(back, canvas);
  const parts = floodlight(run);
  run.root.dataset.renderer = scene.level === 'full' ? 'webgl' : '2d';
  const first = frameAt(0, run, look, pattern, reach);
  if (painter.warm) painter.warm(first); else painter.draw(first);   // shaders and texture warm before the first frame

  run.begin();
  const box = cardBox(run);
  const fxOrigin = (run.impact.x).toFixed(1) + 'px ' + (run.impact.y).toFixed(1) + 'px';
  run.fx.style.transformOrigin = fxOrigin;
  run.bag.add(() => { run.fx.style.transformOrigin = ''; });
  run.bag.anim(run.fx, shakeFrames(run), { duration: 600 });
  run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: T.bg, delay: T.release, easing: 'ease-out' });
  run.bag.anim(canvas, [{ opacity: 1 }, { opacity: 0 }], { duration: T.glOutMs, delay: T.glOut, easing: 'ease-in' });
  lightOn(run, parts);
  const end = cardIn(run, T.card);
  const last = T.glOut + T.glOutMs;
  run.bag.loop((t) => {
    if (!painter.draw(frameAt(t, run, look, pattern, reach, box))) return false;
    return t < last;
  });
  run.bag.timeout(() => run.settle(), Math.max(end, T.settleMin) + 40);
  return run.done;
}
