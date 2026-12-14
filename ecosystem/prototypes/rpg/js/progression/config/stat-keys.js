// System 2 (Progression): the one list of stats. Radar order is fixed.
// If the Stat Builder changes the list, only this file and progression-rules.js change
// (RPG verdict rule 10).

export const STATS = Object.freeze([
  { key: 'STR', name: 'Strength', domain: 'body' },
  { key: 'END', name: 'Endurance', domain: 'body' },
  { key: 'MOB', name: 'Mobility', domain: 'body' },
  { key: 'AGI', name: 'Agility', domain: 'body' },
  { key: 'REC', name: 'Recovery', domain: 'body' },
  { key: 'DIS', name: 'Discipline', domain: 'life' },
  { key: 'GRT', name: 'Grit', domain: 'life' },
  { key: 'LOG', name: 'Logic', domain: 'life' },
  { key: 'CHA', name: 'Charisma', domain: 'life' },
  { key: 'CRE', name: 'Creativity', domain: 'life' },
].map(Object.freeze));

export const STAT_KEYS = Object.freeze(STATS.map((s) => s.key));

/** Stats that only ever grow from self-ticked habits (snapshot source is fixed). */
export const HABIT_ONLY_STATS = Object.freeze(['LOG', 'CHA', 'CRE']);

export function statName(key) {
  const found = STATS.find((s) => s.key === key);
  return found ? found.name : key;
}
