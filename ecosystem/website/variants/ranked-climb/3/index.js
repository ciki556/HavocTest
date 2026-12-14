// Ranked climb 3: "Orbit". The Gold badge sits big in the middle of a dial that runs
// from 0 to 4,000 RP; the other eight badges sit on the dial at the RP where they start.
// An amber arc fills to the test member's 1,258 RP. Pick any badge (tap, hover, arrow
// keys) and the middle shows that rank, a needle turns to it, and the skipped-day line
// on the rules sheet shows that rank's price. Every number comes from ranked_rules()
// in supabase/schema.sql and the Ranked screen (assets/screens/ranked.webp).
// Only transform and opacity move. Loops stop when the part is off screen.

export const meta = {
  key: 'ranked-climb',
  n: 3,
  name: 'Orbit',
  idea: 'One big Gold badge in the middle of a 0 to 4,000 RP dial, the other ranks around it at their start, with the RP rules as a sheet beside it.',
};

const ROOT = 'v-ranked-climb-3';

// ranked_rules(): ladder, lines, skip_cost, olympians.
const LADDER = [
  { key: 'bronze', name: 'Bronze', from: 0, skip: 8 },
  { key: 'silver', name: 'Silver', from: 400, skip: 8 },
  { key: 'gold', name: 'Gold', from: 900, skip: 8 },
  { key: 'platinum', name: 'Platinum', from: 1800, skip: 8 },
  { key: 'emerald', name: 'Emerald', from: 2450, skip: 8 },
  { key: 'diamond', name: 'Diamond', from: 3000, skip: 16 },
  { key: 'master', name: 'Master', from: 3350, skip: 16 },
  { key: 'grandmaster', name: 'Grandmaster', from: 3750, skip: 16 },
  { key: 'universal', name: 'Universal', from: 4000, skip: 16 },
];
const OLYMPIANS = 100;
const TOP_RP = 4000;

// The made-up test member on the Ranked screen.
const MEMBER = { name: 'Alex Mora', rank: 'gold', rp: 1258 };

// The dial: 300 degrees, open at the bottom, clockwise from lower left.
const DIAL_START = -150;
const DIAL_SWEEP = 300;
const RING_RADIUS = 36;         // % of the orbit box, matches --rc3-r in style.css
const MARK_TAG_OUT = 9;         // % beyond the ring where the test member's tag sits
const COUNT_MS = 1400;
const START_DELAY_MS = 500;

const fmt = (n) => n.toLocaleString('en-US');
const angleOf = (rp) => DIAL_START + (Math.min(rp, TOP_RP) / TOP_RP) * DIAL_SWEEP;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const indexOf = (key) => LADDER.findIndex((r) => r.key === key);
const memberIndex = indexOf(MEMBER.rank);

function badgeSrc(base, key, small) {
  return `${base}/variants/ranked-climb/3/badges/${key}${small ? '-sm' : ''}.png`;
}

function ringPoint(angleDeg, radius = RING_RADIUS) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: 50 + radius * Math.sin(rad), y: 50 - radius * Math.cos(rad) };
}

function seatHtml(rank, i, base) {
  const a = angleOf(rank.from);
  const p = ringPoint(a);
  const label = `${rank.name}, from ${fmt(rank.from)} RP`;
  return `<button type="button" class="rc3-seat${rank.key === MEMBER.rank ? ' is-member' : ''}" role="radio"
      aria-checked="false" tabindex="-1" data-i="${i}" aria-label="${label}"
      data-x="${p.x.toFixed(2)}" data-y="${p.y.toFixed(2)}">
      <span class="rc3-seat-in"><img src="${badgeSrc(base, rank.key, true)}" alt="" width="96" height="96" decoding="async"></span>
      <span class="rc3-seat-tag"><b>${rank.name}</b><i>${fmt(rank.from)}</i></span>
    </button>`;
}

function tickHtml() {
  // A small tick every 500 RP, the scale under the badges.
  let out = '';
  for (let rp = 0; rp <= TOP_RP; rp += 500) {
    out += `<span class="rc3-tick" data-a="${angleOf(rp)}"></span>`;
  }
  return out;
}

function sheetHtml() {
  return `
    <div class="rc3-sheet" role="group" aria-label="How RP works">
      <p class="rc3-sheet-kick">Ranked rules, from the app</p>
      <h3 class="rc3-sheet-head">How RP works</h3>
      <ol class="rc3-rules">
        <li class="rc3-rule"><span class="rc3-rule-no">01</span>
          <span class="rc3-rule-text"><b>Log a workout</b> Once a day. Only ticked off, no sets logged: +1 RP.</span>
          <span class="rc3-rule-val is-plus">+8</span></li>
        <li class="rc3-rule"><span class="rc3-rule-no">02</span>
          <span class="rc3-rule-text"><b>Keep the week</b> Train on 2 days in a week, with sets logged on at least one.</span>
          <span class="rc3-rule-val is-plus">+20</span></li>
        <li class="rc3-rule is-skip" data-skip-row><span class="rc3-rule-no">03</span>
          <span class="rc3-rule-text"><b>Skip a training day</b> <span data-skip-text>At Gold. Every rank below Diamond pays 8, Diamond and up pay 16. Rest days never count.</span></span>
          <span class="rc3-rule-val is-minus"><span data-skip-val>-8</span></span></li>
        <li class="rc3-rule"><span class="rc3-rule-no">04</span>
          <span class="rc3-rule-text"><b>A week with no training</b> Counts as at least 3 skipped days.</span>
          <span class="rc3-rule-val is-minus">3 skips</span></li>
        <li class="rc3-rule"><span class="rc3-rule-no">05</span>
          <span class="rc3-rule-text"><b>First rank</b> Set after 3 workouts, from the lifts you logged. Never higher than Platinum.</span>
          <span class="rc3-rule-val">3</span></li>
        <li class="rc3-rule"><span class="rc3-rule-no">06</span>
          <span class="rc3-rule-text"><b>Ranked opens</b> 7 days after you join.</span>
          <span class="rc3-rule-val">Day 7</span></li>
        <li class="rc3-rule"><span class="rc3-rule-no">07</span>
          <span class="rc3-rule-text"><b>Seasons</b> A season is a year. Everyone starts the next one at 0.</span>
          <span class="rc3-rule-val">1 yr</span></li>
      </ol>
      <p class="rc3-fair"><span class="rc3-fair-dot" aria-hidden="true"></span>
        Fair play: the server works out your RP from your logs. Sets count only on the day you do them, at most 300 a day.</p>
      <p class="rc3-src">Numbers from the app's ranked_rules() and the Ranked screen.</p>
    </div>`;
}

function template(base) {
  const fillAngle = angleOf(MEMBER.rp) - DIAL_START;
  const markA = angleOf(MEMBER.rp);
  return `
    <div class="rc3-wrap rc3-grid">
      <header class="rc3-intro">
        <p class="rc3-kick">Ranked</p>
        <h2 class="rc3-title">Nine ranks. One climb a year.</h2>
        <p class="rc3-lede">Every rank starts at a fixed number of RP. Train and you climb, skip and you slide. Pick a badge to see where it starts.</p>
      </header>
        <div class="rc3-orbit" data-fill="${fillAngle.toFixed(2)}" data-mark="${markA.toFixed(2)}">
          <div class="rc3-lamp" aria-hidden="true"></div>
          <div class="rc3-dial" aria-hidden="true">
            <span class="rc3-track"></span>
            ${tickHtml()}
            <span class="rc3-sweep"><span class="rc3-sweep-arm"></span></span>
            <span class="rc3-spark"><i></i></span>
            <span class="rc3-needle"><i></i></span>
            <span class="rc3-mark"><i></i></span>
          </div>
          <span class="rc3-mark-tag" aria-hidden="true" data-mark-tag>${MEMBER.name} &middot; ${fmt(MEMBER.rp)}</span>
          <div class="rc3-seats" role="radiogroup" aria-label="The nine ranks and where each starts">
            ${LADDER.map((r, i) => seatHtml(r, i, base)).join('')}
          </div>
          <div class="rc3-oly">
            <img src="${badgeSrc(base, 'olympian', true)}" alt="" width="96" height="96" decoding="async">
            <p><b>Olympian</b> The best ${OLYMPIANS} Universals. A place, not a rank.</p>
          </div>
          <div class="rc3-core" aria-live="polite">
            <div class="rc3-core-badge" data-core-badge>
              <img src="${badgeSrc(base, MEMBER.rank, false)}" alt="" width="256" height="256" decoding="async">
            </div>
            <p class="rc3-core-name" data-core-name>Gold</p>
            <p class="rc3-core-rp" data-core-rp><span data-count>0</span> RP</p>
            <p class="rc3-core-sub" data-core-sub>542 RP to Platinum</p>
          </div>
        </div>
        ${sheetHtml()}
      <p class="rc3-note">Test member ${MEMBER.name} is made up. Their Gold, ${fmt(MEMBER.rp)} RP, is read off the app's Ranked screen.</p>
    </div>`;
}

// What the middle says for a picked rank, measured against the test member.
function coreText(i) {
  const rank = LADDER[i];
  const next = LADDER[i + 1];
  if (i === memberIndex) {
    return { name: rank.name, rp: MEMBER.rp, sub: `${fmt(next.from - MEMBER.rp)} RP to ${next.name}`, member: true };
  }
  const gap = rank.from - MEMBER.rp;
  const sub = gap > 0 ? `${fmt(gap)} RP above ${MEMBER.name.split(' ')[0]}` : `${MEMBER.name.split(' ')[0]} passed it`;
  return { name: rank.name, rp: rank.from, sub: `Starts at ${fmt(rank.from)} RP. ${sub}.`, member: false };
}

function skipText(i) {
  const rank = LADDER[i];
  const tier = rank.skip === 16 ? 'Diamond and up pay 16' : 'Every rank below Diamond pays 8';
  return { val: `-${rank.skip}`, text: `At ${rank.name}. ${tier}. Rest days never count.` };
}

export function mount(el, ctx = {}) {
  const base = ctx.base || '../../..';
  const reduced = Boolean(ctx.reducedMotion);
  el.classList.add(ROOT);
  el.innerHTML = template(base);

  const orbit = el.querySelector('.rc3-orbit');
  const seats = Array.from(el.querySelectorAll('.rc3-seat'));
  // Positions go in through the CSSOM: the site's CSP blocks style="" in markup.
  orbit.style.setProperty('--fill', `${orbit.dataset.fill}deg`);
  orbit.style.setProperty('--mark', `${orbit.dataset.mark}deg`);
  seats.forEach((s, i) => {
    s.style.left = `${s.dataset.x}%`;
    s.style.top = `${s.dataset.y}%`;
    s.style.setProperty('--d', String(i));
    const rad = (angleOf(LADDER[i].from) * Math.PI) / 180;
    s.style.setProperty('--ux', Math.sin(rad).toFixed(3));
    s.style.setProperty('--uy', (-Math.cos(rad)).toFixed(3));
  });
  const markTag = el.querySelector('[data-mark-tag]');
  const tagAt = ringPoint(angleOf(MEMBER.rp), RING_RADIUS + MARK_TAG_OUT);
  markTag.style.left = `${tagAt.x.toFixed(2)}%`;
  markTag.style.top = `${tagAt.y.toFixed(2)}%`;
  el.querySelectorAll('.rc3-tick').forEach((t) => t.style.setProperty('--a', `${t.dataset.a}deg`));
  const coreBadge = el.querySelector('[data-core-badge]');
  const coreImg = coreBadge.querySelector('img');
  const coreName = el.querySelector('[data-core-name]');
  const coreRp = el.querySelector('[data-core-rp]');
  const coreSub = el.querySelector('[data-core-sub]');
  const skipRow = el.querySelector('[data-skip-row]');
  const skipVal = el.querySelector('[data-skip-val]');
  const skipTextEl = el.querySelector('[data-skip-text]');

  let picked = memberIndex;
  let counted = false;
  let rafId = 0;
  let swapTimer = 0;

  function setNeedle(i) {
    orbit.style.setProperty('--needle', `${angleOf(LADDER[i].from).toFixed(2)}deg`);
  }

  function renderCore(i, animate) {
    const t = coreText(i);
    const apply = () => {
      coreImg.src = badgeSrc(base, LADDER[i].key, false);
      coreName.textContent = t.name;
      coreRp.innerHTML = `<span data-count>${fmt(t.rp)}</span> RP`;
      coreRp.classList.toggle('is-start', !t.member);
      coreSub.textContent = t.sub;
      orbit.classList.toggle('is-member', t.member);
      coreBadge.classList.remove('is-out');
    };
    clearTimeout(swapTimer);
    if (!animate || reduced) { apply(); return; }
    coreBadge.classList.add('is-out');
    swapTimer = setTimeout(apply, 160);
  }

  function renderSkip(i) {
    const s = skipText(i);
    skipVal.textContent = s.val;
    skipTextEl.textContent = s.text;
    skipRow.classList.toggle('is-high', LADDER[i].skip === 16);
    if (!reduced) {
      skipRow.classList.remove('is-ping');
      void skipRow.offsetWidth; // restart the one-shot ping
      skipRow.classList.add('is-ping');
    }
  }

  function pick(i, { focus = false, animate = true } = {}) {
    if (i === picked && animate) { if (focus) seats[i].focus(); return; }
    picked = i;
    seats.forEach((s, j) => {
      const on = j === i;
      s.setAttribute('aria-checked', String(on));
      s.tabIndex = on ? 0 : -1;
      s.classList.toggle('is-picked', on);
    });
    if (focus) seats[i].focus();
    setNeedle(i);
    renderCore(i, animate);
    renderSkip(i);
  }

  function countUp() {
    if (counted) return;
    counted = true;
    const target = MEMBER.rp;
    const out = () => coreRp.querySelector('[data-count]');
    if (reduced) { out().textContent = fmt(target); return; }
    const t0 = performance.now() + START_DELAY_MS;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / COUNT_MS));
      const node = out();
      if (picked === memberIndex && node) node.textContent = fmt(Math.round(target * easeOut(t)));
      if (t < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  // Start: Gold picked, without the swap.
  picked = -1;
  pick(memberIndex, { animate: false });
  coreRp.querySelector('[data-count]').textContent = reduced ? fmt(MEMBER.rp) : '0';
  if (reduced) { counted = true; orbit.classList.add('is-in'); }

  const onClick = (e) => {
    const seat = e.target.closest('.rc3-seat');
    if (seat) pick(Number(seat.dataset.i));
  };
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const onOver = (e) => {
    if (!finePointer.matches) return;
    const seat = e.target.closest('.rc3-seat');
    if (seat) pick(Number(seat.dataset.i));
  };
  const onKey = (e) => {
    const seat = e.target.closest('.rc3-seat');
    if (!seat) return;
    const i = Number(seat.dataset.i);
    const last = LADDER.length - 1;
    const moves = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: last };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const to = Math.min(last, Math.max(0, moves[e.key]));
    pick(to, { focus: true });
  };
  const seatsBox = el.querySelector('.rc3-seats');
  seatsBox.addEventListener('click', onClick);
  seatsBox.addEventListener('pointerover', onOver);
  seatsBox.addEventListener('keydown', onKey);

  // Enter once, then keep the loops running only while on screen.
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      el.classList.toggle('is-live', entry.isIntersecting);
      if (entry.isIntersecting && entry.intersectionRatio > 0.2 && !orbit.classList.contains('is-in')) {
        orbit.classList.add('is-in');
        el.classList.add('is-in');
        countUp();
      }
    });
  }, { threshold: [0, 0.2] });
  io.observe(el);

  const onVis = () => el.classList.toggle('is-hidden', document.hidden);
  document.addEventListener('visibilitychange', onVis);

  return {
    destroy() {
      io.disconnect();
      cancelAnimationFrame(rafId);
      clearTimeout(swapTimer);
      seatsBox.removeEventListener('click', onClick);
      seatsBox.removeEventListener('pointerover', onOver);
      seatsBox.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
      el.classList.remove(ROOT, 'is-live', 'is-in', 'is-hidden');
      el.innerHTML = '';
    },
  };
}
