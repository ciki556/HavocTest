// Conveyor 4: Arena LED ticker. A stadium ribbon board made of dots.
// The words are drawn once into a tiny bitmap (one pixel per LED). CSS scales it up
// and a dot mask turns each pixel into one round LED, so the browser never redraws
// while it runs: the band only slides with transform. The track holds the sequence
// twice and moves by exactly -50%, so the loop never jumps.
// Every word is real: HAVOC, the nine ranks from js/ranks.js, and rule lines from
// js/ranked.js and ranked_rules in supabase/schema.sql (+8 RP for a workout day with sets).

export const meta = {
  key: 'conveyor',
  n: 4,
  name: 'Arena LED ticker',
  idea: 'A dotted LED ribbon board, like the ones around a stadium: HAVOC in big amber dots, then the real rank ladder and short real rules, with scanlines and a soft glow.',
};

const CLS = 'v-conveyor-4';
const ROWS = 15;                 // LED rows on the board (CSS --v4-rows must match)
const SMALL_TOP = 4;             // the 7-row font sits in rows 4 to 10
const BIG_CAP = 13;              // HAVOC caps fill rows 1 to 13
const BIG_BASELINE = 14;
const CELLS_PER_SECOND = 14;     // the same speed in LEDs on every screen size
const MIN_CELLS = 640;           // short content is repeated so the band never shows a gap
const ALPHA_ON = 140;            // a cell counts as lit from this much ink (0 to 255)
const GLOW_BOOST = 1.7;
const FONT_WAIT_MS = 2000;
const IO_MARGIN = '120px 0px';

const AMBER = [255, 181, 71];
const BLUE = [110, 139, 255];
const INK = [243, 241, 236];

// The nine ranks a member can hold, in order (js/ranks.js). Olympian is a place, not a rank.
const RANKS = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'UNIVERSAL'];

// 5x7 LED font, only the characters the board uses.
const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '>': ['#...', '.#..', '..#.', '...#', '..#.', '.#..', '#...'],
  '*': ['.....', '..#..', '.###.', '#####', '.###.', '..#..', '.....'],
};
const SPACE_CELLS = 3;

const big = (text) => ({ kind: 'big', text, color: AMBER });
const small = (text, color = INK) => ({ kind: 'small', text, color });
const gap = (n) => ({ kind: 'gap', n });
const mark = () => [gap(6), small('*', BLUE), gap(6)];
const ladder = () => RANKS.flatMap((rank, i) => (i === 0 ? [small(rank)] : [gap(3), small('>', AMBER), gap(3), small(rank)]));

const SEQUENCE = [
  gap(4), big('HAVOC'), ...mark(),
  small('EVERY WORKOUT EARNS RANK'), ...mark(),
  small('+8 RP', AMBER), gap(SPACE_CELLS), small('EVERY WORKOUT DAY'), ...mark(),
  big('HAVOC'), ...mark(),
  ...ladder(), ...mark(),
  big('HAVOC'), ...mark(),
  small('1V1', AMBER), gap(SPACE_CELLS), small('WEEK VS A FRIEND', BLUE), ...mark(),
  small('BEAT YOUR OWN AVERAGE'), ...mark(),
  big('HAVOC'), ...mark(),
  small('REST DAYS NEVER COUNT'), ...mark(),
  small('SEASONS LAST A YEAR'), gap(10),
];

const SPOKEN = 'HAVOC. Every workout earns rank. Plus 8 RP every workout day. Ranks: '
  + 'Bronze, Silver, Gold, Platinum, Emerald, Diamond, Master, Grandmaster, Universal. '
  + '1v1 week vs a friend. Beat your own average. Rest days never count. Seasons last a year.';

// ---- drawing the words into cells -----------------------------------------------------

function smallShape(text) {
  const cols = [];
  [...text].forEach((ch, i) => {
    if (i > 0) cols.push(null);                         // one dark column between letters
    if (ch === ' ') { for (let k = 0; k < SPACE_CELLS - 1; k += 1) cols.push(null); return; }
    const glyph = GLYPHS[ch];
    if (!glyph) return;
    for (let x = 0; x < glyph[0].length; x += 1) cols.push(glyph.map((row) => row[x] === '#'));
  });
  return { width: cols.length, lit: (x, y) => {
    const col = cols[x];
    const gy = y - SMALL_TOP;
    return Boolean(col && gy >= 0 && gy < col.length && col[gy]);
  } };
}

// HAVOC in the site's Anton, sampled one pixel per LED. Without Anton: the LED font at 2x.
function bigShape(text, hasAnton) {
  if (!hasAnton) {
    const base = smallShape(text);
    return { width: base.width * 2, lit: (x, y) => base.lit(Math.floor(x / 2), Math.floor((y - 1) / 2) + SMALL_TOP) };
  }
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = '100px Anton';
  const capRatio = probe.measureText('H').actualBoundingBoxAscent / 100 || 0.72;
  const fontPx = BIG_CAP / capRatio;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(text.length * fontPx);
  canvas.height = ROWS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `${fontPx}px Anton`;
  ctx.fillStyle = '#fff';
  let x = 0;
  [...text].forEach((ch, i) => {
    if (i > 0) x += 1;
    ctx.fillText(ch, x, BIG_BASELINE);
    x += Math.round(ctx.measureText(ch).width);
  });
  const width = Math.min(x, canvas.width);
  const alpha = ctx.getImageData(0, 0, canvas.width, ROWS).data;
  return { width, lit: (cx, cy) => alpha[(cy * canvas.width + cx) * 4 + 3] >= ALPHA_ON };
}

function layout(hasAnton) {
  const pieces = [];
  let cells = 0;
  SEQUENCE.forEach((seg) => {
    if (seg.kind === 'gap') { cells += seg.n; return; }
    const shape = seg.kind === 'big' ? bigShape(seg.text, hasAnton) : smallShape(seg.text);
    pieces.push({ x: cells, shape, color: seg.color, isHavoc: seg.kind === 'big' });
    cells += shape.width;
  });
  return { pieces, cells };
}

function paint(pieces, cells, repeat) {
  const width = cells * repeat;
  const data = new Uint8ClampedArray(width * ROWS * 4);
  for (let r = 0; r < repeat; r += 1) {
    pieces.forEach(({ x: x0, shape, color }) => {
      for (let x = 0; x < shape.width; x += 1) {
        for (let y = 0; y < ROWS; y += 1) {
          if (!shape.lit(x, y)) continue;
          const i = (y * width + x0 + x + r * cells) * 4;
          data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = 255;
        }
      }
    });
  }
  return { data, width };
}

// Soft halo: a premultiplied box blur that wraps left to right, so the seam stays clean.
function blurPass(src, width, horizontal) {
  const out = new Float32Array(src.length);
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const acc = [0, 0, 0, 0];
      for (let d = -1; d <= 1; d += 1) {
        const sx = horizontal ? (x + d + width) % width : x;
        const sy = horizontal ? y : Math.min(ROWS - 1, Math.max(0, y + d));
        const j = (sy * width + sx) * 4;
        for (let c = 0; c < 4; c += 1) acc[c] += src[j + c];
      }
      const i = (y * width + x) * 4;
      for (let c = 0; c < 4; c += 1) out[i + c] = acc[c] / 3;
    }
  }
  return out;
}

function glowOf(data, width) {
  let buf = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    buf[i] = data[i] * a; buf[i + 1] = data[i + 1] * a; buf[i + 2] = data[i + 2] * a; buf[i + 3] = a;
  }
  for (let pass = 0; pass < 2; pass += 1) buf = blurPass(blurPass(buf, width, true), width, false);
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3];
    if (a <= 0) continue;
    out[i] = buf[i] / a; out[i + 1] = buf[i + 1] / a; out[i + 2] = buf[i + 2] / a;
    out[i + 3] = Math.min(255, a * 255 * GLOW_BOOST);
  }
  return out;
}

function toUrl(data, width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = ROWS;
  canvas.getContext('2d').putImageData(new ImageData(data, width, ROWS), 0, 0);
  return canvas.toDataURL('image/png');
}

function waitForAnton() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve(false);
  const timeout = new Promise((resolve) => { setTimeout(() => resolve(false), FONT_WAIT_MS); });
  const load = document.fonts.load('40px Anton', 'HAVOC')
    .then(() => document.fonts.check('40px Anton', 'HAVOC'))
    .catch(() => false);
  return Promise.race([load, timeout]);
}

function build(hasAnton) {
  const { pieces, cells } = layout(hasAnton);
  const repeat = Math.max(1, Math.ceil(MIN_CELLS / cells));
  const { data, width } = paint(pieces, cells, repeat);
  const firstHavoc = pieces.find((p) => p.isHavoc);
  return {
    cells: width,
    litUrl: toUrl(data, width),
    glowUrl: toUrl(glowOf(data, width), width),
    // For the still board: HAVOC centred, taken from the second copy so both sides are full.
    center: width + firstHavoc.x + Math.floor(firstHavoc.shape.width / 2),
  };
}

// ---- mounting --------------------------------------------------------------------------

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function mount(section, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  section.classList.add(CLS);
  if (reducedMotion) section.classList.add(`${CLS}--still`);

  const board = el('div', `${CLS}__board`);
  board.setAttribute('aria-hidden', 'true');
  const track = el('div', `${CLS}__track`);
  const glow = el('div', `${CLS}__glow`);
  const dots = el('div', `${CLS}__dots`);
  track.append(glow, dots);
  board.append(track, el('i', `${CLS}__sweep`), el('i', `${CLS}__scan`));
  const spoken = el('p', 'sr-only');
  spoken.textContent = SPOKEN;
  section.append(board, spoken);

  let destroyed = false;
  waitForAnton().then((hasAnton) => {
    if (destroyed) return;
    try {
      const art = build(hasAnton);
      section.style.setProperty('--v4-cells', String(art.cells));
      section.style.setProperty('--v4-center', String(art.center));
      glow.style.backgroundImage = `url("${art.glowUrl}")`;
      dots.style.backgroundImage = `url("${art.litUrl}")`;
      track.style.animationDuration = `${(art.cells / CELLS_PER_SECOND).toFixed(2)}s`;
      section.classList.add(`${CLS}--ready`);
    } catch (err) {
      // The dark board with unlit LEDs stays; the words are still in the sr-only line.
      console.warn('[conveyor 4] could not draw the board', err);
    }
  });

  let io = null;
  if (!reducedMotion && 'IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => section.classList.toggle(`${CLS}--off`, !entry.isIntersecting));
    }, { rootMargin: IO_MARGIN });
    io.observe(section);
  }

  return {
    destroy() {
      destroyed = true;
      if (io) io.disconnect();
      section.classList.remove(CLS, `${CLS}--still`, `${CLS}--ready`, `${CLS}--off`);
      ['--v4-cells', '--v4-center'].forEach((p) => section.style.removeProperty(p));
      section.replaceChildren();
    },
  };
}
