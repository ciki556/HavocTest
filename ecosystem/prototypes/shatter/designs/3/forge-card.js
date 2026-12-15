/* Design 3, Forge burst: the card is forged in. It lands white-hot, cools through red,
   and ends as the normal card. Two copies of the card (white-hot and red-hot, see forge.css)
   sit over the real one in run.top; only transform and opacity move.
   forgeCard(run, at) -> the time (ms after begin) its last part is at rest. */

const SLAM = 'cubic-bezier(.55, 0, .9, .4)';
const RISE = 'cubic-bezier(.16, 1, .3, 1)';
const COOL = 'cubic-bezier(.4, 0, .6, 1)';
const SLAM_FROM = 1.16;
const SLAM_MS = 150;
const EDGE = 8;

function hotCopy(run, rect, cls) {
  const wrap = run.card.card.cloneNode(true);
  wrap.removeAttribute('data-kind');
  wrap.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  wrap.setAttribute('aria-hidden', 'true');
  wrap.className = 'sh-card f3-hot ' + cls;
  wrap.style.left = rect.left + 'px';
  wrap.style.top = rect.top + 'px';
  wrap.style.width = rect.width + 'px';
  run.top.appendChild(wrap);
  return wrap;
}

/* the slam starts bigger, but never wider than the screen */
function slamScale(run, rect) {
  const fit = rect.width > 0 ? (run.vw - 2 * EDGE) / rect.width : SLAM_FROM;
  return Math.max(1, Math.min(SLAM_FROM, fit));
}

export function forgeCard(run, at) {
  const c = run.card;
  const a = (el, frames, o) => run.bag.anim(el, frames, o);
  const rect = c.card.getBoundingClientRect();
  const white = hotCopy(run, rect, 'f3-white');
  const red = hotCopy(run, rect, 'f3-red');
  const s0 = slamScale(run, rect);
  const slam = [{ transform: 'scale(' + s0.toFixed(3) + ')' }, { transform: 'scale(1)' }];
  /* everything lands together, then the thump after the hit */
  [c.card, white, red].forEach((el) => {
    a(el, slam, { duration: SLAM_MS, delay: at, easing: SLAM });
    a(el, [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 7px, 0)', offset: 0.22 },
      { transform: 'translate3d(0, -2px, 0)', offset: 0.6 }, { transform: 'translate3d(0, 0, 0)' }],
    { duration: 300, delay: at + SLAM_MS, fill: 'none', composite: 'add' });
  });
  /* white-hot first, red-hot through the middle, the real card last */
  /* the easing sits on each step, so "on" is on at once and the cooling is slow */
  a(white, [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.4, easing: COOL }, { opacity: 0 }],
    { duration: 560, delay: at });
  a(red, [{ opacity: 0, easing: COOL }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.5, easing: COOL }, { opacity: 0 }],
    { duration: 760, delay: at + 120 });
  [c.title, c.value, c.stamp].forEach((el) => {
    if (el.hidden) return;
    a(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: at + 400, easing: COOL });
  });
  a(c.stamp, [{ transform: 'scale(1.35) rotate(-10deg)' }, { transform: 'scale(1) rotate(-4deg)' }],
    { duration: 220, delay: at + 40, easing: SLAM });
  a(run.pool, [{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(1.18)', offset: 0.3 },
    { opacity: 0.8, transform: 'scale(1)' }], { duration: 820, delay: at + 30, easing: 'ease-out' });
  a(c.kicker, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, delay: at + 420, easing: RISE });
  a(c.line, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }],
    { duration: 380, delay: at + 520, easing: RISE });
  a(c.actions, [{ opacity: 0, transform: 'translate3d(0, 18px, 0)' }, { opacity: 1, transform: 'none' }],
    { duration: 400, delay: at + 560, easing: RISE });
  return at + 960;
}

/* the rect of the value (or the title) for the sparks of the hit, in viewport px */
export function anvilRect(run) {
  const el = run.card.value.hidden ? run.card.title : run.card.value;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}
