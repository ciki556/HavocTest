/* Drop history (rule 75.6): every drop, its source and its card, newest first, with
   "Report a problem" (rule 58). The report is simulated: nothing is sent. */

import { esc, icon } from '../ui.js';
import { renderCard, renderSealed } from '../cards.js';
import { history, formatDay } from '../engine/drops-engine.js';
import { describe, sourceName, printWord } from '../subjects.js';
import { topBar, bindTop, bindGo } from './common.js';

const THUMB = 56;

function rowHtml(app, d) {
  const engine = app.engine();
  const card = d.cardId ? engine.cards.find((c) => c.id === d.cardId) : null;
  const style = app.store.get().prefs.style;
  const info = describe(d.card);
  let thumb;
  let line;
  let go = '';
  if (d.status === 'withdrawn') {
    thumb = '<div class="hist-x">' + renderSealed(d, { width: THUMB }) + '</div>';
    line = 'Withdrawn: the sets or tasks behind it were removed';
  } else if (d.status === 'sealed') {
    thumb = renderSealed(d, { width: THUMB });
    line = 'Sealed · waiting in your Vault';
    go = 'open/' + d.id;
  } else {
    thumb = renderCard(card || { ...d.card }, { style, width: THUMB });
    line = info.name + ' · ' + printWord(d.card.print) + (card ? '' : ' · since fused');
    go = card ? 'card/' + card.id : '';
  }
  const forced = d.forced === 'bar' ? ' · the bar' : d.forced === 'first' ? ' · first drop' : d.forced === 'guarantee' ? ' · the guarantee' : '';
  return '<li><button class="row hist-row"' + (go ? ' data-go="' + go + '"' : ' disabled') + '>' + thumb +
    '<span class="row-text"><b>' + esc(sourceName(d.kind)) + '</b><span>' + esc(line) + '</span><span>' + formatDay(d.day) + esc(forced) + '</span></span>' +
    (go ? '<span class="row-end">' + icon('chev') + '</span>' : '') + '</button></li>';
}

export function render(app) {
  const list = history(app.engine());
  return topBar(app, { title: 'Drop history' }) +
    '<div class="block"><div class="rows"><button class="row" data-report><span class="row-text"><b>Report a problem</b><span>A drop missing or wrong? Uses the app’s report form.</span></span><span class="row-end">' + icon('chev') + '</span></button></div></div>' +
    '<div class="block"><p class="eyebrow is-muted">' + list.length + ' drops, newest first</p><ul class="rows">' + list.map((d) => rowHtml(app, d)).join('') + '</ul></div>';
}

function openReport(app) {
  const options = history(app.engine()).slice(0, 20).map((d) => '<option value="' + d.id + '">' + esc(sourceName(d.kind) + ', ' + formatDay(d.day)) + '</option>').join('');
  app.sheet('<h2>Report a problem</h2><p>In the app this opens the existing report form. Here it is simulated: nothing is sent.</p>' +
    '<label class="field"><span>Which drop</span><select data-which><option value="">A drop that is missing</option>' + options + '</select></label>' +
    '<label class="field"><span>What happened</span><textarea data-what rows="3" maxlength="500" placeholder="For example: I trained on 12/01 but got no drop."></textarea></label>' +
    '<div class="btn-row"><button class="btn is-ghost" data-close>Cancel</button><button class="btn is-primary" data-send>Send (simulated)</button></div>',
  (el) => el.querySelector('[data-send]').addEventListener('click', () => {
    const what = el.querySelector('[data-what]').value.trim();
    if (what.length < 5) { app.toast('Say a few words about what happened.'); return; }
    app.closeSheet();
    app.toast('Simulated. Nothing was sent.');
  }), 'Report a problem');
}

export function bind(root, app) {
  bindTop(root, app);
  bindGo(root, app);
  root.querySelector('[data-report]').addEventListener('click', () => openReport(app));
}
