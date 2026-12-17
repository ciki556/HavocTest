/* Design 4, Pulse: the heartbeat line.
   ecgAt(u, rAt)       the height of one beat (P, Q, R, S, T) at u (0..1 along the line); R peaks at rAt
   flick(bag, host, o) a canvas over `host` where a glowing pen draws one beat from x0 to x1 and fades
   The shape is pure (Node tests it); flick() only runs in the page. */
import { clamp, ease } from '../../stage/lib.js';

/* Where each part of the beat sits, as offsets in u from the R peak, and how tall it is
   (1 = the R peak, up; minus is down). */
const WAVES = Object.freeze([
  Object.freeze({ from: -0.13, to: -0.07, amp: 0.13 }),   // P: a small round bump
  Object.freeze({ from: 0.13, to: 0.27, amp: 0.2 })      // T: a wider, lower bump
]);
const Q_FROM = -0.035;
const R_UP = -0.018;
const S_LOW = 0.022;
const S_END = 0.045;
const Q_DEPTH = -0.14;
const S_DEPTH = -0.38;

const between = (u, a, b) => (u - a) / (b - a);

export function ecgAt(u, rAt = 0.16) {
  const d = u - rAt;
  for (const w of WAVES) {
    if (d >= w.from && d <= w.to) return w.amp * Math.sin(Math.PI * between(d, w.from, w.to));
  }
  if (d < Q_FROM || d > S_END) return 0;
  if (d < R_UP) return Q_DEPTH * Math.sin(Math.PI * between(d, Q_FROM, R_UP));      // Q dips
  if (d < 0) return Q_DEPTH + (1 - Q_DEPTH) * between(d, R_UP, 0);                    // up to R
  if (d < S_LOW) return 1 + (S_DEPTH - 1) * between(d, 0, S_LOW);                     // down to S
  return S_DEPTH * (1 - between(d, S_LOW, S_END));                                    // back to the line
}

const STEP_PX = 2.5;      // one point of the line every 2.5 CSS px
const PEN_R = 9;

/* o: { width, height, left, top, x0, x1, baseY, amp, down, rAt, drawMs, fadeMs, tail, coreRgb, glowRgb }
   down (default 1) scales the dips below the line, so a line on a bottom edge keeps its dips inside. 
   The canvas sits at (left, top) inside host (which must be positioned), never takes taps, and goes
   with the bag. Returns the stop function of its frame loop. */
export function flick(bag, host, o) {
  const canvas = bag.canvas(o.width, o.height);
  canvas.className = 'p4-ecg';
  canvas.style.left = o.left + 'px';
  canvas.style.top = o.top + 'px';
  host.appendChild(canvas);
  const g = canvas.getContext('2d');
  if (!g) return () => {};
  const dpr = canvas.width / o.width;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const span = o.x1 - o.x0;
  const down = o.down === undefined ? 1 : o.down;
  const yAt = (u) => { const v = ecgAt(u, o.rAt); return o.baseY - o.amp * (v < 0 ? v * down : v); };

  return bag.loop((t) => {
    const pen = clamp(t / o.drawMs, 0, 1);
    const fade = 1 - ease.outQuad((t - o.drawMs) / o.fadeMs);
    g.clearRect(0, 0, o.width, o.height);
    if (fade <= 0) { canvas.style.opacity = '0'; return false; }
    const tailU = Math.max(0, pen - o.tail);
    const xHead = o.x0 + span * pen;
    const xTail = o.x0 + span * tailU;
    g.beginPath();
    g.moveTo(xTail, yAt(tailU));
    for (let x = xTail + STEP_PX; x < xHead; x += STEP_PX) g.lineTo(x, yAt((x - o.x0) / span));
    g.lineTo(xHead, yAt(pen));
    const grad = (rgb, a) => {
      const lg = g.createLinearGradient(xTail, 0, Math.max(xTail + 1, xHead), 0);
      lg.addColorStop(0, 'rgba(' + rgb + ', 0)');
      lg.addColorStop(1, 'rgba(' + rgb + ', ' + (a * fade).toFixed(3) + ')');
      return lg;
    };
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 7; g.strokeStyle = grad(o.glowRgb, 0.32); g.stroke();
    g.lineWidth = 2; g.strokeStyle = grad(o.coreRgb, 1); g.stroke();
    if (pen < 1) {
      const y = yAt(pen);
      const rg = g.createRadialGradient(xHead, y, 0, xHead, y, PEN_R);
      rg.addColorStop(0, 'rgba(' + o.coreRgb + ', ' + fade + ')');
      rg.addColorStop(1, 'rgba(' + o.glowRgb + ', 0)');
      g.fillStyle = rg;
      g.fillRect(xHead - PEN_R, y - PEN_R, PEN_R * 2, PEN_R * 2);
    }
    g.globalCompositeOperation = 'source-over';
    return true;
  });
}
