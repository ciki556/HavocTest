/* Design 3: Forge burst.
   Lava cracks run out from the hit and the screen heats under a shimmer of haze, the hot spots
   going amber to white. A hit-stop, then it bursts in slow motion: molten pieces and embers
   ride a curl-noise draft upward, cooling white to amber to dark red. The card lands white-hot
   and cools to its normal look. Canvas 2D only (no WebGL needed); reduced motion = card fade. */
import { createRun, snapshot, rng, range, clamp, progress, ease, useCss, isSlowDevice, COLORS } from '../../stage/lib.js';
import { buildCracks, buildPieces, pieceCount } from './forge-geometry.js';
import { makeSprites, bakePiece, drawScreen, drawCracks, drawHotSpots, drawPieces, piecePose, glow, crackCache } from './forge-paint.js';
import { createEmbers } from './embers.js';
import { forgeCard, anvilRect } from './forge-card.js';

export const meta = Object.freeze({
  n: 3,
  name: 'Forge burst',
  idea: 'Lava cracks spread under a heat haze, it bursts in slow motion into molten pieces and embers that rise and cool, and the card lands red-hot.'
});

/* the timeline, ms after begin */
const T = Object.freeze({
  heat: 60, heatDur: 600,          // the surface heats
  crack: 130, crackDur: 510,       // the cracks run out (the last arm lands 20 ms before the hit)
  hit: 660, hold: 70,              // the hit, and the hit-stop
  burstDur: 1150,                  // the pieces fly and cool
  card: 1140,                      // the card is forged in
  fxOut: 1930, fxOutDur: 210,      // the break fades
  settle: 2150
});
const BURST = T.hit + T.hold;
const SHAKE_MS = 380;
const CRAWL = 0.24;                // the share of the run that is a steady crawl; the rest is the rush
const RUSH_POW = 2.6;
const POP_MS = 34;                 // the full-screen flash: two frames, then only the core glow
const RING_MS = 300;
const CARD_CLEAR = 0.6;            // the pieces dim this much as the card lands, so it reads
const SHAKE_PX = 11;
const EMBERS_PHONE = 820;
const EMBERS_DESK = 1200;
const HERE = (p) => new URL(p, import.meta.url).href;

/* how far the cracks have run: a steady crawl, then a rush that lands just before the hit */
function reachAt(cracks, t) {
  const p = progress(Math.min(t, T.hit), T.crack, T.crackDur);
  return cracks.maxD * (CRAWL * p + (1 - CRAWL) * Math.pow(p, RUSH_POW));
}

/* the front of every arm at time t (for the sparks it throws) */
function tipsAt(cracks, t) {
  const r = reachAt(cracks, t);
  return cracks.segs.filter((g) => g.d0 < r && g.d1 >= r);
}

function queueEmbers(run, fx) {
  const { embers, cracks, pieces, lean } = fx;
  const imp = run.impact;
  const big = run.kind === 'rank' ? 1.25 : 1;
  /* sparks off the running fronts */
  for (let at = T.crack + 40; at < T.hit; at += 20) {
    const tips = tipsAt(cracks, at);
    embers.emit(at, Math.min(4, tips.length), (r) => {
      const g = tips[Math.floor(r() * tips.length)];
      const a = Math.atan2(g.y2 - g.y1, g.x2 - g.x1) + range(r, -0.8, 0.8);
      const v = range(r, 60, 220);
      return { x: g.x2, y: g.y2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: range(r, 0.35, 0.8), heat: range(r, 0.75, 1), size: range(r, 1.2, 2.4) };
    });
  }
  /* the burst: from the cracks and from the heart of the hit */
  const segs = cracks.segs;
  embers.emit(BURST, Math.round(fx.max * 0.4 * big), (r) => {
    const fromHeart = r() < 0.38;
    const g = segs[Math.floor(r() * segs.length)];
    const k = r();
    const x = fromHeart ? imp.x + range(r, -26, 26) : g.x1 + (g.x2 - g.x1) * k;
    const y = fromHeart ? imp.y + range(r, -26, 26) : g.y1 + (g.y2 - g.y1) * k;
    const a = fromHeart ? r() * 6.2832 : Math.atan2(y - imp.y, x - imp.x) + range(r, -0.6, 0.6);
    const v = (fromHeart ? range(r, 260, 820) : range(r, 90, 420)) * big;
    const drop = r() < 0.12;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: range(r, 0.8, 1.6), heat: range(r, 0.82, 1), size: drop ? range(r, 5, 9) : range(r, 1.6, 4.4) };
  });
  /* the pieces shed embers as they fly */
  pieces.forEach((p) => {
    const count = 4 + Math.round(p.near * 8);
    for (let i = 0; i < count; i += 1) {
      const u = (i + 0.5) / count * p.life * 0.7;
      const q = piecePose(p, u, lean);
      embers.emit(BURST + u * T.burstDur, 1, (r) => ({
        x: q.x + range(r, -p.bw, p.bw) * 0.3, y: q.y + range(r, -p.bh, p.bh) * 0.3,
        vx: range(r, -60, 60), vy: range(r, -120, -20), life: range(r, 0.5, 1.1), heat: q.heat * range(r, 0.7, 1), size: range(r, 1, 2.6)
      }));
    }
  });
  /* the anvil: sparks off the card as it lands */
  const av = fx.anvil;
  embers.emit(T.card + 20, Math.round(80 * big), (r) => {
    const side = r() < 0.5 ? -1 : 1;
    const v = range(r, 160, 560);
    const a = side < 0 ? Math.PI + range(r, -0.2, 0.7) : -range(r, -0.2, 0.7);   // out and up
    return { x: av.x + (side < 0 ? 0 : av.w) + range(r, -6, 6), y: av.y + av.h * range(r, 0.3, 0.9),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - range(r, 60, 260), life: range(r, 0.35, 0.8), heat: 1, size: range(r, 1, 2.4) };
  });
  /* a last slow drift of cooling embers from below */
  embers.emit(T.card + 200, 40, (r) => ({
    x: run.rect.left + r() * run.rect.width, y: run.vh + 10, vx: 0, vy: range(r, -220, -120),
    life: range(r, 0.6, 1), heat: range(r, 0.4, 0.75), size: range(r, 1.2, 3)
  }));
}

function shakeFrames(rnd) {
  const frames = [{ transform: 'translate3d(0, 0, 0) scale(1.035)' }];
  const steps = 9;
  for (let i = 1; i < steps; i += 1) {
    const k = Math.pow(1 - i / steps, 2) * SHAKE_PX;
    const a = rnd() * 6.2832;
    frames.push({ transform: 'translate3d(' + (Math.cos(a) * k).toFixed(1) + 'px,' + (Math.sin(a) * k).toFixed(1) + 'px,0) scale(' + (1 + 0.035 * (1 - i / steps)).toFixed(4) + ')' });
  }
  frames.push({ transform: 'translate3d(0, 0, 0) scale(1)' });
  return frames;
}

/* everything the break needs, made before the overlay shows */
async function prepare(run) {
  const bag = run.bag;
  const dpr = run.dpr;
  const snapCanvas = bag.canvas(1, 1, 1);
  let snap = null;
  try { snap = await snapshot(run.target, { dpr, canvas: snapCanvas }); } catch (e) { console.warn('[forge] snapshot failed; breaking a dark screen', e); }
  const box = snap ? snap.rect : run.rect;
  const geo = rng(run.seed);
  const pieces = buildPieces(geo, run.impact, box, pieceCount(geo, run.vw));
  const cracks = buildCracks(geo, run.impact, box, pieces);
  const core = { x: run.impact.x, y: run.impact.y, r: cracks.reach * 0.75 };
  const tiles = pieces.map((p) => bakePiece(bag, snap, p, dpr, core));
  const max = Math.round((run.vw < 700 ? EMBERS_PHONE : EMBERS_DESK) * (isSlowDevice() ? 0.6 : 1));
  const lean = range(geo, -45, 45);
  const embers = createEmbers(rng(run.seed ^ 0x9E3779B9), { max, lean: lean * 0.6, blueShare: run.kind === 'duel' ? 0.2 : 0 });
  const canvas = bag.canvas(run.vw, run.vh, dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2D canvas');
  return { snap, cracks, pieces, tiles, embers, max, lean, canvas, ctx, sprites: makeSprites(bag), phase: geo() * 6.2832,
    paths: crackCache(cracks), glowCap: Math.max(run.rect.width, run.rect.height) * 0.6 };
}

/* one frame at t ms */
function paint(run, fx, t) {
  const dpr = run.dpr;
  const { ctx, snap, cracks, sprites } = fx;
  const imp = run.impact;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (t < BURST) {
    const tc = Math.min(t, T.hit);
    const heat = ease.inQuad(progress(tc, T.heat, T.heatDur));
    const reach = reachAt(cracks, tc);
    const scale = 1 - 0.01 * ease.outCubic(progress(tc, 0, 280)) + 0.026 * ease.inQuad(progress(tc, 470, 190));
    const flare = progress(t, T.hit - 40, 40);
    /* the hit-stop: the screen drops dark so the white-hot lines carry the frame */
    const stop = t >= T.hit ? 1 : 0;
    if (snap) drawScreen(ctx, snap, imp, { heat: heat + 0.55 * stop, haze: 4.2 * heat, scale, t: tc, phase: fx.phase });
    ctx.save();
    ctx.translate(imp.x, imp.y); ctx.scale(scale, scale); ctx.translate(-imp.x, -imp.y);
    drawHotSpots(ctx, cracks, sprites, { reach: reach + 60, heat: Math.max(heat, 0.25 * progress(t, 0, 160)), flare, alpha: 1 });
    drawCracks(ctx, cracks, sprites, { reach, heat, flare, alpha: 1, t: tc, path: fx.paths });
    ctx.restore();
  } else {
    const u = (t - BURST) / T.burstDur;
    const core = 1 - ease.outQuad(progress(t, BURST, 800));
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, sprites.red, imp.x, imp.y, Math.min(fx.glowCap, 380 * (0.6 + 0.6 * u)), 0.85 * core);
    glow(ctx, sprites.gold, imp.x, imp.y, 150 * (0.7 + u), 0.8 * core * core);
    ctx.globalCompositeOperation = 'source-over';
    const clear = 1 - CARD_CLEAR * ease.outQuad(progress(t, T.card - 60, 320));
    drawPieces(ctx, fx.pieces, fx.tiles, Math.min(u, 1), fx.lean, dpr, clear);
    /* the cracks burn out in the first moments */
    drawCracks(ctx, cracks, sprites, { reach: cracks.maxD, heat: 1, flare: 1, alpha: 1 - progress(t, BURST, 80), t, path: fx.paths });
    drawRing(ctx, run, progress(t, BURST, RING_MS));
  }
  /* the anvil flash where the card lands */
  const anvil = t < T.card ? 0 : 1 - ease.outCubic(progress(t, T.card, 420));
  if (anvil > 0 && fx.anvil) {
    const av = fx.anvil;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, sprites.gold, av.x + av.w / 2, av.y + av.h / 2, av.w * 0.9, 0.9 * anvil);
    glow(ctx, sprites.white, av.x + av.w / 2, av.y + av.h / 2, av.w * 0.55, 0.7 * anvil * anvil);
    ctx.globalCompositeOperation = 'source-over';
  }
  fx.embers.advance(t);
  fx.embers.draw(ctx, sprites);
  /* the white flash of the hit: a two-frame pop over the screen, a core that holds through the
     hit-stop, then gone fast */
  const flash = t < T.hit ? 0 : 1 - ease.outQuad(progress(t, BURST, 170));
  if (flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    /* tight while frozen, so the lines stay sharp; it blooms open on the release */
    const bloom = t < BURST ? 110 + 50 * progress(t, T.hit, T.hold) : 160 + 280 * ease.outCubic(progress(t, BURST, 170));
    glow(ctx, sprites.white, imp.x, imp.y, bloom, flash);
    const pop = 1 - progress(t, T.hit, POP_MS);
    if (pop > 0) {
      ctx.globalAlpha = 0.3 * pop;
      ctx.fillStyle = COLORS.youHot;
      ctx.fillRect(0, 0, run.vw, run.vh);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

/* the shock wave: a hot soft band with a thin bright lip, quick, out from the hit */
function drawRing(ctx, run, k) {
  if (k <= 0 || k >= 1) return;
  const imp = run.impact;
  const box = run.rect;
  const r = 24 + ease.outCubic(k) * Math.max(box.width, box.height) * 0.62;
  const fade = Math.pow(1 - k, 1.6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.left, box.top, box.width, box.height);
  ctx.clip();   // the wave runs through the screen that broke, not the empty sides on a desktop
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath();
  ctx.arc(imp.x, imp.y, r, 0, 6.2832);
  ctx.strokeStyle = '#FF6A18';
  ctx.globalAlpha = 0.32 * fade;
  ctx.lineWidth = 10 + 40 * (1 - k);
  ctx.stroke();
  ctx.strokeStyle = COLORS.you;
  ctx.globalAlpha = 0.55 * fade;
  ctx.lineWidth = 3 + 8 * (1 - k);
  ctx.stroke();
  ctx.strokeStyle = COLORS.youHot;
  ctx.globalAlpha = 0.8 * fade;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

export async function play(target, opts = {}) {
  const run = createRun(target, opts, meta);
  if (run.reduced) return run.still();
  let fx;
  try {
    await useCss(HERE('forge.css'));
    fx = await prepare(run);
  } catch (e) {
    console.warn('[forge] could not build the break; showing the card', e);
    return run.still();
  }
  run.fx.appendChild(fx.canvas);
  paint(run, fx, 0);
  run.begin();
  fx.anvil = anvilRect(run);
  queueEmbers(run, fx);
  const bag = run.bag;
  const t0 = performance.now();
  bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  bag.anim(fx.canvas, shakeFrames(rng(run.seed ^ 0x51ED)), { duration: SHAKE_MS, delay: BURST, fill: 'none', easing: 'linear' });
  bag.anim(fx.canvas, [{ opacity: 1 }, { opacity: 0 }], { duration: T.fxOutDur, delay: T.fxOut, easing: 'ease-in' });
  forgeCard(run, T.card);
  bag.loop(() => {
    const t = performance.now() - t0;
    paint(run, fx, clamp(t, 0, T.settle));
    return t < T.settle;
  });
  bag.timeout(() => run.settle(), T.settle);
  return run.done;
}
