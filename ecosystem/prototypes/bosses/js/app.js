// The prototype shell: routes, the top bar, the tab bar, the demo controls and the 10 s poll.

import * as store from './store.js';
import { poll, shiftDay, setStanding, setLost, endEvent } from './actions.js';
import { BOSS_RULES as R } from './engine/rules.js';
import { esc, icon } from './ui/parts.js';
import home from './screens/home.js';
import boss from './screens/boss.js';
import me from './screens/me.js';
import fight from './screens/fight.js';
import camera from './screens/camera.js';
import rewards from './screens/rewards.js';
import board from './screens/board.js';

const ROUTES = { '': home, boss, me, fight, camera, rewards, board };
const TABS = [
  { route: '', label: 'Event', icon: 'house' },
  { route: 'boss', label: 'Boss', icon: 'shield' },
  { route: 'me', label: 'You', icon: 'user' },
  { route: 'rewards', label: 'Rewards', icon: 'gift' },
  { route: 'board', label: 'Board', icon: 'trophy' }
];

const main = document.getElementById('main');
const top = document.getElementById('top');
const tabs = document.getElementById('tabs');
let current = null;
let lastPoll = Date.now();

function parse() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const name = ROUTES[parts[0]] ? parts[0] : '';
  return { name, arg: parts[1] || '', screen: ROUTES[name] };
}

function topBar(screen, name) {
  const back = screen.back !== undefined ? screen.back : (name ? '#/' : null);
  return `${back !== null ? `<a class="icon-btn" href="${back}" aria-label="Back">${icon('caretLeft')}</a>` : ''}
    <span class="k-top-logo"><img src="assets/havoc-logo.png" alt="HAVOC" width="44" height="44"></span>
    <h1 class="k-top-title">${esc(screen.title || 'World boss')}</h1>
    <div class="k-top-actions"><button class="icon-btn" type="button" data-k-open="bs-demo" aria-label="Demo controls">${icon('sliders')}</button></div>`;
}

function render() {
  const route = parse();
  if (current && (current.name !== route.name || current.arg !== route.arg) && current.screen.unmount) current.screen.unmount();
  current = route;
  const ctx = { arg: route.arg, state: store.get(), ago: (Date.now() - lastPoll) / 1000 };
  top.innerHTML = topBar(route.screen, route.name);
  document.body.classList.toggle('is-camera', route.name === 'camera');
  main.innerHTML = route.screen.render(ctx);
  tabs.hidden = route.name === 'camera';
  tabs.innerHTML = TABS.map((t) => `<a href="#/${t.route}" class="bs-tab${t.route === route.name ? ' is-on' : ''}"${t.route === route.name ? ' aria-current="page"' : ''}>${icon(t.icon)}<span>${t.label}</span></a>`).join('');
  if (route.screen.mount) route.screen.mount(main, ctx);
  renderDemo();
}

// Live bits ([data-live]) are redrawn after each poll without redrawing the page.
function refreshLive() {
  if (!current || !current.screen.live) return;
  const ctx = { arg: current.arg, state: store.get(), ago: (Date.now() - lastPoll) / 1000 };
  current.screen.live(main, ctx);
}

function renderDemo() {
  const s = store.get();
  const body = document.getElementById('bs-demo-body');
  if (!body) return;
  const day = store.dayIndex(s) + 1;
  body.innerHTML = `
    <p class="k-small">Everything here is made up and stays in this browser. These controls only exist in the prototype.</p>
    <div class="bs-demo-row"><span>Event day <b>${day} of ${R.eventDays}</b></span>
      <div class="k-btn-row"><button class="k-btn" data-demo="day-" ${day <= 1 ? 'disabled' : ''}>Day back</button><button class="k-btn" data-demo="day+" ${day >= R.eventDays ? 'disabled' : ''}>Next day</button></div></div>
    <div class="bs-demo-row"><span>Jump the boss to</span>
      <div class="k-chips is-wrap">${[['0.2', 'Stone Skin'], ['0.45', 'Rooted'], ['0.7', 'Iron Guard'], ['0.9', 'Last Stand']].map(([v, n]) => `<button class="k-chip" data-demo="lost" data-v="${v}">${n}</button>`).join('')}</div></div>
    <div class="bs-demo-row"><span>Your account</span>
      <div class="k-chips is-wrap">${[['counted', 'Counted (21 days)'], ['new', 'New (3 days)'], ['flagged', 'Under review']].map(([v, n]) => `<button class="k-chip" data-demo="standing" data-v="${v}" aria-pressed="${s.standing === v}">${n}</button>`).join('')}</div></div>
    <div class="bs-demo-row"><span>End the event now</span>
      <div class="k-chips is-wrap"><button class="k-chip" data-demo="end" data-v="1">Defeated</button><button class="k-chip" data-demo="end" data-v="0.74">Wounded</button><button class="k-chip" data-demo="end" data-v="0.46">Repelled</button><button class="k-chip" data-demo="end" data-v="0.31">Escaped</button></div></div>
    <button class="k-btn is-danger is-block" data-demo="reset">Start over</button>`;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-demo]');
  if (!b) return;
  const v = b.getAttribute('data-v');
  const act = b.getAttribute('data-demo');
  if (act === 'day+') shiftDay(1);
  if (act === 'day-') shiftDay(-1);
  if (act === 'lost') setLost(Number(v));
  if (act === 'standing') setStanding(v);
  if (act === 'end') { endEvent(Number(v)); location.hash = '#/rewards'; }
  if (act === 'reset') { store.reset(); location.hash = '#/'; }
  window.HavocUI && window.HavocUI.closeSheet('bs-demo');
  render();
});

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

setInterval(() => {
  poll();
  lastPoll = Date.now();
  refreshLive();
}, R.pollSeconds * 1000);
setInterval(refreshLive, 1000 * 2);

window.addEventListener('bs:render', render);
poll();
render();
