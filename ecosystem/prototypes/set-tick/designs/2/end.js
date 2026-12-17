/* Design 2 "Charge": the end of the rest, on the NEW bar (the next set with Tick).
   'done' (about 680 ms):
     0 ms     a blue wash sweeps the bar once; a bolt runs along the bar's top seam from the left
              (above the next-set text, never through it), forks jumping up off it
     130 ms   the bolt reaches Tick and flashes full, then re-strikes twice and fades
     110 ms   Tick pops and two "fully charged" rings pulse out of it; sparks off the hit point
   'skip': one quiet ring on Tick, no bolt (about 220 ms). */
import { createBag, rng, range, ease, progress, CSS_EASE, isSlowDevice, settled } from '../../stage/lib.js';
import { overlay, strokeArc, glowDot, makeSparks, drawSparks, boxIn } from './draw.js';
import { boltPoints, seamRoute, routeLength, arcPoints, pointAt } from './geo.js';

export const END_MS = 680;
const LEADER_MS = 130;
const FULL_MS = 70;              // the whole channel lit after the leader lands
const RESTRIKES = Object.freeze([200, 285]);
const FADE_FROM_MS = 300;
const FADE_MS = 240;
const POP_AT_MS = 110;
const POP_MS = 320;
const RING_MS = 440;
const RING_GAP_MS = 120;
const WASH_MS = 440;
const SKIP_RING_MS = 220;     // quiet and short: Skip is a choice, not a moment
const BRANCHES = 2;
const SEAM_Y = 3;                // the bolt rides the bar's top seam, above the next-set text
const PAD_TOP = 18;              // the canvas reaches above the bar for the glow and the forks
const SPARKS = 6;
const SPARKS_SLOW = 3;

function target(bar) {
  const btn = bar.querySelector('[data-tick]') || bar.querySelector('.wo-bar-btn');
  const box = btn ? boxIn(btn, bar) : { left: bar.offsetWidth - 120, top: 12, width: 100, height: 52 };
  return { btn, box };
}

function ringOver(bag, bar, box, cls) {
  const r = bag.node(document.createElement('span'));
  r.className = cls;
  Object.assign(r.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
  bar.appendChild(r);
  return r;
}

/* short forks that jump up off the seam, out of the bar (never down into the text) */
function branchesOf(rnd, route, len, padTop) {
  const out = [];
  for (let i = 0; i < BRANCHES; i += 1) {
    const at = range(rnd, 0.2, 0.7);
    const s = pointAt(route, len * at);
    const from = { x: s.x, y: s.y + padTop };
    const up = range(rnd, 8, padTop - 2);
    const to = { x: from.x + range(rnd, -14, 14), y: from.y - up };
    out.push({ at, pts: boltPoints(rnd, from, to, 0.3) });
  }
  return out;
}

const shift = (pts, dy) => pts.map((p) => ({ x: p.x, y: p.y + dy }));

function bolt(bag, bar, box, seed) {
  const w = bar.offsetWidth; const h = bar.offsetHeight;
  const lay = overlay(bag, bar, { left: 0, top: -PAD_TOP, width: w, height: h + PAD_TOP }, 5);
  const rnd = rng(seed);
  const route = seamRoute(box, SEAM_Y);
  const len = routeLength(route);
  const amp = range(rnd, 1.8, 2.6);
  const strikes = [0, 1, 2].map(() => shift(arcPoints(route, 0, len, rnd, amp), PAD_TOP));
  const branches = branchesOf(rnd, route, len, PAD_TOP);
  const to = route[route.length - 1];
  const sparks = makeSparks(rnd, to.x, to.y + PAD_TOP, isSlowDevice() ? SPARKS_SLOW : SPARKS);
  return new Promise((resolve) => {
    bag.loop((t) => {
      const { ctx } = lay;
      ctx.clearRect(0, 0, lay.width, lay.height);
      ctx.globalCompositeOperation = 'lighter';
      const lead = ease.outQuad(progress(t, 0, LEADER_MS));
      const which = t < RESTRIKES[0] ? 0 : t < RESTRIKES[1] ? 1 : 2;
      const main = strikes[which];
      const fade = 1 - ease.inQuad(progress(t, FADE_FROM_MS, FADE_MS));
      const flash = t >= LEADER_MS && t < LEADER_MS + FULL_MS ? 1.35 : 1;
      const n = Math.max(2, Math.ceil(lead * main.length));
      strokeArc(ctx, main.slice(0, n), fade, flash);
      if (which === 0) branches.forEach((b) => { if (lead >= b.at) strokeArc(ctx, b.pts, fade * 0.7, 0.8); });
      if (lead < 1) glowDot(ctx, main[n - 1].x, main[n - 1].y, 8, 1);
      if (t >= LEADER_MS) drawSparks(ctx, sparks, t - LEADER_MS);
      if (t >= END_MS) { ctx.clearRect(0, 0, lay.width, lay.height); resolve(); return false; }
      return true;
    });
    bag.add(resolve);
  });
}

function pulse(bag, bar, btn, box) {
  const rings = [0, 1].map(() => ringOver(bag, bar, box, 'c2-charged'));
  const wash = bag.node(document.createElement('span'));
  wash.className = 'c2-wash';
  bar.appendChild(wash);
  return [
    bag.anim(wash, [
      { transform: 'translateX(-40%)', opacity: 0 },
      { transform: 'translateX(-10%)', opacity: 1, offset: 0.3 },
      { transform: 'translateX(20%)', opacity: 0 }
    ], { duration: WASH_MS, easing: 'ease-out' }),
    btn && bag.anim(btn, [
      { transform: 'scale(1)' },
      { transform: 'scale(1.07)', offset: 0.35 },
      { transform: 'scale(1)' }
    ], { duration: POP_MS, delay: POP_AT_MS, easing: CSS_EASE.kit, fill: 'none' })
  ].concat(rings.map((r, i) => bag.anim(r, [
    { transform: 'scale(1)', opacity: 0.95 },
    { transform: 'scale(1.14, 1.5)', opacity: 0 }
  ], { duration: RING_MS, delay: POP_AT_MS + i * RING_GAP_MS, easing: CSS_EASE.expo })));
}

export function playEnd(bar, info, seed, track) {
  if (!bar) return Promise.resolve();
  const bag = createBag();
  const untrack = track(bag);
  const { btn, box } = target(bar);
  let parts;
  if (info.reason === 'skip') {
    const ring = ringOver(bag, bar, box, 'c2-charged is-quiet');
    parts = [bag.anim(ring, [{ transform: 'scale(1)', opacity: 0.6 }, { transform: 'scale(1.08, 1.3)', opacity: 0 }], { duration: SKIP_RING_MS, easing: CSS_EASE.expo })];
  } else {
    parts = [bolt(bag, bar, box, seed)].concat([settled(pulse(bag, bar, btn, box))]);
  }
  return Promise.all(info.reason === 'skip' ? [settled(parts)] : parts).then(() => { bag.release(); untrack(); });
}
