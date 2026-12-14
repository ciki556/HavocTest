// The CSS phone. It is the first paint while three.js loads, and the whole phone when WebGL
// is missing, too slow, or the visitor asked for reduced motion. Same chapters, same timing.

import { scrollTop } from './motion.js';

const YAW_KICK_DEG = 8;

export function createCssPhone({ clock, reducedMotion = false, still = false }) {
  const phone = document.getElementById('cssPhone');
  const layers = Array.from(document.querySelectorAll('#cssScreen .cp-layer'));
  let front = 0;
  let chapter = null;
  let paused = false;
  let raf = 0;
  let token = 0;
  let kickTimer = 0;

  function place(layer, screen, elapsed) {
    const top = scrollTop(screen, elapsed, still || reducedMotion);
    const percent = (top / screen.height) * 100;
    layer.style.setProperty('transform', 'translate3d(0,' + (-percent).toFixed(3) + '%,0)');
  }

  function tick() {
    raf = 0;
    if (!chapter || paused) return;
    place(layers[front], chapter.screen, clock());
    if (chapter.screen.tall) raf = requestAnimationFrame(tick);
  }

  function loop() {
    if (!raf && !paused && chapter && chapter.screen.tall && !reducedMotion && !still) raf = requestAnimationFrame(tick);
  }

  async function show(next, { instant = false } = {}) {
    const mine = ++token;
    chapter = next;
    const back = 1 - front;
    const incoming = layers[back];
    const outgoing = layers[front];
    if (!incoming.src.endsWith(next.screen.src)) incoming.src = next.screen.src;
    try { await incoming.decode(); } catch { /* shown when it arrives */ }
    if (mine !== token) return;
    incoming.classList.toggle('is-whole', !next.screen.tall);
    place(incoming, next.screen, 0);
    incoming.classList.add('is-on');
    outgoing.classList.remove('is-on');
    front = back;
    if (!instant && !reducedMotion && !still) {
      phone.style.setProperty('--cp-yaw', YAW_KICK_DEG + 'deg');
      clearTimeout(kickTimer);
      kickTimer = setTimeout(() => phone.style.setProperty('--cp-yaw', '0deg'), 300);
    }
    loop();
  }

  return {
    kind: 'css',
    show,
    setPaused(value) {
      paused = value;
      if (!value) loop();
    },
    activate() { phone.hidden = false; },
  };
}
