// Preview only: stands in for js/reel.js. Fills the callout from the real chapter data, turns it
// on and off like the site does, and mounts design 3 inside it. No inline script (CSP).
import { CHAPTERS, TIMING } from '../../../js/chapters.js';
import { mount } from './index.js';

const HOLD_MS = 4200;
const page = document.getElementById('page');
const note = document.getElementById('note');
const pick = document.getElementById('pick');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const params = new URLSearchParams(location.search);
const still = params.get('still') === '1'; // ?still=1 stops the auto change, for pictures
let index = Math.max(0, CHAPTERS.findIndex((c) => c.id === params.get('chapter')));
let timer = 0;

function fillNote(chapter) {
  const { callout } = chapter;
  note.querySelector('.note-label').textContent = callout.label;
  note.querySelector('.nv-main').textContent = callout.value;
  const accent = note.querySelector('.nv-accent');
  accent.textContent = callout.accent;
  accent.classList.toggle('is-them', callout.accentSide === 'them');
  note.querySelector('.note-line').textContent = callout.line;
}

function show(next) {
  clearTimeout(timer);
  index = (next + CHAPTERS.length) % CHAPTERS.length;
  const chapter = CHAPTERS[index];
  note.classList.remove('is-on');
  page.dataset.chapter = chapter.id;
  pick.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
  setTimeout(() => { fillNote(chapter); note.classList.add('is-on'); }, TIMING.calloutDelay + 120);
  if (!still) timer = setTimeout(() => show(index + 1), HOLD_MS);
}

CHAPTERS.forEach((chapter, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'link';
  button.textContent = chapter.name;
  button.addEventListener('click', () => show(i));
  pick.append(button);
});

mount(document.getElementById('badgeSlot'), { reducedMotion, base: '../../..' });
show(index);
