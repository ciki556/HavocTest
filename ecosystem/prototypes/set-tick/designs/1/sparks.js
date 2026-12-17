/* Design 1, Forge strike: the sparks. One small Canvas 2D burst, drawn with additive light.
   The maths (makeSparks, sparkAt, heatColor) touches no DOM, so Node tests it.

     makeSparks(seed, look)       a frozen list of sparks for one burst (same seed, same burst)
     sparkAt(spark, tS, look)     how far a spark has gone tS seconds after it left (closed form, no state);
                                  it left from (spark.ox, spark.oy), look.r0 out from the centre
     heatColor(h)                 [r, g, b] on the heat ramp: 1 white-hot, 0 dull red
     playBurst(bag, host, at, look)   draws one burst on a canvas in `host`; resolves when it is out */
import { rng, range, clamp, lerp } from '../../stage/lib.js';

/* white-hot, pale gold, HAVOC amber, orange, dull red */
export const HEAT_RAMP = Object.freeze([
  Object.freeze([255, 250, 238]),
  Object.freeze([255, 222, 160]),
  Object.freeze([255, 181, 71]),
  Object.freeze([255, 112, 30]),
  Object.freeze([150, 38, 8])
]);

const TRAIL_S = 0.024;     // a streak is where the spark was 24 ms ago to where it is now
const FULL_TURN = Math.PI * 2;
const UP = -Math.PI / 2;

/* The two looks. fan: a hammer strike, sparks thrown up and out, then they fall.
   ring: the rest end, an even ring thrown out flat, little fall.
   r0: sparks leave from this far out (the rim of the disc or the button), so they never pile up
   into one white blob over the check or the Tick label at the first frame. rimX stretches that rim
   sideways (the Tick button is wide). */
export const LOOKS = Object.freeze({
  fan: Object.freeze({ mode: 'fan', count: 12, spread: 1.35, speed: [240, 500], life: [0.26, 0.48], size: [1.4, 2.6], gravity: 1500, drag: 3.2, r0: 13, box: 300 }),
  ring: Object.freeze({ mode: 'ring', count: 26, spread: 0, speed: [300, 520], life: [0.32, 0.56], size: [1.2, 2.3], gravity: 380, drag: 4.2, r0: 20, rimX: 2.2, box: 320 })
});

export function heatColor(h) {
  const x = (1 - clamp(Number(h) || 0, 0, 1)) * (HEAT_RAMP.length - 1);
  const i = Math.min(HEAT_RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const a = HEAT_RAMP[i];
  const b = HEAT_RAMP[i + 1];
  return [0, 1, 2].map((k) => Math.round(lerp(a[k], b[k], f)));
}

function angleFor(look, rnd, i, count) {
  if (look.mode === 'ring') return (i / count) * FULL_TURN + range(rnd, -0.12, 0.12);
  return UP + range(rnd, -look.spread, look.spread);
}

/* look.count can be changed by the caller (fewer on a slow phone, more on the last set). */
export function makeSparks(seed, look) {
  const rnd = rng(seed);
  const count = Math.max(0, Math.round(look.count));
  return Object.freeze(Array.from({ length: count }, (_, i) => {
    const a = angleFor(look, rnd, i, count);
    const v = range(rnd, look.speed[0], look.speed[1]);
    const r0 = look.r0 || 0;
    return Object.freeze({
      ox: Math.cos(a) * r0 * (look.rimX || 1),
      oy: Math.sin(a) * r0,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: range(rnd, look.life[0], look.life[1]),
      size: range(rnd, look.size[0], look.size[1]),
      heat: range(rnd, 0.82, 1)
    });
  }));
}

/* Linear drag k, gravity g pulling down (+y): v(t) = g/k + (v0 - g/k) e^(-kt), integrated from 0. */
export function sparkAt(s, tS, look) {
  const t = Math.max(0, tS);
  const k = look.drag;
  const g = look.gravity;
  const e = 1 - Math.exp(-k * t);
  return { x: (s.vx * e) / k, y: (g * t) / k + ((s.vy - g / k) * e) / k };
}

const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')';

function drawSpark(g, s, tS, look) {
  const u = tS / s.life;
  if (u <= 0 || u >= 1) return false;
  const head = sparkAt(s, tS, look);
  const tail = sparkAt(s, Math.max(0, tS - TRAIL_S), look);
  const c = heatColor(s.heat * (1 - u * 0.85));
  const alpha = 1 - u * u;
  g.beginPath();
  g.moveTo(s.ox + tail.x, s.oy + tail.y);
  g.lineTo(s.ox + head.x, s.oy + head.y);
  g.strokeStyle = rgba(c, alpha * 0.32);
  g.lineWidth = s.size * 3.2;
  g.stroke();
  g.strokeStyle = rgba(heatColor(Math.min(1, s.heat * (1.15 - u))), alpha);
  g.lineWidth = s.size;
  g.stroke();
  return true;
}

/* Draws one burst centred on `at` ({ x, y } in host pixels) on a canvas that the bag owns.
   look: one of LOOKS (copied with changes is fine); look.delayMs waits before the first spark;
   look.z: the canvas z-index in host. Resolves when the last spark is out (the canvas is cleared;
   the bag removes it). */
export function playBurst(bag, host, at, look, seed) {
  const sparks = makeSparks(seed, look);
  if (!sparks.length || !host) return Promise.resolve();
  const box = look.box;
  const canvas = bag.canvas(box, box);
  const dpr = canvas.width / box;
  canvas.className = 'fs-sparks';
  canvas.style.left = (at.x - box / 2).toFixed(1) + 'px';
  canvas.style.top = (at.y - box / 2).toFixed(1) + 'px';
  if (look.z !== undefined) canvas.style.zIndex = String(look.z);
  host.appendChild(canvas);
  const g = canvas.getContext('2d');
  if (!g) return Promise.resolve();
  const delayS = (look.delayMs || 0) / 1000;
  const endS = delayS + Math.max(...sparks.map((s) => s.life));
  return new Promise((resolve) => {
    bag.add(resolve);    // a release before the end still resolves
    bag.loop((tMs) => {
      const tS = tMs / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, box, box);
      if (tS >= endS) { resolve(); return false; }
      g.translate(box / 2, box / 2);
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      sparks.forEach((s) => drawSpark(g, s, tS - delayS, look));
      g.globalCompositeOperation = 'source-over';
      return true;
    });
  });
}
