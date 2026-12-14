// Duel week, design 3: VS card.
// Two tall fighter frames slide in from both edges of the screen (amber you from the left,
// blue them from the right) and stop against the real Duels screen in the middle. Their
// scores count up to the real 311 and 384. Under them, the real duel request card from Home
// rises in, then three rules as numbered lines draw across. Tapping a rule lights the part
// of the card it is about.
//
// Every number is real:
//   311 v 384, 3 days left, Jelena leads by 73, Mon 26/10 to Sun 01/11
//     -> assets/screens/duels.webp (test member Alex Mora, fake clock Thu 29/10/2026)
//   Marko wants a duel, From 10 RP if you both finish
//     -> assets/screens/home-tall.webp, cropped into duel-request.png
//   4-week average, 2+ workouts each -> supabase/schema.sql duel_rules()
//     "window_weeks": 4, "min_workouts": 2; ranked_duel_rp(): finished pays 10 and up
//   pace bar from strength, age, sex and bodyweight -> duel_profile() / duel_bar()

export const meta = Object.freeze({
  key: 'duel-week',
  n: 3,
  name: 'VS card',
  idea: 'Fighting-game VS card. Two tall frames (amber Alex, blue Jelena) slide in from both '
    + 'screen edges and lock against the real Duels screen in the middle; 311 and 384 count up. '
    + 'The real "Marko wants a duel" card rises under the phone. Three rules sit below as '
    + 'numbered lines; tap one and the card lights the part it is about. On a fine pointer the '
    + 'frames lean a little toward the cursor.',
});

const SCORE_YOU = 311;
const SCORE_THEM = 384;

const RULES = Object.freeze([
  {
    id: 'week',
    title: 'One week, one friend.',
    text: 'Monday to Sunday, you against one friend you pick.',
  },
  {
    id: 'average',
    title: 'Beat your own average.',
    text: 'You score by beating your own 4-week average. Your pace bar is set from your strength, age, sex and bodyweight.',
  },
  {
    id: 'finish',
    title: 'Both finish, both earn.',
    text: 'Rank points only when you both finish 2 or more workouts that week.',
  },
]);

const PLAY_MARGIN_PCT = 22;     // entry plays once the section top passes 78% of the screen
const COUNT_DELAY_MS = 520;      // count starts as the frames land
const COUNT_MS = 1200;
const LEAN_MAX_DEG = 5;          // pointer lean on a fine pointer
const LEAN_EASE = 0.12;          // per frame, toward the target

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

function template(base) {
  const shot = `${base}/assets/screens/duels.webp`;
  const card = new URL('./duel-request.png', import.meta.url).href;
  const rules = RULES.map((r, i) => `
      <li class="vs3-rule" data-rule="${r.id}">
        <button type="button" class="vs3-rule-btn" aria-pressed="false" aria-controls="vs3-stage">
          <span class="vs3-rule-n" aria-hidden="true">0${i + 1}</span>
          <span class="vs3-rule-body">
            <span class="vs3-rule-title">${r.title}</span>
            <span class="vs3-rule-text">${r.text}</span>
          </span>
          <i class="vs3-rule-line" aria-hidden="true"></i>
        </button>
      </li>`).join('');

  return `
  <div class="vs3-inner">
    <header class="vs3-head">
      <p class="vs3-kicker"><span>03</span> Duels</p>
      <h2 class="vs3-title" id="vs3-title">You <span class="vs3-v">v</span> them.</h2>
      <p class="vs3-lede">A week against one friend. Beat your own average to score.</p>
    </header>

    <div class="vs3-stage" id="vs3-stage" data-lit="">
      <p class="vs3-sr">Alex has 311 points, Jelena has 384. 3 days left, Jelena leads by 73.</p>

      <div class="vs3-frame vs3-you" aria-hidden="true">
        <div class="vs3-frame-card">
          <span class="vs3-letter">A</span>
          <span class="vs3-side">You</span>
          <span class="vs3-score" data-to="${SCORE_YOU}">${SCORE_YOU}</span>
          <span class="vs3-bar"><i></i></span>
          <span class="vs3-name">Alex</span>
          <i class="vs3-sweep"></i>
        </div>
      </div>

      <figure class="vs3-phone">
        <div class="vs3-phone-body">
          <img src="${shot}" width="1170" height="2532" loading="lazy" decoding="async"
               alt="The HAVOC Duels screen: You 311, Jelena 384, points this week, 3 days left, Jelena leads by 73, You v Jelena, Mon 26/10 to Sun 01/11.">
          <i class="vs3-hl vs3-hl-week" aria-hidden="true"></i>
          <i class="vs3-hl vs3-hl-score" aria-hidden="true"></i>
        </div>
      </figure>

      <div class="vs3-frame vs3-them" aria-hidden="true">
        <div class="vs3-frame-card">
          <span class="vs3-letter">J</span>
          <span class="vs3-side">Them</span>
          <span class="vs3-score" data-to="${SCORE_THEM}">${SCORE_THEM}</span>
          <span class="vs3-bar"><i></i></span>
          <span class="vs3-name">Jelena</span>
          <i class="vs3-sweep"></i>
        </div>
      </div>

      <span class="vs3-vs" aria-hidden="true">VS</span>
    </div>

    <div class="vs3-lower">
      <figure class="vs3-request">
        <p class="vs3-request-tag">On Home</p>
        <div class="vs3-request-shot">
          <img src="${card}" width="700" height="352" loading="lazy" decoding="async"
               alt="A duel request on the HAVOC Home screen: Marko wants a duel. Next week, 02/11 to 08/11. From 10 RP if you both finish. Accept or Not now.">
          <i class="vs3-hl vs3-hl-rp" aria-hidden="true"></i>
        </div>
      </figure>

      <ol class="vs3-rules" aria-label="Duel rules">${rules}
      </ol>
    </div>
  </div>`;
}

function countUp(node, to, startAt, now) {
  const t = Math.min(1, Math.max(0, (now - startAt) / COUNT_MS));
  node.textContent = String(Math.round(to * easeOutCubic(t)));
  return t >= 1;
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const base = ctx.base || '../../..';
  const root = el;

  root.classList.add('v-duel-week-3');
  root.setAttribute('aria-labelledby', 'vs3-title');
  root.innerHTML = template(base);
  if (reducedMotion) root.classList.add('vs3-still');

  const stage = root.querySelector('.vs3-stage');
  const scores = [...root.querySelectorAll('.vs3-score')];
  const ruleButtons = [...root.querySelectorAll('.vs3-rule-btn')];
  const frames = [...root.querySelectorAll('.vs3-frame-card')];

  let countRaf = 0;
  let countFallback = 0;
  let leanRaf = 0;
  let played = false;
  let destroyed = false;

  // 1. Entry and off-screen pause --------------------------------------------------------
  function playEntry() {
    if (played) return;
    played = true;
    root.classList.add('vs3-in');
    if (reducedMotion) return;
    scores.forEach((s) => { s.textContent = '0'; });
    const startAt = performance.now() + COUNT_DELAY_MS;
    const tick = (now) => {
      if (destroyed) return;
      const done = scores.map((s) => countUp(s, Number(s.dataset.to), startAt, now));
      countRaf = done.every(Boolean) ? 0 : requestAnimationFrame(tick);
    };
    countRaf = requestAnimationFrame(tick);
    // If frames are throttled (a background tab), still end on the real numbers.
    countFallback = setTimeout(() => {
      scores.forEach((s) => { s.textContent = s.dataset.to; });
    }, COUNT_DELAY_MS + COUNT_MS + 400);
  }

  // Pause the sweep when the section is off-screen; play the entry once its top is well in.
  const pauseIo = new IntersectionObserver(([entry]) => {
    root.classList.toggle('vs3-paused', !entry.isIntersecting);
  });
  pauseIo.observe(root);
  const playIo = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) playEntry();
  }, { rootMargin: `0px 0px -${PLAY_MARGIN_PCT}% 0px` });
  playIo.observe(root);
  // The frames start off to the sides: never leave the content hidden if IO is late.
  const failsafe = setTimeout(() => {
    const r = stage.getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) playEntry();
  }, 2500);

  // 2. Rules light the card ---------------------------------------------------------------
  function setRule(id) {
    const next = stage.dataset.lit === id ? '' : id;
    stage.dataset.lit = next;
    root.dataset.lit = next;
    ruleButtons.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.parentElement.dataset.rule === next));
    });
  }
  const onRuleClick = (event) => {
    const li = event.currentTarget.parentElement;
    setRule(li.dataset.rule);
  };
  ruleButtons.forEach((b) => b.addEventListener('click', onRuleClick));

  // 3. Pointer lean (fine pointer only, never with reduced motion) ------------------------
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  let target = 0;
  let current = 0;
  function leanStep() {
    current += (target - current) * LEAN_EASE;
    frames[0].style.setProperty('--lean', `${(current * LEAN_MAX_DEG).toFixed(3)}deg`);
    frames[1].style.setProperty('--lean', `${(current * LEAN_MAX_DEG).toFixed(3)}deg`);
    leanRaf = Math.abs(target - current) > 0.001 ? requestAnimationFrame(leanStep) : 0;
  }
  const onMove = (event) => {
    const r = stage.getBoundingClientRect();
    target = Math.max(-1, Math.min(1, ((event.clientX - r.left) / r.width) * 2 - 1));
    if (!leanRaf) leanRaf = requestAnimationFrame(leanStep);
  };
  const onLeave = () => {
    target = 0;
    if (!leanRaf) leanRaf = requestAnimationFrame(leanStep);
  };
  const useLean = finePointer && !reducedMotion;
  if (useLean) {
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
  }

  return {
    destroy() {
      destroyed = true;
      pauseIo.disconnect();
      playIo.disconnect();
      clearTimeout(failsafe);
      clearTimeout(countFallback);
      if (countRaf) cancelAnimationFrame(countRaf);
      if (leanRaf) cancelAnimationFrame(leanRaf);
      ruleButtons.forEach((b) => b.removeEventListener('click', onRuleClick));
      if (useLean) {
        stage.removeEventListener('pointermove', onMove);
        stage.removeEventListener('pointerleave', onLeave);
      }
      root.classList.remove('v-duel-week-3', 'vs3-in', 'vs3-paused', 'vs3-still');
      root.removeAttribute('aria-labelledby');
      delete root.dataset.lit;
      root.innerHTML = '';
    },
  };
}
