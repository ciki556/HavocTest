/* Design 2 "Charge": the canvas parts every moment shares.
     overlay(bag, host, rect)       a canvas laid over `host` (pointer-events none), DPR capped at 2
     strokeArc(ctx, pts, alpha, k)  a blue-white electric line: wide blue glow, pale blue, white core
     glowDot(ctx, x, y, r, alpha)   the bright head of an arc
     makeSparks / drawSparks        a few short streaks thrown off the check */
import { COLORS, capDpr, range } from '../../stage/lib.js';

export const ELECTRIC = Object.freeze({
  glow: COLORS.themRgb,          // 110, 139, 255  (--them)
  pale: '201, 211, 255',         // --them-light
  core: '238, 241, 255'          // --them-glint
});

/* [width px, colour, alpha] from the outside in */
const PASSES = Object.freeze([
  Object.freeze([7, ELECTRIC.glow, 0.22]),
  Object.freeze([3, ELECTRIC.pale, 0.55]),
  Object.freeze([1.25, ELECTRIC.core, 1])
]);
const SPARK_STREAK_MS = 16;      // a spark is drawn as the way it went in the last 16 ms
const SPARK_DRAG = 0.0045;       // speed lost per ms

const rgba = (rgb, a) => 'rgba(' + rgb + ', ' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';

/* rect: { left, top, width, height } in the host's own frame (the host must be positioned). */
export function overlay(bag, host, rect, z = 3) {
  const dpr = capDpr();
  const c = bag.canvas(rect.width, rect.height, dpr);
  c.className = 'c2-overlay';
  c.style.left = rect.left + 'px';
  c.style.top = rect.top + 'px';
  c.style.zIndex = String(z);
  host.appendChild(c);
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return { canvas: c, ctx, width: rect.width, height: rect.height };
}

function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
}

/* k scales the widths (a bolt is thicker than the row arc) */
export function strokeArc(ctx, pts, alpha, k = 1) {
  if (!pts || pts.length < 2 || alpha <= 0) return;
  path(ctx, pts);
  PASSES.forEach(([w, rgb, a]) => {
    ctx.lineWidth = w * k;
    ctx.strokeStyle = rgba(rgb, a * alpha);
    ctx.stroke();
  });
}

/* a thin electric ring (the check's spark ring) */
export function strokeRing(ctx, x, y, r, alpha) {
  if (alpha <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = rgba(ELECTRIC.glow, 0.25 * alpha);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = rgba(ELECTRIC.core, 0.9 * alpha);
  ctx.stroke();
}

export function glowDot(ctx, x, y, r, alpha) {
  if (alpha <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = rgba(ELECTRIC.glow, 0.28 * alpha);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = rgba(ELECTRIC.core, alpha);
  ctx.fill();
}

/* count sparks from (x, y); each { a, v, life } in px/ms and ms */
export function makeSparks(rnd, x, y, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(Object.freeze({
      x, y,
      a: range(rnd, -Math.PI, Math.PI),
      v: range(rnd, 0.22, 0.5),
      life: range(rnd, 200, 330)
    }));
  }
  return Object.freeze(out);
}

/* the distance a spark has gone after t ms with drag */
const travelled = (v, t) => (v / SPARK_DRAG) * (1 - Math.exp(-SPARK_DRAG * t));

export function drawSparks(ctx, sparks, t) {
  ctx.lineWidth = 1.4;
  sparks.forEach((s) => {
    if (t >= s.life) return;
    const fade = 1 - t / s.life;
    const d1 = travelled(s.v, t);
    const d0 = travelled(s.v, Math.max(0, t - SPARK_STREAK_MS));
    const cx = Math.cos(s.a); const sy = Math.sin(s.a);
    ctx.beginPath();
    ctx.moveTo(s.x + cx * d0, s.y + sy * d0);
    ctx.lineTo(s.x + cx * d1 + cx * 2, s.y + sy * d1 + sy * 2);
    ctx.strokeStyle = rgba(ELECTRIC.core, fade);
    ctx.stroke();
  });
}

/* a box of one element in the frame of a positioned ancestor */
export function boxIn(el, host) {
  const a = el.getBoundingClientRect();
  const h = host.getBoundingClientRect();
  return { left: a.left - h.left, top: a.top - h.top, width: a.width, height: a.height };
}
