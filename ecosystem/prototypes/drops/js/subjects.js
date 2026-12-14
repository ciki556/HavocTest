/* What a card subject looks like to a person: name, set label, glyph, lore, big figure.
   Reads the sample catalogue. UI side only; the engine never needs names. */

import { LIFT, HABIT, SEASONS, MYTHICS, RANK_NAMES } from '../data/catalogue.js';
import { formatDay } from './engine/dates.js';
import { PRINT_INFO } from './rules.js';

export const RANK_IMG = (rank) => '../../../photos/ranks/' + rank + '.png';
export const LOGO = '../../../photos/havoc-logo.png';

const SET_LABEL = { lift: 'Lift', habit: 'Habit', season: 'Season', rank: 'Rank', moment: 'Moment', rival: 'Rival', mythic: 'Mythic' };

/* The default style for each kind (Drops verdict, rules 60 to 62). */
export const DEFAULT_STYLE = { lift: 'floodlight', habit: 'floodlight', season: 'floodlight', mythic: 'floodlight', moment: 'spec', rank: 'spec', rival: 'spec' };

function seasonSubject(id) {
  for (const season of Object.values(SEASONS)) {
    const s = season.subjects.find((x) => x.id === id);
    if (s) return s;
  }
  return null;
}

export function setLabel(set) {
  return SET_LABEL[set] || set;
}

export function printWord(print) {
  return (PRINT_INFO[print] || PRINT_INFO.common).word;
}

/* card: anything with { subject, set, season, extra } */
export function describe(card) {
  const { subject, set, extra } = card;
  if (set === 'lift' || set === 'habit') {
    const s = (set === 'lift' ? LIFT : HABIT).find((x) => x.id === subject) || { name: subject, lore: '' };
    return { name: s.name, short: s.name, glyph: subject, lore: s.lore, figure: s.name.slice(0, 2).toUpperCase(), sub: setLabel(set) + ' set' };
  }
  if (set === 'season') {
    const s = seasonSubject(subject) || { name: subject, no: 0, lore: '' };
    return { name: s.name, short: s.name, number: String(s.no).padStart(2, '0'), lore: s.lore, figure: String(s.no).padStart(2, '0'), sub: s.no + ' of 12' };
  }
  if (subject.startsWith('rank-')) {
    const rank = subject.slice(5);
    return { name: RANK_NAMES[rank], short: RANK_NAMES[rank], rank, img: RANK_IMG(rank), lore: 'Reached ' + RANK_NAMES[rank] + ' in Ranked. One card per rank a season.', figure: RANK_NAMES[rank], sub: 'Rank card' };
  }
  if (set === 'moment' && extra) {
    return {
      name: extra.exercise, short: extra.exercise, glyph: 'moment',
      lore: 'A new best, logged on the day. Bound to you. Never fused.',
      figure: fmtKg(extra.kg) + ' × ' + extra.reps, sub: 'e1RM ' + fmtKg(extra.e1rm) + ' kg', date: formatDay(extra.day)
    };
  }
  if (set === 'rival' && extra) {
    return {
      name: extra.you + ' v ' + extra.them, short: 'v ' + extra.them, glyph: 'rival', you: extra.you, them: extra.them,
      lore: 'A duel where both of you showed up. One card per friend a season.',
      figure: extra.scoreYou + '–' + extra.scoreThem, sub: 'Final score'
    };
  }
  if (set === 'mythic') {
    const id = subject.replace(/^mythic-/, '');
    const m = MYTHICS.find((x) => x.id === id) || { name: id, how: '' };
    return { name: m.name, short: m.name, glyph: 'moment', logo: true, lore: m.how, figure: m.name, sub: 'Earned only' };
  }
  return { name: subject, short: subject, glyph: 'moment', lore: '', figure: '', sub: '' };
}

export function fmtKg(kg) {
  return Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace(/\.0$/, '');
}

/* Where a card came from, in one plain line (Card detail back, rule 75.4). */
export function originLine(card) {
  const w = card.why || {};
  const day = formatDay(card.day || w.day || '');
  if (card.origin === 'fuse' || w.type === 'fuse') return 'Fused from 3 ' + printWord(w.from) + ', ' + day;
  if (card.origin === 'swap') return 'Swap (parked mock), ' + day;
  if (w.type === 'training') {
    const name = describe(card).name;
    return 'Training drop, ' + day + ', ' + name + ' had ' + w.sets + ' sets';
  }
  if (w.type === 'habit') return 'Habit drop, ' + day + ', logged ' + (w.tasks || []).join(', ');
  if (w.type === 'weekly') return 'Weekly drop, week of ' + formatDay(w.week) + ', ' + w.dropDays + ' drop days';
  if (w.type === 'moment') return 'Moment card, new best on ' + day;
  if (w.type === 'rank') return 'Rank card, reached ' + RANK_NAMES[w.rank] + ' on ' + day;
  if (w.type === 'rival') return 'Rival card, duel finished ' + day;
  if (w.type === 'mythic') return 'Mythic, earned ' + (day || 'this season');
  return day;
}

export function sourceName(kind) {
  return { training: 'Training drop', habit: 'Habit drop', weekly: 'Weekly drop', moment: 'Moment card', rank: 'Rank card', rival: 'Rival card', mythic: 'Mythic' }[kind] || kind;
}
