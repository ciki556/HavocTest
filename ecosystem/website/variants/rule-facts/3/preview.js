// Preview only: a stand-in reel that sets #page[data-chapter] like js/reel.js does,
// with strip ticks labelled the same way ("Name: line"), then mounts the design.
import { mount } from './index.js';

const CHAPTERS = [
  { id: 'ranked', name: 'Ranked', line: 'Bronze to Universal, one season a year', screen: 'ranked.webp' },
  { id: 'workout', name: 'Workout', line: 'every set saved, pre-filled', screen: 'workout-logging.webp' },
  { id: 'duels', name: 'Duels', line: 'beat your own average', screen: 'duels.webp' },
  { id: 'profile', name: 'Profile', line: 'your streak and records', screen: 'profile.webp' },
  { id: 'home', name: 'Home', line: "today's session, one tap", screen: 'home.webp' },
  { id: 'stat-builder', name: 'Stat Builder', line: 'not in the app yet', screen: 'stat-builder-tall.webp' },
];
const STEP_MS = 3000;
const HOLD_MS = 12000;   // like TIMING.holdAfterJump
let heldUntil = 0;

const page = document.getElementById('page');
const strip = document.getElementById('strip');
const screen = document.getElementById('pvScreen');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let index = 0;

const ticks = CHAPTERS.map((c, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tick pv-strip-btn';
  b.setAttribute('aria-label', c.name + ': ' + c.line);
  b.textContent = String(i + 1).padStart(2, '0');
  b.addEventListener('click', () => { heldUntil = Date.now() + HOLD_MS; show(i); });
  return b;
});
strip.replaceChildren(...ticks);

function show(i) {
  index = i;
  const c = CHAPTERS[i];
  page.dataset.chapter = c.id;
  screen.src = '../../../assets/screens/' + c.screen;
  ticks.forEach((t, j) => t.setAttribute('aria-current', String(j === i)));
}

show(0);
mount(document.getElementById('facts'), { reducedMotion, base: '../../..' });
window.setInterval(() => { if (Date.now() >= heldUntil) show((index + 1) % CHAPTERS.length); }, STEP_MS);
