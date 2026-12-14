/* The card catalogue (SAMPLE DATA). One sample season, "Season 2027".
   A subject is the thing on the card. A print is how rare that copy is (js/rules.js).
   Lore lines are flavour only: no health claims, no promises. */

export const LIFT = Object.freeze([
  { id: 'squat', name: 'Squat', lore: 'Sit down, stand up, with weight on your back. The oldest test in the room.' },
  { id: 'hinge', name: 'Hinge', lore: 'Hips back, bar close, stand tall. Deadlifts, swings and every pick-up off the floor.' },
  { id: 'press', name: 'Press', lore: 'Push it away from you. Bench, overhead, push-ups, dips.' },
  { id: 'pull', name: 'Pull', lore: 'Bring it to you. Rows, pull-ups, the back you never see in the mirror.' },
  { id: 'carry', name: 'Carry', lore: 'Pick it up and walk. Grip, trunk and patience, one step at a time.' },
  { id: 'core', name: 'Core', lore: 'Hold still while everything tries to move you. Planks, hangs, slow and steady.' }
]);

/* MOCK: the real list follows daily_task_list (rule 24). */
export const HABIT = Object.freeze([
  { id: 'sleep', name: 'Sleep', lore: 'The work you do with the lights off. Logged, not judged.' },
  { id: 'water', name: 'Water', lore: 'A glass, then another. The quietest habit on the list.' },
  { id: 'steps', name: 'Steps', lore: 'Out the door and back again. Every walk counts.' },
  { id: 'meals', name: 'Meals', lore: 'Sat down, ate, on purpose. Food logged without a fight.' },
  { id: 'stretch', name: 'Stretch', lore: 'Ten slow minutes. The day loosens its grip.' },
  { id: 'read', name: 'Read', lore: 'Pages, not feeds. The mind trains too.' }
]);

export const SEASONS = Object.freeze({
  2027: Object.freeze({
    id: '2027', name: 'Season 2027', from: '2027-01-04', to: '2028-01-02',
    subjects: Object.freeze([
      { id: 's27-01', no: 1, name: 'Cold Start', lore: 'January. The gym is full and the bar is cold.' },
      { id: 's27-02', no: 2, name: 'First Light', lore: 'The first morning you went before work.' },
      { id: 's27-03', no: 3, name: 'Long Night', lore: 'The late session nobody saw.' },
      { id: 's27-04', no: 4, name: 'Iron Rain', lore: 'Plates dropping somewhere in the back. Keep going.' },
      { id: 's27-05', no: 5, name: 'Steady Hand', lore: 'Same weight, cleaner reps. That is progress too.' },
      { id: 's27-06', no: 6, name: 'Open Road', lore: 'The week you walked everywhere.' },
      { id: 's27-07', no: 7, name: 'High Summer', lore: 'Doors open, fans on, chalk in the air.' },
      { id: 's27-08', no: 8, name: 'Heat Wave', lore: 'Short sessions, lots of water, still showed up.' },
      { id: 's27-09', no: 9, name: 'Second Wind', lore: 'Back after a break. The bar was waiting.' },
      { id: 's27-10', no: 10, name: 'Late Lamp', lore: 'One light on over the rack. Just you.' },
      { id: 's27-11', no: 11, name: 'Frost Line', lore: 'Dark at five. You went anyway, or you rested. Both count.' },
      { id: 's27-12', no: 12, name: 'Last Rep', lore: 'The final week of the year. Finish how you like.' }
    ])
  })
});

/* Earned-only card kinds and the accessories that sets, Mythics and ranks unlock (rules 43 to 45). */
export const MYTHICS = Object.freeze([
  { id: 'ever-present', name: 'Ever-Present', how: '150 drop days in one season. Rest and habit days count.', banner: 'Ever-Present' },
  { id: 'summit', name: 'Summit', how: 'Finish the season at Diamond or higher.', banner: 'Summit' },
  { id: 'full-season', name: 'Full Season', how: 'Own all 12 Season cards of one season, any print.', banner: 'Full Season' },
  { id: 'olympian', name: 'Olympian', how: 'Reach Olympian in a season.', banner: 'Olympian' }
]);

export const SET_REWARDS = Object.freeze({
  lift: { title: 'Full Rack', frame: 'iron', frameName: 'Iron' },
  habit: { title: 'Well Kept', frame: 'linen', frameName: 'Linen' },
  season: { title: 'Season 2027', frame: 'season-2027', frameName: 'Season 2027' },
  rank: { title: 'Universal', frame: 'summit', frameName: 'Summit' }
});

export const RANK_NAMES = Object.freeze({
  bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum', emerald: 'Emerald',
  diamond: 'Diamond', master: 'Master', grandmaster: 'Grandmaster', universal: 'Universal', olympian: 'Olympian'
});

/* Nameplate colours, one per rank card (rule 45). Flat colours, no gradients. */
export const NAMEPLATES = Object.freeze({
  bronze: '#C98A5B', silver: '#C9CDD6', gold: '#F2C45A', platinum: '#9FE3DA', emerald: '#4FD08B',
  diamond: '#8EC5FF', master: '#C59BFF', grandmaster: '#FF8A7A', universal: '#F3F1EC', olympian: '#FFD08A'
});

/* What the engine needs: one object, passed in, so tests can use their own catalogue. */
export const CATALOGUE = Object.freeze({ lift: LIFT, habit: HABIT, seasons: SEASONS });
