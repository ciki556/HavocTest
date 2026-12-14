// System 3 (Ecosystem): every number the Ecosystem engine uses (RPG verdict sections E, F, G, J).
// Plain data. Nothing here pays RP or stat growth.

export const RULES_VERSION = '1.0.0';

export const GUILD = Object.freeze({
  minMembers: 3,
  maxMembers: 30,
  crewMax: 4,                       // 3 or 4 friends is a crew: same rules
  roles: Object.freeze(['leader', 'officer', 'member']),
  joinTypes: Object.freeze(['open', 'request', 'invite']),
  leaveCooldownDays: 7,
  createAccountDays: 14,
  minAgeOpen: 16,                   // under 16 or no age: invite-only guilds through a friend
  nameMin: 3,
  nameMax: 24,
  mottoMax: 80,
  bannerShapes: 12,
  bannerColours: Object.freeze(['amber', 'blue']),
  kicksPerWeek: 3,
  kickRejoinDays: 7,
  leaderIdleDays: 14,
  objectiveShare: 0.7,              // 70% of the counted roster keeps their week
  bannerPieceAt: Object.freeze([1, 4, 12, 26, 52]),
});

// Who may do what. The leader never sees who reported (rule 36).
export const PERMISSIONS = Object.freeze({
  leader: Object.freeze(['edit_branding', 'set_join_type', 'promote', 'demote', 'kick', 'accept_requests', 'invite', 'toggle_wars', 'opt_up_band', 'nudge', 'leave']),
  officer: Object.freeze(['accept_requests', 'invite', 'kick', 'nudge', 'leave']),
  member: Object.freeze(['invite', 'nudge', 'leave']),
});

export const BANNER_PIECES = Object.freeze([
  { at: 1, id: 'trim', name: 'Edge trim' },
  { at: 4, id: 'studs', name: 'Corner studs' },
  { at: 12, id: 'stripe', name: 'Floodlight stripe' },
  { at: 26, id: 'laurel', name: 'Laurel' },
  { at: 52, id: 'crown', name: 'Year crown' },
].map(Object.freeze));

export const WAR = Object.freeze({
  settleDay: 1,                     // Monday
  settleHourUtc: 12,                // when every time zone has finished Sunday
  newAccountDays: 7,                // not counted under this
  minCounted: 3,
  showingUp: 50,
  beatingUsual: 50,
  ratioLow: 0.95,
  ratioMid: 1.0,
  ratioHigh: 1.05,
  neutralScore: 25,                 // under 3 weeks of lift history, or no weighted sets
  minHistoryWeeks: 3,
  baselineWeeks: 4,
  bestStretchShare: 0.8,
  bands: Object.freeze([Object.freeze([3, 9]), Object.freeze([10, 19]), Object.freeze([20, 30])]),
  rematchBlockWeeks: 4,
  pairingMinGuilds: 4,              // real pairing in a band only with 4+ guilds that had 3+ counted
  shadowStart: 50,
  shadowWeeks: 4,
  drawWithin: 1,
  voidFlaggedShare: 0.5,
  nudgesPerSenderPerWeek: 1,
  honours: Object.freeze([10, 25, 50]),
});

export const BOARDS = Object.freeze({
  tabs: Object.freeze(['friends', 'guild', 'region', 'global', 'guilds']),
  globalSize: 100,
  countryChangeTakesEffect: 'next season',
});
