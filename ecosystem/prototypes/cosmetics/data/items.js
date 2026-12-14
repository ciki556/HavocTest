/* The cosmetics catalogue (SAMPLE DATA, made up). Pure data, no DOM.
   Frames, set titles, Mythic banners and nameplate colours already exist in the drops mock.
   They are READ from ../../drops/data/catalogue.js and turned into items here, never copied.
   Only the new items (backgrounds, name styles, effects, shop and Premium looks, badges) are
   written out below.

   family:  floodlight = earned art (lamp scenes)   studio = paid art (flat, two inks, no lamp)
   acquire: starter | earned | shop | premium (rules.js ACQUIRE)
   art:     what the renderer draws (js/profile.js). Nothing here has stats or effects. */

import { SET_REWARDS, MYTHICS, NAMEPLATES, RANK_NAMES } from '../../drops/data/catalogue.js';
import { RANKS } from '../../drops/js/rules.js';

const SET_HOW = { lift: 'Complete the Lift card set', habit: 'Complete the Habit card set', season: 'Complete the Season 2027 card set', rank: 'Complete the Rank card set' };

/* From drops: one frame and one title per card set. */
const dropFrames = Object.entries(SET_REWARDS).map(([set, r]) => ({
  id: 'frame-' + r.frame, slot: 'frame', name: r.frameName, family: 'floodlight', acquire: 'earned',
  how: SET_HOW[set], art: { frame: r.frame }, from: 'drops'
}));
const dropTitles = Object.entries(SET_REWARDS).map(([set, r]) => ({
  id: 'title-' + set, slot: 'title', name: r.title, family: 'floodlight', acquire: 'earned', how: SET_HOW[set], from: 'drops'
}));
/* From drops: each Mythic card gives a banner. Here a banner is a background. */
const dropBanners = MYTHICS.map((m) => ({
  id: 'banner-' + m.id, slot: 'background', name: m.banner + ' banner', family: 'floodlight', acquire: 'earned',
  how: m.how, art: { banner: 'banner-' + m.id }, from: 'drops'
}));
/* From drops: each Rank card gives a nameplate colour. It sits inside the Name slot. */
const dropPlates = RANKS.map((rank) => ({
  id: 'plate-' + rank, slot: 'plate', name: RANK_NAMES[rank] + ' colour', family: 'floodlight', acquire: 'earned',
  how: 'Get your ' + RANK_NAMES[rank] + ' Rank card', art: { colour: NAMEPLATES[rank] }, from: 'drops'
}));

const scene = (prop, tone, lx, dim) => ({ scene: { prop, tone, lx, dim } });

const NEW_ITEMS = [
  /* starter: everyone has these, so a new profile already looks finished */
  { id: 'bg-starter-floor', slot: 'background', name: 'Open floor', family: 'floodlight', acquire: 'starter', how: 'Everyone starts with it', art: scene('floorbar', 'amber', 200, 0.35) },
  { id: 'bg-starter-night', slot: 'background', name: 'Night', family: 'floodlight', acquire: 'starter', how: 'Everyone starts with it', art: { plain: 'night' } },
  { id: 'frame-plain', slot: 'frame', name: 'Plain', family: 'floodlight', acquire: 'starter', how: 'Everyone starts with it', art: { frame: 'plain' } },
  { id: 'name-plain', slot: 'nameStyle', name: 'Plain', family: 'floodlight', acquire: 'starter', how: 'Everyone starts with it', art: { name: 'plain' } },
  { id: 'name-underline', slot: 'nameStyle', name: 'Underline mark', family: 'floodlight', acquire: 'starter', how: 'Everyone starts with it', art: { name: 'underline' } },

  /* earned: Floodlight art */
  { id: 'bg-iron', slot: 'background', name: 'Iron room', family: 'floodlight', acquire: 'earned', how: 'Complete the Lift card set', art: scene('rack', 'amber', 210, 0) },
  { id: 'bg-linen', slot: 'background', name: 'Linen mat', family: 'floodlight', acquire: 'earned', how: 'Complete the Habit card set', art: scene('mat', 'amber', 170, 0.1) },
  { id: 'bg-season-2027', slot: 'background', name: 'Season 2027', family: 'floodlight', acquire: 'earned', how: 'Season path, step 8', art: scene('plates', 'amber', 240, 0) },
  { id: 'bg-titan-2027', slot: 'background', name: 'Titan 2027', family: 'floodlight', acquire: 'earned', how: 'THE TITAN: 3 days with a counted move', art: scene('pullup', 'cold', 195, 0) },
  { id: 'frame-titan-2027', slot: 'frame', name: 'Titan 2027', family: 'floodlight', acquire: 'earned', how: 'THE TITAN: 3 days with a counted move', art: { frame: 'titan' } },
  { id: 'title-path-walker-2027', slot: 'title', name: 'Path Walker 2027', family: 'floodlight', acquire: 'earned', how: 'Finish the free season path' },
  { id: 'title-titan-breaker-2027', slot: 'title', name: 'Titan Breaker 2027', family: 'floodlight', acquire: 'earned', how: 'THE TITAN defeated, and you took part on 3 days' },
  { id: 'title-war-weeks', slot: 'title', name: 'Kept 10 war weeks', family: 'floodlight', acquire: 'earned', how: 'Your guild keeps 10 war weeks' },
  { id: 'name-stencil', slot: 'nameStyle', name: 'Stencil', family: 'floodlight', acquire: 'earned', how: 'THE TITAN: 1 day with a counted move', art: { name: 'stencil' } },
  { id: 'name-chalk', slot: 'nameStyle', name: 'Chalk', family: 'floodlight', acquire: 'earned', how: 'Season path, step 4', art: { name: 'chalk' } },
  { id: 'name-lens', slot: 'nameStyle', name: 'Lens line', family: 'floodlight', acquire: 'earned', how: 'One camera-counted day in a boss event. It is a look only: never more hits', art: { name: 'lens' } },
  { id: 'fx-ember', slot: 'effect', name: 'Ember drift', family: 'floodlight', acquire: 'earned', how: 'THE TITAN defeated, and you took part on 3 days', art: { effect: 'ember' }, animated: true },
  { id: 'fx-sweep', slot: 'effect', name: 'Floodlight sweep', family: 'floodlight', acquire: 'earned', how: 'Reach Diamond at your season peak', art: { effect: 'sweep' }, animated: true },

  /* badges: app achievements, pinned (3 at most), never sold */
  { id: 'badge-first-workout', slot: 'badge', name: 'First workout', family: 'floodlight', acquire: 'earned', how: 'Log your first workout', art: { icon: 'barbell' } },
  { id: 'badge-ten-workouts', slot: 'badge', name: '10 workouts', family: 'floodlight', acquire: 'earned', how: 'Log 10 workouts', art: { icon: 'medal' } },
  { id: 'badge-rest-logged', slot: 'badge', name: 'Rest day kept', family: 'floodlight', acquire: 'earned', how: 'Log a planned rest day', art: { icon: 'moon' } },
  { id: 'badge-four-weeks', slot: 'badge', name: '4 kept weeks', family: 'floodlight', acquire: 'earned', how: 'Keep 4 weeks in a row', art: { icon: 'flame' } },
  { id: 'badge-first-titan-day', slot: 'badge', name: 'Titan day 1', family: 'floodlight', acquire: 'earned', how: 'THE TITAN: 1 day with a counted move', art: { icon: 'shield' } },

  /* shop (MOCK): Studio art. Buy once, own forever, never random */
  { id: 'bg-night-shift', slot: 'background', name: 'Night Shift', family: 'studio', acquire: 'shop', collection: 'col-night-shift', since: '2027-01-04', price: 299, art: { studio: 'halftone' } },
  { id: 'frame-night-shift', slot: 'frame', name: 'Night Shift', family: 'studio', acquire: 'shop', collection: 'col-night-shift', since: '2027-01-04', price: 299, art: { frame: 'night-shift' } },
  { id: 'name-offset', slot: 'nameStyle', name: 'Offset print', family: 'studio', acquire: 'shop', collection: 'col-night-shift', since: '2027-01-04', price: 299, art: { name: 'offset' } },
  { id: 'fx-offset-shift', slot: 'effect', name: 'Offset shift', family: 'studio', acquire: 'shop', collection: 'col-night-shift', since: '2027-01-04', price: 299, art: { effect: 'shift' }, animated: true },
  { id: 'bg-paper-route', slot: 'background', name: 'Paper Route', family: 'studio', acquire: 'shop', collection: 'col-paper-route', since: '2027-02-15', price: 299, art: { studio: 'stripes' } },
  { id: 'frame-paper-route', slot: 'frame', name: 'Paper Route', family: 'studio', acquire: 'shop', collection: 'col-paper-route', since: '2027-02-15', price: 299, art: { frame: 'paper' } },
  { id: 'name-cutout', slot: 'nameStyle', name: 'Cut-out', family: 'studio', acquire: 'shop', collection: 'col-paper-route', since: '2027-02-15', price: 299, art: { name: 'cutout' } },
  { id: 'bg-concrete', slot: 'background', name: 'Concrete', family: 'studio', acquire: 'shop', collection: 'col-concrete-2026', since: '2026-01-12', price: 299, art: { studio: 'grid' } },
  { id: 'frame-concrete', slot: 'frame', name: 'Concrete', family: 'studio', acquire: 'shop', collection: 'col-concrete-2026', since: '2026-01-12', price: 299, art: { frame: 'concrete' } },
  { id: 'name-block', slot: 'nameStyle', name: 'Block', family: 'studio', acquire: 'shop', collection: 'col-concrete-2026', since: '2026-01-12', price: 299, art: { name: 'block' } },

  /* Premium (part of the subscription, no extra price) */
  { id: 'bg-dusk', slot: 'background', name: 'Dusk split', family: 'studio', acquire: 'premium', how: 'Included with Premium', art: { studio: 'split' } },
  { id: 'frame-brass', slot: 'frame', name: 'Brass', family: 'studio', acquire: 'premium', how: 'Included with Premium', art: { frame: 'brass' } },
  { id: 'frame-two-line', slot: 'frame', name: 'Two line', family: 'studio', acquire: 'premium', how: 'Included with Premium', art: { frame: 'two-line' } },
  { id: 'fx-pulse', slot: 'effect', name: 'Slow pulse', family: 'studio', acquire: 'premium', how: 'Included with Premium', art: { effect: 'pulse' }, animated: true }
];

export const ITEMS = Object.freeze([...NEW_ITEMS, ...dropFrames, ...dropTitles, ...dropBanners, ...dropPlates].map((i) => Object.freeze(i)));

/* Collections: a bundle of shop items for one price (bundles preferred, Council open decision 4). */
export const COLLECTIONS = Object.freeze([
  { id: 'col-night-shift', name: 'Night Shift 2027', since: '2027-01-04', price: 699, items: ['bg-night-shift', 'frame-night-shift', 'name-offset', 'fx-offset-shift'] },
  { id: 'col-paper-route', name: 'Paper Route 2027', since: '2027-02-15', price: 599, items: ['bg-paper-route', 'frame-paper-route', 'name-cutout'] },
  { id: 'col-concrete-2026', name: 'Concrete 2026', since: '2026-01-12', price: 599, items: ['bg-concrete', 'frame-concrete', 'name-block'] }
].map((c) => Object.freeze(c)));

export const CATALOGUE = Object.freeze({ items: ITEMS, collections: COLLECTIONS });

/* What a profile wears when a part is empty or cannot be worn. All starter items. */
export const DEFAULTS = Object.freeze({
  background: 'bg-starter-floor', frame: 'frame-plain', title: null, nameStyle: 'name-plain', effect: null, plate: null
});
