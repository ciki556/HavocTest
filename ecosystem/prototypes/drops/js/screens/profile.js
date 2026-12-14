/* Your profile (framing, rule 65): the Vault opens from a row here and from the count on
   your face in the top bar. No new dock place. */

import { icon } from '../ui.js';
import { topBar, bindTop, bindGo, setsSummary } from './common.js';
import { profilePreview } from './profile-preview.js';
import { ME } from '../../data/people.js';

export function render(app) {
  const engine = app.engine();
  const n = app.sealedCount();
  const sets = setsSummary(engine, app.ctx);
  const have = sets.reduce((a, s) => a + s.have, 0);
  const total = sets.reduce((a, s) => a + s.total, 0);
  return topBar(app, { title: '', back: false }) +
    '<div class="block"><p class="eyebrow">Your profile</p><h2 class="display">' + ME.name + '</h2></div>' +
    '<div class="block">' + profilePreview(app, { stats: true }) + '</div>' +
    '<div class="block"><div class="rows">' +
    '<button class="row" data-go="vault"><span class="row-text"><b>Vault</b><span>' + (n ? n + ' sealed ' + (n === 1 ? 'drop' : 'drops') : 'Nothing sealed') + ' · ' + engine.cards.length + ' cards</span></span><span class="row-end">' + (n ? '<span class="badge is-you num">' + n + '</span>' : '') + icon('chev') + '</span></button>' +
    '<button class="row" data-go="collection"><span class="row-text"><b>Collection</b><span>' + have + ' of ' + total + ' set cards</span></span><span class="row-end">' + icon('chev') + '</span></button>' +
    '<button class="row" data-go="customise"><span class="row-text"><b>Customise</b><span>Frame, title, banner, nameplate, shelf</span></span><span class="row-end">' + icon('chev') + '</span></button>' +
    '</div></div>' +
    '<p class="block foot-note">The rest of the profile (streak, records, calendar) stays as it is in the app. This mockup only adds the Vault row and the count on your face.</p>';
}

export function bind(root, app) {
  bindTop(root, app);
  bindGo(root, app);
}
