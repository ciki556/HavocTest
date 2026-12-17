/* Design 2 "Charge": the shapes, with no DOM (Node tests them in geo.test.mjs).
     edgeRoute(box, btn, edge)      the arc's way: out of the check, down to the row edge, along it
     routeLength, pointAt           walk a route by distance
     arcPoints(route, from, to, rnd, amp)   the lit part of the route, shaken sideways
     boltPoints(rnd, a, b, rough)   a jagged bolt from a to b (midpoint displacement)
     seamRoute(btn, y)              the end bolt's way: along the bar's top seam, then down into Tick
     chargeOffset(left, total, c)   the coil's dash offset: empty at the start, full at 0:00
     crackleD(angle, rnd)           a tiny zigzag spark off the coil, as an SVG path */
import { clamp } from '../../stage/lib.js';

export const COIL_R = 9;
export const COIL_C = 2 * Math.PI * COIL_R;
const ARC_STEP_PX = 7;          // one kink every 7 px along the row edge
const BOLT_DETAIL_PX = 6;       // a bolt stops splitting once its pieces are this short
const CRACKLE_FROM = COIL_R + 1.5;
const CRACKLE_TO = COIL_R + 9;
const CRACKLE_KINKS = 4;

const pt = (x, y) => Object.freeze({ x, y });

/* From the middle of the check button to the row edge just left of it, then along that edge
   to the row's left end. box and btn are { left, top, width, height } in the same frame.
   edge: 'bottom' or 'top'. inset keeps the line inside the row's corners. */
export function edgeRoute(box, btn, edge = 'bottom', inset = 3) {
  const y = edge === 'top' ? box.top + inset : box.top + box.height - inset;
  const bx = btn.left + btn.width / 2;
  const by = btn.top + btn.height / 2;
  const turn = Math.max(box.left + inset, btn.left - 4);
  return Object.freeze([pt(bx, by), pt(turn, y), pt(box.left + inset, y)]);
}

export function routeLength(route) {
  let len = 0;
  for (let i = 1; i < route.length; i += 1) len += Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y);
  return len;
}

/* The point `s` px along the route, and the unit normal there (for shaking sideways). */
export function pointAt(route, s) {
  let left = clamp(Number(s) || 0, 0, routeLength(route));
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1]; const b = route[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len || i === route.length - 1) {
      const k = len > 0 ? clamp(left / len, 0, 1) : 0;
      const nx = len > 0 ? -(b.y - a.y) / len : 0;
      const ny = len > 0 ? (b.x - a.x) / len : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, nx, ny };
    }
    left -= len;
  }
  const last = route[route.length - 1];
  return { x: last.x, y: last.y, nx: 0, ny: 1 };
}

/* The lit stretch from `from` to `to` px along the route, a kink every ARC_STEP_PX, each kink
   pushed sideways up to `amp` px (the two ends stay on the route). */
export function arcPoints(route, from, to, rnd, amp) {
  const a = Math.max(0, Math.min(from, to));
  const b = Math.max(a, Math.max(from, to));
  if (b - a < 1) return [];
  const steps = Math.max(1, Math.ceil((b - a) / ARC_STEP_PX));
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const p = pointAt(route, a + ((b - a) * i) / steps);
    const off = i === 0 || i === steps ? 0 : (rnd() * 2 - 1) * amp;
    out.push(pt(p.x + p.nx * off, p.y + p.ny * off));
  }
  return out;
}

/* Midpoint displacement: a bolt from a to b; rough is how far a kink may move per unit length. */
export function boltPoints(rnd, a, b, rough = 0.2) {
  let pts = [pt(a.x, a.y), pt(b.x, b.y)];
  let offset = Math.hypot(b.x - a.x, b.y - a.y) * rough;
  for (let round = 0; round < 8 && offset > 0.5; round += 1) {
    const next = [pts[0]];
    let longest = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const p = pts[i - 1]; const q = pts[i];
      const dx = q.x - p.x; const dy = q.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = (rnd() * 2 - 1) * offset;
      next.push(pt((p.x + q.x) / 2 - (dy / len) * off, (p.y + q.y) / 2 + (dx / len) * off), q);
      longest = Math.max(longest, len / 2);
    }
    pts = next;
    offset *= 0.5;
    if (longest < BOLT_DETAIL_PX) break;
  }
  return Object.freeze(pts);
}

/* The end bolt runs along the bar's top seam (y px down) from the left end, then turns down into
   the left side of Tick (btn: { left, top, width, height } in the bar's frame). It never crosses
   the next-set text, which sits below the seam and left of Tick. */
export function seamRoute(btn, y = 4, gap = 10) {
  const turnX = Math.max(0, btn.left - gap);
  const hit = pt(btn.left + 2, btn.top + btn.height / 2);
  return Object.freeze([pt(0, y), pt(turnX, y), hit]);
}

/* How charged the coil is: 0 at the start of the rest, 1 when it runs out. */
export function chargeOf(leftS, totalS) {
  const total = Number(totalS);
  if (!(total > 0)) return 1;
  return clamp(1 - (Number(leftS) || 0) / total, 0, 1);
}

/* The coil's stroke-dashoffset for that charge (c = the circle's length). */
export function chargeOffset(leftS, totalS, c = COIL_C) {
  return c * (1 - chargeOf(leftS, totalS));
}

/* A tiny zigzag that jumps out from the coil at `angle` (radians, 0 = 12 o'clock, clockwise). */
export function crackleD(angle, rnd) {
  const parts = [];
  for (let i = 0; i <= CRACKLE_KINKS; i += 1) {
    const r = CRACKLE_FROM + ((CRACKLE_TO - CRACKLE_FROM) * i) / CRACKLE_KINKS;
    const a = angle + (i === 0 ? 0 : (rnd() * 2 - 1) * 0.42);
    const x = Math.sin(a) * r;
    const y = -Math.cos(a) * r;
    parts.push((i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2));
  }
  return parts.join(' ');
}
