/* Collection (rule 75.3): four sets with meters, filter by set and print, duplicates,
   and a Set complete state with its title, frame and an Equip button. */

import { esc } from '../ui.js';
import { renderCard, renderOutline } from '../cards.js';
import { stacks, percent, PRINTS } from '../engine/drops-engine.js';
import { printWord } from '../subjects.js';
import { SET_REWARDS } from '../../data/catalogue.js';
import { topBar, bindTop, bindGo, setsSummary, styleSeg, bindStyleSeg, SET_NAMES } from './common.js';

const SET_FILTERS = [['all', 'All sets'], ['lift', 'Lift'], ['habit', 'Habit'], ['season', 'Season'], ['rank', 'Rank'], ['earned', 'Earned']];
const CARD_W = 100;

function parseFilter(param) {
  const [set, print, dupes] = String(param || 'all.all.0').split('.');
  return { set: set || 'all', print: print || 'all', dupes: dupes === '1' };
}

function filterParam(f) {
  return 'collection/' + f.set + '.' + f.print + '.' + (f.dupes ? 1 : 0);
}

function matches(stack, f) {
  return (f.print === 'all' || stack.print === f.print) && (!f.dupes || stack.count > 1);
}

function tile(stack, style) {
  return '<button class="col-tile" data-go="card/' + stack.cards[0].id + '">' + renderCard(stack.cards[0], { style, width: CARD_W, count: stack.count }) + '</button>';
}

function missingTile(subject, set) {
  const name = set === 'rank' ? subject.name[0].toUpperCase() + subject.name.slice(1) : subject.name;
  return '<div class="col-tile is-missing">' + renderOutline(CARD_W) + '<span>' + esc(name) + '</span></div>';
}

function completeHtml(set, season) {
  const r = set === 'season' ? { title: 'Season ' + season, frameName: 'Season ' + season, frame: 'season-' + season } : SET_REWARDS[set];
  return '<div class="set-done"><p class="eyebrow">Set complete</p><b>Title “' + esc(r.title) + '” and the ' + esc(r.frameName) + ' frame</b>' +
    '<button class="btn is-primary" data-equip-set="' + set + '" data-frame="' + esc(r.frame) + '">Equip</button></div>';
}

function setSection(app, progress, f) {
  const engine = app.engine();
  const style = app.store.get().prefs.style;
  const all = stacks(engine);
  const tiles = progress.subjects.map((s) => {
    const own = all.filter((st) => st.subject === s.id && (progress.set !== 'season' || st.season === progress.season))
      .sort((a, b) => PRINTS.indexOf(b.print) - PRINTS.indexOf(a.print))
      .filter((st) => matches(st, f));
    if (own.length) return own.map((st) => tile(st, style)).join('');
    return s.owned || f.print !== 'all' || f.dupes ? '' : missingTile(s, progress.set);
  }).join('');
  const pct = percent(progress);
  return '<section class="block set"><div class="split"><h2 class="set-name">' + esc(SET_NAMES[progress.set]) + '</h2><b class="num">' + progress.have + ' of ' + progress.total + '</b></div>' +
    '<div class="meter" role="img" aria-label="' + pct + ' percent"><i style="width:' + pct + '%"></i></div>' +
    (progress.done ? completeHtml(progress.set, progress.season) : '') +
    (tiles ? '<div class="col-grid">' + tiles + '</div>' : '<p class="small">Nothing matches this filter.</p>') + '</section>';
}

function earnedSection(app, f) {
  const style = app.store.get().prefs.style;
  const list = stacks(app.engine()).filter((st) => ['moment', 'rival', 'mythic'].includes(st.set) && matches(st, f));
  return '<section class="block set"><div class="split"><h2 class="set-name">Earned</h2><b class="num">' + list.length + '</b></div>' +
    '<p class="small">Moment, Rival and Mythic cards. Never random, never fused, never moved.</p>' +
    (list.length ? '<div class="col-grid">' + list.map((st) => tile(st, style)).join('') + '</div>' : '<p class="small">None yet.</p>') + '</section>';
}

export function render(app, param) {
  const f = parseFilter(param);
  const engine = app.engine();
  const sets = setsSummary(engine, app.ctx);
  const total = sets.reduce((a, s) => a + s.total, 0);
  const have = sets.reduce((a, s) => a + s.have, 0);
  const chip = (key, val, label) => '<button class="chip" data-f="' + key + ':' + val + '" aria-pressed="' + (String(f[key]) === String(val)) + '">' + esc(label) + '</button>';
  const sections = sets.filter((s) => f.set === 'all' || f.set === s.set).map((s) => setSection(app, s, f)).join('') +
    (f.set === 'all' || f.set === 'earned' ? earnedSection(app, f) : '');
  return topBar(app, { title: 'Collection' }) +
    '<div class="block"><div class="col-head"><span class="display num">' + Math.round((have / total) * 100) + '%</span><span class="lede">' + have + ' of ' + total + ' set cards · ' + engine.cards.length + ' copies</span></div></div>' +
    '<div class="block">' + styleSeg(app) + '</div>' +
    '<div class="block"><div class="chips">' + SET_FILTERS.map(([v, l]) => chip('set', v, l)).join('') + '</div>' +
    '<div class="chips" style="margin-top:8px">' + chip('print', 'all', 'Every print') + PRINTS.map((p) => chip('print', p, printWord(p))).join('') + chip('dupes', true, 'Duplicates') + '</div></div>' +
    sections;
}

export function bind(root, app, param) {
  const f = parseFilter(param);
  bindTop(root, app);
  bindGo(root, app);
  bindStyleSeg(root, app);
  root.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    const [key, val] = b.dataset.f.split(':');
    const next = key === 'dupes' ? { ...f, dupes: !f.dupes } : { ...f, [key]: val };
    history.replaceState(null, '', '#' + filterParam(next));
    app.rerender();
  }));
  root.querySelectorAll('[data-equip-set]').forEach((b) => b.addEventListener('click', () => {
    const set = b.dataset.equipSet;
    app.setPart('loadout', (l) => ({ ...l, title: 'title-' + set, frame: b.dataset.frame }));
    app.toast('Equipped. See it on Customise.');
  }));
}

