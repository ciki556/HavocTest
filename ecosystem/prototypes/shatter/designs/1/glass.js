/* Design 1 glass: turns the screen snapshot into black volcanic glass and cuts it into shard
   sprites, packed in one atlas canvas (so a frame only does plain drawImage calls, no clipping).
   Every canvas is made through run.bag, so settle() frees it (set to 0 x 0). */

const PAD = 3;                 // px round each shard in the atlas, so its bevel is not cut off
const RIPPLE_GAP = 11;         // px between the faint conchoidal rings of the glass
const GLOW_SIZE = 64;          // px, the soft dot every particle is drawn with

/* the snapshot, made dark, glossy and colourless, with rings round the impact like obsidian */
export function obsidian(bag, shot, c, R, tint) {
  const { rect, dpr } = shot;
  const cv = bag.canvas(rect.width, rect.height, dpr);
  const g = cv.getContext('2d');
  g.drawImage(shot.canvas, 0, 0);
  g.globalCompositeOperation = 'saturation';
  g.fillStyle = '#000';
  g.fillRect(0, 0, cv.width, cv.height);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#262225';
  g.fillRect(0, 0, cv.width, cv.height);
  g.setTransform(dpr, 0, 0, dpr, -rect.left * dpr, -rect.top * dpr);
  const lx = c.x; const ly = c.y;
  g.globalCompositeOperation = 'screen';
  const warm = g.createRadialGradient(lx, ly, 0, lx, ly, R * 0.55);
  warm.addColorStop(0, 'rgba(' + tint + ', .30)');
  warm.addColorStop(0.4, 'rgba(' + tint + ', .07)');
  warm.addColorStop(1, 'rgba(' + tint + ', 0)');
  g.fillStyle = warm;
  g.fillRect(rect.left, rect.top, rect.width, rect.height);
  const sheen = g.createLinearGradient(rect.left, rect.top, rect.left + rect.width, rect.top + rect.height);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.34, 'rgba(255,255,255,.13)');
  sheen.addColorStop(0.42, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.7, 'rgba(255,255,255,.05)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sheen;
  g.fillRect(rect.left, rect.top, rect.width, rect.height);
  g.globalCompositeOperation = 'lighter';
  g.lineWidth = 1.1;
  for (let r = 16, n = 0; r < R * 0.7; r += RIPPLE_GAP + n * 0.6, n += 1) {
    g.strokeStyle = 'rgba(255, 236, 214, ' + (0.07 * (1 - r / (R * 0.7))).toFixed(3) + ')';
    g.beginPath();
    g.arc(lx, ly, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
  g.setTransform(1, 0, 0, 1, 0, 0);
  return cv;
}

function bbox(pts) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  pts.forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
  return { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + PAD * 2, h: y1 - y0 + PAD * 2 };
}

/* shelf packing: where each shard goes in the atlas (css px), and how big the atlas is */
function pack(boxes, width) {
  let x = 0; let y = 0; let row = 0;
  const at = boxes.map((b) => {
    if (x + b.w > width) { x = 0; y += row + 1; row = 0; }
    const spot = { x, y };
    x += b.w + 1; row = Math.max(row, b.h);
    return spot;
  });
  return { at, height: y + row + 1 };
}

function tracePath(g, pts, dx, dy) {
  g.beginPath();
  pts.forEach((p, i) => { if (i) g.lineTo(p.x + dx, p.y + dy); else g.moveTo(p.x + dx, p.y + dy); });
  g.closePath();
}

/* every cell cut out of the glass into the atlas, with a thin bright bevel on its rim.
   Returns { atlas, dpr, shards: [{ cell, box, sx, sy, local }] } */
export function cutShards(bag, glass, shot, cells) {
  const { rect, dpr } = shot;
  const boxes = cells.map((cell) => bbox(cell.pts));
  const width = Math.max(rect.width * 1.4, ...boxes.map((b) => b.w + 2));
  const { at, height } = pack(boxes, width);
  const atlas = bag.canvas(width, height, dpr);
  const g = atlas.getContext('2d');
  const shards = cells.map((cell, i) => {
    const b = boxes[i]; const spot = at[i];
    const dx = spot.x - b.x; const dy = spot.y - b.y;     // viewport px -> atlas px
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    tracePath(g, cell.pts, dx, dy);
    g.clip();
    g.drawImage(glass, rect.left + dx, rect.top + dy, rect.width, rect.height);
    g.lineJoin = 'round';
    g.lineWidth = 2.2;
    g.strokeStyle = 'rgba(255, 248, 236, .22)';
    g.stroke();
    g.restore();
    return {
      cell, box: b, sx: spot.x * dpr, sy: spot.y * dpr, sw: b.w * dpr, sh: b.h * dpr,
      local: cell.pts.map((p) => ({ x: p.x - cell.cx, y: p.y - cell.cy }))
    };
  });
  return { atlas, dpr, shards };
}

/* a soft round dot (white middle, coloured falloff) for sparks, dust and blooms */
export function glowDot(bag, rgb) {
  const cv = bag.canvas(GLOW_SIZE, GLOW_SIZE, 1);
  const g = cv.getContext('2d');
  const h = GLOW_SIZE / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, 'rgba(255, 250, 240, 1)');
  grad.addColorStop(0.18, 'rgba(' + rgb + ', .9)');
  grad.addColorStop(0.5, 'rgba(' + rgb + ', .25)');
  grad.addColorStop(1, 'rgba(' + rgb + ', 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  return cv;
}
