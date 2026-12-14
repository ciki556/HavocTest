/* Swap (rule 75.7): PARKED, not in the first version. A clickable friend-to-friend
   duplicate swap with every guard rail shown: friends only, 1 duplicate for 1 duplicate,
   same print, Common and Rare only, both confirm on a review screen, 18+, account 30 days
   old, placed in Ranked, 3 a week. The friend's side is simulated. */

import { esc } from '../ui.js';
import { renderCard } from '../cards.js';
import { stacks, checkSwap, swapMock, weekOf, formatSerial } from '../engine/drops-engine.js';
import { RULES } from '../rules.js';
import { FRIENDS, ME } from '../../data/people.js';
import { describe, printWord } from '../subjects.js';
import { topBar, bindTop } from './common.js';

let draft = { friend: null, mine: null, theirs: null, step: 'build' };

function swapsUsed(app) {
  const { swap, engine } = app.store.get();
  return swap.week === weekOf(engine.today) ? swap.used : 0;
}

function myDupes(app) {
  return stacks(app.engine()).filter((s) => !s.earned && s.count >= 2 && RULES.swap.prints.includes(s.print) && ['lift', 'habit', 'season'].includes(s.set));
}

function friendDupes(friend) {
  return friend.dupes.map((d) => ({ ...d, set: d.subject.startsWith('s27') ? 'season' : ['sleep', 'water', 'steps', 'meals', 'stretch', 'read'].includes(d.subject) ? 'habit' : 'lift', earned: false }));
}

/* A rail the member has not reached yet (no friend picked) waits in grey instead of a red No. */
function railsHtml(result, { friendPicked = true } = {}) {
  return '<ul class="rails">' + result.rails.map((r) => {
    if (r.id === 'friend' && !friendPicked) return '<li><span class="badge">Pick</span>' + esc(r.text) + ': choose one above</li>';
    return '<li class="' + (r.ok ? 'is-ok' : 'is-no') + '"><span class="badge ' + (r.ok ? 'is-ok' : 'is-no') + '">' + (r.ok ? 'OK' : 'No') + '</span>' + esc(r.text) + '</li>';
  }).join('') + '</ul>';
}

function pickRow(list, key, chosen, mineSide) {
  if (!list.length) return '<p class="small">' + (mineSide ? 'No Common or Rare duplicates to give yet.' : 'No duplicates.') + '</p>';
  return '<div class="strip">' + list.map((s) => {
    const card = s.cards ? s.cards[0] : { ...s, serial: null };
    const id = s.subject + '|' + s.print;
    const off = !mineSide && draft.mine && draft.mine.split('|')[1] !== s.print;
    return '<button class="col-tile pick' + (chosen === id ? ' is-on' : '') + (off ? ' is-off' : '') + '" data-' + key + '="' + esc(id) + '" aria-pressed="' + (chosen === id) + '"' + (off ? ' aria-disabled="true"' : '') + '>' +
      renderCard(card, { style: 'auto', width: 80, count: s.count }) + '</button>';
  }).join('') + '</div>';
}

function current(app) {
  const friend = FRIENDS.find((f) => f.id === draft.friend) || null;
  const mine = myDupes(app).find((s) => s.subject + '|' + s.print === draft.mine) || null;
  const theirs = friend ? friendDupes(friend).find((s) => s.subject + '|' + s.print === draft.theirs) || null : null;
  const me = { age: ME.age, accountDays: ME.accountDays, placed: ME.placed, swapsThisWeek: swapsUsed(app) };
  return { friend, mine, theirs, check: checkSwap({ me, friend, mine, theirs }) };
}

function buildHtml(app) {
  const c = current(app);
  const friends = FRIENDS.map((f) => '<button class="chip" data-friend="' + f.id + '" aria-pressed="' + (draft.friend === f.id) + '">' + esc(f.name) + '</button>').join('');
  const fairness = c.mine && c.theirs
    ? (c.mine.print === c.theirs.print ? '<p class="hint is-ok">Fair by the rule: 1 ' + esc(printWord(c.mine.print)) + ' for 1 ' + esc(printWord(c.theirs.print)) + '.</p>' : '<p class="hint is-no">Not allowed: prints must match.</p>')
    : '<p class="hint">Pick one duplicate each. Only the same print can be swapped.</p>';
  return '<section class="block"><p class="eyebrow is-muted">1. Friend</p><div class="chips">' + friends + '</div></section>' +
    '<section class="block"><p class="eyebrow is-muted">2. You give</p>' + pickRow(myDupes(app), 'mine', draft.mine, true) + '</section>' +
    (c.friend ? '<section class="block"><p class="eyebrow is-muted">3. ' + esc(c.friend.name) + ' gives</p>' + pickRow(friendDupes(c.friend), 'theirs', draft.theirs, false) + '</section>' : '') +
    '<section class="block">' + fairness + railsHtml(c.check, { friendPicked: Boolean(c.friend) }) + '<button class="btn is-primary is-block" data-review' + (c.check.ok && c.theirs ? '' : ' disabled') + '>Review swap</button></section>';
}

function side(label, stack) {
  const card = stack.cards ? stack.cards[0] : { ...stack, serial: null };
  return '<div class="sw-side"><p class="eyebrow is-muted">' + esc(label) + '</p>' + renderCard(card, { style: 'auto', width: 120 }) + '<b>' + esc(describe(card).name) + '</b><span>' + esc(printWord(stack.print)) + '</span></div>';
}

function reviewHtml(app) {
  const c = current(app);
  const waiting = draft.step === 'waiting';
  return '<section class="block"><p class="eyebrow">Review</p><h2 class="display is-sm">Both of you confirm</h2>' +
    '<div class="sw-review">' + side('You give', c.mine) + '<span class="fuse-arrow" aria-hidden="true">⇄</span>' + side(c.friend.name + ' gives', c.theirs) + '</div>' +
    '<p class="small">Nothing moves until both of you confirm here. You can still back out.</p>' +
    (waiting
      ? '<p class="hint">Waiting for ' + esc(c.friend.name) + '…</p><div class="btn-row"><button class="btn is-ghost" data-cancel>Cancel</button><button class="btn is-primary" data-sim>Simulate ' + esc(c.friend.name) + ' confirms</button></div>'
      : '<div class="btn-row"><button class="btn is-ghost" data-edit>Change</button><button class="btn is-primary" data-confirm>Confirm</button></div>') + '</section>';
}

export function render(app) {
  const used = swapsUsed(app);
  const body = draft.step === 'build' ? buildHtml(app) : reviewHtml(app);
  return topBar(app, { title: 'Swap' }) +
    '<div class="block parked"><b>Parked. Not in the first version.</b><span>A clickable mock so the rules can be judged. Needs real age checks and a market-abuse plan before it could ever go live. Not legal advice.</span></div>' +
    '<div class="block"><div class="split"><p class="eyebrow is-muted">This week</p><b class="num">' + used + ' of ' + RULES.swap.perWeek + ' swaps</b></div>' +
    (used >= RULES.swap.perWeek ? '<p class="hint">Cooldown: your next swap opens on Monday.</p>' : '') + '</div>' + body;
}

function reset() { draft = { friend: null, mine: null, theirs: null, step: 'build' }; }

export function bind(root, app) {
  bindTop(root, app);
  const set = (patch) => { draft = { ...draft, ...patch }; app.rerender(); };
  root.querySelectorAll('[data-friend]').forEach((b) => b.addEventListener('click', () => set({ friend: b.dataset.friend, theirs: null })));
  root.querySelectorAll('[data-mine]').forEach((b) => b.addEventListener('click', () => set({ mine: b.dataset.mine, theirs: null })));
  root.querySelectorAll('[data-theirs]').forEach((b) => b.addEventListener('click', () => {
    if (b.getAttribute('aria-disabled') === 'true') { app.toast('Same print only. Pick a ' + printWord(current(app).mine.print) + '.'); return; }
    set({ theirs: b.dataset.theirs });
  }));
  const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener('click', fn); };
  on('[data-review]', () => set({ step: 'review' }));
  on('[data-edit]', () => set({ step: 'build' }));
  on('[data-confirm]', () => set({ step: 'waiting' }));
  on('[data-cancel]', () => { reset(); app.rerender(); app.toast('Swap cancelled. Nothing moved.'); });
  on('[data-sim]', () => {
    const c = current(app);
    const give = c.mine.cards[c.mine.cards.length - 1].id;
    const out = swapMock(app.engine(), { give, receive: { ...c.theirs, from: c.friend.name } });
    if (!out.ok) { app.toast(out.text); return; }
    const week = weekOf(app.engine().today);
    app.setEngine(out.state);
    app.setPart('swap', (s) => ({ ...s, week, used: (s.week === week ? s.used : 0) + 1 }));
    reset();
    app.rerender();
    app.toast('Swapped (mock). You got ' + describe(out.card).name + ' ' + formatSerial(out.card.serial) + '.');
  });
}

