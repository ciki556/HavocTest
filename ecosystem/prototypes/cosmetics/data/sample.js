/* The sample account and the looks gallery (SAMPLE DATA, all made up).
   Maya is the same made-up person as in the drops mock. What she earned from cards (frames,
   titles, nameplate colours) is read from the drops mock: its own engine plays her sample
   season (../../drops/data/sample.js) and its unlocks() says what is unlocked. Nothing is
   copied by hand. Everything else here is invented for this prototype. */

import { buildSample, TODAY } from '../../drops/data/sample.js';
import { unlocks } from '../../drops/js/engine/drops-engine.js';
import { CATALOGUE as DROPS_CATALOGUE, SET_REWARDS } from '../../drops/data/catalogue.js';
import { RANKS } from '../../drops/js/rules.js';
import { ME } from '../../drops/data/people.js';
import { TITAN, serverGrant } from '../js/engine/unlocks.js';

export { TODAY };
/* Bump when the saved shape changes; an older saved sample then starts again. */
export const STATE_VERSION = 2;
export const PERSON = Object.freeze({ name: ME.name, handle: ME.handle, rank: ME.rank, initial: ME.name[0] });

const grant = (itemId, at, type, line) => ({ id: 'g-' + itemId, itemId, issuer: 'server', status: 'active', at, source: { type, line } });

/* Drops unlocks -> server grants (in the app the reward contract carries them). */
export function grantsFromDrops(dropsState) {
  const u = unlocks(dropsState, DROPS_CATALOGUE, SET_REWARDS, RANKS);
  const setLine = (from) => 'Earned: completed the ' + (from === 'season' ? 'Season 2027' : from[0].toUpperCase() + from.slice(1)) + ' card set';
  return [
    ...u.frames.map((f) => grant('frame-' + f.id, dropsState.today, 'card_set', setLine(f.from))),
    ...u.titles.map((t) => grant(t.id, dropsState.today, 'card_set', setLine(t.from))),
    ...u.banners.map((b) => grant(b.id, dropsState.today, 'mythic', 'Earned: a Mythic card')),
    ...u.nameplates.map((p) => grant(p.id, dropsState.today, 'rank_card', 'Earned: the ' + p.rank + ' Rank card')),
    /* "Also unlocked: Iron background" (cosmetics.md 12): each set gives its matching background */
    ...u.frames.filter((f) => f.id === 'iron' || f.id === 'linen').map((f) => grant('bg-' + f.id, dropsState.today, 'card_set', setLine(f.from)))
  ];
}

/* THE TITAN so far: two days done. The unlock screen adds the third. */
export function startTitan() {
  return { entries: [
    { date: '2027-03-15', kind: 'self-entered', amount: 20, adapted: true },
    { date: '2027-03-16', kind: 'logged', amount: 30 },
    { date: '2027-03-16', kind: 'rally', amount: 1 }
  ], defeated: false };
}

/* What the mock server already granted for those two days (the day-1 tier). */
export function startTitanGrants() {
  const t = startTitan();
  return serverGrant({ grants: [] }, TITAN, t.entries, t.defeated, '2027-03-16').fresh;
}

export function startState() {
  const drops = buildSample();
  return {
    version: STATE_VERSION,
    today: TODAY,
    account: { premium: 'none', purchasesPaused: false },
    grants: [
      ...grantsFromDrops(drops),
      grant('name-chalk', '2027-03-01', 'season_path', 'Earned: season path, step 4'),
      grant('badge-first-workout', '2027-01-04', 'achievement', 'Earned: first workout logged'),
      grant('badge-ten-workouts', '2027-02-03', 'achievement', 'Earned: 10 workouts logged'),
      grant('badge-rest-logged', '2027-01-05', 'achievement', 'Earned: a planned rest day logged'),
      grant('badge-four-weeks', '2027-01-31', 'achievement', 'Earned: 4 kept weeks in a row'),
      ...startTitanGrants()
    ],
    entitlements: [],
    purchases: [],
    loadout: { background: 'bg-iron', frame: 'frame-iron', title: 'title-lift', nameStyle: 'name-chalk', effect: null, plate: 'plate-gold' },
    pins: ['badge-first-workout', 'badge-ten-workouts', 'badge-four-weeks'],
    titan: startTitan(),
    seen: []
  };
}

/* Five finished looks for the side-by-side gallery. Each is a public view of a made-up person.
   owned lists what that person has; the renderer still checks it through the engine. */
export const LOOKS = Object.freeze([
  {
    id: 'fresh', label: 'Fresh start', note: 'New account. Starter items only. The free baseline already looks finished.',
    person: { name: 'Ines', handle: '@ines', rank: 'bronze', initial: 'I' },
    grants: [], buys: [], premium: 'none',
    loadout: { background: 'bg-starter-floor', frame: 'frame-plain', title: null, nameStyle: 'name-underline', effect: null, plate: null }, pins: []
  },
  {
    id: 'iron', label: 'Iron regular', note: 'Earned only: cards, a set title, achievements. Earned marks everywhere.',
    person: { name: 'Maya', handle: '@maya', rank: 'gold', initial: 'M' },
    grants: ['bg-iron', 'frame-iron', 'title-lift', 'plate-gold', 'name-chalk', 'badge-first-workout', 'badge-ten-workouts', 'badge-four-weeks'], buys: [], premium: 'none',
    loadout: { background: 'bg-iron', frame: 'frame-iron', title: 'title-lift', nameStyle: 'name-chalk', effect: null, plate: 'plate-gold' },
    pins: ['badge-first-workout', 'badge-ten-workouts', 'badge-four-weeks']
  },
  {
    id: 'titan', label: 'Titan Breaker', note: 'Boss event look: 3 days shown up, boss defeated. One animated layer.',
    person: { name: 'Kofi', handle: '@kofi', rank: 'platinum', initial: 'K' },
    grants: ['bg-titan-2027', 'frame-titan-2027', 'title-titan-breaker-2027', 'fx-ember', 'name-stencil', 'plate-platinum', 'badge-first-titan-day'], buys: [], premium: 'none',
    loadout: { background: 'bg-titan-2027', frame: 'frame-titan-2027', title: 'title-titan-breaker-2027', nameStyle: 'name-stencil', effect: 'fx-ember', plate: 'plate-platinum' },
    pins: ['badge-first-titan-day']
  },
  {
    id: 'olympian', label: 'Olympian', note: 'The rarest earned look: a Mythic banner, Summit frame, Olympian colour.',
    person: { name: 'Lena', handle: '@lena', rank: 'olympian', initial: 'L' },
    grants: ['banner-olympian', 'frame-summit', 'title-rank', 'plate-olympian', 'fx-sweep', 'badge-four-weeks'], buys: [], premium: 'none',
    loadout: { background: 'banner-olympian', frame: 'frame-summit', title: 'title-rank', nameStyle: 'name-plain', effect: 'fx-sweep', plate: 'plate-olympian' },
    pins: ['badge-four-weeks']
  },
  {
    id: 'night', label: 'Night Shift (bought)', note: 'A shop collection at Silver. No Earned marks on the paid items: you can tell.',
    person: { name: 'Theo', handle: '@theo', rank: 'silver', initial: 'T' },
    grants: ['plate-silver', 'badge-first-workout'], buys: ['bg-night-shift', 'frame-night-shift', 'name-offset', 'fx-offset-shift'], premium: 'none',
    loadout: { background: 'bg-night-shift', frame: 'frame-night-shift', title: null, nameStyle: 'name-offset', effect: 'fx-offset-shift', plate: 'plate-silver' },
    pins: ['badge-first-workout']
  }
]);

/* A look as an engine state, so the gallery goes through the same checks as your profile. */
export function lookState(look) {
  return {
    account: { premium: look.premium, purchasesPaused: false },
    grants: look.grants.map((id) => grant(id, '2027-03-01', 'sample', 'Earned (sample)')),
    entitlements: look.buys.map((id) => ({ ref: 'look-' + look.id + ':' + id, groupRef: 'look-' + look.id, itemId: id, source: 'mock-shop', status: 'active' })),
    loadout: look.loadout,
    pins: look.pins
  };
}
