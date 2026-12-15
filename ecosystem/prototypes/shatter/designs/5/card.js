/* Design 5: the card is born out of the point of light. It flies from the impact to the centre,
   overshoots, bounces and settles, while an amber and a blue copy of its words split away from it
   (the colour fringe of the blast) and fade. Web Animations, transform and opacity only.
   cardBurst(run, at, splitAngle) -> the time (ms) its last part is at rest. */
const SLAM = 'cubic-bezier(.55, 0, .9, .4)';
const RISE = 'cubic-bezier(.16, 1, .3, 1)';
const FLY = 'cubic-bezier(.15, .85, .3, 1)';
const SWING = 'cubic-bezier(.4, 0, .6, 1)';
const SPLIT_PX = 14;
const SPLIT_AT = 150;      // the split starts as the value lands, never before (or it smears the words)
const SPLIT_MS = 320;
const VALUE_FROM = 1.3;
const EDGE_PX = 8;

function ghost(run, cls) {
  const c = run.card;
  const g = document.createElement('div');
  g.className = 'im5-ghost ' + cls;
  g.setAttribute('aria-hidden', 'true');
  [c.stamp, c.kicker, c.title, c.value, c.line].forEach((n) => {
    const copy = n.cloneNode(true);
    copy.removeAttribute('id');
    g.appendChild(copy);
  });
  c.card.appendChild(g);
  run.bag.node(g);
  return g;
}

const tr = (x, y, s) => 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) scale(' + s + ')';

export function cardBurst(run, at, splitAngle) {
  const c = run.card;
  const a = (el, frames, o) => run.bag.anim(el, frames, o);
  const box = c.card.getBoundingClientRect();
  const dx = run.impact.x - (box.left + box.width / 2);
  const dy = run.impact.y - (box.top + box.height / 2);

  a(c.card, [
    { opacity: 0, transform: tr(dx, dy, 0.02), easing: FLY },
    { opacity: 1, transform: tr(-dx * 0.04, -dy * 0.04, 1.12), offset: 0.46, easing: SWING },
    { opacity: 1, transform: tr(dx * 0.012, dy * 0.012, 0.955), offset: 0.7, easing: SWING },
    { opacity: 1, transform: tr(0, 0, 1.015), offset: 0.86, easing: SWING },
    { opacity: 1, transform: tr(0, 0, 1) }
  ], { duration: 600, delay: at + 20 });

  /* mostly sideways, the way a lens splits colour; the seed tilts it a little */
  const sx = (Math.cos(splitAngle) >= 0 ? 1 : -1) * SPLIT_PX;
  const sy = Math.sin(splitAngle) * SPLIT_PX * 0.25;
  [[ghost(run, 'is-you'), 1], [ghost(run, 'is-them'), -1]].forEach(([g, side]) => {
    a(g, [{ opacity: 0, transform: tr(sx * side, sy * side, 1.04) },
      { opacity: 0.55, transform: tr(sx * side * 0.7, sy * side * 0.7, 1.03), offset: 0.18 },
      { opacity: 0, transform: tr(0, 0, 1) }],
    { duration: SPLIT_MS, delay: at + SPLIT_AT, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  });

  a(run.pool, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.15)', offset: 0.35 }, { opacity: 0.8, transform: 'scale(1)' }],
    { duration: 880, delay: at, easing: 'ease-out' });
  /* the value lands from bigger, but never wider than the screen (a long value on a small phone) */
  const vw = c.value.getBoundingClientRect().width;
  const big = vw > 0 ? Math.max(1, Math.min(VALUE_FROM, (run.vw - 2 * EDGE_PX) / vw)) : VALUE_FROM;
  a(c.value, [{ opacity: 0, transform: 'scale(' + big.toFixed(3) + ')' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, delay: at + 150, easing: SLAM });
  a(c.kicker, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: at + 240, easing: RISE });
  a(c.stamp, [{ opacity: 0, transform: 'scale(2.2) rotate(-40deg)' }, { opacity: 1, transform: 'scale(1) rotate(-4deg)' }], { duration: 260, delay: at + 300, easing: SLAM });
  a(c.line, [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: at + 360, easing: RISE });
  a(c.actions, [{ opacity: 0, transform: 'translate3d(0, 18px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 440, delay: at + 420, easing: RISE });
  return at + 880;
}
