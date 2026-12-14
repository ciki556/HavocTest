// Streak and the five flames, design 3: Film strip.
// The app's own streak reel (js/streak.js filmHtml) blown up to page width: the test
// member's real last ten days run across the page as a slow ticker, with a leader frame
// (HAVOC, Blaze, 32) between loops. Under it, one frame shows what a saver does: a missed
// day, then a shield slides down over it and the thread under it closes. Next to that, the
// five flames as a short reel lit up to Blaze, and the saver and no-plan rules.
//
// Sources (real app rules and screens, nothing made up):
//   the ten days 20/10 to 29/10                 assets/screens/profile.webp and home-tall.webp
//                                               (T trained, W rest, T, F trained, S S rest,
//                                               M T trained, W rest, Th today, open)
//   32 days, 1 saver, 28 days to 60             assets/screens/profile.webp (made-up test member Alex Mora)
//   flame names and days 1, 7, 30, 100, 365     js/streak.js STAGES, photos/streak-*.png (copied to ./flames/)
//   "Missed, a saver covered it"                js/streak.js DAY_WORDS.shield
//   free saver every ten sessions, two at most  supabase/schema.sql streak_for() (run_sessions % 10, least(2, ...))
//   no plan: every third day                    supabase/schema.sql streak_for() (a day is due when the two before had nothing)
// The saver frame is an example of the rule, not one of Alex's days, and says so.

export const meta = Object.freeze({
  key: 'streak-flames',
  n: 3,
  name: 'Film strip',
  idea: 'The real ten-day reel from Home and Profile runs across the whole page as a slow film '
    + 'ticker, with a HAVOC leader frame between loops. Under it one frame acts out a saver: a '
    + 'missed day, then a shield slides over it and the thread closes. Beside it the five flames '
    + 'sit on a short reel lit up to Blaze, with the saver and no-plan rules.',
});

const MEMBER = Object.freeze({ name: 'Alex Mora', days: 32, savers: 1, toNext: 28, next: 60 });

// Oldest first; the last one is today (Thursday 29/10, still open).
const DAYS = Object.freeze([
  { l: 'T', n: 20, s: 'trained', w: 'Tuesday 20/10' },
  { l: 'W', n: 21, s: 'rest', w: 'Wednesday 21/10' },
  { l: 'T', n: 22, s: 'trained', w: 'Thursday 22/10' },
  { l: 'F', n: 23, s: 'trained', w: 'Friday 23/10' },
  { l: 'S', n: 24, s: 'rest', w: 'Saturday 24/10' },
  { l: 'S', n: 25, s: 'rest', w: 'Sunday 25/10' },
  { l: 'M', n: 26, s: 'trained', w: 'Monday 26/10' },
  { l: 'T', n: 27, s: 'trained', w: 'Tuesday 27/10' },
  { l: 'W', n: 28, s: 'rest', w: 'Wednesday 28/10' },
  { l: 'Now', n: 29, s: 'todo', w: 'Today' },
]);
const DAY_WORDS = Object.freeze({ trained: 'Trained', rest: 'Rest day, counts', todo: 'Still to do' });

const STAGES = Object.freeze([
  { key: 'ember', name: 'Ember', from: 1 },
  { key: 'flame', name: 'Flame', from: 7 },
  { key: 'blaze', name: 'Blaze', from: 30 },
  { key: 'inferno', name: 'Inferno', from: 100 },
  { key: 'eternal', name: 'Eternal', from: 365 },
]);

const CURRENT_KEY = [...STAGES].reverse().find((s) => MEMBER.days >= s.from).key;

const LOOPS = 3;            // copies of the reel in the track; it moves one copy, then wraps
const VISIBLE_AT = 0.15;    // share of the section on screen before anything moves

const FLAME_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.5c.6 3-1.4 4.6-2.9 6.4C7.6 10.6 6.5 12.4 6.5 15a5.5 5.5 0 0 0 11 0c0-2.4-1-4.3-2.4-5.6.1 1.6-.5 2.8-1.6 3.4.3-3.6-.6-7.6-1.5-10.3Z" fill="currentColor"/></svg>';
const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4.5v15l12.5-7.5Z" fill="currentColor"/></svg>';
const SHIELD_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.8 4.5 5.6v6.1c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V5.6Z" fill="currentColor"/><path d="m8.6 12.1 2.4 2.4 4.6-4.8" fill="none" stroke="var(--you-ink)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6.5 6.5 11 11m0-11-11 11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

const flameUrl = (key) => new URL(`./flames/${key}.png`, import.meta.url).href;

function frameHtml(day) {
  const inner = day.s === 'trained' ? FLAME_SVG
    : day.s === 'rest' ? '<span class="rest">Rest</span>'
    : `<span class="play">${PLAY_SVG}</span>`;
  return `<li class="fr is-${day.s}"><small>${day.l}</small>${inner}<b>${day.n}</b></li>`;
}

function leaderHtml() {
  return `<li class="fr leader"><img src="${flameUrl('blaze')}" alt="" width="44" height="44" decoding="async">`
    + `<span class="lead-word">HAVOC</span><span class="lead-num">${MEMBER.days} days</span></li>`;
}

function reelHtml() {
  const one = leaderHtml() + DAYS.map(frameHtml).join('');
  return Array.from({ length: LOOPS }, () => one).join('');
}

function stageHtml(stage) {
  const lit = MEMBER.days >= stage.from;
  const now = stage.key === CURRENT_KEY;
  const cls = ['st', lit ? 'is-lit' : 'is-dark', now ? 'is-now' : ''].join(' ').trim();
  const tag = now ? `<em>Alex, day ${MEMBER.days}</em>` : `<em>${stage.from === 1 ? 'Day 1' : `${stage.from} days`}</em>`;
  return `<li class="${cls}"><span class="st-pic"><img src="${flameUrl(stage.key)}" alt="" width="64" height="64" loading="lazy" decoding="async"></span>`
    + `<span class="st-name">${stage.name}</span>${tag}</li>`;
}

function template() {
  const srDays = DAYS.map((d) => `<li>${d.w}: ${DAY_WORDS[d.s]}</li>`).join('');
  return `
  <div class="sf-head">
    <div class="sf-title">
      <p class="sf-kicker">Streak</p>
      <h2 class="sf-h">Every day,<br>on film.</h2>
      <p class="sf-lede">Home and your profile show the last ten days as a reel. Train, rest, or let a saver cover a miss, and the reel keeps rolling.</p>
    </div>
    <div class="sf-count" aria-label="${MEMBER.name}: ${MEMBER.days} day streak, Blaze, ${MEMBER.toNext} days to ${MEMBER.next}, ${MEMBER.savers} saver">
      <img class="sf-blaze" src="${flameUrl('blaze')}" alt="" width="96" height="96" decoding="async">
      <span class="sf-num">${MEMBER.days}</span>
      <span class="sf-unit"><b>Day streak</b><span>Blaze · ${MEMBER.toNext} days to ${MEMBER.next}</span></span>
      <span class="sf-saver">${SHIELD_SVG}${MEMBER.savers} saver</span>
    </div>
  </div>

  <div class="sf-strip">
    <div class="sf-holes" aria-hidden="true"></div>
    <div class="sf-window" aria-hidden="true"><ol class="sf-track">${reelHtml()}</ol></div>
    <div class="sf-holes" aria-hidden="true"></div>
    <ol class="sr-only" aria-label="${MEMBER.name}'s last 10 days">${srDays}</ol>
  </div>
  <div class="sf-strip-foot">
    <p class="sf-src">${MEMBER.name}'s real last ten days, 20/10 to today. Alex is a made-up test member.</p>
    <button type="button" class="sf-hold" aria-pressed="false">Pause the reel</button>
  </div>

  <div class="sf-lower">
    <figure class="sf-saver-demo">
      <div class="sd-stage" aria-hidden="true">
        <div class="sd-frame sd-miss"><small>F</small><span class="sd-x">${X_SVG}</span><b>Missed</b></div>
        <div class="sd-frame sd-shield"><small>F</small><span class="sd-sh">${SHIELD_SVG}</span><b>Saved</b></div>
        <div class="sd-thread"><i class="sd-l"></i><i class="sd-gap"></i><i class="sd-r"></i></div>
      </div>
      <figcaption>
        <p class="sd-k">What a saver does</p>
        <p class="sd-t">Miss a training day while you hold a saver and it covers the day by itself. The thread stays whole.</p>
        <p class="sd-note">An example of the rule, not one of Alex's days.</p>
      </figcaption>
    </figure>

    <div class="sf-flames">
      <p class="sd-k">Five flames</p>
      <ol class="sf-reel" aria-label="The five flames and the days they start">${STAGES.map(stageHtml).join('')}</ol>
      <ul class="sf-rules">
        <li><b>Every 10 sessions</b><span>A free saver comes by itself, two held at most.</span></li>
        <li><b>Every 3rd day</b><span>No plan? Train at least every third day and it keeps going.</span></li>
      </ul>
    </div>
  </div>`;
}

export function mount(el, ctx = {}) {
  const reduced = Boolean(ctx.reducedMotion);
  const root = document.createElement('div');
  root.className = `v-streak-flames-3${reduced ? ' is-reduced' : ''}`;
  root.innerHTML = template();
  el.replaceChildren(root);

  const hold = root.querySelector('.sf-hold');
  if (reduced) hold.hidden = true;
  const onHold = () => {
    const held = hold.getAttribute('aria-pressed') !== 'true';
    hold.setAttribute('aria-pressed', String(held));
    hold.textContent = held ? 'Play the reel' : 'Pause the reel';
    root.classList.toggle('is-held', held);
  };
  hold.addEventListener('click', onHold);

  // Animations only run while the section is on screen.
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      entries.forEach((e) => root.classList.toggle('is-live', e.isIntersecting));
    }, { threshold: VISIBLE_AT });
    io.observe(root);
  } else {
    root.classList.add('is-live');
  }

  return {
    destroy() {
      if (io) io.disconnect();
      hold.removeEventListener('click', onHold);
      root.remove();
    },
  };
}
