// Streak and the five flames, design 1: Evolution row.
// The five flames stand in a row on one track. When the section comes on screen a day
// counter runs from 1 to 32 (the test member's streak). The track fills as the days pass
// and each flame lights the moment its day is reached: Ember at 1, Flame at 7, Blaze at 30.
// Inferno and Eternal stay dark with their day counts. Blaze, the current flame, then
// flickers softly while the section is on screen. "Play again" re-runs it.
//
// Sources (real app rules and screens, nothing made up):
//   flame names and days 1, 7, 30, 100, 365   js/streak.js STAGES, photos/streak-*.png (copied to ./flames/)
//   stops 7, 14, 30, 60, 100 ...               supabase/schema.sql streak_for() milestones
//   free saver every ten sessions, two at most schema.sql streak_for() (run_sessions % 10, least(2, ...))
//   no plan: every third day                   schema.sql streak_for() (a day is due when the two before had nothing)
//   10-day chain on Home                       assets/screens/home-tall.webp, js/streak.js
//   32 days, 1 saver, 28 days to 60            assets/screens/profile.webp (made-up test member Alex Mora)

export const meta = Object.freeze({
  key: 'streak-flames',
  n: 1,
  name: 'Evolution row',
  idea: 'The five flames in one row on a track. On entry a big day counter runs 1 to 32 and the '
    + 'track fills with it; each flame lights when its day is reached (Ember 1, Flame 7, Blaze 30). '
    + 'Inferno 100 and Eternal 365 stay dark with their day counts. Blaze then flickers while on '
    + 'screen. Three rule facts and a crop of the real profile screen sit under it. Play again re-runs.',
});

const STAGES = Object.freeze([
  { key: 'ember', name: 'Ember', from: 1 },
  { key: 'flame', name: 'Flame', from: 7 },
  { key: 'blaze', name: 'Blaze', from: 30 },
  { key: 'inferno', name: 'Inferno', from: 100 },
  { key: 'eternal', name: 'Eternal', from: 365 },
]);
const MEMBER = Object.freeze({ name: 'Alex Mora', days: 32, savers: 1, nextStop: 60 });
const FACTS = Object.freeze([
  { k: '1 saver', v: 'A free saver comes every ten sessions, two at most. It covers a missed day by itself.' },
  { k: 'Every 3rd day', v: 'No plan? Train at least every third day and the streak keeps going.' },
  { k: '10 days', v: 'Home shows your last ten days as a chain: trained, rest, saved or missed.' },
]);

const ENTER_AT = 0.6;          // share of the flame row on screen before the run starts
const RUN_MS = 2400;           // the counter's run from day 1 to day 32
const START_DELAY_MS = 250;
const COL = 100 / STAGES.length;          // each flame sits in the middle of its column
const center = (i) => COL * i + COL / 2;  // in % of the row
const TRACK_FROM = center(0);
const TRACK_SPAN = center(STAGES.length - 1) - TRACK_FROM;

const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);

// Where a day count sits on the track, in % of the row: straight between two flames.
function dayToPercent(day) {
  const last = STAGES.length - 1;
  if (day >= STAGES[last].from) return center(last);
  const i = STAGES.findIndex((s, k) => k < last && day >= s.from && day < STAGES[k + 1].from);
  if (i < 0) return center(0);
  const a = STAGES[i].from;
  const b = STAGES[i + 1].from;
  return center(i) + COL * ((day - a) / (b - a));
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function img(src, cls) {
  const node = el('img', cls);
  node.src = src;
  node.alt = '';
  node.width = 192;
  node.height = 192;
  node.decoding = 'async';
  node.loading = 'lazy';
  return node;
}

function dayLabel(from) {
  return from === 1 ? 'Day 1' : `${from} days`;
}

function buildHead() {
  const head = el('header', 'sf1-head');
  const copy = el('div', 'sf1-copy');
  copy.append(
    el('p', 'sf1-eyebrow', 'Streak'),
    el('h2', 'sf1-title', 'Feed the flame.'),
    el('p', 'sf1-lede', 'Train on the days your plan asks for and the streak counts up. '
      + 'Rest days in your plan never break it. The flame changes at 7, 30, 100 and 365 days.'),
  );
  const count = el('div', 'sf1-count');
  const sr = el('p', 'sf1-sr', `${MEMBER.name}, a made-up test member: a ${MEMBER.days}-day streak on Blaze, `
    + `${MEMBER.savers} saver, ${MEMBER.nextStop - MEMBER.days} days to ${MEMBER.nextStop}.`);
  const visual = el('div', 'sf1-count-visual');
  visual.setAttribute('aria-hidden', 'true');
  const num = el('span', 'sf1-num', String(MEMBER.days));
  const side = el('span', 'sf1-count-side');
  side.append(el('span', 'sf1-count-word', 'Day streak'),
    el('span', 'sf1-count-next', `${MEMBER.nextStop - MEMBER.days} days to ${MEMBER.nextStop}`));
  visual.append(num, side);
  count.append(sr, visual, el('p', 'sf1-who', `${MEMBER.name}, made-up test member`));
  head.append(copy, count);
  return { head, num };
}

function buildRow(base) {
  const wrap = el('div', 'sf1-stage');
  const row = el('ol', 'sf1-row');
  row.setAttribute('aria-label', 'The five flames and the day each one starts');

  const track = el('div', 'sf1-track');
  track.setAttribute('aria-hidden', 'true');
  const rail = el('i', 'sf1-rail');
  const fill = el('i', 'sf1-fill');
  const tick = el('i', 'sf1-tick');
  tick.style.left = `${dayToPercent(MEMBER.nextStop)}%`;
  const tickLabel = el('span', 'sf1-tick-label', String(MEMBER.nextStop));
  tick.append(tickLabel);
  rail.style.left = `${TRACK_FROM}%`;
  rail.style.width = `${TRACK_SPAN}%`;
  fill.style.left = `${TRACK_FROM}%`;
  fill.style.width = `${TRACK_SPAN}%`;
  track.append(rail, fill, tick);

  const items = STAGES.map((stage, i) => {
    const li = el('li', `sf1-item sf1-${stage.key}`);
    const reached = MEMBER.days >= stage.from;
    const current = reached && (i === STAGES.length - 1 || MEMBER.days < STAGES[i + 1].from);
    li.setAttribute('aria-label', `${stage.name}, from ${dayLabel(stage.from).toLowerCase()}`
      + (current ? `. ${MEMBER.name} is here, on day ${MEMBER.days}.` : reached ? '. Reached.' : '. Not reached yet.'));
    const art = el('span', 'sf1-art');
    art.setAttribute('aria-hidden', 'true');
    const src = `${base}/variants/streak-flames/1/flames/${stage.key}.png`;
    const lit = el('span', 'sf1-lit');
    lit.append(img(src, 'sf1-img'));
    art.append(img(src, 'sf1-img sf1-dark'), lit);
    const node = el('i', 'sf1-node');
    node.setAttribute('aria-hidden', 'true');
    const text = el('span', 'sf1-text');
    text.setAttribute('aria-hidden', 'true');
    text.append(el('span', 'sf1-name', stage.name), el('span', 'sf1-day', dayLabel(stage.from)));
    if (current) {
      li.classList.add('is-current');
      text.append(el('span', 'sf1-here', 'Alex is here'));
    }
    li.append(art, node, text);
    row.append(li);
    return { li, from: stage.from };
  });

  wrap.append(track, row);
  return { wrap, fill, items };
}

function buildFoot(base) {
  const foot = el('div', 'sf1-foot');
  const facts = el('dl', 'sf1-facts');
  FACTS.forEach((f) => {
    const item = el('div', 'sf1-fact');
    item.append(el('dt', 'sf1-fact-k', f.k), el('dd', 'sf1-fact-v', f.v));
    facts.append(item);
  });
  const proof = el('figure', 'sf1-proof');
  const crop = el('div', 'sf1-crop');
  const shot = el('img', 'sf1-shot');
  shot.src = `${base}/assets/screens/profile.webp`;
  shot.alt = 'The streak on Alex Mora\'s profile in the app: 32 day streak, 28 days to 60, 1 saver, '
    + 'and the last ten days as a film strip.';
  shot.width = 1170;
  shot.height = 2532;
  shot.loading = 'lazy';
  shot.decoding = 'async';
  crop.append(shot);
  proof.append(crop, el('figcaption', 'sf1-cap', 'In the app: Alex Mora\'s profile. Alex is a made-up test member.'));
  foot.append(facts, proof);
  return foot;
}

export function mount(el0, ctx = {}) {
  const base = ctx.base || '../../..';
  const reduced = Boolean(ctx.reducedMotion);
  const root = el('div', 'v-streak-flames-1');
  const { head, num } = buildHead();
  const { wrap, fill, items } = buildRow(base);
  const replay = el('button', 'sf1-replay', 'Play again');
  replay.type = 'button';
  root.append(head, wrap, replay, buildFoot(base));
  el0.append(root);

  let raf = 0;
  let timer = 0;
  let ran = false;
  const target = (dayToPercent(MEMBER.days) - TRACK_FROM) / TRACK_SPAN;

  function paint(day) {
    num.textContent = String(day);
    const share = (dayToPercent(day) - TRACK_FROM) / TRACK_SPAN;
    fill.style.transform = `scaleX(${share.toFixed(4)})`;
    items.forEach((it) => it.li.classList.toggle('is-lit', day >= it.from));
  }

  function finish() {
    paint(MEMBER.days);
    fill.style.transform = `scaleX(${target.toFixed(4)})`;
    root.classList.add('is-done');
  }

  function run() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    root.classList.remove('is-done');
    paint(1);
    items.forEach((it) => it.li.classList.remove('is-lit'));
    timer = setTimeout(() => {
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / RUN_MS);
        const day = Math.max(1, Math.round(1 + (MEMBER.days - 1) * easeOutQuad(t)));
        paint(day);
        if (t < 1) raf = requestAnimationFrame(step);
        else finish();
      };
      raf = requestAnimationFrame(step);
    }, START_DELAY_MS);
  }

  if (reduced) {
    root.classList.add('is-still');
    finish();
  } else {
    paint(1);
    items.forEach((it) => it.li.classList.remove('is-lit'));
  }

  replay.addEventListener('click', () => { if (!reduced) run(); });

  // Start once when enough is on screen; pause the flicker whenever it is off screen.
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      wrap.classList.toggle('is-onscreen', entry.isIntersecting);
      if (!ran && !reduced && entry.intersectionRatio >= ENTER_AT) {
        ran = true;
        run();
      }
    });
  }, { threshold: [0, ENTER_AT] });
  io.observe(wrap);

  return {
    destroy() {
      io.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      root.remove();
    },
  };
}

// Preview page only: mount into the slot it marks.
const previewSlot = typeof document !== 'undefined'
  ? document.querySelector('[data-variant-preview="streak-flames-1"]') : null;
if (previewSlot) {
  const still = new URLSearchParams(window.location.search).has('still');
  mount(previewSlot, {
    reducedMotion: still || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    base: '../../..',
  });
}
