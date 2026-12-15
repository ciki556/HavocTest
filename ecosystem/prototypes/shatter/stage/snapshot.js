/* The screen as pixels or as a copy, for designs that break it.

   snapshot(target, { dpr })  -> Promise<{ canvas, ctx, rect, dpr, ms }>
     Draws the target into a canvas the size of its box (CSS px x dpr, dpr capped at 2):
     its background, every <img> (object-fit cover or contain, object-position honoured), and
     every box and line of text inside it (background colour, border, corner radius, the text in
     its own font and colour). Shadows, gradients, SVG and transforms are not drawn: it is meant
     for the app screen here, which is one capture image with a few plain live parts on top.
     Waits for fonts and images first. The caller owns the canvas: make it with a bag (see
     core.js createBag().add) or set width and height to 0 when done.
   domCopy(target, rect)      -> a positioned, inert, aria-hidden copy of the target (the way the
     current crack makes its shards: clip-path it, then move it with transforms only). */
import { capDpr, clamp } from './core.js';

const FONT_WAIT_MS = 400;
const NOT_COPIED = 'script, iframe, video, audio, object, embed, [data-shatter-root]';

function transparent(color) {
  return !color || color === 'transparent' || /rgba?\([^)]*,\s*0\)$/.test(color);
}

async function fontsReady() {
  if (!document.fonts || !document.fonts.ready) return;
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, FONT_WAIT_MS))]);
}

async function imageReady(img) {
  if (img.complete && img.naturalWidth) return true;
  try { await img.decode(); return true; } catch (e) { return false; }
}

/* the part of the box an image covers, with object-fit and object-position */
function imageBox(img, r, cs) {
  const iw = img.naturalWidth; const ih = img.naturalHeight;
  const fit = cs.objectFit || 'fill';
  if (fit === 'fill' || !iw || !ih) return { x: r.left, y: r.top, w: r.width, h: r.height };
  const scale = fit === 'contain' ? Math.min(r.width / iw, r.height / ih) : Math.max(r.width / iw, r.height / ih);
  const w = iw * scale; const h = ih * scale;
  const pos = (cs.objectPosition || '50% 50%').split(/\s+/);
  const frac = (v) => {
    if (v === 'left' || v === 'top') return 0;
    if (v === 'right' || v === 'bottom') return 1;
    if (v === 'center') return 0.5;
    const n = parseFloat(v);
    return v.endsWith('%') && Number.isFinite(n) ? n / 100 : 0.5;
  };
  return { x: r.left + (r.width - w) * frac(pos[0]), y: r.top + (r.height - h) * frac(pos[1] || pos[0]), w, h };
}

function effectiveOpacity(el, stop) {
  let o = 1;
  for (let n = el; n && n !== stop.parentNode; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity) || 0;
  return o;
}

function roundRect(ctx, x, y, w, h, radius) {
  const rr = clamp(radius, 0, Math.min(w, h) / 2);
  ctx.beginPath();
  if (rr > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, rr);
  else ctx.rect(x, y, w, h);
}

function drawBox(ctx, r, cs) {
  const radius = parseFloat(cs.borderTopLeftRadius) || 0;
  const bw = parseFloat(cs.borderTopWidth) || 0;
  if (!transparent(cs.backgroundColor)) {
    roundRect(ctx, r.left, r.top, r.width, r.height, radius);
    ctx.fillStyle = cs.backgroundColor;
    ctx.fill();
  }
  if (bw > 0 && cs.borderTopStyle !== 'none' && !transparent(cs.borderTopColor)) {
    roundRect(ctx, r.left + bw / 2, r.top + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2));
    ctx.lineWidth = bw;
    ctx.strokeStyle = cs.borderTopColor;
    ctx.stroke();
  }
}

function transformText(text, how) {
  if (how === 'uppercase') return text.toUpperCase();
  if (how === 'lowercase') return text.toLowerCase();
  return text;
}

/* each word of a text node where the browser laid it out */
function drawText(ctx, textNode, cs) {
  const text = textNode.nodeValue;
  if (!text || !text.trim()) return;
  ctx.font = [cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily].join(' ');
  ctx.fillStyle = cs.color;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  const range = document.createRange();
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) {
    range.setStart(textNode, m.index);
    range.setEnd(textNode, m.index + m[0].length);
    const rects = range.getClientRects();
    if (!rects.length) continue;
    const wr = rects[0];
    const word = transformText(m[0], cs.textTransform);
    const mt = ctx.measureText(word);
    const asc = mt.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.8;
    const desc = mt.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.2;
    ctx.fillText(word, wr.left, wr.top + (wr.height - (asc + desc)) / 2 + asc);
  }
  range.detach();
}

function visible(el, cs) {
  return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hasAttribute('data-snap-skip');
}

export async function snapshot(target, opts = {}) {
  const t0 = performance.now();
  const el = target && target.nodeType === 1 ? target : document.body;
  const dpr = capDpr(opts.dpr);
  await fontsReady();
  const imgs = Array.from(el.querySelectorAll('img'));
  await Promise.all(imgs.map(imageReady));

  const box = el.getBoundingClientRect();
  const rect = Object.freeze({ left: box.left, top: box.top, width: box.width, height: box.height });
  const canvas = opts.canvas || document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = canvas.getContext('2d');
  /* draw in viewport px, shifted so the target's corner is 0, 0 */
  ctx.setTransform(dpr, 0, 0, dpr, -rect.left * dpr, -rect.top * dpr);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.left, rect.top, rect.width, rect.height);
  ctx.clip();
  const rootCs = getComputedStyle(el);
  ctx.fillStyle = transparent(rootCs.backgroundColor) ? '#000' : rootCs.backgroundColor;
  ctx.fillRect(rect.left, rect.top, rect.width, rect.height);

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
      const cs = getComputedStyle(n);
      if (!visible(n, cs) || n.closest(NOT_COPIED) || n.namespaceURI !== 'http://www.w3.org/1999/xhtml') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  for (let n = walker.currentNode; n; n = walker.nextNode()) {
    if (n.nodeType === 3) {
      const parent = n.parentElement;
      const cs = getComputedStyle(parent);
      ctx.globalAlpha = effectiveOpacity(parent, el);
      drawText(ctx, n, cs);
      continue;
    }
    const cs = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    ctx.globalAlpha = effectiveOpacity(n, el);
    if (n !== el) drawBox(ctx, r, cs);
    if (n.tagName === 'IMG' && n.naturalWidth) {
      const ib = imageBox(n, r, cs);
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.left, r.top, r.width, r.height);
      ctx.clip();
      ctx.drawImage(n, ib.x, ib.y, ib.w, ib.h);
      ctx.restore();
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { canvas, ctx, rect, dpr, ms: performance.now() - t0 };
}

/* A copy of the target placed exactly over it, that cannot be focused or read twice. */
export function domCopy(target, rect) {
  const clip = document.createElement('div');
  clip.setAttribute('aria-hidden', 'true');
  clip.className = 'sh-copy-clip';
  const r = rect || target.getBoundingClientRect();
  clip.style.cssText = 'position:absolute;overflow:hidden;contain:paint;text-align:start;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
  const copy = target.cloneNode(true);
  copy.removeAttribute('id');
  copy.querySelectorAll(NOT_COPIED).forEach((n) => n.remove());
  copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  copy.setAttribute('inert', '');
  copy.classList.add('sh-copy');
  clip.appendChild(copy);
  return clip;
}
