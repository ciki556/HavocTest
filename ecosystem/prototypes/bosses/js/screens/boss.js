// Screen 2: the boss character. Full art, the story, the four phases, abilities.
// Tap a phase to preview its pose. The hit button shows the hit reaction (it adds no hits).

import { currentPhase } from '../actions.js';
import { lostShare } from '../engine/community.js';
import { BOSS_RULES as R } from '../engine/rules.js';
import { titanSvg, playHit } from '../ui/boss-art.js';
import { esc, icon, healthBar, section, simTag, moveName } from '../ui/parts.js';

let preview = null;

function phaseStrip(active, shown) {
  return `<ol class="bs-phases" aria-label="The four phases">${R.phases.map((p) => `
    <li><button type="button" class="bs-phase${p.id === active ? ' is-now' : ''}${p.id === shown ? ' is-shown' : ''}" data-phase="${p.id}" aria-pressed="${p.id === shown}">
      <span class="bs-phase-n">${p.id}</span><b>${esc(p.name)}</b>
      <small>${p.weak ? `Weak to ${moveName(p.weak).toLowerCase()}` : 'Rally x2'}</small>
      <small>${Math.round((1 - p.from) * 100)}% to ${Math.max(0, Math.round((1 - p.to) * 100))}%</small>
    </button></li>`).join('')}</ol>`;
}

function render({ state: s, ago }) {
  const phase = currentPhase(s);
  const shown = preview || phase.id;
  const showPhase = R.phases[shown - 1];
  const c = s.community;
  const abilities = [['shatter', 'Shatter'], ['shieldWall', 'Shield Wall'], ['manyHands', 'Many Hands']]
    .filter(([k]) => c.abilities[k]).map(([, n]) => `<span class="k-chip bs-chip-on">${icon('check')} ${n}</span>`).join('');
  return `
  <section class="bs-stage" aria-label="The Titan">
    <div class="bs-stage-art" data-art>${titanSvg({ phase: shown, lost: lostShare(c), size: 'full' })}</div>
    <div class="bs-stage-text">
      <p class="k-kicker">World boss ${simTag()}</p>
      <h2 class="bs-boss-name is-big">The Titan</h2>
      <p class="bs-phase-line">${shown === phase.id ? 'Now' : 'Preview'}: ${esc(showPhase.name)}. ${esc(showPhase.line)}</p>
    </div>
  </section>
  <div class="k-pad">${healthBar(c, { updatedAgo: ago, compact: true })}
    <button class="k-btn is-block bs-try-hit" type="button" data-try-hit>${icon('lightning')} Show the hit reaction</button>
    <p class="k-small">The button only plays the animation. Hits come from real moves.</p></div>
  ${section('The story', `<p class="k-body">A giant of stone and old iron. It wakes once a season and walks toward the city.</p>
    <p class="k-body">No one hero can stop it. It falls only when many people each do a little.</p>
    <p class="k-body">Every squat, push-up and plank second is a strike on its stone skin.</p>`)}
  ${section('Phases', phaseStrip(phase.id, shown), 'Tap to preview')}
  ${section('Abilities', abilities ? `<div class="k-chips is-wrap">${abilities}</div>` : '<p class="k-small">None yet. Abilities unlock when enough people show up, never from one person\'s reps.</p>')}
  ${section('Fair by design', `<ul class="k-list">
    <li><div class="k-row"><span class="k-row-icon">${icon('shield')}</span><span class="k-row-text"><b>One daily cap for everyone</b><span>At most ${R.dailyCap} hits a day, Rally included, however you add them.</span></span></div></li>
    <li><div class="k-row"><span class="k-row-icon">${icon('moon')}</span><span class="k-row-text"><b>Rest days count</b><span>A rest tap shows you up for the day.</span></span></div></li>
    <li><div class="k-row"><span class="k-row-icon">${icon('camera')}</span><span class="k-row-text"><b>The camera is a fun mode</b><span>It gives a "camera-counted" mark, never more hits.</span></span></div></li>
  </ul>`)}`;
}

function mount(root) {
  root.querySelectorAll('[data-phase]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.getAttribute('data-phase'));
    preview = preview === id ? null : id;
    window.dispatchEvent(new Event('bs:render'));
  }));
  const hit = root.querySelector('[data-try-hit]');
  if (hit) hit.addEventListener('click', () => playHit(root.querySelector('[data-art]'), 12));
}

function unmount() { preview = null; }

function live(root, { state: s, ago }) {
  const el = root.querySelector('[data-live="health"]');
  if (el) el.outerHTML = healthBar(s.community, { updatedAgo: ago, compact: true });
}

export default { title: 'The Titan', render, mount, unmount, live };
