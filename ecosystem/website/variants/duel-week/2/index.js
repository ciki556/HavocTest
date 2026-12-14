// Duels, design 2: Week board.
// The duel week as a board of seven day columns, Mon 26/10 to Sun 01/11. When the part comes
// into view a playhead walks Monday to Thursday (today): each side's bar rises to its running
// total and the lift that scored lands in its day. Friday to Sunday stay empty and are marked
// "3 days left". Tap or hover any day to scrub the week; arrow keys work too.
//
// Every number is read off the app's Duels page (html/zz-violet-duels.html at the fake clock
// Thursday 29/10/2026 17:30, the same capture as assets/screens/duels.webp):
//   You (Alex): Squat 100 kg x 4 +2.9% 127 (Mon), Romanian deadlift 90 kg x 7 +2.1% 93 (Mon),
//               Row 70 kg x 7 +2.1% 91 (Tue)  = 311
//   Jelena:     Squat +4.5% 140 (Mon), Bench press +3.8% 119 (Wed),
//               Romanian deadlift +4.0% 125 (Thu, 07:00)  = 384
//   Days come from zz-seed.js (the story's set logs). The pace line ("You need +2.3% for 100
//   points. Jelena needs +3.2%.") is on the same page. The request card is cropped from
//   assets/screens/home-tall.webp.

export const meta = Object.freeze({
  key: 'duel-week',
  n: 2,
  name: 'Week board',
  idea: 'The duel week as a board: Mon to Sun columns fill day by day for both sides, each '
    + 'scoring lift lands on the day it was logged, totals count to 311 v 384, and Fri to Sun '
    + 'stay empty under a "3 days left" bracket. Tap or hover a day to scrub. Real phone screen '
    + 'and the duel request card from Home sit beside it.',
});

const ROOT = 'v-duel-week-2';
const TODAY = 3;                 // Thursday 29/10
const SCALE_MAX = 440;           // top of the bar scale, in points
const STEP_MS = 560;             // one day of the playhead
const START_DELAY_MS = 350;
const COUNT_MS = 480;
const VISIBLE_MARGIN = '0px 0px -25% 0px';   // plays once the part's top is a quarter up the screen

const DAYS = Object.freeze([
  ['Mon', '26/10'], ['Tue', '27/10'], ['Wed', '28/10'], ['Thu', '29/10'],
  ['Fri', '30/10'], ['Sat', '31/10'], ['Sun', '01/11'],
].map(([name, date]) => Object.freeze({ name, date })));

const SIDES = Object.freeze({
  you: Object.freeze({ label: 'You', name: 'Alex', lifts: Object.freeze([
    Object.freeze({ day: 0, lift: 'Squat', detail: '100 kg × 4', gain: '+2.9%', points: 127 }),
    Object.freeze({ day: 0, lift: 'Romanian deadlift', detail: '90 kg × 7', gain: '+2.1%', points: 93 }),
    Object.freeze({ day: 1, lift: 'Row', detail: '70 kg × 7', gain: '+2.1%', points: 91 }),
  ]) }),
  them: Object.freeze({ label: 'Jelena', name: 'Jelena', lifts: Object.freeze([
    Object.freeze({ day: 0, lift: 'Squat', detail: '', gain: '+4.5%', points: 140 }),
    Object.freeze({ day: 2, lift: 'Bench press', detail: '', gain: '+3.8%', points: 119 }),
    Object.freeze({ day: 3, lift: 'Romanian deadlift', detail: '', gain: '+4.0%', points: 125 }),
  ]) }),
});

const RULES = Object.freeze([
  ['One week, one friend', 'Monday to Sunday. Challenge a friend for next week; they accept or not.'],
  ['Beat your own average', 'Points come from beating your own 4-week average on your 3 best lifts.'],
  ['A pace set for you', 'Strength, age, sex and bodyweight set your pace. Here Alex needs +2.3% for 100 points, Jelena +3.2%.'],
  ['Both finish, both count', 'Rank points (RP) only if you both train on 2 or more days that week.'],
]);

/** Running total of one side up to and including `day` (never past today). */
const totalUpTo = (side, day) => side.lifts
  .filter((l) => l.day <= Math.min(day, TODAY))
  .reduce((sum, l) => sum + l.points, 0);

const leadText = (you, them) => {
  if (you === them) return you === 0 ? 'Week starts Monday' : 'Level';
  return them > you ? `Jelena leads by ${them - you}` : `You lead by ${you - them}`;
};

function h(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function chip(side, lift) {
  const li = h('li', `dw2-chip is-${side}`);
  li.append(h('span', 'dw2-chip-lift', lift.lift), h('b', 'dw2-chip-pts', `+${lift.points}`));
  return li;
}

function buildDay(day, i) {
  const col = h('li', 'dw2-day');
  col.dataset.day = String(i);
  if (i === TODAY) col.classList.add('is-today');
  if (i > TODAY) col.classList.add('is-left');

  const head = h('button', 'dw2-dayhead');
  head.type = 'button';
  head.setAttribute('aria-pressed', 'false');
  head.setAttribute('aria-label', `${day.name} ${day.date}${i === TODAY ? ', today' : ''}${i > TODAY ? ', still to play' : ''}`);
  head.append(h('span', 'dw2-dname', day.name), h('span', 'dw2-ddate', day.date));
  if (i === TODAY) head.append(h('span', 'dw2-today', 'Today'));

  const track = h('div', 'dw2-track');
  track.setAttribute('aria-hidden', 'true');
  const bars = { you: h('i', 'dw2-bar is-you'), them: h('i', 'dw2-bar is-them') };
  const runs = { you: h('span', 'dw2-run is-you'), them: h('span', 'dw2-run is-them') };
  track.append(bars.you, bars.them, runs.you, runs.them);

  const chips = h('ul', 'dw2-chips');
  chips.setAttribute('aria-hidden', 'true');
  ['you', 'them'].forEach((side) => SIDES[side].lifts
    .filter((l) => l.day === i)
    .forEach((l) => chips.append(chip(side, l))));
  if (i > TODAY) chips.append(h('li', 'dw2-chip is-empty', 'To play'));

  col.append(head, track, chips);
  return { col, head, bars, runs };
}

function buildTotals() {
  const box = h('div', 'dw2-totals');
  box.append(h('p', 'dw2-tlabel', 'Points this week'));
  const nums = h('p', 'dw2-tnums');
  const you = h('b', 'dw2-tnum is-you', '0');
  const them = h('b', 'dw2-tnum is-them', '0');
  nums.append(you, h('span', 'dw2-tv', 'v'), them);
  const lead = h('p', 'dw2-lead', '');
  box.append(nums, lead);
  return { box, you, them, lead };
}

function buildSide(base) {
  const side = h('aside', 'dw2-side');
  const phone = h('figure', 'dw2-phone');
  const screen = h('div', 'dw2-screen');
  const img = h('img');
  img.src = `${base}/assets/screens/duels.webp`;
  img.alt = 'The Duels page in the app: You 311, Jelena 384, points this week, 3 days left, Jelena leads by 73, You v Jelena, Mon 26/10 to Sun 01/11.';
  img.loading = 'lazy';
  img.decoding = 'async';
  screen.append(img);
  phone.append(screen, h('figcaption', 'dw2-cap', 'The Duels page, Thursday evening.'));

  const req = h('figure', 'dw2-request');
  const crop = h('div', 'dw2-crop');
  const cardImg = h('img');
  cardImg.src = `${base}/assets/screens/home-tall.webp`;
  cardImg.alt = 'Duel request on Home: Marko wants a duel. Next week, 02/11 to 08/11. From 10 RP if you both finish. Accept or Not now.';
  cardImg.loading = 'lazy';
  cardImg.decoding = 'async';
  crop.append(cardImg);
  req.append(h('p', 'dw2-next', 'Next week'), crop,
    h('figcaption', 'dw2-cap', 'On Home, a friend asks for next week.'));
  side.append(phone, req);
  return { side, req };
}

function buildRules() {
  const list = h('ol', 'dw2-rules');
  RULES.forEach(([title, body], i) => {
    const li = h('li', 'dw2-rule');
    li.append(h('span', 'dw2-rn', String(i + 1).padStart(2, '0')), h('b', 'dw2-rt', title), h('span', 'dw2-rb', body));
    list.append(li);
  });
  return list;
}

function buildView(base) {
  const root = h('div', ROOT);
  const head = h('header', 'dw2-head');
  const title = h('h2', 'dw2-title');
  title.append(h('span', 'dw2-t1', 'You v them.'), h('span', 'dw2-t2', 'One week.'));
  head.append(h('p', 'dw2-kicker', '03 · Duels'), title,
    h('p', 'dw2-lede', 'Pick one friend. Each of you scores by beating your own 4-week average, so you race your own progress, not their weights.'));

  const boardWrap = h('div', 'dw2-boardwrap');
  const legend = h('p', 'dw2-legend');
  legend.append(h('span', 'dw2-key is-you', 'You · Alex, test member'), h('span', 'dw2-key is-them', 'Jelena'),
    h('span', 'dw2-range', 'Mon 26/10 to Sun 01/11'));
  const board = h('ol', 'dw2-board');
  board.setAttribute('aria-label', 'The duel week, day by day');
  const days = DAYS.map(buildDay);
  days.forEach((d) => board.append(d.col));
  const bracket = h('p', 'dw2-bracket');
  bracket.append(h('span', 'dw2-bracket-text', '3 days left'));
  const totals = buildTotals();
  const readout = h('p', 'dw2-readout');
  readout.setAttribute('aria-live', 'polite');
  const replay = h('button', 'dw2-replay', 'Replay the week');
  replay.type = 'button';
  const foot = h('div', 'dw2-foot');
  foot.append(readout, replay);
  boardWrap.append(legend, board, bracket, totals.box, foot,
    h('p', 'dw2-note', 'Bars are the running total of each side\'s 3 best lifts, on the day each was logged.'));

  const { side, req } = buildSide(base);
  const body = h('div', 'dw2-body');
  body.append(boardWrap, side);
  root.append(head, body, buildRules());
  return { root, board, days, bracket, totals, readout, replay, req };
}

function describeDay(i) {
  const day = DAYS[i];
  if (i > TODAY) return `${day.name} ${day.date}: still to play. 3 days left after today.`;
  const parts = ['you', 'them'].map((key) => {
    const side = SIDES[key];
    const lifts = side.lifts.filter((l) => l.day === i);
    if (!lifts.length) return `${side.label}: no new best lift`;
    return `${side.label}: ${lifts.map((l) => `${l.lift}${l.detail ? ` ${l.detail}` : ''} ${l.gain}, ${l.points} points`).join('; ')}`;
  });
  const you = totalUpTo(SIDES.you, i);
  const them = totalUpTo(SIDES.them, i);
  const when = `${day.name} ${day.date}${i === TODAY ? ', today' : ''}`;
  return `${when}. ${parts.join('. ')}. Running total ${you} v ${them}.`;
}

export function mount(el, ctx = {}) {
  const still = Boolean(ctx.reducedMotion);
  const view = buildView(ctx.base || '.');
  if (still) view.root.classList.add('is-still');
  el.replaceChildren(view.root);

  const timers = new Set();
  const rafs = new Set();
  const shown = { you: 0, them: 0 };
  let selected = TODAY;
  let played = false;
  let autoplaying = false;

  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };
  const stopAll = () => {
    timers.forEach(clearTimeout); timers.clear();
    rafs.forEach(cancelAnimationFrame); rafs.clear();
    autoplaying = false;
  };

  function countTo(key, node, target) {
    const from = shown[key];
    if (still || from === target) { shown[key] = target; node.textContent = String(target); return; }
    let start = -1;
    const frame = (now) => {
      if (start < 0) start = now;
      const t = Math.min(1, (now - start) / COUNT_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = Math.round(from + (target - from) * eased);
      node.textContent = String(value);
      shown[key] = value;
      if (t < 1) { const id = requestAnimationFrame(frame); rafs.add(id); }
    };
    const id = requestAnimationFrame(frame);
    rafs.add(id);
  }

  /** Shows the week as of `upTo` (-1 = nothing yet); `focus` is the highlighted column. */
  function render(upTo, focus) {
    view.days.forEach((d, i) => {
      const reached = i <= upTo;
      d.col.classList.toggle('is-on', reached && i <= TODAY);
      d.col.classList.toggle('is-focus', i === focus);
      d.head.setAttribute('aria-pressed', String(i === focus));
      ['you', 'them'].forEach((key) => {
        const value = reached && i <= TODAY ? totalUpTo(SIDES[key], i) : 0;
        d.bars[key].style.setProperty('--v', String(value / SCALE_MAX));
        d.runs[key].style.setProperty('--v', String(value / SCALE_MAX));
        d.runs[key].textContent = reached && i <= TODAY ? String(value) : '';
      });
    });
    const day = Math.min(upTo, TODAY);
    const you = day < 0 ? 0 : totalUpTo(SIDES.you, day);
    const them = day < 0 ? 0 : totalUpTo(SIDES.them, day);
    countTo('you', view.totals.you, you);
    countTo('them', view.totals.them, them);
    view.totals.lead.textContent = leadText(you, them);
    view.totals.lead.classList.toggle('is-you', you > them);
    view.readout.textContent = focus >= 0 ? describeDay(focus) : 'Monday 26/10. The week starts.';
  }

  function settle() {
    autoplaying = false;
    view.root.classList.add('is-played');
    render(selected, selected);
  }

  function play() {
    stopAll();
    played = true;
    view.root.classList.remove('is-played');
    if (still) { settle(); return; }
    autoplaying = true;
    render(-1, -1);
    for (let i = 0; i <= TODAY; i += 1) later(() => render(i, i), START_DELAY_MS + i * STEP_MS);
    later(() => { selected = TODAY; settle(); }, START_DELAY_MS + (TODAY + 1) * STEP_MS);
  }

  function pick(i) {
    if (autoplaying) stopAll();
    selected = i;
    view.root.classList.add('is-played');
    render(i, i);
  }

  const onClick = (e) => {
    const head = e.target.closest('.dw2-dayhead');
    if (!head) return;
    pick(Number(head.parentElement.dataset.day));
  };
  const onKey = (e) => {
    if (!e.target.closest('.dw2-dayhead')) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(DAYS.length - 1, selected + step));
    pick(next);
    view.days[next].head.focus();
  };
  const onHover = (e) => {
    if (e.pointerType !== 'mouse' || autoplaying) return;
    const col = e.target.closest('.dw2-day');
    if (col) render(Number(col.dataset.day), Number(col.dataset.day));
  };
  const onLeave = () => { if (!autoplaying && played) render(selected, selected); };
  const onReplay = () => play();

  view.board.addEventListener('click', onClick);
  view.board.addEventListener('keydown', onKey);
  view.board.addEventListener('pointerover', onHover);
  view.board.addEventListener('pointerleave', onLeave);
  view.replay.addEventListener('click', onReplay);

  render(-1, -1);
  view.readout.textContent = describeDay(TODAY);

  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      const on = entries.some((en) => en.isIntersecting);
      view.root.classList.toggle('is-live', on);   // runs the Today pulse only while visible
      if (on && !played) play();
    }, { threshold: 0, rootMargin: VISIBLE_MARGIN });
    io.observe(view.root);
  } else {
    view.root.classList.add('is-live');
    play();
  }

  return {
    destroy() {
      stopAll();
      if (io) io.disconnect();
      view.board.removeEventListener('click', onClick);
      view.board.removeEventListener('keydown', onKey);
      view.board.removeEventListener('pointerover', onHover);
      view.board.removeEventListener('pointerleave', onLeave);
      view.replay.removeEventListener('click', onReplay);
      el.replaceChildren();
    },
  };
}
