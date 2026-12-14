/* Compare looks: five finished profiles side by side, each at all three sizes.
   Each look is a made-up person's state, resolved through the same engine as your own
   profile (public view), so a look can only show what that person owns. */

import { profileCard } from '../profile.js';
import { LOOKS, lookState } from '../../data/sample.js';
import { DEFAULTS } from '../../data/items.js';
import { resolveLoadout, ownedEntry } from '../engine/entitlements.js';

function lookView(app, look) {
  const st = lookState(look);
  const r = resolveLoadout(st, app.catalogue, 'public', DEFAULTS);
  return { person: look.person, loadout: r.loadout, pins: r.pins, entryOf: (id) => ownedEntry(st, app.catalogue, id) };
}

export function render(app) {
  return app.topBar('Compare looks') +
    '<section class="k-title"><h1>Five looks</h1><p>Public views of made-up people. Swipe on a phone. Earned marks show where each piece came from.</p></section>' +
    '<div class="lk-row" role="list">' + LOOKS.map((look) => {
      const v = lookView(app, look);
      return '<article class="lk-col" role="listitem" aria-labelledby="lk-' + look.id + '"><h2 id="lk-' + look.id + '" class="lk-label">' + app.esc(look.label) + '</h2>' +
        profileCard(app.catalogue, v, { size: 'full', parts: true }) +
        '<p class="k-small lk-note">' + app.esc(look.note) + '</p>' +
        '<p class="eyebrow-k">Feed row</p>' + profileCard(app.catalogue, v, { size: 'row' }) +
        '<p class="eyebrow-k">Board</p>' + profileCard(app.catalogue, v, { size: 'tiny', pos: 4 }) + '</article>';
    }).join('') + '</div>' +
    '<p class="k-pad k-small cs-gap">Boards stay plain for everyone. Only the frame and the earned name colour show there.</p>';
}
