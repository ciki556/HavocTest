// Made-up people and guilds. Every name here is fake. Nothing comes from the real app.

export const YOU = Object.freeze({ name: 'You', guild: 'Iron Lantern', accountDays: 21, linked: true });

export const GUILDS = Object.freeze([
  { id: 'lantern', name: 'Iron Lantern', band: '3-9', members: [
    { name: 'Mira', days: 5, hits: 190 }, { name: 'Tomas', days: 4, hits: 150 }, { name: 'Ines', days: 3, hits: 120 },
    { name: 'Kofi', days: 2, hits: 60 }] },
  { id: 'oaks', name: 'Seven Oaks', band: '3-9', members: [
    { name: 'Lena', days: 5, hits: 160 }, { name: 'Ravi', days: 5, hits: 170 }, { name: 'Ada', days: 4, hits: 130 }] },
  { id: 'tide', name: 'Low Tide', band: '3-9', members: [
    { name: 'Noor', days: 3, hits: 90 }, { name: 'Pavel', days: 1, hits: 40 }, { name: 'Yuki', days: 2, hits: 70 },
    { name: 'Sam', days: 4, hits: 140 }, { name: 'Bea', days: 1, hits: 15 }] },
  { id: 'north', name: 'North Stair', band: '10-19', members: Array.from({ length: 12 }, (_, i) => ({
    name: `North ${i + 1}`, days: [5, 4, 3, 2, 5, 1, 3, 4, 2, 5, 3, 1][i], hits: [170, 120, 90, 50, 160, 20, 110, 140, 60, 165, 100, 30][i] })) },
  { id: 'ember', name: 'Ember Club', band: '10-19', members: Array.from({ length: 15 }, (_, i) => ({
    name: `Ember ${i + 1}`, days: [3, 3, 2, 4, 1, 5, 3, 2, 2, 4, 1, 3, 5, 2, 3][i], hits: [100, 90, 60, 150, 20, 160, 80, 40, 70, 130, 10, 95, 170, 55, 85][i] })) }
]);

// The event board: people. accountDays and linked decide who is counted (7+ days, linked to an email).
export const PEOPLE = Object.freeze([
  { name: 'Ada', guild: 'Seven Oaks', days: 4, accountDays: 90, linked: true },
  { name: 'Bea', guild: 'Low Tide', days: 1, accountDays: 40, linked: true },
  { name: 'Dario', guild: '', days: 3, accountDays: 3, linked: true },
  { name: 'Ines', guild: 'Iron Lantern', days: 3, accountDays: 60, linked: true },
  { name: 'Jonas', guild: '', days: 5, accountDays: 12, linked: false },
  { name: 'Kofi', guild: 'Iron Lantern', days: 2, accountDays: 25, linked: true },
  { name: 'Lena', guild: 'Seven Oaks', days: 5, accountDays: 120, linked: true },
  { name: 'Mira', guild: 'Iron Lantern', days: 5, accountDays: 200, linked: true },
  { name: 'Noor', guild: 'Low Tide', days: 3, accountDays: 33, linked: true },
  { name: 'Pavel', guild: 'Low Tide', days: 1, accountDays: 5, linked: true },
  { name: 'Ravi', guild: 'Seven Oaks', days: 5, accountDays: 80, linked: true },
  { name: 'Sam', guild: 'Low Tide', days: 4, accountDays: 70, linked: true },
  { name: 'Tomas', guild: 'Iron Lantern', days: 4, accountDays: 150, linked: true },
  { name: 'Yuki', guild: 'Low Tide', days: 2, accountDays: 18, linked: true }
]);

export const FRIENDS = Object.freeze(['Mira', 'Tomas', 'Noor', 'Ravi']);

// Who shows up in the "just hit the boss" feed.
export const FEED_NAMES = Object.freeze(PEOPLE.map((p) => ({ name: p.name, guild: p.guild })));
