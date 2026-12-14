// Duels, design 1: Split stage.
// Amber left (you), blue right (them), a slanted seam down the middle like the app's own
// Duels screen, and the real Duels screen standing on the seam. Two bars grow out of the
// seam as you scroll: amber to 311, blue to 384, the numbers counting with them. Pointing
// at (or tapping) a side lights it and dims the other, and brings up that side's rule.
//
// Every number is read off a real app screen (test member Alex Mora, fake clock Thu 29/10/2026):
//   311 v 384, 3 days left, Jelena leads by 73, Mon 26/10 to Sun 01/11   assets/screens/duels.webp
//   Marko wants a duel, next week 02/11 to 08/11, from 10 RP              assets/screens/home-tall.webp
// Rules from the code (supabase/schema.sql):
//   duel_rules(): window_weeks 4 (your own 4-week average), min_workouts 2 (RP only if both finish 2+)
//   duel_profile() ~5811: the pace bar uses strength, age, sex and bodyweight
// Never "handicap". No win rates.

export const meta = Object.freeze({
  key: 'duel-week',
  n: 1,
  name: 'Split stage',
  idea: 'A full-width split stage: amber you on the left, blue them on the right, the app\'s '
    + 'slanted seam between them and the real Duels screen standing on it. Scrolling grows two bars '
    + 'out of the seam to 311 and 384 while the numbers count with them (scrubbed both ways). '
    + 'Point at or tap a side to light it and read that side\'s rule. Below: the real duel request '
    + 'card from Home and three short rules.',
});

const YOU = Object.freeze({ name: 'You', score: 311 });
const THEM = Object.freeze({ name: 'Jelena', score: 384 });
const TOP = Math.max(YOU.score, THEM.score);
const LEAD = THEM.score - YOU.score; // 73, as the app shows

const SCRUB_START = 0.92;   // bars start when the stage top is this far down the viewport
const SCRUB_LENGTH = 0.55;  // ... and are full after this much more of a viewport
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function buildHead() {
  const head = el('header', 'dw1-head');
  head.append(
    el('p', 'dw1-eyebrow', '03  Duels'),
    el('h2', 'dw1-title', 'You v them.'),
    el('p', 'dw1-sub', 'One week, Monday to Sunday, against one friend. Both of you race your own last month.'),
  );
  return head;
}

function buildScore(who, cls) {
  const box = el('div', `dw1-score dw1-score-${cls}`);
  const num = el('span', 'dw1-num', '0');
  num.setAttribute('aria-hidden', 'true');
  box.append(el('span', 'dw1-who', who.name), num, el('span', 'dw1-unit', 'points this week'));
  return { box, num };
}

function buildSide(cls, label, rule) {
  const btn = el('button', `dw1-side dw1-side-${cls}`);
  btn.type = 'button';
  btn.dataset.side = cls;
  btn.setAttribute('aria-pressed', 'false');
  btn.setAttribute('aria-label', label);
  const glow = el('i', 'dw1-glow');
  glow.setAttribute('aria-hidden', 'true');
  btn.append(glow);
  const fact = el('p', `dw1-fact dw1-fact-${cls}`);
  fact.append(el('span', 'dw1-fact-k', cls === 'you' ? 'Your side' : 'Their side'), el('span', 'dw1-fact-v', rule));
  return { btn, fact };
}

function buildPhone(base) {
  const phone = el('figure', 'dw1-phone');
  const img = el('img');
  img.src = `${base}/assets/screens/duels.webp`;
  img.alt = 'The HAVOC Duels screen: You 311, Jelena 384, 3 days left, Jelena leads by 73, Mon 26/10 to Sun 01/11.';
  img.width = 1170; img.height = 2532;
  img.loading = 'lazy'; img.decoding = 'async';
  phone.append(img);
  return phone;
}

function buildChips() {
  const chips = el('div', 'dw1-chips');
  chips.append(el('span', 'dw1-chip', '3 days left'), el('span', 'dw1-chip dw1-chip-them', `${THEM.name} leads by ${LEAD}`));
  return chips;
}

function buildFoot(base) {
  const foot = el('div', 'dw1-foot');

  const req = el('figure', 'dw1-request');
  const crop = el('div', 'dw1-crop');
  const img = el('img');
  img.src = `${base}/assets/screens/home-tall.webp`;
  img.alt = 'A duel request on Home: Marko wants a duel. Next week, 02/11 to 08/11. From 10 RP if you both finish. Accept or Not now.';
  img.width = 780; img.height = 5208;
  img.loading = 'lazy'; img.decoding = 'async';
  crop.append(img);
  const cap = el('figcaption', 'dw1-cap', 'A friend asks on Home. Accept, or not now. The week starts Monday.');
  req.append(crop, cap);

  const rules = el('ol', 'dw1-rules');
  [
    ['Mon to Sun', 'One week, one friend. Ends Sunday night.'],
    ['Own average', 'Points come from beating your own 4-week average.'],
    ['2+ each', 'RP only if you both finish 2 or more workouts.'],
  ].forEach(([k, v]) => {
    const li = el('li', 'dw1-rule');
    li.append(el('span', 'dw1-rule-k', k), el('span', 'dw1-rule-v', v));
    rules.append(li);
  });

  foot.append(req, rules);
  return foot;
}

export function mount(root, ctx = {}) {
  const reduced = Boolean(ctx.reducedMotion);
  const base = ctx.base || '../../..';
  const cls = 'v-duel-week-1';
  root.classList.add(cls);
  if (reduced) root.classList.add('is-still');
  root.setAttribute('aria-label', 'Duels: you v them');

  const stage = el('div', 'dw1-stage');
  stage.dataset.side = 'none';

  const you = buildSide('you', 'Light your side', 'You score by beating your own 4-week average. Not their numbers, yours.');
  const them = buildSide('them', 'Light their side', 'They race their own average too. Each pace bar is set from strength, age, sex and bodyweight.');

  const seam = el('i', 'dw1-seam');
  seam.setAttribute('aria-hidden', 'true');

  const bars = el('div', 'dw1-bars');
  bars.setAttribute('aria-hidden', 'true');
  const barYou = el('i', 'dw1-bar dw1-bar-you');
  const barThem = el('i', 'dw1-bar dw1-bar-them');
  bars.append(barYou, barThem);

  const sYou = buildScore(YOU, 'you');
  const sThem = buildScore(THEM, 'them');
  const sr = el('p', 'dw1-sr', `This week: you ${YOU.score} points, ${THEM.name} ${THEM.score}. 3 days left.`);

  const phone = buildPhone(base);
  const chips = buildChips();

  stage.append(you.btn, them.btn, seam, bars, sYou.box, sThem.box, phone, chips, you.fact, them.fact, sr);
  root.replaceChildren(buildHead(), stage, buildFoot(base));

  // ---- the scrubbed bars and counts --------------------------------------------------
  let lastP = -1;
  const paint = (p) => {
    if (p === lastP) return;
    lastP = p;
    const e = easeOut(p);
    barYou.style.transform = `scaleX(${(e * YOU.score / TOP).toFixed(4)})`;
    barThem.style.transform = `scaleX(${(e * THEM.score / TOP).toFixed(4)})`;
    sYou.num.textContent = String(Math.round(e * YOU.score));
    sThem.num.textContent = String(Math.round(e * THEM.score));
    stage.classList.toggle('is-full', p >= 1);
  };

  const progress = () => {
    const r = stage.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    return clamp01((vh * SCRUB_START - r.top) / (vh * SCRUB_LENGTH));
  };

  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; paint(progress()); });
  };

  let io = null;
  let listening = false;
  const listen = (on) => {
    if (on === listening) return;
    listening = on;
    if (on) {
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll);
      onScroll();
    } else {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    }
  };

  if (reduced) {
    paint(1);
  } else {
    paint(progress());
    io = new IntersectionObserver((entries) => {
      const visible = entries.some((en) => en.isIntersecting);
      root.classList.toggle('is-in', visible);   // runs the idle float and glow only on screen
      listen(visible);
    }, { rootMargin: '10% 0px' });
    io.observe(root);
  }

  // ---- light a side -------------------------------------------------------------------
  const setSide = (side) => {
    stage.dataset.side = side;
    you.btn.setAttribute('aria-pressed', String(side === 'you'));
    them.btn.setAttribute('aria-pressed', String(side === 'them'));
  };
  const canHover = window.matchMedia('(hover: hover)').matches;
  const onEnter = (e) => setSide(e.currentTarget.dataset.side);
  const onLeave = () => setSide('none');
  const onClick = (e) => {
    const side = e.currentTarget.dataset.side;
    setSide(stage.dataset.side === side && !canHover ? 'none' : side);
  };
  const onFocus = (e) => setSide(e.currentTarget.dataset.side);
  [you.btn, them.btn].forEach((b) => {
    b.addEventListener('click', onClick);
    b.addEventListener('focus', onFocus);
    b.addEventListener('blur', onLeave);
    if (canHover) {
      b.addEventListener('pointerenter', onEnter);
      b.addEventListener('pointerleave', onLeave);
    }
  });

  return {
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      listen(false);
      if (io) io.disconnect();
      [you.btn, them.btn].forEach((b) => {
        b.removeEventListener('click', onClick);
        b.removeEventListener('focus', onFocus);
        b.removeEventListener('blur', onLeave);
        b.removeEventListener('pointerenter', onEnter);
        b.removeEventListener('pointerleave', onLeave);
      });
      root.replaceChildren();
      root.classList.remove(cls, 'is-still', 'is-in');
      root.removeAttribute('aria-label');
    },
  };
}

// Standalone preview: preview.html marks its section with data-v-preview.
// In the real site no element carries this, so nothing happens on import.
const previewHost = typeof document !== 'undefined' && document.querySelector('[data-v-preview="duel-week-1"]');
if (previewHost) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || new URLSearchParams(location.search).has('still');
  mount(previewHost, { reducedMotion: still, base: '../../..' });
}
