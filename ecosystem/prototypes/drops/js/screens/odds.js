/* Odds sheet (rules 27 to 31), in plain words. One tap from the Vault and every sealed drop. */

import { esc } from '../ui.js';
import { oddsAsPercent } from '../engine/drops-engine.js';
import { RULES } from '../rules.js';
import { printWord } from '../subjects.js';
import { notches } from '../cards.js';
import { topBar, bindTop } from './common.js';

function table(title, line, rows) {
  return '<section class="block"><p class="eyebrow">' + esc(title) + '</p><p class="small">' + esc(line) + '</p><ul class="odds">' +
    rows.map((r) => '<li><span>' + esc(printWord(r.print)) + notches(r.print) + '</span><b class="num">' + (r.percent ? r.percent + '%' : 'never') + '</b></li>').join('') + '</ul></section>';
}

export function render(app) {
  return topBar(app, { title: 'Odds' }) +
    '<div class="block"><h2 class="display is-sm">Effort picks the card. Chance picks the print.</h2>' +
    '<p class="lede">What you did decides which card you get. Only how rare that copy is, its print, is left to chance.</p></div>' +
    table('Training and Habit drops', 'One a day at most.', oddsAsPercent(RULES.odds.day)) +
    table('Weekly drop', 'One extra when your week has 4 or more drop days.', oddsAsPercent(RULES.odds.week)) +
    '<section class="block"><p class="eyebrow">Guarantees</p><ul class="plain">' +
    '<li><b>The bar.</b> Every 10th drop is Rare or better. Any Rare or better starts the count again.</li>' +
    '<li><b>Legendary.</b> If 99 drops in a row have no Legendary, the 100th is Legendary.</li>' +
    '<li><b>First drop.</b> The first drop an account earns is Rare.</li></ul></section>' +
    '<section class="block"><p class="eyebrow">Never random</p><ul class="plain">' +
    '<li>Moment, Rank, Rival and Mythic cards are earned. Mythic cannot be rolled.</li>' +
    '<li>The card is fixed the moment you earn the drop. Opening it later, or closing the app, never changes it.</li>' +
    '<li>Nothing is for sale. No paid drops, no rerolls, no boosts. Cards have no cash value and cannot be moved between accounts.</li></ul></section>' +
    '<p class="block small">These are the prototype’s numbers (rules.js). In the app they come from one server setting.</p>';
}

export function bind(root, app) {
  bindTop(root, app);
}
