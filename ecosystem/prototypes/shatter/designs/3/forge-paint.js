/* Design 3, Forge burst: everything drawn on the canvas, in CSS px (the caller sets the dpr
   transform). Canvas 2D only, no WebGL, so it runs the same everywhere.
   makeSprites   glow and ember sprites, made once per run (through the run's bag)
   bakePiece     a molten piece of the screen as two tiles side by side: cooled | hot
   drawScreen    the screen with the heat haze (strips shifted side to side) and the heat
   drawCracks    the lava cracks up to a reach, three strokes: glow, body, white core
   drawPieces    the pieces flying and cooling */
import { clamp, lerp } from '../../stage/core.js';

const SPRITE_PX = 64;
const GLOW_PX = 128;
const EMBER_HEATS = 8;
const STRIP_PX = 6;
const HAZE_FALLOFF = 240;
const HEAT_FAR = 0.32;
const LIT_MIN = 0.04;       // a hot layer fainter than this is not drawn (it would not show)      // how hot the farthest piece starts (the nearest starts at 1)
/* the cooling ramp, cold to white-hot: dark red, red, orange, amber (you), pale, white */
const RAMP = [
  [0, 52, 7, 2], [0.15, 120, 18, 5], [0.3, 214, 46, 14], [0.45, 255, 106, 24],
  [0.62, 255, 181, 71], [0.8, 255, 230, 184], [1, 255, 251, 242]
];
const BLUE_RAMP = [[0, 14, 18, 60], [0.4, 60, 80, 200], [0.7, 110, 139, 255], [1, 220, 228, 255]];

export function ramp(h, stops = RAMP) {
  const v = clamp(h, 0, 1);
  for (let i = 1; i < stops.length; i += 1) {
    if (v <= stops[i][0]) {
      const a = stops[i - 1]; const b = stops[i];
      const t = (v - a[0]) / (b[0] - a[0]);
      return [0, 1, 2].map((k) => Math.round(lerp(a[k + 1], b[k + 1], t)));
    }
  }
  return stops[stops.length - 1].slice(1);
}
const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';

function radial(bag, px, stops) {
  const c = bag.canvas(px, px, 1);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  stops.forEach(([at, color]) => grad.addColorStop(at, color));
  g.fillStyle = grad;
  g.fillRect(0, 0, px, px);
  return c;
}

function emberSprite(bag, color) {
  const core = color.map((v) => Math.round(lerp(v, 255, 0.55)));
  return radial(bag, SPRITE_PX, [[0, rgba(core, 1)], [0.12, rgba(color, 0.95)], [0.35, rgba(color, 0.32)], [1, rgba(color, 0)]]);
}

function glowSprite(bag, color) {
  return radial(bag, GLOW_PX, [[0, rgba(color, 1)], [0.22, rgba(color, 0.5)], [0.55, rgba(color, 0.13)], [1, rgba(color, 0)]]);
}

export function makeSprites(bag) {
  const amber = Array.from({ length: EMBER_HEATS }, (_, k) => emberSprite(bag, ramp((k + 0.5) / EMBER_HEATS)));
  const blue = Array.from({ length: 4 }, (_, k) => emberSprite(bag, ramp((k + 0.5) / 4, BLUE_RAMP)));
  const streak = [0.55, 0.72, 0.88, 1].map((h) => rgba(ramp(h), 0.9));
  return Object.freeze({
    amber, blue, streak,
    white: glowSprite(bag, [255, 244, 222]),
    gold: glowSprite(bag, [255, 160, 50]),
    red: glowSprite(bag, [210, 40, 8])
  });
}

/* sprite centred on x, y with radius r */
export function glow(ctx, sprite, x, y, r, alpha) {
  if (alpha <= 0.003 || r <= 0.5) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
}

function polyPath(g, poly) {
  g.beginPath();
  g.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i += 1) g.lineTo(poly[i].x, poly[i].y);
  g.closePath();
}

/* one tile of a piece at x offset ox (CSS px inside the piece canvas) */
function bakeTile(g, snap, piece, dpr, ox, hot, core) {
  g.setTransform(dpr, 0, 0, dpr, (ox - piece.bx) * dpr, -piece.by * dpr);
  g.save();
  polyPath(g, piece.poly);
  g.clip();
  if (snap) {
    const sd = snap.dpr; const r = snap.rect;
    g.drawImage(snap.canvas, (piece.bx - r.left) * sd, (piece.by - r.top) * sd, piece.bw * sd, piece.bh * sd,
      piece.bx, piece.by, piece.bw, piece.bh);
  } else {
    g.fillStyle = '#140804';
    g.fillRect(piece.bx, piece.by, piece.bw, piece.bh);
  }
  g.globalCompositeOperation = 'source-atop';
  /* hot: a dull red plate whose broken edges burn; cooled: charcoal with a red rim */
  g.fillStyle = hot ? 'rgba(80, 12, 0, .6)' : 'rgba(16, 4, 2, .84)';
  g.fillRect(piece.bx, piece.by, piece.bw, piece.bh);
  g.globalCompositeOperation = 'lighter';
  if (hot) {
    /* one heat field over every piece: white-orange at the hit, dull red far out */
    const field = g.createRadialGradient(core.x, core.y, 0, core.x, core.y, core.r);
    field.addColorStop(0, 'rgba(255, 190, 110, .75)');
    field.addColorStop(0.3, 'rgba(255, 96, 22, .38)');
    field.addColorStop(1, 'rgba(120, 16, 0, 0)');
    g.fillStyle = field;
    g.fillRect(piece.bx, piece.by, piece.bw, piece.bh);
  }
  polyPath(g, piece.poly);
  g.lineJoin = 'round';
  if (hot) {
    /* a thin burning lip, not a thick plastic rim: the hot edge reads as molten */
    g.strokeStyle = 'rgba(255, 70, 14, .28)'; g.lineWidth = 12; g.stroke();
    g.strokeStyle = 'rgba(255, 128, 34, .62)'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = 'rgba(255, 220, 160, .95)'; g.lineWidth = 2.2; g.stroke();
    g.strokeStyle = '#FFF8EA'; g.lineWidth = 1; g.stroke();
  } else {
    g.strokeStyle = 'rgba(150, 26, 6, .55)'; g.lineWidth = 7; g.stroke();
    g.strokeStyle = 'rgba(214, 46, 14, .8)'; g.lineWidth = 2; g.stroke();
  }
  g.restore();
}

/* -> { canvas, w, h }: the cooled tile at x 0, the hot tile at x w */
/* core: { x, y, r } the heat field, centred on the hit */
export function bakePiece(bag, snap, piece, dpr, core) {
  const canvas = bag.canvas(piece.bw * 2, piece.bh, dpr);
  const g = canvas.getContext('2d');
  bakeTile(g, snap, piece, dpr, 0, false, core);
  bakeTile(g, snap, piece, dpr, piece.bw, true, core);
  return { canvas, w: piece.bw, h: piece.bh, px: Math.round(piece.bw * dpr) };
}

/* s: { heat 0..1, haze px, scale, t ms, phase } */
export function drawScreen(ctx, snap, impact, s) {
  const r = snap.rect; const sd = snap.dpr;
  ctx.save();
  ctx.translate(impact.x, impact.y);
  ctx.scale(s.scale, s.scale);
  ctx.translate(-impact.x, -impact.y);
  ctx.globalAlpha = 1;
  if (s.haze < 0.15) ctx.drawImage(snap.canvas, r.left, r.top, r.width, r.height);
  else {
    for (let y = 0; y < r.height; y += STRIP_PX) {
      const h = Math.min(STRIP_PX, r.height - y);
      const near = Math.exp(-Math.abs(r.top + y - impact.y) / HAZE_FALLOFF);
      const a = s.haze * (0.3 + 0.7 * near);
      const dx = a * Math.sin(y * 0.09 + s.t * 0.012 + s.phase) + a * 0.5 * Math.sin(y * 0.033 - s.t * 0.0071);
      ctx.drawImage(snap.canvas, 0, y * sd, r.width * sd, h * sd, r.left + dx, r.top + y, r.width, h + 0.5);
    }
  }
  /* the screen dims like a forge before the pour; the cracks carry the light */
  ctx.fillStyle = 'rgba(26, 5, 0,' + (s.heat * 0.5).toFixed(3) + ')';
  ctx.fillRect(r.left - 8, r.top, r.width + 16, r.height);
  ctx.restore();
}

/* the whole network as paths, built once per run (the hit-stop and the burn-out reuse it) */
export function crackCache(cracks) {
  return crackPaths(cracks, Infinity);
}

/* the cracks up to `reach` px along them, as one path per thickness */
function crackPaths(cracks, reach) {
  const thick = new Path2D(); const thin = new Path2D();
  const tips = [];
  cracks.segs.forEach((g) => {
    if (g.d0 >= reach) return;
    const t = g.d1 <= reach ? 1 : (reach - g.d0) / (g.d1 - g.d0);
    const p = g.w > 0.55 ? thick : thin;
    const x2 = g.x1 + (g.x2 - g.x1) * t; const y2 = g.y1 + (g.y2 - g.y1) * t;
    p.moveTo(g.x1, g.y1);
    p.lineTo(x2, y2);
    if (t < 1) tips.push({ x: x2, y: y2, w: g.w });
  });
  return { thick, thin, tips };
}

/* s: { reach px, heat 0..1, flare 0..1 (white at the hit), alpha, t ms } */
export function drawCracks(ctx, cracks, sprites, s) {
  if (s.reach <= 0 || s.alpha <= 0) return;
  const { thick, thin, tips } = s.path && s.reach >= cracks.maxD ? s.path : crackPaths(cracks, s.reach);
  const flick = 0.86 + 0.14 * Math.sin(s.t * 0.031) * Math.sin(s.t * 0.017 + 1.3);
  const grow = 1 + s.flare * 0.7;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const pass = (color, alpha, wThick, wThin) => {
    ctx.globalAlpha = clamp(alpha * s.alpha, 0, 1);
    ctx.strokeStyle = color;
    ctx.lineWidth = wThick * grow; ctx.stroke(thick);
    ctx.lineWidth = wThin * grow; ctx.stroke(thin);
  };
  pass('#FF4E12', 0.2 * flick * (0.5 + s.heat), 13, 7);
  pass('#FF7A22', 0.5 * flick, 5, 2.8);
  pass(rgba(ramp(0.6 + 0.3 * s.heat + 0.1 * s.flare), 1), 0.95, 2.4, 1.4);
  pass('#FFF8EA', 0.7 + 0.3 * s.flare, 1, 0.6);
  /* the running front of each arm: a bead of white-hot lava */
  tips.forEach((p) => {
    glow(ctx, sprites.gold, p.x, p.y, 18 * p.w + 6, 0.6 * s.alpha);
    glow(ctx, sprites.white, p.x, p.y, 7 * p.w + 3, 0.9 * s.alpha);
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* the hot spots: forks and the impact, amber glow turning white as they heat */
export function drawHotSpots(ctx, cracks, sprites, s) {
  ctx.globalCompositeOperation = 'lighter';
  cracks.nodes.forEach((n, i) => {
    const k = clamp((s.reach - n.d) / 220, 0, 1) * s.heat * s.alpha;
    if (k <= 0) return;
    const big = i === 0 ? 1.9 : 1;
    glow(ctx, sprites.red, n.x, n.y, 150 * big * k, 0.55 * k);
    glow(ctx, sprites.gold, n.x, n.y, 80 * big * k * n.r, 0.85 * k);
    if (k > 0.45) glow(ctx, sprites.white, n.x, n.y, 34 * big * (k - 0.25), (k - 0.45) * 1.6 + s.flare);
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* where a piece is at u (0..1 of the burst): a fast pop, then a slow-motion drift up the draft */
export function piecePose(p, u, lean) {
  const pop = 1 - Math.exp(-9 * u);
  const go = p.speed * (0.42 * pop + 0.58 * u);
  return {
    x: p.cx + p.dirX * go + lean * u * u,
    y: p.cy + p.dirY * go - p.rise * u * u,
    rot: p.spin * (0.3 * pop + 0.7 * u),
    sc: 1 + p.z * (0.55 * pop + 0.45 * u),
    flip: Math.cos(p.flip * u * Math.PI * 0.7),
    /* one heat field: pieces at the hit start white-hot, far ones start already dull */
    heat: clamp((HEAT_FAR + (1 - HEAT_FAR) * Math.pow(p.near, 0.6)) * (1 - u / (p.life * 0.8)), 0, 1),
    alpha: 1 - clamp((u - p.life * 0.5) / (p.life * 0.45), 0, 1)
  };
}

/* clear: 0..1, all the pieces dim by it (as the card lands) */
export function drawPieces(ctx, pieces, tiles, u, lean, dpr, clear = 1) {
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i]; const tile = tiles[i];
    const q = piecePose(p, u, lean);
    if (q.alpha <= 0.01) continue;
    const cos = Math.cos(q.rot); const sin = Math.sin(q.rot);
    const sx = q.sc * (0.15 + 0.85 * Math.abs(q.flip)); const sy = q.sc;
    ctx.setTransform(cos * sx * dpr, sin * sx * dpr, -sin * sy * dpr, cos * sy * dpr, q.x * dpr, q.y * dpr);
    const dx = p.bx - p.cx; const dy = p.by - p.cy;
    const ph = tile.canvas.height;
    const a = q.alpha * clear;
    ctx.globalAlpha = a;
    ctx.drawImage(tile.canvas, 0, 0, tile.px, ph, dx, dy, tile.w, tile.h);
    const lit = q.heat * (0.55 + 0.45 * Math.abs(q.flip));
    if (a * lit > LIT_MIN) {
      ctx.globalAlpha = a * lit;
      ctx.drawImage(tile.canvas, tile.px, 0, tile.px, ph, dx, dy, tile.w, tile.h);
    }
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
}
