// Simulate mode: a made-up stick person instead of the camera, for desktops and for testing.
// It feeds the same counter with synthetic landmarks (js/engine/synth.js) at about 30 frames a second.

import { frameFor, mulberry32, FEET } from '../engine/synth.js';

const FPS = 30;

export const SIM_ACTIONS = Object.freeze({
  squat: [['rep', 'Full rep'], ['half', 'Half rep'], ['fast', 'Too fast']],
  pushup: [['rep', 'Full rep'], ['half', 'Half rep'], ['fast', 'Too fast'], ['sag', 'Hips sag']],
  plank: [['sag', 'Hips sag'], ['high', 'Hips high'], ['stand', 'Stand up']]
});

export const SIM_TOGGLES = Object.freeze([['auto', 'Auto reps'], ['second', 'Second person'], ['dark', 'Dim light'], ['hide', 'Hide feet']]);

function stepFor(move, action) {
  if (action === 'rep') return { do: 'rep', depth: 1, ms: 1900 };
  if (action === 'half') return { do: 'rep', depth: 0.5, ms: 1600 };
  if (action === 'fast') return { do: 'rep', depth: 1, ms: 380 };
  if (action === 'sag') return move === 'plank' ? { do: 'idle', sag: 0.08, ms: 1800 } : { do: 'rep', depth: 1, ms: 1900, sag: 0.09 };
  if (action === 'high') return { do: 'idle', sag: -0.09, ms: 1800 };
  if (action === 'stand') return { do: 'stand', ms: 2000 };
  if (action === 'raise-left') return { do: 'raise', hand: 'left', ms: 1600 };
  if (action === 'raise-right') return { do: 'raise', hand: 'right', ms: 1600 };
  return { do: 'idle', ms: 600 };
}

// onFrame(frame) like the real camera. Returns controls for the buttons.
export function createSim(move, { onFrame, onFps }) {
  const rng = mulberry32(Date.now() % 100000);
  const queue = [];
  const flags = { auto: move !== 'plank', second: false, dark: false, hide: false };
  let current = { do: 'idle', ms: 1200 }, startedAt = performance.now(), autoCount = 0;
  const stance = 'idle';

  function next(now) {
    if (queue.length) current = queue.shift();
    else if (flags.auto && move !== 'plank') {
      autoCount += 1;
      current = autoCount % 6 === 0 ? stepFor(move, 'half') : autoCount % 2 ? stepFor(move, 'rep') : { do: 'idle', ms: 500 };
    } else current = { do: stance, ms: 600 };
    startedAt = now;
  }

  const timer = setInterval(() => {
    const now = performance.now();
    if (now - startedAt >= (current.ms || 600)) next(now);
    const k = Math.min(1, (now - startedAt) / (current.ms || 600));
    const step = { ...current, second: flags.second, dark: flags.dark, hide: flags.hide ? FEET : null };
    onFrame(frameFor(move, step, k, now, rng, 0.003));
  }, 1000 / FPS);
  const fpsTimer = setInterval(() => onFps(FPS), 1000);

  return {
    act(action) { queue.push(stepFor(move, action)); },
    toggle(name) { flags[name] = !flags[name]; return flags[name]; },
    flags,
    stop() { clearInterval(timer); clearInterval(fpsTimer); }
  };
}
