/* Sample people (SAMPLE DATA). Made-up first names only (Drops verdict, rule 74). */

export const ME = Object.freeze({
  id: 'u-maya', name: 'Maya', handle: '@maya', age: 24, accountDays: 96, placed: true,
  rank: 'gold', rp: 1258,
  /* The whole-person character, as the Progression engine (System 2) would hand it over in a
     character snapshot (havoc.character-snapshot/1). Shown read-only on the profile preview.
     Drops never change these and never read Stat Builder answers (rules 9 and 48). */
  character: {
    level: 14,
    stats: [
      { key: 'STR', name: 'Strength', domain: 'body', value: 58 },
      { key: 'END', name: 'Endurance', domain: 'body', value: 47 },
      { key: 'MOB', name: 'Mobility', domain: 'body', value: 39 },
      { key: 'AGI', name: 'Agility', domain: 'body', value: 44 },
      { key: 'REC', name: 'Recovery', domain: 'body', value: 61 },
      { key: 'DIS', name: 'Discipline', domain: 'life', value: 66 },
      { key: 'GRT', name: 'Grit', domain: 'life', value: 63 },
      { key: 'LOG', name: 'Logic', domain: 'life', value: 52 },
      { key: 'CHA', name: 'Charisma', domain: 'life', value: 41 },
      { key: 'CRE', name: 'Creativity', domain: 'life', value: 48 }
    ]
  }
});

/* Friends for the parked Swap screen. Their duplicates are sample stacks. */
export const FRIENDS = Object.freeze([
  {
    id: 'u-theo', name: 'Theo', rank: 'gold', isFriend: true,
    dupes: [
      { subject: 'carry', print: 'common', season: '2027', count: 3 },
      { subject: 'core', print: 'common', season: '2027', count: 2 },
      { subject: 'read', print: 'common', season: '2027', count: 2 },
      { subject: 'pull', print: 'rare', season: '2027', count: 2 }
    ]
  },
  {
    id: 'u-ines', name: 'Ines', rank: 'platinum', isFriend: true,
    dupes: [
      { subject: 'hinge', print: 'common', season: '2027', count: 4 },
      { subject: 'stretch', print: 'rare', season: '2027', count: 2 },
      { subject: 's27-04', print: 'rare', season: '2027', count: 2 }
    ]
  },
  {
    id: 'u-kofi', name: 'Kofi', rank: 'silver', isFriend: true,
    dupes: [
      { subject: 'press', print: 'common', season: '2027', count: 2 },
      { subject: 'meals', print: 'common', season: '2027', count: 3 }
    ]
  }
]);
