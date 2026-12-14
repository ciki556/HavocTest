// SIMULATED DATA. Nothing here is real. A fixed random seed makes every load the same.
// Builds people, guild rosters and havoc.activity-event/1 events (source.system "mock",
// verification "simulated"), the way the app's activity layer would on the server.

export const SIM = Object.freeze({
  now: '2027-02-18T18:40:00.000Z',          // simulated clock: a Thursday evening
  weekStart: '2027-02-15',                  // the live war week (Monday)
  seasonId: '2027',
  seasonStart: '2027-01-04',                // Ranked season: Monday of ISO week 1
  historyWeeks: Object.freeze(['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08']),
  meId: 'u_sample_01',
});

const COUNTRIES = Object.freeze([
  { country: 'Canada', tz: 'America/Toronto', first: ['Maya', 'Liam', 'Noor', 'Owen', 'Chloe', 'Ethan'], last: 'TBLMCR' },
  { country: 'Brazil', tz: 'America/Sao_Paulo', first: ['Ana', 'Thiago', 'Beatriz', 'Rafael', 'Larissa', 'Caio'], last: 'SOFLAM' },
  { country: 'Nigeria', tz: 'Africa/Lagos', first: ['Chidi', 'Amaka', 'Tunde', 'Ifeoma', 'Kelechi', 'Zainab'], last: 'OAEBNU' },
  { country: 'India', tz: 'Asia/Kolkata', first: ['Priya', 'Arjun', 'Kavya', 'Rohan', 'Isha', 'Vikram'], last: 'RSKPMN' },
  { country: 'Japan', tz: 'Asia/Tokyo', first: ['Kenji', 'Yui', 'Haruto', 'Aoi', 'Ren', 'Sakura'], last: 'MTSKNY' },
  { country: 'United States', tz: 'America/Chicago', first: ['Jordan', 'Aaliyah', 'Marcus', 'Emily', 'Diego', 'Hannah'], last: 'WJBGHD' },
  { country: 'Mexico', tz: 'America/Mexico_City', first: ['Sofía', 'Mateo', 'Valeria', 'Emilio', 'Ximena', 'Andrés'], last: 'GHRLMV' },
  { country: 'Poland', tz: 'Europe/Warsaw', first: ['Zofia', 'Jakub', 'Maja', 'Kacper', 'Lena', 'Szymon'], last: 'NKWZLD' },
  { country: 'Spain', tz: 'Europe/Madrid', first: ['Lucía', 'Pablo', 'Carmen', 'Álvaro', 'Irene', 'Hugo'], last: 'GMFRSD' },
  { country: 'Australia', tz: 'Australia/Sydney', first: ['Ruby', 'Jack', 'Isla', 'Cooper', 'Matilda', 'Lachlan'], last: 'SWTHMB' },
  { country: 'Philippines', tz: 'Asia/Manila', first: ['Andrea', 'Paolo', 'Bea', 'Miguel', 'Joy', 'Rico'], last: 'SRCDGV' },
  { country: 'Kenya', tz: 'Africa/Nairobi', first: ['Wanjiru', 'Otieno', 'Akinyi', 'Kamau', 'Njeri', 'Baraka'], last: 'MOKWNA' },
  { country: 'Türkiye', tz: 'Europe/Istanbul', first: ['Elif', 'Emir', 'Zeynep', 'Yusuf', 'Defne', 'Kerem'], last: 'YKDASÇ' },
  { country: 'South Korea', tz: 'Asia/Seoul', first: ['Minji', 'Jiho', 'Seoyeon', 'Doyun', 'Hana', 'Joon'], last: 'KLPCJY' },
  { country: 'Germany', tz: 'Europe/Berlin', first: ['Lea', 'Jonas', 'Mila', 'Felix', 'Emma', 'Paul'], last: 'SMWBHK' },
  { country: 'Egypt', tz: 'Africa/Cairo', first: ['Nour', 'Omar', 'Salma', 'Youssef', 'Farida', 'Karim'], last: 'HMASEF' },
].map(Object.freeze));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY_MS = 86400000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const r1 = (n) => Math.round(n * 10) / 10;

// The 12 guilds of the "Busy" world. The first three of LAUNCH make the "Launch week" world.
export const GUILD_SPECS = Object.freeze([
  { id: 'g_lantern', name: 'Iron Lantern', motto: 'Two sessions. Every week. No speeches.', size: 9, joinType: 'open', shape: 0, colour: 'amber', country: 'Canada', keptBefore: 14 },
  { id: 'g_night', name: 'Night Shift', motto: 'We train after the late shift.', size: 4, joinType: 'invite', shape: 5, colour: 'blue', country: 'Nigeria', keptBefore: 3 },
  { id: 'g_kettle', name: 'Kettle Club', motto: 'Bells, bands and good company.', size: 6, joinType: 'open', shape: 3, colour: 'amber', country: 'Poland', keptBefore: 7 },
  { id: 'g_dawn', name: 'Dawn Patrol', motto: 'Done before the city wakes up.', size: 8, joinType: 'request', shape: 8, colour: 'blue', country: 'Australia', keptBefore: 22 },
  { id: 'g_tiny', name: 'Small Plates', motto: 'Three friends, one rule: show up.', size: 3, joinType: 'invite', shape: 10, colour: 'amber', country: 'Philippines', keptBefore: 0 },
  { id: 'g_north', name: 'Northline', motto: 'Steady beats loud.', size: 12, joinType: 'open', shape: 1, colour: 'blue', country: 'Canada', keptBefore: 30 },
  { id: 'g_saudade', name: 'Saudade Barbell', motto: 'Miss a week, never two.', size: 15, joinType: 'request', shape: 6, colour: 'amber', country: 'Brazil', keptBefore: 41 },
  { id: 'g_lagos', name: 'Mainland Movers', motto: 'Traffic is cardio. Lifting is the rest.', size: 18, joinType: 'open', shape: 4, colour: 'amber', country: 'Nigeria', keptBefore: 18 },
  { id: 'g_harbour', name: 'Harbour Grit', motto: 'Cold mornings, warm sets.', size: 11, joinType: 'request', shape: 9, colour: 'blue', country: 'Australia', keptBefore: 9 },
  { id: 'g_flood', name: 'Floodlight FC', motto: 'Lights on. Everyone counts.', size: 22, joinType: 'open', shape: 2, colour: 'amber', country: 'United States', keptBefore: 26 },
  { id: 'g_monsoon', name: 'Monsoon Iron', motto: 'Rain or shine, the plan holds.', size: 26, joinType: 'request', shape: 7, colour: 'blue', country: 'India', keptBefore: 33 },
  { id: 'g_atlas', name: 'Atlas Union', motto: 'Thirty people, one weekly goal.', size: 30, joinType: 'open', shape: 11, colour: 'blue', country: 'Germany', keptBefore: 52 },
].map(Object.freeze));

export const LAUNCH_GUILDS = Object.freeze(['g_lantern', 'g_north', 'g_flood']);

// The person using the prototype. Their seed comes from the sample assessment (contracts/examples).
export const ME = Object.freeze({
  id: SIM.meId, name: 'Alex Moreau', initials: 'AM', country: 'Canada', tz: 'America/Toronto',
  accountCreated: '2026-05-11T15:20:00Z', ageBand: '16+', placed: true, rp: 612, showRecords: true,
  planDays: 3, tracks: Object.freeze(['sleep', 'mobility10', 'puzzle15']), muted: false,
});

// Alex's eight closed weeks, written by hand so the sheet tells a clear story:
// steady, a missed week over the holidays, a comeback, a saver week, then a run.
const ME_WEEKS = Object.freeze([
  { q: 3, sets: 38, big: 22, e1: 112, idx: 241, done: 3, rest: 4, ticks: { sleep: 5, mobility10: 4, puzzle15: 2 } },
  { q: 1, sets: 11, big: 6, e1: null, idx: 120, done: 1, rest: 6, ticks: { sleep: 3, mobility10: 1, puzzle15: 4 } },
  { q: 3, sets: 40, big: 24, e1: 114, idx: 246, done: 3, rest: 4, ticks: { sleep: 6, mobility10: 4, puzzle15: 4 } },
  { q: 2, sets: 27, big: 16, e1: 115, idx: 244, done: 2, rest: 5, ticks: { sleep: 4, mobility10: 2, puzzle15: 5 }, saver: true },
  { q: 3, sets: 41, big: 26, e1: 117, idx: 252, done: 3, rest: 4, ticks: { sleep: 6, mobility10: 5, puzzle15: 3 } },
  { q: 3, sets: 39, big: 24, e1: 118, idx: 255, done: 3, rest: 4, ticks: { sleep: 5, mobility10: 4, puzzle15: 4 } },
  { q: 4, sets: 44, big: 27, e1: 119, idx: 258, done: 3, rest: 3, ticks: { sleep: 6, mobility10: 4, puzzle15: 1 } },
  { q: 3, sets: 42, big: 25, e1: 121, idx: 262, done: 3, rest: 4, ticks: { sleep: 5, mobility10: 6, puzzle15: 4 } },
]);

// Alex this week so far (Mon to Thu). Plan days: Mon, Wed, Fri. Today (Thu) is a rest day.
export const ME_THIS_WEEK = Object.freeze({
  days: Object.freeze([
    { day: '2027-02-15', sets: 14, bigLiftSets: 9, planned: true, ticks: ['sleep', 'water', 'mobility10'] },
    { day: '2027-02-16', sets: 0, bigLiftSets: 0, planned: false, ticks: ['sleep', 'puzzle15'] },
    { day: '2027-02-17', sets: 13, bigLiftSets: 8, planned: true, ticks: ['sleep', 'water', 'mobility10', 'puzzle15'] },
    { day: '2027-02-18', sets: 0, bigLiftSets: 0, planned: false, ticks: ['sleep'] },
  ]),
  planDayList: Object.freeze(['2027-02-15', '2027-02-17', '2027-02-19']),
  idx: 266,
  liftBestBeaten: true,
});

// A later Stat Builder run, shown only as a blue ghost outline for comparison (rule 13).
export const ME_LATER_RUN = Object.freeze({ completedAt: '2027-02-08T19:10:00Z', stats: Object.freeze({ STR: 57, END: 64, MOB: 47, AGI: 55, REC: 62, DIS: 74, GRT: 63, LOG: 55, CHA: 54, CRE: 50 }) });

export function weekClosedEvent(userId, weekStart, data) {
  return {
    schema: 'havoc.activity-event/1',
    eventId: `week_closed:${userId}:${weekStart}`,
    type: 'week_closed',
    userId,
    day: addDays(weekStart, 6),
    occurredAt: `${addDays(weekStart, 7)}T12:00:00Z`,
    source: { system: 'mock', table: 'weekly_activity', ref: weekStart },
    verification: 'simulated',
    data,
  };
}

function meEvents() {
  return SIM.historyWeeks.map((weekStart, i) => {
    const w = ME_WEEKS[i];
    return weekClosedEvent(ME.id, weekStart, {
      weekStart, qualifyingWorkouts: w.q, sets: w.sets, bigLiftSets: w.big, bigLiftE1rmBest: w.e1, bigLiftIndex: w.idx,
      planDays: ME.planDays, planDaysDone: w.done, restDays: w.rest, habitTicks: { water: 5, ...w.ticks },
      saverUsed: Boolean(w.saver), onHoliday: false, kept: w.q >= 2,
    });
  });
}

/** One generated person and their eight weeks. */
function makePerson(rng, id, spec, opts) {
  const pick = (xs) => xs[Math.floor(rng() * xs.length)];
  const first = pick(spec.first);
  const lastInitial = spec.last[Math.floor(rng() * spec.last.length)];
  const ageDays = opts.newAccount ? 2 + Math.floor(rng() * 4) : 20 + Math.floor(rng() * 500);
  const accountCreated = new Date(Date.parse(SIM.now) - ageDays * DAY_MS).toISOString();
  const placed = ageDays >= 7 && rng() > 0.06;
  const reliability = 0.35 + rng() * 0.6;
  const planDays = 2 + Math.floor(rng() * 4);
  const liftBase = 140 + Math.floor(rng() * 320);
  const trend = (rng() - 0.35) * 0.012;
  const habits = ['sleep', 'mobility10', 'balance10', 'cardio20', 'puzzle15', 'talk_new', 'make15'];
  const tracks = habits.filter(() => rng() < 0.3).slice(0, 3);
  const scores = ['STR', 'END', 'MOB', 'AGI', 'REC', 'DIS', 'GRT', 'LOG', 'CHA', 'CRE'];
  const seedStats = Object.fromEntries(scores.map((k) => {
    const unrated = rng() < 0.12;
    return [k, { score: unrated ? null : 25 + Math.floor(rng() * 55), confidence: unrated ? 'thin' : pick(['solid', 'solid', 'okay']) }];
  }));
  const kept = (n) => n >= 2;
  const firstWeek = SIM.historyWeeks.findIndex((w) => Date.parse(`${addDays(w, 7)}T00:00:00Z`) > Date.parse(accountCreated));
  const events = [];
  SIM.historyWeeks.forEach((weekStart, w) => {
    if (firstWeek === -1 || w < firstWeek) return;
    const holiday = rng() < 0.04;
    const saver = !holiday && rng() < 0.05;
    let q = 0;
    for (let d = 0; d < planDays; d += 1) if (rng() < reliability) q += 1;
    if (holiday) q = 0;
    const sets = q * (8 + Math.floor(rng() * 9));
    const lifts = rng() > 0.15;
    const idx = lifts && q > 0 ? r1(liftBase * (1 + trend * w + (rng() - 0.5) * 0.05)) : null;
    const ticks = Object.fromEntries(tracks.map((t) => [t, Math.floor(rng() * 8)]));
    events.push(weekClosedEvent(id, weekStart, {
      weekStart, qualifyingWorkouts: q, sets, bigLiftSets: lifts ? Math.floor(sets * 0.6) : 0,
      bigLiftE1rmBest: idx ? r1(idx * 0.45) : null, bigLiftIndex: idx,
      planDays, planDaysDone: Math.min(q, planDays), restDays: 7 - q, habitTicks: ticks,
      saverUsed: saver, onHoliday: holiday, kept: kept(q),
    }));
  });
  // This week so far (Mon to Thu), for the live war.
  let soFar = 0;
  for (let d = 0; d < Math.min(planDays, 3); d += 1) if (rng() < reliability * 0.85) soFar += 1;
  const excusedNow = rng() < 0.06;
  return {
    id, name: `${first} ${lastInitial}.`, initials: `${first[0]}${lastInitial}`,
    country: spec.country, tz: spec.tz, accountCreated, ageDays,
    ageBand: opts.under16 ? 'under16' : (rng() < 0.03 ? null : '16+'),
    placed, rp: placed ? Math.round(80 + rng() ** 1.6 * 3300) : 0,
    showRecords: rng() < 0.4, muted: rng() < 0.08,
    planDays, tracks, seed: seedStats, events,
    live: { qualifyingSoFar: excusedNow ? 0 : soFar, excused: excusedNow, excusedWhy: excusedNow ? (rng() < 0.5 ? 'On holiday' : 'Used a streak saver') : null, idx: idx0(liftBase, trend, rng), lifted: rng() > 0.15 },
    logs: opts.flag ? { longestFastRun: 22 + Math.floor(rng() * 10) } : {},
    adminReviewPassed: ageDays >= 30 && rng() < 0.3,
    featured: opts.featured,
  };
}

function idx0(base, trend, rng) {
  return r1(base * (1 + trend * 8 + (rng() - 0.45) * 0.06));
}

/**
 * The whole simulated population. 40 featured people (Alex plus 39 others) and enough
 * roster members to fill the 12 guilds. Deterministic.
 */
export function buildPopulation() {
  const rng = mulberry32(20270218);
  const people = [];
  const usedNames = new Set([ME.name]);
  let n = 0;
  const nextId = () => `u_${String(++n).padStart(3, '0')}`;
  const spec = (i) => COUNTRIES[i % COUNTRIES.length];
  const add = (opts, countryIndex) => {
    let p;
    let tries = 0;
    do { p = makePerson(rng, `tmp`, spec(countryIndex + tries), opts); tries += 1; } while (usedNames.has(p.name) && tries < 12);
    usedNames.add(p.name);
    const id = nextId();
    const withId = { ...p, id, events: p.events.map((e) => ({ ...e, eventId: e.eventId.replace(':tmp:', `:${id}:`), userId: id })) };
    people.push(withId);
    return withId;
  };
  // 39 featured: a mix of every country, 3 brand-new accounts, 2 under 16, 2 flagged.
  for (let i = 0; i < 39; i += 1) {
    add({ featured: true, newAccount: i === 7 || i === 19 || i === 31, under16: i === 12 || i === 27, flag: i === 9 || i === 23 }, i);
  }
  const featured = people.slice();
  // Roster fill for the guilds.
  const totalSlots = GUILD_SPECS.reduce((a, g) => a + g.size, 0);
  const featuredInGuilds = 30;
  for (let i = 0; i < totalSlots - featuredInGuilds; i += 1) add({ featured: false, flag: i === 40 || i === 41 || i === 95 }, i * 7 + 3);

  // Friends of Alex: 9 featured people. Five are in Iron Lantern, one is in Night Shift.
  const friends = featured.filter((p, i) => [0, 2, 4, 5, 8, 11, 12, 15, 21].includes(i)).map((p) => p.id);
  // Rosters: featured people 0..29 go into guilds first, the rest stay guildless.
  const pool = [...featured.slice(0, featuredInGuilds), ...people.slice(39)];
  const rosters = {};
  let cursor = 0;
  for (const g of GUILD_SPECS) {
    rosters[g.id] = pool.slice(cursor, cursor + g.size).map((p) => p.id);
    cursor += g.size;
  }
  return { people, friends, rosters, me: ME, meEvents: meEvents() };
}
