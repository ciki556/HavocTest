// Draws the skeleton over the camera picture (or on its own in Simulate mode).
// Amber is you. A second person is drawn in blue, dashed, so it is clear who is counted.

import { BONES } from '../engine/geometry.js';

const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

function colours() {
  const css = getComputedStyle(document.documentElement);
  return { you: css.getPropertyValue('--you').trim() || '#FFB547', them: css.getPropertyValue('--them').trim() || '#6E8BFF' };
}

let palette = null;

// Keeps the canvas pixels in step with its size on screen (sharp on a Retina phone).
export function fitCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}

function drawPose(ctx, pose, w, h, colour, dashed, scale) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 3 * scale;
  ctx.lineCap = 'round';
  ctx.setLineDash(dashed ? [6 * scale, 6 * scale] : []);
  for (const [a, b] of BONES) {
    const p = pose[a], q = pose[b];
    if (!p || !q || (p.visibility ?? 1) < 0.5 || (q.visibility ?? 1) < 0.5) continue;
    ctx.globalAlpha = Math.min(p.visibility ?? 1, q.visibility ?? 1) < 0.6 ? 0.4 : 1;
    ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const i of JOINTS) {
    const p = pose[i];
    if (!p || (p.visibility ?? 1) < 0.5) continue;
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(p.x * w, p.y * h, (i === 0 ? 7 : 4) * scale, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// frame: { poses, aspect }. opts.sim draws a floor line and a dark ground.
export function drawFrame(canvas, frame, opts = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (!palette) palette = colours();
  const { w, h, dpr } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  if (opts.sim) {
    ctx.fillStyle = opts.dark ? '#030303' : '#0b0c10';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(243,241,236,.18)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.moveTo(0, 0.87 * h); ctx.lineTo(w, 0.87 * h); ctx.stroke();
  }
  const poses = (frame && frame.poses) || [];
  poses.slice(1).forEach((p) => drawPose(ctx, p, w, h, palette.them, true, dpr));
  if (poses[0]) drawPose(ctx, poses[0], w, h, palette.you, false, dpr);
}

export function clearCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}
