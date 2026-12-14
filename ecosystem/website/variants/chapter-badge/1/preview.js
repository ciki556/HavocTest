// Preview page only: a tiny stand-in for js/reel.js. It fills the real note with the real
// chapter callouts from js/chapters.js, with the same timing, and mounts the badge.
import { CHAPTERS, TIMING } from '../../../js/chapters.js';
import { mount } from './index.js';

const BASE = '../../..';
const HOLD_MS = 4200;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const page = document.getElementById('page');
const note = document.getElementById('note');
const screen = document.getElementById('pvScreen');
const strip = document.getElementById('pvStrip');
const pause = document.getElementById('pause');
const phone = document.getElementById('slot');

let index = 0;
let timer = 0;
let fillTimer = 0;
let paused = false;

const ticks = CHAPTERS.map((chapter, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = chapter.name;
  b.addEventListener('click', () => goTo(i));
  strip.append(b);
  return b;
});

function fillNote(chapter) {
  const c = chapter.callout;
  note.querySelector('.note-label').textContent = c.label;
  note.querySelector('.nv-main').textContent = c.value;
  const accent = note.querySelector('.nv-accent');
  accent.textContent = c.accent || '';
  accent.classList.toggle('is-them', c.accentSide === 'them');
  note.querySelector('.note-line').textContent = c.line;
  const from = phone.getBoundingClientRect();
  const to = note.getBoundingClientRect();
  if (from.width && to.width) note.style.setProperty('--reach', Math.max(24, Math.round(to.left - from.right + from.width * 0.1)) + 'px');
}

function goTo(i) {
  index = (i + CHAPTERS.length) % CHAPTERS.length;
  const chapter = CHAPTERS[index];
  page.dataset.chapter = chapter.id;
  ticks.forEach((t, n) => t.setAttribute('aria-current', n === index ? 'true' : 'false'));
  note.classList.remove('is-on');
  screen.classList.add('is-out');
  clearTimeout(fillTimer);
  fillTimer = setTimeout(() => {
    screen.src = BASE + '/' + chapter.screen.src;
    screen.classList.remove('is-out');
    fillNote(chapter);
    note.classList.add('is-on');
  }, TIMING.calloutDelay + (reducedMotion ? 0 : 120));
  schedule();
}

function schedule() {
  clearTimeout(timer);
  if (!paused) timer = setTimeout(() => goTo(index + 1), HOLD_MS);
}

pause.addEventListener('click', () => {
  paused = !paused;
  pause.setAttribute('aria-pressed', paused ? 'true' : 'false');
  pause.setAttribute('aria-label', paused ? 'Play the preview' : 'Pause the preview');
  schedule();
});

mount(document.getElementById('badgeSlot'), { reducedMotion, base: BASE });
goTo(0);
