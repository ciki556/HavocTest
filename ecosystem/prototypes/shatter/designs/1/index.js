/* Design 1: Obsidian punch.
   The screen turns to black volcanic glass at the punch: a dent with a spiderweb of radial and
   ring cracks, molten amber light bleeding through and pulsing, then the cells burst at you as
   thick 3D shards, with one 80 ms hit-stop, a sharp shake, and glowing dust while the card slams in.

   Timeline (real ms; the anim clock holds still during the hit-stop):
     0-150      charge: the screen is sucked in towards the punch, a pinpoint of light with a
                lens streak, the edges go dark
     150        punch: a white-hot flash, a star of cracks shoots out ahead of the glass, the
                middle dents in
     150-230    hit-stop (everything frozen on the impact frame)
     230-490    shake; the glass front runs out to the edges, cracks link up, a glint sweeps
                the glass, two pulses of heat
     600        burst: the cells fly at the camera (inner first) with a shock ring, some outer
                ones fall away
     900        the card slams in (stage cardIn), the dust is blown back and settles
     1840       settled
   Canvas 2D only (no WebGL needed). Reduced motion: the card fades in. */
import { createRun, cardIn, snapshot, isSlowDevice, range, COLORS } from '../../stage/lib.js';
import { buildWeb } from './geometry.js';
import { obsidian, cutShards, glowDot } from './glass.js';
import { createScene } from './scene.js';
import { createParticles } from './particles.js';

export const meta = Object.freeze({
  n: 1,
  name: 'Obsidian punch',
  idea: 'The screen turns to black glass where you hit it, molten light bleeds through the cracks, then the shards burst at you.'
});

const T = Object.freeze({
  HIT: 150,           // the punch lands (anim ms = real ms up to here)
  STOP: 80,           // hit-stop: real ms the frame is held
  SPREAD: 260,        // anim ms for the glass and cracks to reach the edges
  PULSE: 185,         // anim ms per heat pulse
  BURST: 520,         // anim ms when the shards go (real 600)
  CARD: 900,          // real ms the card starts
  END: 1840           // real ms it is settled (the card's slam ends at CARD + 880)
});
const MAX_PIXELS = 1.4e6;          // the fx canvas never has more device pixels than this
const SHAKE_PX = 14;               // the punch shake on a 390 px wide phone
const SHAKE_MS = 300;
const KICK_MS = 170;
const MOTE_DPR = 0.5;              // the soft motes in front of the card are drawn at half size

const LOOKS = Object.freeze({
  pb: { molten: '255, 146, 44', tint: '255, 160, 70', flash: '255, 214, 160', glint: 'rgb(255, 238, 214)', coldShare: 0, coldRim: 0, emberGrav: 240, rise: 0 },
  rank: { molten: '255, 170, 60', tint: '255, 190, 90', flash: '255, 226, 170', glint: 'rgb(255, 244, 222)', coldShare: 0, coldRim: 0, emberGrav: -160, rise: -220 },
  duel: { molten: '255, 146, 44', tint: '255, 160, 70', flash: '255, 214, 170', glint: 'rgb(236, 240, 255)', coldShare: 0.3, coldRim: 0.55, emberGrav: 220, rise: 0 }
});

function lookFor(kind) {
  const l = LOOKS[kind] || LOOKS.pb;
  return Object.freeze(Object.assign({}, l, {
    streak: ['rgb(255, 238, 210)', 'rgb(' + COLORS.youRgb + ')', 'rgb(' + COLORS.themRgb + ')']
  }));
}

function canvasDpr(run) {
  return Math.max(1, Math.min(run.dpr, Math.sqrt(MAX_PIXELS / Math.max(1, run.vw * run.vh))));
}

/* the punch zoom (draw back, snap in, hold through the hit-stop) and the decaying shake */
function shakeFrames(rnd, amp) {
  const total = T.HIT + T.STOP + SHAKE_MS;
  const frames = [{ transform: 'none', offset: 0, easing: 'cubic-bezier(.55, 0, .9, .4)' },
    { transform: 'scale(.968)', offset: (T.HIT - 1) / total },
    { transform: 'scale(1.05)', offset: T.HIT / total },
    { transform: 'scale(1.045)', offset: (T.HIT + T.STOP) / total }];
  const steps = 8;
  for (let i = 1; i <= steps; i += 1) {
    const f = Math.pow(1 - i / (steps + 1), 1.6);
    const a = rnd() * Math.PI * 2;
    const x = (Math.cos(a) * amp * f).toFixed(1); const y = (Math.sin(a) * amp * f).toFixed(1);
    const sc = (1 + 0.035 * f * f).toFixed(4);
    frames.push({ transform: 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + ((rnd() - 0.5) * 1.1 * f).toFixed(2) + 'deg) scale(' + sc + ')',
      offset: (T.HIT + T.STOP + SHAKE_MS * i / (steps + 1)) / total });
  }
  frames.push({ transform: 'none', offset: 1 });
  return { frames, total };
}

function kickFrames(rnd, amp) {
  const out = [{ transform: 'none' }];
  for (let i = 1; i <= 4; i += 1) {
    const f = 1 - i / 5; const a = rnd() * Math.PI * 2;
    out.push({ transform: 'translate3d(' + (Math.cos(a) * amp * f).toFixed(1) + 'px,' + (Math.sin(a) * amp * f).toFixed(1) + 'px,0)' });
  }
  out.push({ transform: 'none' });
  return out;
}

/* everything made before the run is on screen: glass, shards, canvases, particles */
async function prepare(run, target) {
  const dpr = canvasDpr(run);
  const shot = await snapshot(target, { dpr });
  run.bag.add(() => { shot.canvas.width = 0; shot.canvas.height = 0; });
  const slow = isSlowDevice();
  const web = buildWeb({ rect: shot.rect, impact: run.impact, seed: run.seed, slow });
  const look = lookFor(run.kind);
  const glass = obsidian(run.bag, shot, web.c, web.R, look.tint);
  const atlas = cutShards(run.bag, glass, shot, web.cells);
  glass.width = 0; glass.height = 0;              // the atlas has it all now
  const dots = [glowDot(run.bag, '255, 226, 180'), glowDot(run.bag, COLORS.youRgb), glowDot(run.bag, COLORS.themRgb)];
  const fxCanvas = run.bag.canvas(run.vw, run.vh, dpr);
  const topCanvas = run.bag.canvas(run.vw, run.vh, MOTE_DPR);
  const g = fxCanvas.getContext('2d');
  const gt = topCanvas.getContext('2d');
  if (!g || !gt) throw new Error('no 2D canvas');
  const scene = createScene({ g, bag: run.bag, dpr, web, shot, atlas, dots, look, T, vw: run.vw, vh: run.vh, slow });
  const count = slow ? { sparks: 40, embers: 60, dust: 30, motes: 6 } : { sparks: 80, embers: 130, dust: 60, motes: 12 };
  const parts = createParticles(run.rnd, look, count);
  return { web, scene, parts, dots, g, gt, fxCanvas, topCanvas, dpr };
}

export async function play(target, opts = {}) {
  const run = createRun(target, opts, meta);
  if (run.reduced) return run.still();
  let k;
  try {
    k = await prepare(run, target);
  } catch (e) {
    console.warn('[shatter 1] could not build the break; showing the card', e);
    return run.still();
  }
  run.fx.appendChild(k.fxCanvas);
  run.top.appendChild(k.topCanvas);
  run.begin();

  const amp = SHAKE_PX * Math.min(1.4, Math.max(0.8, Math.min(run.vw, run.vh) / 390));
  const shake = shakeFrames(run.rnd, amp);
  run.bag.anim(run.fx, shake.frames, { duration: shake.total, fill: 'none' });
  run.bag.anim(run.fx, kickFrames(run.rnd, amp * 0.45), { duration: KICK_MS, delay: T.BURST + T.STOP, fill: 'none', easing: 'ease-out' });
  run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: T.HIT, easing: 'ease-out' });
  run.bag.anim(k.topCanvas, [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: T.END - T.BURST - T.STOP, delay: T.BURST + T.STOP });
  const cardEnd = cardIn(run, T.CARD);

  const cardBox = run.card.value.hidden ? run.card.title : run.card.value;
  const kickAt = T.CARD + 230;
  let lastA = 0; let hitDone = false; let burstDone = false; let kicked = false;
  const anim = (t) => (t < T.HIT ? t : (t < T.HIT + T.STOP ? T.HIT : t - T.STOP));
  const frame = (t) => {
    const a = anim(t);
    if (!hitDone && a >= T.HIT) { hitDone = true; k.parts.hit(k.web.c); k.parts.step(14); }
    if (!burstDone && a >= T.BURST) { burstDone = true; k.parts.burst(k.web.c, k.web.edges, k.web.R); }
    if (!kicked && t >= kickAt) {
      kicked = true;
      const r = cardBox.getBoundingClientRect();
      k.parts.kick(r.left + r.width / 2, r.top + r.height / 2, range(run.rnd, 260, 340));
    }
    k.parts.step(Math.max(0, Math.min(50, a - lastA)));
    lastA = a;
    k.scene.draw(t, a);
    k.parts.draw(k.g, k.dots);
    k.gt.setTransform(MOTE_DPR, 0, 0, MOTE_DPR, 0, 0);
    k.gt.clearRect(0, 0, run.vw, run.vh);
    k.parts.drawMotes(k.gt, k.dots, 1);
    return t < T.END;
  };
  frame(0);
  run.bag.loop((t) => frame(t));
  run.bag.timeout(() => run.settle(), Math.max(T.END, cardEnd + 60));
  return run.done;
}
