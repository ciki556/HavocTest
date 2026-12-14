// The reel: which chapter shows, for how long, and the controls around the phone
// (strip, Pause, arrow keys, swipe, notes, lifted screen piece). It knows nothing about how
// the phone is drawn: a "view" (the 3D phone or the CSS phone) gets show() and setPaused().

import { CHAPTERS, TIMING } from './chapters.js';

const SWIPE_MIN_PX = 40;

/** Elapsed time in a chapter that stops while the reel is paused or the tab is hidden. */
export function createClock(now = () => performance.now()) {
  let base = now();
  let frozenAt = null;
  return {
    reset() { base = now(); if (frozenAt !== null) frozenAt = base; },
    freeze() { if (frozenAt === null) frozenAt = now(); },
    thaw() { if (frozenAt !== null) { base += now() - frozenAt; frozenAt = null; } },
    elapsed() { return (frozenAt === null ? now() : frozenAt) - base; },
    get frozen() { return frozenAt !== null; },
  };
}

/** Index arithmetic that wraps both ways. */
export function wrapIndex(index, length) {
  return ((index % length) + length) % length;
}

function buildStrip(strip, onPick) {
  const ticks = CHAPTERS.map((chapter, i) => {
    const tick = document.createElement('button');
    tick.type = 'button';
    tick.className = 'tick';
    tick.dataset.index = String(i);
    tick.setAttribute('aria-label', chapter.name + (chapter.isNew ? ', new' : '') + ': ' + chapter.line);
    const bar = document.createElement('span');
    bar.className = 'tk-bar';
    const num = document.createElement('span');
    num.className = 'tk-num';
    num.setAttribute('aria-hidden', 'true');
    num.textContent = String(i + 1).padStart(2, '0');
    tick.append(bar, num);
    tick.addEventListener('click', () => onPick(i));
    return tick;
  });
  strip.replaceChildren(...ticks);
  return ticks;
}

function fillLabel(label, chapter) {
  const name = label.querySelector('.sl-name');
  const line = label.querySelector('.sl-line');
  const full = document.createElement('span');
  full.className = 'sl-full';
  full.textContent = chapter.name;
  name.replaceChildren(full);
  if (chapter.short) {
    const short = document.createElement('span');
    short.className = 'sl-short';
    short.setAttribute('aria-hidden', 'true');
    short.textContent = chapter.short;
    name.append(short);
  }
  label.classList.toggle('has-note', Boolean(chapter.phoneLine));
  label.querySelector('.sl-note').textContent = chapter.phoneLine || '';
  if (chapter.isNew) {
    const tag = document.createElement('span');
    tag.className = 'new-tag';
    tag.textContent = 'NEW';
    name.append(tag);
  }
  line.textContent = chapter.line;
}

function fillNote(note, chapter) {
  const callout = chapter.callout;
  note.querySelector('.note-label').textContent = callout.label;
  note.querySelector('.nv-main').textContent = callout.value;
  const accent = note.querySelector('.nv-accent');
  accent.textContent = callout.accent || '';
  accent.classList.toggle('is-them', callout.accentSide === 'them');
  note.querySelector('.note-line').textContent = callout.line;
}

function fillFragment(figure, chapter) {
  const pic = figure.querySelector('.fragment-pic');
  const piece = chapter.fragment;
  if (!piece) { figure.hidden = true; return; }
  figure.hidden = false;
  const [x, y, w, h] = piece.rect;
  const shown = figure.clientWidth || 250;
  const scale = shown / w;
  pic.style.setProperty('height', Math.round(h * scale) + 'px');
  pic.style.setProperty('background-image', 'url("' + piece.src + '")');
  pic.style.setProperty('background-size', Math.round(piece.width * scale) + 'px ' + Math.round(piece.height * scale) + 'px');
  pic.style.setProperty('background-position', -Math.round(x * scale) + 'px ' + -Math.round(y * scale) + 'px');
}

const POINTER_INSET = 0.1;    // the pointer ring lands this share of the phone's width inside it

/** Stretches the note's pointer line so its ring sits on the phone at any window width. */
function reachPointer(note, slot) {
  const from = slot.getBoundingClientRect();
  const to = note.getBoundingClientRect();
  if (!from.width || !to.width) return;
  const reach = Math.max(24, Math.round(to.left - from.right + from.width * POINTER_INSET));
  note.style.setProperty('--reach', reach + 'px');
}

export function createReel({ view, still = false, startId = null, reducedMotion = false }) {
  const page = document.getElementById('page');
  const strip = document.getElementById('strip');
  const label = document.getElementById('stripLabel');
  const pause = document.getElementById('pause');
  const note = document.getElementById('note');
  const fragment = document.getElementById('fragment');
  const slot = document.getElementById('slot');
  const desc = document.getElementById('screenDesc');
  const announce = document.getElementById('announce');

  const clock = createClock();
  let index = Math.max(0, CHAPTERS.findIndex((c) => c.id === startId));
  let userPaused = false;
  let holding = false;
  let timer = 0;
  let notesTimer = 0;
  let remaining = 0;
  let currentView = view;

  const ticks = buildStrip(strip, (i) => goTo(i, { user: true }));

  function chapterLength() {
    return holding ? TIMING.holdAfterJump : CHAPTERS[index].duration;
  }

  function schedule(ms) {
    clearTimeout(timer);
    remaining = ms;
    if (still || userPaused || document.hidden) return;
    timer = setTimeout(() => goTo(index + 1), ms);
  }

  function stopTimer() {
    clearTimeout(timer);
    timer = 0;
    remaining = Math.max(0, chapterLength() - clock.elapsed());
  }

  function updateStrip() {
    ticks.forEach((tick, i) => {
      tick.setAttribute('aria-current', i === index ? 'true' : 'false');
      tick.classList.toggle('is-done', i < index);
      if (i === index) {
        // restart the fill (or drain) animation
        const bar = tick.querySelector('.tk-bar');
        bar.style.setProperty('animation', 'none');
        void bar.offsetWidth;
        bar.style.removeProperty('animation');
      }
    });
    strip.style.setProperty('--dur', CHAPTERS[index].duration + 'ms');
    strip.style.setProperty('--hold', TIMING.holdAfterJump + 'ms');
    strip.classList.toggle('is-held', holding);
    strip.classList.toggle('is-still', still);
  }

  function updateNotes(chapter, instant) {
    clearTimeout(notesTimer);
    note.classList.remove('is-on');
    fragment.classList.remove('is-on');
    const fill = () => {
      fillNote(note, chapter);
      fillFragment(fragment, chapter);
      reachPointer(note, slot);
      note.classList.add('is-on');
      if (chapter.fragment) fragment.classList.add('is-on');
    };
    if (instant) fill();
    else notesTimer = setTimeout(fill, TIMING.calloutDelay + (reducedMotion ? 0 : 120));
  }

  function goTo(target, { user = false, instant = false } = {}) {
    index = wrapIndex(target, CHAPTERS.length);
    holding = user && !still;
    const chapter = CHAPTERS[index];
    clock.reset();
    if (userPaused || document.hidden) clock.freeze();
    page.dataset.chapter = chapter.id;
    page.dataset.split = chapter.split ? 'true' : 'false';
    fillLabel(label, chapter);
    desc.textContent = chapter.alt;
    updateStrip();
    updateNotes(chapter, instant);
    currentView.show(chapter, { instant, user });
    if (user) announce.textContent = 'Chapter ' + (index + 1) + ' of ' + CHAPTERS.length + ', ' + chapter.name + '. ' + chapter.alt;
    schedule(chapterLength());
  }

  function setPaused(value) {
    userPaused = value;
    pause.setAttribute('aria-pressed', value ? 'true' : 'false');
    pause.setAttribute('aria-label', value ? 'Play the preview' : 'Pause the preview');
    page.classList.toggle('is-paused', value);
    strip.classList.toggle('is-paused', value);
    if (value) { clock.freeze(); stopTimer(); } else { clock.thaw(); schedule(remaining || chapterLength()); }
    currentView.setPaused(value || document.hidden);
  }

  pause.addEventListener('click', () => setPaused(!userPaused));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clock.freeze(); stopTimer();
      strip.classList.add('is-paused');
    } else if (!userPaused) {
      clock.thaw(); schedule(remaining || chapterLength());
      strip.classList.remove('is-paused');
    }
    currentView.setPaused(userPaused || document.hidden);
  });

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (page.classList.contains('is-offstage')) return;   // scrolled down to the lower blocks
    const tag = (event.target && event.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = index + (event.key === 'ArrowRight' ? 1 : -1);
      goTo(next, { user: true });
      if (strip.contains(document.activeElement)) ticks[index].focus();
    }
  });

  // swipe on the phone
  let downX = null;
  let downY = null;
  slot.addEventListener('pointerdown', (event) => { downX = event.clientX; downY = event.clientY; });
  slot.addEventListener('pointerup', (event) => {
    if (downX === null) return;
    const dx = event.clientX - downX;
    const dy = event.clientY - downY;
    downX = null;
    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) goTo(index + (dx < 0 ? 1 : -1), { user: true });
  });
  slot.addEventListener('pointercancel', () => { downX = null; });

  window.addEventListener('resize', () => { fillFragment(fragment, CHAPTERS[index]); reachPointer(note, slot); });

  return {
    start() { goTo(index, { instant: true }); },
    goTo,
    setPaused,
    elapsed: () => clock.elapsed(),
    get index() { return index; },
    get chapter() { return CHAPTERS[index]; },
    /** Swap the phone view (3D -> CSS when WebGL gives up). */
    useView(next) {
      currentView = next;
      currentView.show(CHAPTERS[index], { instant: true });
      currentView.setPaused(userPaused || document.hidden);
    },
  };
}
