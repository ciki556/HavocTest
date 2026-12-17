/* Design 3, Glass stamp: the tick.
   0 ms     the check comes down from a little above (scale 1.2) ...
   80 ms    ... and lands like a stamp on glass: a white flash in the disc, the row gives 1.5 px,
            a thin shock ring and a star of micro-cracks race out from the rim (90 ms)
   170 ms   the cracks seal: a point of light runs back down each crack and closes it (230 ms)
   50 ms    a floodlight glint sweeps the row from the stamp to the left (340 ms), early, so it
            reads before the rest veil darkens the rows
   about 410 ms it is over and every part is gone. The crack star is new every set (seeded).
   Canvas 2D for the cracks (one small canvas, DPR capped at 2, released after); the rest is
   WAAPI on transform and opacity. */
import { rng, range, progress, ease, isSlowDevice, settled } from '../../stage/lib.js';

export const IMPACT_MS = 80;
const STAMP_MS = 280;
const CRACK_OUT_MS = 90;
const CRACK_HOLD_MS = 0;
const CRACK_SEAL_MS = 230;
const RING_MS = 280;
const GLINT_DELAY_MS = 50;      // early: in the app the rest veil darkens the rows over 500 ms
const GLINT_MS = 340;
const THUD_MS = 210;
const CANVAS_W = 156;
const TICK_R = 24;               // the tick button is 48 px round
const LANDING = 'cubic-bezier(.55, 0, .9, .4)';
const SETTLE = 'cubic-bezier(.2, .9, .3, 1)';
const GLINT_EASE = 'cubic-bezier(.45, .05, .25, 1)';
const SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
const CRACK_END_MS = IMPACT_MS + CRACK_OUT_MS + CRACK_HOLD_MS + CRACK_SEAL_MS;

function span(cls) {
  const n = document.createElement('span');
  n.className = cls;
  n.setAttribute('aria-hidden', 'true');
  return n;
}

/* A star of 6 to 8 cracks from the rim, each 3 short bends, some with one branch. */
export function crackStar(seed, { last = false, slow = false } = {}) {
  const rnd = rng(seed);
  const count = 6 + Math.floor(rnd() * 3);
  const turn = range(rnd, 0, Math.PI * 2);
  return Array.from({ length: count }, (_, i) => {
    const angle = turn + (i / count) * Math.PI * 2 + range(rnd, -0.3, 0.3);
    const horizontal = Math.abs(Math.cos(angle));
    const len = (12 + horizontal * 26 + range(rnd, 0, 8)) * (last ? 1.2 : 1);
    const points = [];
    let a = angle; let x = Math.cos(a) * TICK_R; let y = Math.sin(a) * TICK_R;
    points.push([x, y]);
    for (let k = 0; k < 3; k += 1) {
      a += range(rnd, -0.28, 0.28);
      x += Math.cos(a) * (len / 3); y += Math.sin(a) * (len / 3);
      points.push([x, y]);
    }
    const branch = !slow && rnd() < 0.45
      ? { at: 1 + Math.floor(rnd() * 2), angle: a + (rnd() < 0.5 ? -1 : 1) * range(rnd, 0.5, 0.9), len: len * range(rnd, 0.25, 0.4) }
      : null;
    return Object.freeze({ points, len, branch });
  });
}

/* The point at `share` (0 to 1) of the way along a polyline. */
function along(points, share) {
  const segs = points.length - 1;
  const at = Math.min(segs - 1e-6, Math.max(0, share * segs));
  const k = Math.floor(at); const f = at - k;
  const [x0, y0] = points[k]; const [x1, y1] = points[k + 1];
  return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, k];
}

function tracePart(g, points, share) {
  const [ex, ey, k] = along(points, share);
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i <= k; i += 1) g.lineTo(points[i][0], points[i][1]);
  g.lineTo(ex, ey);
  return [ex, ey];
}

function drawCracks(g, star, t, w, h, dpr) {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const local = t - IMPACT_MS;
  if (local < 0) return;
  g.translate(w / 2, h / 2);
  const out = ease.outCubic(progress(local, 0, CRACK_OUT_MS));
  const seal = ease.inOutCubic(progress(local, CRACK_OUT_MS + CRACK_HOLD_MS, CRACK_SEAL_MS));
  const ring = progress(local, 0, RING_MS);
  if (ring < 1) {               // the thin shock ring at the rim
    g.beginPath();
    g.arc(0, 0, TICK_R + 2 + ease.outExpo(ring) * 20, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255, 230, 184, ' + (0.7 * (1 - ring)).toFixed(3) + ')';
    g.lineWidth = 1.5;
    g.stroke();
  }
  const shown = out * (1 - seal);
  if (shown <= 0.002) return;
  const alpha = 1 - seal * 0.55;
  const tips = [];
  g.lineCap = 'round'; g.lineJoin = 'round';
  [[3.6, 'rgba(255, 181, 71, ' + (0.45 * alpha).toFixed(3) + ')'], [1.2, 'rgba(255, 250, 240, ' + alpha.toFixed(3) + ')']].forEach(([lw, color], pass) => {
    g.beginPath();
    star.forEach((c) => {
      const tip = tracePart(g, c.points, shown);
      if (pass === 0) tips.push(tip);
      if (!c.branch || shown * 3 < c.branch.at) return;
      const [bx, by] = c.points[c.branch.at];
      const bl = c.branch.len * Math.min(1, (shown * 3 - c.branch.at) * 1.5);
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(c.branch.angle) * bl, by + Math.sin(c.branch.angle) * bl);
    });
    g.strokeStyle = color; g.lineWidth = lw;
    g.stroke();
  });
  if (seal > 0) {               // the point of light that runs back and closes each crack
    g.fillStyle = 'rgba(255, 255, 255, ' + (0.9 * (1 - seal * 0.6)).toFixed(3) + ')';
    g.beginPath();
    tips.forEach(([x, y]) => { g.moveTo(x + 1.8, y); g.arc(x, y, 1.8, 0, Math.PI * 2); });
    g.fill();
  }
}

function playCracks(bag, row, tick, star) {
  const rowBox = row.getBoundingClientRect();
  const tickBox = tick.getBoundingClientRect();
  const h = Math.round(rowBox.height);
  const cx = tickBox.left + tickBox.width / 2 - rowBox.left;
  const clip = bag.node(span('gs3-clip'));
  const canvas = bag.canvas(CANVAS_W, h);
  canvas.className = 'gs3-cracks';
  canvas.style.left = Math.round(cx - CANVAS_W / 2) + 'px';
  clip.appendChild(canvas);
  row.insertBefore(clip, row.firstChild);
  const g = canvas.getContext('2d');
  const dpr = canvas.width / CANVAS_W;
  return new Promise((resolve) => {
    bag.add(resolve);
    bag.loop((t) => {
      drawCracks(g, star, t, CANVAS_W, h, dpr);
      if (t < CRACK_END_MS) return true;
      resolve();
      return false;
    });
  });
}

function playStamp(bag, tick) {
  tick.classList.add('gs3-host');
  bag.add(() => tick.classList.remove('gs3-host'));
  const flash = bag.node(span('gs3-flash'));
  tick.insertBefore(flash, tick.firstChild);
  const icon = tick.querySelector('svg');
  const land = IMPACT_MS / STAMP_MS;
  return [
    bag.anim(tick, [
      { transform: 'scale(1.2)', easing: LANDING },
      { transform: 'scale(.9)', offset: land, easing: SETTLE },
      { transform: 'scale(1.03)', offset: land + 0.38 },
      { transform: 'scale(1)' }
    ], { duration: STAMP_MS, fill: 'none' }),
    bag.anim(flash, [{ opacity: 0.95, transform: 'scale(.7)' }, { opacity: 0, transform: 'scale(1.1)' }], { duration: 240, delay: IMPACT_MS, easing: 'ease-out', fill: 'none' }),
    icon && bag.anim(icon, [{ transform: 'scale(.55)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: IMPACT_MS - 20, easing: SPRING, fill: 'backwards' })
  ];
}

function playRow(bag, row) {
  row.classList.add('gs3-row');
  bag.add(() => row.classList.remove('gs3-row'));
  const front = bag.node(span('gs3-clip is-front'));
  const glint = span('gs3-glint');
  front.appendChild(glint);
  row.appendChild(front);
  return [
    bag.anim(row, [{ transform: 'none' }, { transform: 'translateY(1.5px) scale(.996)', offset: 0.3 }, { transform: 'none' }], { duration: THUD_MS, delay: IMPACT_MS, easing: 'ease-out', fill: 'none' }),
    bag.anim(glint, [
      { transform: 'translateX(230%) skewX(-18deg)', opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { opacity: 1, offset: 0.75 },
      { transform: 'translateX(-120%) skewX(-18deg)', opacity: 0 }
    ], { duration: GLINT_MS, delay: GLINT_DELAY_MS, easing: GLINT_EASE })
  ];
}

/* The whole tick moment. Resolves when every part is done (about 410 ms). */
export function playTick(bag, row, ctx) {
  const tick = ctx.tick || row.querySelector('.wo-tick');
  const anims = playRow(bag, row);
  const runs = [];
  if (tick) {
    anims.push(...playStamp(bag, tick));
    runs.push(playCracks(bag, row, tick, crackStar(ctx.seed, { last: ctx.last, slow: isSlowDevice() })));
  }
  return Promise.all([settled(anims)].concat(runs)).then(() => {});
}
