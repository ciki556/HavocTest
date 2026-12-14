import { mount } from './index.js';

// Same callouts as js/chapters.js, so the preview reads like the real hero.
const CHAPTERS = [
  { id: 'ranked', name: 'Ranked', label: 'Rank this season', value: 'Gold', accent: '1,258 RP', line: '542 RP to Platinum.' },
  { id: 'workout', name: 'Workout', label: 'Last time, pre-filled', value: '75 kg', accent: '× 7', line: 'Barbell bench press, set 1 of 2.' },
  { id: 'duels', name: 'Duels', label: 'Points this week', value: '311', accent: 'v 384', line: 'You score by beating your own 4-week average.' },
  { id: 'profile', name: 'Profile', label: 'Day streak', value: '32', accent: 'days', line: '1 saver ready. 28 days to 60.' },
  { id: 'home', name: 'Home', label: 'Today', value: 'Push', accent: '+8 RP', line: '6 exercises, 36 minutes.' },
];
const STEP_MS = 3200;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const page = document.getElementById('page');
const bar = document.getElementById('chapters');
const pauseBtn = document.getElementById('pausePv');
let index = 0;
let timer = 0;
let paused = false;

function fill(chapter) {
  document.getElementById('cLabel').textContent = chapter.label;
  document.getElementById('cValue').textContent = chapter.value;
  document.getElementById('cAccent').textContent = chapter.accent;
  document.getElementById('cLine').textContent = chapter.line;
}

function go(i) {
  index = (i + CHAPTERS.length) % CHAPTERS.length;
  const chapter = CHAPTERS[index];
  page.dataset.chapter = chapter.id;
  fill(chapter);
  bar.querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-pressed', n === index ? 'true' : 'false'));
  clearTimeout(timer);
  if (!paused) timer = setTimeout(() => go(index + 1), STEP_MS);
}

CHAPTERS.forEach((chapter, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cb2-pv__btn';
  b.textContent = chapter.name;
  b.addEventListener('click', () => go(i));
  bar.append(b);
});

pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.setAttribute('aria-pressed', String(paused));
  pauseBtn.textContent = paused ? 'Play' : 'Pause';
  page.classList.toggle('is-paused', paused);
  if (paused) clearTimeout(timer); else go(index);
});

mount(document.getElementById('badgeSlot'), { reducedMotion, base: '../../..' });
go(0);
