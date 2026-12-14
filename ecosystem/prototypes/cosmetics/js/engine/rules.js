/* Every cosmetics number in one place (like drop_rules() in the drops mock).
   Sources: docs/v2/cosmetics.md, overridden by the Council verdict docs/council/v2-ecosystem.md
   (decisions 19 to 23 and the boss decisions). Pure data, no DOM. */

/* Council decision 21: five slots in v1. Badges are app achievements, pinned, never a slot. */
export const SLOTS = Object.freeze(['background', 'frame', 'title', 'nameStyle', 'effect']);

export const SLOT_NAMES = Object.freeze({
  background: 'Background', frame: 'Frame', title: 'Title', nameStyle: 'Name', effect: 'Effect', badge: 'Badge'
});

/* How an item can be got. Only 'earned' items can carry the Earned mark. */
export const ACQUIRE = Object.freeze(['starter', 'earned', 'shop', 'premium']);

/* These carry status, so money never touches them (cosmetics.md section 4). */
export const EARNED_ONLY_SLOTS = Object.freeze(['title', 'badge']);

export const RULES = Object.freeze({
  badgePins: 3,                 // up to 3 achievements on show
  minSinglePriceCents: 299,     // Council open decision 4: no single item under about $2.99
  refundEveryDays: 90,          // Council decision 23: one no-questions refund per 90 days
  archiveAfterDays: 365,        // a sold item moves to the Archive after its year
  lookDaysNeeded: 3,            // titles, frames and backgrounds need 3 days with a counted move
  currency: 'USD'
});

/* What each size shows (cosmetics.md section 3). Boards stay plain: frame, nameplate colour
   and the rank emblem only, so nothing paid but the frame, and no name style. */
export const SIZE_PARTS = Object.freeze({
  full: Object.freeze(['background', 'frame', 'title', 'nameStyle', 'effect', 'plate']),
  row: Object.freeze(['frame', 'nameStyle', 'plate']),
  tiny: Object.freeze(['frame', 'plate'])
});

/* The rule the shop shows on screen. Paid items never change any of these. */
export const NEVER_CHANGED = Object.freeze(['stats', 'RP', 'rank', 'streak', 'duels', 'drop odds', 'boss hits']);
