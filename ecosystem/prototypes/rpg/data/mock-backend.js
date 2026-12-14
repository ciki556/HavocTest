// SIMULATED BACKEND. Fake calls with a short delay, standing in for Supabase RPCs.
// It keeps a log of what you did (in localStorage) and replays it on load, so a reload
// keeps your guild, loadout and claims. Nothing leaves the browser.

import { SIM, ME, ME_THIS_WEEK, ME_LATER_RUN, buildPopulation } from './mock-data.js';
import { meCharacter, characterOf, initialGuilds, settleHistory, liveRow, meLiveWeek } from './mock-world.js';
import { startingProfile } from '../js/seed/starting-profile.js';
import * as G from '../js/ecosystem/guilds.js';
import { makeAppeal } from '../js/progression/eligibility.js';
import { claimQuest } from '../js/progression/quests.js';
import { equip } from '../js/ecosystem/boards.js';
import { canNudge } from '../js/ecosystem/wars.js';

const STORE_KEY = 'havoc-rpg-prototype/v1';
const DELAY_MS = 320;
const wait = (ms) => new Promise((res) => { setTimeout(res, ms); });

// Cosmetics you own at the start. "from" says which system gave it (all cosmetic only).
const START_OWNED = Object.freeze([
  { id: 'title.full_rack', slot: 'title', name: 'Full Rack', from: 'Drop System', how: 'Completed the Lift card set' },
  { id: 'title.season_2026', slot: 'title', name: 'Season 2026', from: 'Drop System', how: 'Completed the 2026 Season set' },
  { id: 'frame.iron', slot: 'frame', name: 'Iron', from: 'Drop System', how: 'Lift set reward' },
  { id: 'frame.plain', slot: 'frame', name: 'Plain', from: 'Default', how: 'Everyone has it' },
  { id: 'nameplate.bronze', slot: 'nameplate', name: 'Bronze nameplate', from: 'Drop System', how: 'Bronze Rank card' },
  { id: 'nameplate.silver', slot: 'nameplate', name: 'Silver nameplate', from: 'Drop System', how: 'Silver Rank card' },
  { id: 'badge.first_light', slot: 'badge', name: 'First Light', from: 'Drop System', how: 'Your first drop' },
  { id: 'badge.chalk', slot: 'badge', name: 'Chalk Hands', from: 'Drop System', how: 'Squat card, Rare print' },
]);
export const LOCKED_ITEMS = Object.freeze([
  { id: 'title.path_2027', slot: 'title', name: 'Path Walker 2027', from: 'Progression', how: 'Finish step 8 of the season path' },
  { id: 'title.war_10', slot: 'title', name: 'Kept 10 war weeks', from: 'Ecosystem', how: 'Keep your week in 10 guild wars' },
  { id: 'frame.linen', slot: 'frame', name: 'Linen', from: 'Drop System', how: 'Complete the Habit card set' },
  { id: 'frame.summit', slot: 'frame', name: 'Summit', from: 'Drop System', how: 'Complete the Rank card set' },
  { id: 'frame.premium', slot: 'frame', name: '4 Premium frames', from: 'Premium', how: 'Cosmetic only. Nothing that wins.' },
]);
const START_LOADOUT = Object.freeze({ title: 'title.full_rack', frame: 'frame.iron', nameplate: 'nameplate.silver', badge: null, bannerPiece: null });

function load(storage) {
  try { return JSON.parse(storage.getItem(STORE_KEY)) || null; } catch { return null; }
}

export async function createBackend({ sampleUrl, rewardsUrl, storage = globalThis.localStorage, fetchJson }) {
  const getJson = fetchJson || (async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url}`); return r.json(); });
  const [sample, sampleRewards] = await Promise.all([getJson(sampleUrl), getJson(rewardsUrl).catch(() => [])]);
  const seed = startingProfile(sample);
  if (!seed) throw new Error('The sample assessment has no usable run.');
  const pop = buildPopulation();
  const peopleById = Object.fromEntries([...pop.people.map((p) => [p.id, p]), [ME.id, { ...ME, events: pop.meEvents, live: meLiveWeek(), logs: {} }]]);
  const eventsByUser = Object.fromEntries(Object.values(peopleById).map((p) => [p.id, p.events]));
  const others = Object.fromEntries(pop.people.map((p) => [p.id, characterOf(p, p.events)]));
  const caches = { me: {}, history: {} };

  const saved = load(storage);
  let prefs = { scenario: 'busy', viewAs: 'you', ...(saved?.prefs || {}) };
  let log = Array.isArray(saved?.log) ? saved.log : [];
  let state;

  function meView(viewAs) {
    if (!caches.me[viewAs]) caches.me[viewAs] = meCharacter(seed, pop.meEvents, viewAs);
    return caches.me[viewAs];
  }
  function snapshots() {
    const out = {};
    for (const [id, c] of Object.entries(others)) out[id] = { eligibility: c.eligibility, level: c.level, character: c };
    out[ME.id] = { eligibility: meView(prefs.viewAs).character.eligibility, level: meView(prefs.viewAs).character.level, character: meView(prefs.viewAs).character };
    return out;
  }
  function history(scenario) {
    if (!caches.history[scenario]) {
      const snaps = snapshots();
      caches.history[scenario] = settleHistory(initialGuilds(scenario, pop.rosters, peopleById), peopleById, snaps, eventsByUser);
    }
    return caches.history[scenario];
  }

  function freshState() {
    const guilds = history(prefs.scenario);
    const nightFriend = pop.rosters.g_night?.find((id) => pop.friends.includes(id));
    const users = {};
    for (const p of Object.values(peopleById)) {
      users[p.id] = { id: p.id, name: p.name, country: p.country, accountCreated: p.accountCreated, ageBand: p.ageBand, friends: [], invites: [], leftGuildAt: null, kickedFrom: {} };
    }
    users[ME.id] = {
      ...users[ME.id], friends: [...pop.friends], ageBand: prefs.viewAs === 'under16' ? 'under16' : '16+',
      invites: guilds.some((g) => g.id === 'g_night') && nightFriend ? [{ guildId: 'g_night', fromUserId: nightFriend }] : [],
    };
    return {
      eco: { users, guilds },
      loadout: { ...START_LOADOUT },
      claimed: Object.freeze([]),
      dailyPick: null,
      extraTicks: [],
      nudges: [],
      appeals: [],
      reports: [],
      step: 0,
    };
  }

  const clock = () => new Date(Date.parse(SIM.now) + state.step * 60000).toISOString();

  // Every action is a pure step: (state, args) -> { ok, state, message }.
  const ACTIONS = {
    join(s, { guildId }) {
      const r = G.join(s.eco, ME.id, guildId, clock());
      if (!r.ok) return { ok: false, state: s, message: r.reason };
      const g = r.state.guilds.find((x) => x.id === guildId);
      return { ok: true, state: { ...s, eco: r.state }, message: r.mode === 'request' ? `Request sent to ${g.name}.` : `You joined ${g.name}. You count in wars from next week.` };
    },
    acceptMine(s) {
      const g = s.eco.guilds.find((x) => (x.requests || []).some((q) => q.userId === ME.id));
      if (!g) return { ok: false, state: s, message: 'No request waiting.' };
      const officer = g.members.find((m) => m.role !== 'member');
      const r = G.acceptRequest(s.eco, officer.userId, ME.id, clock());
      return r.ok ? { ok: true, state: { ...s, eco: r.state }, message: `${s.eco.users[officer.userId].name} accepted you into ${g.name}.` } : { ok: false, state: s, message: r.reason };
    },
    leave(s) {
      const r = G.leave(s.eco, ME.id, clock());
      return r.ok ? { ok: true, state: { ...s, eco: r.state, loadout: { ...s.loadout, bannerPiece: null } }, message: 'You left. You still count for this war week. You can join another guild in 7 days.' } : { ok: false, state: s, message: r.reason };
    },
    create(s, { draft }) {
      const placed = meView(prefs.viewAs).snapshot.rank.placed;
      const r = G.createGuild(s.eco, ME.id, draft, clock(), placed, `g_mine_${s.step}`);
      return r.ok ? { ok: true, state: { ...s, eco: r.state }, message: `${r.guild.name} is open. You are the Leader.`, guildId: r.guild.id } : { ok: false, state: s, message: r.reason, errors: r.errors };
    },
    invitesAccepted(s) {
      const mine = s.eco.guilds.find((g) => g.members.some((m) => m.userId === ME.id && m.role === 'leader'));
      if (!mine) return { ok: false, state: s, message: 'Only a Leader can do this.' };
      const taken = new Set(s.eco.guilds.flatMap((g) => g.members.map((m) => m.userId)));
      const free = pop.people.filter((p) => p.featured && !taken.has(p.id) && p.ageBand === '16+' && p.ageDays >= 7).slice(0, 3);
      let eco = s.eco;
      for (const p of free) {
        eco = { ...eco, users: { ...eco.users, [p.id]: { ...eco.users[p.id], invites: [{ guildId: mine.id, fromUserId: ME.id }] } } };
        const res = G.join(eco, p.id, mine.id, clock());
        if (res.ok) eco = res.state;
      }
      return { ok: free.length > 0, state: { ...s, eco }, message: free.length ? `${free.map((p) => p.name).join(', ')} accepted your invite.` : 'Nobody free to invite.' };
    },
    setRole(s, { userId, role }) {
      const r = G.setRole(s.eco, ME.id, userId, role);
      return r.ok ? { ok: true, state: { ...s, eco: r.state }, message: role === 'officer' ? 'Made an Officer.' : 'Now a Member.' } : { ok: false, state: s, message: r.reason };
    },
    kick(s, { userId }) {
      const r = G.kick(s.eco, ME.id, userId, clock());
      return r.ok ? { ok: true, state: { ...s, eco: r.state }, message: 'Removed. They cannot rejoin for 7 days.' } : { ok: false, state: s, message: r.reason };
    },
    report(s, { guildId, what, reason, memberId }) {
      const r = G.makeReport({ reporterId: ME.id, guildId, memberId, what, reason, now: clock() });
      return r.ok ? { ok: true, state: { ...s, reports: [...s.reports, r.report] }, message: 'Sent to the admins. The guild never sees who reported.' } : { ok: false, state: s, message: r.error };
    },
    pickDaily(s, { questId }) {
      if (s.dailyPick) return { ok: false, state: s, message: 'You already picked today.' };
      return { ok: true, state: { ...s, dailyPick: questId }, message: 'Picked. It checks your logs and ticks by itself.' };
    },
    tick(s, { task }) {
      if (s.extraTicks.includes(task)) return { ok: false, state: s, message: 'Already ticked today.' };
      return { ok: true, state: { ...s, extraTicks: [...s.extraTicks, task] }, message: 'Ticked in the app (simulated).' };
    },
    claim(s, { questId, done }) {
      const r = claimQuest(s.claimed, questId, done);
      return r.ok ? { ok: true, state: { ...s, claimed: r.claimed }, message: 'Claimed.' } : { ok: false, state: s, message: r.reason === 'not_done' ? 'Not done yet.' : 'Already claimed.' };
    },
    nudge(s, { userId, row }) {
      const check = canNudge({ senderId: ME.id, target: row, sent: s.nudges, weekStart: SIM.weekStart });
      if (!check.ok) return { ok: false, state: s, message: check.reason };
      return { ok: true, state: { ...s, nudges: [...s.nudges, { from: ME.id, to: userId, weekStart: SIM.weekStart }] }, message: `Sent: "${check.text}".` };
    },
    equip(s, { slot, itemId }) {
      const r = equip(s.loadout, slot, itemId, ownedItems(s));
      return r.ok ? { ok: true, state: { ...s, loadout: r.loadout }, message: itemId ? 'Equipped.' : 'Taken off.' } : { ok: false, state: s, message: r.reason };
    },
    appeal(s, { reason, note }) {
      if (s.appeals.some((a) => a.status === 'waiting')) return { ok: false, state: s, message: 'Your review request is already with the admins.' };
      const r = makeAppeal({ userId: ME.id, reason, note, nowIso: clock() });
      return r.ok ? { ok: true, state: { ...s, appeals: [...s.appeals, r.appeal] }, message: 'Sent. An admin answers within 7 days.' } : { ok: false, state: s, message: r.error };
    },
  };

  function ownedItems(s) {
    const mine = s.eco.guilds.find((g) => g.members.some((m) => m.userId === ME.id));
    const pieces = mine ? G.bannerPieces(mine.weeksKeptTotal).filter((p) => p.unlocked).map((p) => ({ id: `piece.${mine.id}.${p.id}`, slot: 'bannerPiece', name: `${p.name} (${mine.name})`, from: 'Ecosystem', how: `${p.at} Guild weeks kept` })) : [];
    return [...START_OWNED, ...pieces];
  }

  function apply(entry) {
    const fn = ACTIONS[entry.type];
    if (!fn) return { ok: false, message: 'Unknown action.' };
    const res = fn(state, entry.args || {});
    if (res.ok) state = { ...res.state, step: state.step + 1 };
    return res;
  }

  function persist() {
    try { storage.setItem(STORE_KEY, JSON.stringify({ prefs, log })); } catch { /* private mode: keep going without saving */ }
  }

  function rebuild() {
    state = freshState();
    const kept = [];
    for (const entry of log) if (apply(entry).ok) kept.push(entry);
    log = kept;
  }
  rebuild();

  async function act(type, args = {}) {
    await wait(DELAY_MS);
    const res = apply({ type, args });
    if (res.ok) { log = [...log, { type, args }]; persist(); }
    return { ok: res.ok, message: res.message, errors: res.errors || null, guildId: res.guildId || null };
  }

  async function setPrefs(next) {
    await wait(DELAY_MS);
    const scenarioChanged = next.scenario && next.scenario !== prefs.scenario;
    const viewChanged = next.viewAs && next.viewAs !== prefs.viewAs;
    prefs = { ...prefs, ...next };
    if (scenarioChanged || viewChanged) { caches.history = {}; log = scenarioChanged ? [] : log; }
    rebuild();
    persist();
  }

  async function reset() {
    await wait(DELAY_MS);
    log = [];
    prefs = { scenario: 'busy', viewAs: 'you' };
    caches.history = {};
    rebuild();
    persist();
  }

  return {
    SIM, ME, ME_THIS_WEEK, ME_LATER_RUN, LOCKED_ITEMS,
    seed,
    sampleRewards,
    get prefs() { return { ...prefs }; },
    get state() { return state; },
    clock,
    me: () => meView(prefs.viewAs),
    person: (id) => peopleById[id],
    people: () => Object.values(peopleById),
    friends: () => [...pop.friends],
    character: (id) => (id === ME.id ? meView(prefs.viewAs).character : others[id]),
    eventsOf: (id) => eventsByUser[id] || [],
    liveRow: (personId, guild) => liveRow(peopleById[personId], { eligibility: (personId === ME.id ? meView(prefs.viewAs).character : others[personId]).eligibility }, guild, eventsByUser, meLiveWeek()),
    ownedItems: () => ownedItems(state),
    act,
    setPrefs,
    reset,
  };
}
