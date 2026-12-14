// The three idea screens: Ghost Run (pick a ghost), First Run (the path), Expedition (the map).

import { esc, icon, clock, dayText, topBar, section, row } from './dom.js';
import { ghostChoices } from '../engine/ghost.js';
import { STAGES, pathProgress, planMs, runMinutesIn, FIRST_RUN_RULES } from '../engine/firstrun.js';
import { expeditionState, ROUTE, FAKE_TRAVELLERS, EXPEDITION_RULES } from '../engine/expedition.js';
import { weekLedger } from '../engine/economy.js';

export function renderGhosts(ctx) {
  const ghosts = ghostChoices(ctx.data.sessions);
  const led = weekLedger(ctx.data.sessions, ctx.now);
  const list = ghosts.length
    ? `<ul class="k-list is-surface">${ghosts.map((g) => row({
      href: `#/setup?mode=ghost&ghost=${g.key}`, iconName: 'swap', title: esc(g.label),
      sub: `${esc(dayText(g.startedAt))} · ${g.activeMinutes} active min in ${esc(clock(g.durationMs))}`,
    })).join('')}</ul>`
    : '<p class="k-body">No ghosts yet. Any session with 3+ active minutes becomes one.</p>';
  return `${topBar('Ghost Run', { back: '#/' })}
    <div class="k-title"><h1>Ghost Run</h1><p>Race yourself from an earlier session. The bar shows ahead or behind in active minutes, so a walk races the same as a run.</p></div>
    ${section('Pick a ghost', list)}
    ${section('This week', `<ul class="k-list is-surface">
      ${row({ iconName: 'target', title: 'Quest: beat a ghost twice', sub: 'A win pays nothing by itself. Two wins this week give +0.5 END, inside the quest cap.', end: led.questDone ? '<b class="is-you">Done</b>' : `<b>${led.ghostWins}</b>/${led.questGoal}` })}
    </ul>
    <p class="k-small rn-note">Your own ghosts only for now. Friend ghosts come later, scored as a share of each person's own usual.</p>`)}`;
}

export function renderFirstRun(ctx) {
  const p = pathProgress(ctx.data.sessions, ctx.data.stage);
  const stages = STAGES.map((st) => {
    const s = p.stages.find((x) => x.id === st.id);
    const dots = Array.from({ length: FIRST_RUN_RULES.sessionsPerStage }, (_, i) => `<i class="${i < s.count ? 'is-on' : ''}"></i>`).join('');
    const cur = st.id === p.current;
    return `<li><button class="k-row${cur ? ' is-current' : ''}" type="button" data-action="pick-stage" data-stage="${st.id}">
      <span class="rn-stage-num${s.done ? ' is-done' : ''}">${s.done ? icon('check') : st.id}</span>
      <span class="k-row-text"><b>${esc(st.name)}${cur ? ' · now' : ''}</b><span>${Math.round(planMs(st) / 60000)} min, ${runMinutesIn(st) ? `${runMinutesIn(st)} min easy running` : 'walking only'}${s.card ? ' · card earned' : ''}</span></span>
      <span class="k-row-end"><span class="rn-dots" aria-label="${s.count} of 3 sessions">${dots}</span></span></button></li>`;
  }).join('');
  return `${topBar('First Run', { back: '#/' })}
    <div class="k-title"><h1>First Run</h1><p>From walking to 30 minutes of easy running, at your own speed. No time limit. Repeating a stage is normal.</p></div>
    <div class="k-pad"><a class="k-cta" href="#/setup?mode=firstrun&stage=${p.current}">${icon('play')}Start stage ${p.current}</a>
      <p class="k-small rn-note">Go at an easy pace. Walk whenever you need to. The step counter checks that you moved, never how fast.</p></div>
    ${section('The path', `<ul class="k-list">${stages}</ul>
      <p class="k-small rn-note">A stage is done after ${FIRST_RUN_RULES.sessionsPerStage} sessions of it. Tap a stage to work on it. You may skip ahead, but skipped stages give no card.</p>`)}
    ${section('Rewards', `<ul class="k-list is-surface">
      ${row({ iconName: 'medal', title: 'First Run cards', sub: 'One card for each stage you finish.', end: `<b>${p.cards}</b>/${STAGES.length}` })}
      ${row({ iconName: 'crown', title: 'Title: Runner, and a frame', sub: 'For finishing the whole path. Cosmetic only.', end: p.finished ? '<b class="is-you">Earned</b>' : 'Not yet' })}
      ${row({ iconName: 'user', title: 'From the Stat Builder', sub: 'A weak END result suggests this path as a quest (sample: END 34).' })}
    </ul>`)}`;
}

// The stylised route: 30 legs along a winding line. Not a real map.
const W = 350;
const H = 420;
function legPoint(i, legs) {
  const t = i / legs;
  const y = H - 30 - t * (H - 60);
  const x = W / 2 + Math.sin(t * Math.PI * 3.2) * (W / 2 - 40);
  return [Math.round(x), Math.round(y)];
}

function mapSvg(state) {
  const pts = Array.from({ length: ROUTE.legs + 1 }, (_, i) => legPoint(i, ROUTE.legs));
  const line = pts.map(([x, y]) => `${x},${y}`).join(' ');
  const done = pts.slice(0, state.leg + 1).map(([x, y]) => `${x},${y}`).join(' ');
  const marks = ROUTE.landmarks.map((l) => {
    const [x, y] = pts[l.leg];
    const got = l.leg <= state.leg;
    return `<g class="rn-mark${got ? ' is-got' : ''}"><circle cx="${x}" cy="${y}" r="9"></circle></g>`;
  }).join('');
  // Names sit under the people dots, with a dark edge so the road never runs through them.
  const names = ROUTE.landmarks.map((l) => {
    const [x, y] = pts[l.leg];
    return `<g class="rn-mark${l.leg <= state.leg ? ' is-got' : ''}"><text x="${x + (x > W / 2 ? -14 : 14)}" y="${y + 5}" text-anchor="${x > W / 2 ? 'end' : 'start'}">${esc(l.name)}</text></g>`;
  }).join('');
  const people = FAKE_TRAVELLERS.map((t) => {
    const [x, y] = pts[Math.min(ROUTE.legs, t.leg)];
    return `<g class="rn-them"><circle cx="${x}" cy="${y}" r="10"></circle><text x="${x}" y="${y + 5}" text-anchor="middle">${esc(t.name.charAt(0))}</text></g>`;
  }).join('');
  const [yx, yy] = pts[state.leg];
  return `<svg class="rn-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Route map: you are on leg ${state.leg} of ${state.legs}">
    <polyline class="rn-road" points="${line}"></polyline><polyline class="rn-road is-done" points="${done}"></polyline>
    ${marks}${names}${people}<g class="rn-you"><circle cx="${yx}" cy="${yy}" r="11"></circle><text x="${yx}" y="${yy + 4}" text-anchor="middle">Y</text></g></svg>`;
}

export function renderExpedition(ctx) {
  const st = expeditionState(ctx.data.sessions);
  const near = st.near.length
    ? st.near.map((t) => row({ title: `${esc(t.name)} (sample) · ${esc(t.country)}`, sub: t.leg === st.leg ? 'On your leg' : `${Math.abs(t.leg - st.leg)} leg${Math.abs(t.leg - st.leg) > 1 ? 's' : ''} ${t.leg > st.leg ? 'ahead' : 'behind'}` })).join('')
    : row({ title: 'Nobody near you right now', sub: 'Made-up travellers are further along the road.' });
  const cards = ROUTE.landmarks.map((l) => row({ iconName: l.leg <= st.leg ? 'medal' : 'lock', title: esc(l.name), sub: l.leg <= st.leg ? 'Landmark card earned' : `Leg ${l.leg}`, end: l.leg <= st.leg ? '<b class="is-you">Got</b>' : '' })).join('');
  return `${topBar('Expedition', { back: '#/' })}
    <div class="k-title"><h1>${esc(ROUTE.name)}</h1><p>Each session of ${EXPEDITION_RULES.legMinActive}+ active minutes moves you one leg, at most ${EXPEDITION_RULES.legsPerDay} a day. Your first session reaches the first landmark.</p></div>
    <div class="k-pad"><div class="k-surface rn-map-wrap">${mapSvg(st)}
      <p class="k-small"><span class="k-you">Y</span> is you, leg ${st.leg} of ${st.legs}. <span class="k-them">Blue</span> are made-up travellers.${st.next ? ` Next: ${esc(st.next.name)} in ${st.legsToNext} session${st.legsToNext > 1 ? 's' : ''}.` : ' Route finished: title and frame earned.'}</p></div>
      <a class="k-cta" href="#/setup?mode=free">${icon('play')}Move on the map</a></div>
    ${section('Near you on the road', `<ul class="k-list is-surface">${near}</ul><p class="k-small rn-note">Simulated until a backend exists. It shows who is near, never a ranking.</p>`)}
    ${section('Landmark cards', `<ul class="k-list is-surface">${cards}</ul>`)}`;
}
