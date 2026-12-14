// System 3 (Ecosystem) on fixed inputs. Run: node --test ecosystem/prototypes/rpg/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { validateDraft, canCreate, canJoin, join, leave, kick, setRole, createGuild, acceptRequest, objectiveMet, bannerPieces, nextLeader, handoverIfIdle, makeReport, leaderViewOfReport, can } from '../js/ecosystem/guilds.js';
import { countedRoster, usualBaseline, ratioPoints, memberBeating, warScore, compareScores, shadowScore, shadowResult, bandFor, pairBand, nextSettle, canNudge, warHonours } from '../js/ecosystem/wars.js';
import { buildBoard, inspectView, equip } from '../js/ecosystem/boards.js';

const NOW = '2027-02-18T18:00:00.000Z';
const user = (id, over = {}) => ({ id, name: id.toUpperCase(), country: 'Brazil', accountCreated: '2026-05-01T00:00:00Z', ageBand: '16+', friends: [], invites: [], ...over });
const guild = (id, joinType, members, over = {}) => ({ id, name: `G ${id}`, joinType, members, requests: [], activity: [], kicksThisWeek: 0, ...over });
const m = (userId, role = 'member', joinedOn = '2026-10-01T00:00:00Z') => ({ userId, role, joinedOn });
const base = () => ({
  users: { me: user('me'), a: user('a'), b: user('b'), c: user('c'), kid: user('kid', { ageBand: 'under16', friends: ['a'] }) },
  guilds: [
    guild('open1', 'open', [m('a', 'leader'), m('b', 'officer', '2026-09-01T00:00:00Z'), m('c')]),
    guild('req1', 'request', [m('x', 'leader')]),
    guild('inv1', 'invite', [m('y', 'leader')]),
  ],
});

test('branding: name 3-24, motto 80, 12 shapes, amber or blue', () => {
  assert.equal(validateDraft({ name: 'Iron Lantern', motto: 'Show up.', shape: 3, colour: 'amber', joinType: 'open' }).ok, true);
  const bad = validateDraft({ name: 'ab', motto: 'x'.repeat(81), shape: 12, colour: 'red', joinType: 'secret' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['colour', 'joinType', 'motto', 'name', 'shape']);
  assert.equal(validateDraft({ name: '<script>', shape: 0, colour: 'blue', joinType: 'open' }).ok, false);
});

test('join an open guild changes state and never touches the old state', () => {
  const s = base();
  const r = join(s, 'me', 'open1', NOW);
  assert.equal(r.ok, true);
  assert.equal(r.state.guilds[0].members.length, 4);
  assert.equal(s.guilds[0].members.length, 3);
});

test('one guild at a time, then a 7-day wait after leaving', () => {
  let s = join(base(), 'me', 'open1', NOW).state;
  assert.equal(canJoin(s, 'me', 'req1', NOW).ok, false);
  s = leave(s, 'me', NOW).state;
  const blocked = canJoin(s, 'me', 'req1', '2027-02-24T18:00:00.000Z');
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /1 days|join again/);
  assert.equal(canJoin(s, 'me', 'req1', '2027-02-25T18:00:01.000Z').ok, true);
});

test('request guilds need an officer to accept', () => {
  const s = base();
  const r = join(s, 'me', 'req1', NOW);
  assert.equal(r.mode, 'request');
  assert.equal(r.state.guilds[1].members.length, 1);
  assert.equal(canJoin(r.state, 'me', 'req1', NOW).pending, true);
  const ok = acceptRequest(r.state, 'x', 'me', NOW);
  assert.equal(ok.ok, true);
  assert.equal(ok.state.guilds[1].members.length, 2);
  assert.equal(ok.state.guilds[1].joinType, 'request');
});

test('under 16: only invite-only guilds, only through a friend', () => {
  const s = base();
  assert.equal(canJoin(s, 'kid', 'open1', NOW).ok, false);
  assert.equal(canJoin(s, 'kid', 'inv1', NOW).ok, false);
  const fromStranger = { ...s, users: { ...s.users, kid: { ...s.users.kid, invites: [{ guildId: 'inv1', fromUserId: 'y' }] } } };
  assert.equal(canJoin(fromStranger, 'kid', 'inv1', NOW).ok, false);
  const fromFriend = { ...s, users: { ...s.users, kid: { ...s.users.kid, invites: [{ guildId: 'inv1', fromUserId: 'a' }] } } };
  assert.equal(canJoin(fromFriend, 'kid', 'inv1', NOW).ok, true);
});

test('creating needs a 14-day account, placement and 16+', () => {
  const s = base();
  assert.equal(canCreate(s, 'me', NOW, false).ok, false);
  assert.equal(canCreate(s, 'me', NOW, true).ok, true);
  const young = { ...s, users: { ...s.users, me: { ...s.users.me, accountCreated: '2027-02-10T00:00:00Z' } } };
  assert.equal(canCreate(young, 'me', NOW, true).ok, false);
  const r = createGuild(s, 'me', { name: 'Night Shift', motto: '', shape: 2, colour: 'blue', joinType: 'request' }, NOW, true, 'g_new');
  assert.equal(r.ok, true);
  assert.equal(r.guild.members[0].role, 'leader');
  assert.equal(createGuild(r.state, 'a', { name: 'night shift', shape: 1, colour: 'amber', joinType: 'open' }, NOW, true, 'g2').ok, false);
});

test('roles: only leader promotes; kicks limited to 3 a week and block rejoin 7 days', () => {
  let s = base();
  assert.equal(setRole(s, 'c', 'b', 'member').ok, false);
  assert.equal(setRole(s, 'a', 'c', 'officer').ok, true);
  assert.equal(can('member', 'kick'), false);
  const k = kick(s, 'a', 'c', NOW);
  assert.equal(k.ok, true);
  assert.equal(canJoin(k.state, 'c', 'open1', '2027-02-20T00:00:00Z').ok, false);
  s = { ...s, guilds: s.guilds.map((g) => (g.id === 'open1' ? { ...g, kicksThisWeek: 3 } : g)) };
  assert.equal(kick(s, 'a', 'c', NOW).ok, false);
});

test('leadership passes to the longest-serving officer, then member', () => {
  const members = [m('l', 'leader'), m('o2', 'officer', '2026-11-01T00:00:00Z'), m('o1', 'officer', '2026-08-01T00:00:00Z'), m('mm', 'member', '2026-01-01T00:00:00Z')];
  assert.equal(nextLeader(members, 'l').userId, 'o1');
  assert.equal(nextLeader([m('l', 'leader'), m('mm')], 'l').userId, 'mm');
  const g = handoverIfIdle(guild('g', 'open', members), { l: '2027-02-01T00:00:00Z' }, NOW);
  assert.equal(g.members.find((x) => x.role === 'leader').userId, 'o1');
});

test('weekly objective at 70% of the counted roster; banner pieces at 1, 4, 12, 26, 52', () => {
  assert.equal(objectiveMet(7, 10), true);
  assert.equal(objectiveMet(6, 10), false);
  assert.deepEqual(bannerPieces(12).filter((p) => p.unlocked).map((p) => p.at), [1, 4, 12]);
});

test('reports never show the reporter to the leader', () => {
  const r = makeReport({ reporterId: 'me', guildId: 'open1', what: 'motto', reason: 'offensive', now: NOW });
  assert.equal(r.ok, true);
  assert.equal('reporterId' in leaderViewOfReport(r.report), false);
});

const row = (userId, over = {}) => ({ userId, kept: true, excused: false, accountAgeDays: 100, flagged: false, index: 100, weightedSets: 10, history: [100, 100, 100, 100], ...over });

test('ratio points: 0.95 or less is 0, 1.00 is 25, 1.05 or more is 50', () => {
  assert.equal(ratioPoints(0.9), 0);
  assert.equal(ratioPoints(0.95), 0);
  assert.equal(ratioPoints(1.0), 25);
  assert.ok(Math.abs(ratioPoints(1.025) - 37.5) < 1e-9);
  assert.equal(ratioPoints(1.2), 50);
});

test('baseline is the higher of last-4 average and 80% of best stretch; under 3 weeks scores 25', () => {
  assert.equal(usualBaseline([100, 100]), null);
  assert.equal(usualBaseline([100, 100, 100, 100]), 100);
  assert.equal(usualBaseline([200, 200, 200, 200, 100, 100, 100, 100]), 160);
  assert.equal(memberBeating(row('n', { history: [100] })).points, 25);
  assert.equal(memberBeating(row('n', { weightedSets: 0 })).points, 25);
});

test('war score: half for showing up, half for beating your usual', () => {
  const rows = [row('a', { index: 105 }), row('b', { index: 100 }), row('c', { kept: false }), row('d', { kept: false })];
  const s = warScore(rows);
  assert.equal(s.status, 'scored');
  assert.equal(s.showingUp, 25);
  assert.equal(s.beating, 37.5);
  assert.equal(s.total, 62.5);
});

test('a guild of 4 can beat a guild of 30: averages, never totals', () => {
  const small = warScore([row('a'), row('b'), row('c'), row('d')]);
  const big = warScore(Array.from({ length: 30 }, (_, i) => row(`m${i}`, { kept: i < 20 })));
  assert.equal(compareScores(small, big), 'a');
});

test('excused and new members are out of the count; under 3 counted sits out', () => {
  const r = countedRoster([row('a'), row('b', { excused: true }), row('c', { accountAgeDays: 3 }), row('d', { joinedThisWeek: true })]);
  assert.equal(r.counted.length, 1);
  assert.equal(r.excused.length, 1);
  assert.equal(r.notCounted.length, 2);
  assert.equal(warScore([row('a'), row('b'), row('c', { excused: true })]).status, 'sat_out');
});

test('half or more flagged voids the war; the opponent wins', () => {
  const v = warScore([row('a', { flagged: true }), row('b', { flagged: true }), row('c'), row('d')]);
  assert.equal(v.status, 'void');
  const other = warScore([row('x', { kept: false }), row('y', { kept: false }), row('z', { kept: false })]);
  assert.equal(compareScores(v, other), 'b');
});

test('tiebreak: beating half, then smaller roster, then draw', () => {
  const a = { status: 'scored', total: 60, beating: 35, counted: 5 };
  assert.equal(compareScores(a, { ...a, beating: 30 }), 'a');
  assert.equal(compareScores(a, { ...a, counted: 4 }), 'b');
  assert.equal(compareScores(a, { ...a }), 'draw');
});

test('Shadow: own last-4 average, 50 at first; win by 1 or more, within 1 is a draw', () => {
  assert.equal(shadowScore([]), 50);
  assert.equal(shadowScore([40, 50, 60, 70, 80]), 65);
  assert.equal(shadowResult(66, 65), 'win');
  assert.equal(shadowResult(65.5, 65), 'draw');
  assert.equal(shadowResult(60, 65), 'loss');
});

test('bands by counted roster; opt up one band, never down', () => {
  assert.equal(bandFor(4), 0);
  assert.equal(bandFor(12), 1);
  assert.equal(bandFor(30), 2);
  assert.equal(bandFor(4, true), 1);
  assert.equal(bandFor(25, true), 2);
});

test('pairing: needs 4 eligible guilds, closest average, no rematch inside 4 weeks', () => {
  const three = [{ id: 'a', avg4: 50, eligible: true }, { id: 'b', avg4: 52, eligible: true }, { id: 'c', avg4: 60, eligible: true }];
  assert.equal(pairBand(three).realPairing, false);
  assert.deepEqual(pairBand(three).shadows, ['a', 'b', 'c']);
  const four = [...three, { id: 'd', avg4: 61, eligible: true }];
  assert.deepEqual(pairBand(four).pairs, [['a', 'b'], ['c', 'd']]);
  const rematch = four.map((g) => (g.id === 'a' ? { ...g, recent: ['b'] } : g));
  assert.deepEqual(pairBand(rematch).pairs[0], ['a', 'c']);
  const five = [...four, { id: 'e', avg4: 90, eligible: true }];
  assert.deepEqual(pairBand(five).shadows, ['e']);
});

test('settle is Monday 12:00 UTC', () => {
  assert.equal(nextSettle('2027-02-18T18:00:00Z'), '2027-02-22T12:00:00.000Z');
  assert.equal(nextSettle('2027-02-22T11:59:00Z'), '2027-02-22T12:00:00.000Z');
  assert.equal(nextSettle('2027-02-22T12:00:00Z'), '2027-03-01T12:00:00.000Z');
});

test('nudge: one per sender per person per week, never to kept or excused members or the muted', () => {
  const t = { userId: 'b', state: 'not_yet' };
  assert.equal(canNudge({ senderId: 'a', target: t, sent: [], weekStart: 'w' }).ok, true);
  assert.equal(canNudge({ senderId: 'a', target: t, sent: [{ from: 'a', to: 'b', weekStart: 'w' }], weekStart: 'w' }).ok, false);
  assert.equal(canNudge({ senderId: 'a', target: { ...t, state: 'kept' }, weekStart: 'w' }).ok, false);
  assert.equal(canNudge({ senderId: 'a', target: { ...t, state: 'excused' }, weekStart: 'w' }).ok, false);
  assert.equal(canNudge({ senderId: 'a', target: { ...t, muted: true }, weekStart: 'w' }).ok, false);
});

test('war honours at 10, 25, 50 kept war weeks', () => {
  assert.deepEqual(warHonours(25).filter((h) => h.earned).map((h) => h.at), [10, 25]);
});

const snap = (rp, over = {}) => ({ rp, level: 5, rank: { key: rp >= 400 ? 'silver' : 'bronze', placed: true }, season: { keptWeeks: 3 }, stats: { STR: { value: 50, baseline: 50, rated: true, source: 'logged' } }, eligibility: { competitive: true, underReview: false }, ...over });

test('boards: flagged members are hidden from Region, Global and Guild, not from Friends', () => {
  const people = [
    { id: 'me', name: 'Me', country: 'Brazil', guildId: 'g', snapshot: snap(600, { eligibility: { competitive: false, underReview: true } }) },
    { id: 'f', name: 'Friend', country: 'Brazil', guildId: 'g', snapshot: snap(500) },
    { id: 'z', name: 'Zed', country: 'Japan', guildId: null, snapshot: snap(900) },
  ];
  const ctx = { meId: 'me', people, friends: ['f'], guilds: [], myGuildId: 'g' };
  assert.equal(buildBoard('friends', ctx).rows.length, 2);
  const region = buildBoard('region', ctx);
  assert.deepEqual(region.rows.map((r) => r.id), ['f']);
  assert.match(region.me.why, /under review/i);
  assert.deepEqual(buildBoard('global', ctx).rows.map((r) => r.id), ['z', 'f']);
  assert.deepEqual(buildBoard('guild', ctx).rows.map((r) => r.id), ['f']);
  assert.deepEqual(buildBoard('global', { ...ctx, tier: 'bronze' }).rows, []);
});

test('guilds board stays inside your band', () => {
  const guilds = [{ id: 'g', name: 'A', counted: 5, weeksKept: 4 }, { id: 'h', name: 'B', counted: 6, weeksKept: 6 }, { id: 'big', name: 'C', counted: 25, weeksKept: 9 }];
  const b = buildBoard('guilds', { meId: 'me', people: [{ id: 'me', snapshot: snap(1) }], friends: [], guilds, myGuildId: 'g' });
  assert.deepEqual(b.rows.map((r) => r.id), ['h', 'g']);
});

test('inspect: strangers never see the radar or kept weeks; lifts only with show_records', () => {
  const target = { name: 'Ana', guildId: 'g', showRecords: false };
  const stranger = inspectView({ viewerGuildId: 'other', target, snapshot: snap(500), records: [{ lift: 'Squat', kg: 100 }] });
  assert.equal(stranger.radar, undefined);
  assert.equal(stranger.keptWeeks, undefined);
  assert.equal(stranger.records, undefined);
  assert.equal('pace' in stranger, false);
  const mate = inspectView({ viewerGuildId: 'g', target: { ...target, showRecords: true }, snapshot: snap(500), records: [{ lift: 'Squat', kg: 100 }] });
  assert.ok(mate.radar);
  assert.equal(mate.records.length, 1);
});

test('equip only what you own, one per slot, new loadout each time', () => {
  const owned = [{ id: 'frame.iron', slot: 'frame' }, { id: 'title.full_rack', slot: 'title' }];
  const l0 = Object.freeze({ title: null, frame: null });
  const l1 = equip(l0, 'frame', 'frame.iron', owned);
  assert.equal(l1.ok, true);
  assert.equal(l1.loadout.frame, 'frame.iron');
  assert.equal(l0.frame, null);
  assert.equal(equip(l1.loadout, 'frame', 'frame.gold', owned).ok, false);
  assert.equal(equip(l1.loadout, 'title', 'frame.iron', owned).ok, false);
});
