// System 3 (Ecosystem): guilds, roles, joining and leaving (RPG verdict section E).
// Pure functions, no DOM. Every change returns a new state; nothing is changed in place.

import { GUILD, PERMISSIONS, BANNER_PIECES } from './config/ecosystem-rules.js';

const DAY_MS = 86400000;
export const daysBetween = (fromIso, toIso) => (Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS;
export const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY_MS).toISOString();

export function can(role, permission) {
  return Boolean(PERMISSIONS[role]?.includes(permission));
}

/** Rule 34: name 3-24, motto up to 80, banner from 12 preset shapes in amber or blue. No uploads. */
export function validateDraft(draft) {
  const d = { name: '', motto: '', shape: -1, colour: '', joinType: '', ...draft };
  const errors = {};
  const name = String(d.name).trim().replace(/\s+/g, ' ');
  if (name.length < GUILD.nameMin || name.length > GUILD.nameMax) errors.name = `Use ${GUILD.nameMin} to ${GUILD.nameMax} characters.`;
  else if (!/^[\p{L}\p{N} '&.-]+$/u.test(name)) errors.name = 'Letters, numbers, spaces and - . & \' only.';
  const motto = String(d.motto).trim();
  if (motto.length > GUILD.mottoMax) errors.motto = `Keep it under ${GUILD.mottoMax} characters.`;
  if (!Number.isInteger(d.shape) || d.shape < 0 || d.shape >= GUILD.bannerShapes) errors.shape = 'Pick a banner shape.';
  if (!GUILD.bannerColours.includes(d.colour)) errors.colour = 'Pick amber or blue.';
  if (!GUILD.joinTypes.includes(d.joinType)) errors.joinType = 'Pick how people join.';
  return { ok: Object.keys(errors).length === 0, errors, clean: { name, motto, shape: d.shape, colour: d.colour, joinType: d.joinType } };
}

const isAdult = (user) => user.ageBand === '16+';
const inGuild = (state, userId) => state.guilds.find((g) => g.members.some((m) => m.userId === userId)) || null;

/** Rule 32 + 33: 14+ day account, placed in Ranked, 16 or older. One guild at a time. */
export function canCreate(state, userId, now, placed) {
  const user = state.users[userId];
  if (!user) return { ok: false, reason: 'Unknown member.' };
  if (inGuild(state, userId)) return { ok: false, reason: 'You are already in a guild. Leave it first.' };
  if (daysBetween(user.accountCreated, now) < GUILD.createAccountDays) return { ok: false, reason: `Your account needs to be ${GUILD.createAccountDays} days old.` };
  if (!placed) return { ok: false, reason: 'Finish your Ranked placement first.' };
  if (!isAdult(user)) return { ok: false, reason: 'You need to be 16 or older to start a guild.' };
  const wait = cooldownLeft(user, now);
  if (wait > 0) return { ok: false, reason: `You left a guild. You can start or join one in ${Math.ceil(wait)} days.`, until: addDays(user.leftGuildAt, GUILD.leaveCooldownDays) };
  return { ok: true, reason: null };
}

export function cooldownLeft(user, now) {
  if (!user.leftGuildAt) return 0;
  return Math.max(0, GUILD.leaveCooldownDays - daysBetween(user.leftGuildAt, now));
}

/**
 * Rules 30, 31, 33, 37. Returns how this member may join this guild:
 * mode 'join' (open), 'request' (needs an officer), or ok:false with a plain reason.
 */
export function canJoin(state, userId, guildId, now) {
  const user = state.users[userId];
  const guild = state.guilds.find((g) => g.id === guildId);
  if (!user || !guild) return { ok: false, reason: 'Not found.' };
  const current = inGuild(state, userId);
  if (current) return { ok: false, reason: current.id === guildId ? 'You are in this guild.' : 'You are already in a guild. One guild at a time.' };
  const wait = cooldownLeft(user, now);
  if (wait > 0) return { ok: false, reason: `You left a guild recently. You can join again in ${Math.ceil(wait)} days.`, until: addDays(user.leftGuildAt, GUILD.leaveCooldownDays) };
  const kickedAt = user.kickedFrom?.[guildId];
  if (kickedAt && daysBetween(kickedAt, now) < GUILD.kickRejoinDays) return { ok: false, reason: 'You were removed from this guild in the last 7 days.' };
  if (guild.members.length >= GUILD.maxMembers) return { ok: false, reason: `This guild is full (${GUILD.maxMembers}).` };
  const invited = (user.invites || []).find((i) => i.guildId === guildId);
  if (!isAdult(user)) {
    if (guild.joinType !== 'invite') return { ok: false, reason: 'Under 16, or no age set: you can join invite-only guilds through a friend.' };
    if (!invited || !(user.friends || []).includes(invited.fromUserId)) return { ok: false, reason: 'You need an invite from someone on your friends list.' };
    return { ok: true, mode: 'join' };
  }
  if (invited || guild.joinType === 'open') return { ok: true, mode: 'join' };
  if (guild.joinType === 'request') {
    if ((guild.requests || []).some((r) => r.userId === userId)) return { ok: false, reason: 'Request sent. An officer will answer.' , pending: true };
    return { ok: true, mode: 'request' };
  }
  return { ok: false, reason: 'Invite only. A member can invite you.' };
}

function logActivity(guild, entry) {
  return [{ ...entry }, ...(guild.activity || [])].slice(0, 40);
}

function replaceGuild(state, guild) {
  return { ...state, guilds: state.guilds.map((g) => (g.id === guild.id ? guild : g)) };
}

/** Join (open or invited) or send a request. Returns { ok, state, mode, reason }. */
export function join(state, userId, guildId, now) {
  const check = canJoin(state, userId, guildId, now);
  if (!check.ok) return { ok: false, state, reason: check.reason, until: check.until };
  const guild = state.guilds.find((g) => g.id === guildId);
  const name = state.users[userId].name;
  if (check.mode === 'request') {
    const next = { ...guild, requests: [...(guild.requests || []), { userId, at: now }], activity: logActivity(guild, { at: now, kind: 'request', text: `${name} asked to join` }) };
    return { ok: true, mode: 'request', state: replaceGuild(state, next) };
  }
  return { ok: true, mode: 'join', state: addMember(state, userId, guildId, now) };
}

function addMember(state, userId, guildId, now) {
  const guild = state.guilds.find((g) => g.id === guildId);
  const user = state.users[userId];
  const next = {
    ...guild,
    members: [...guild.members, { userId, role: 'member', joinedOn: now }],
    requests: (guild.requests || []).filter((r) => r.userId !== userId),
    activity: logActivity(guild, { at: now, kind: 'join', text: `${user.name} joined. Counts in wars from next week.` }),
  };
  const users = { ...state.users, [userId]: { ...user, invites: (user.invites || []).filter((i) => i.guildId !== guildId) } };
  return { ...replaceGuild(state, next), users };
}

/** An officer or the leader accepts a pending request. */
export function acceptRequest(state, actorId, userId, now) {
  const guild = inGuild(state, actorId);
  if (!guild) return { ok: false, state, reason: 'Not in a guild.' };
  const actor = guild.members.find((m) => m.userId === actorId);
  if (!can(actor.role, 'accept_requests')) return { ok: false, state, reason: 'Only the leader or an officer can accept.' };
  if (!(guild.requests || []).some((r) => r.userId === userId)) return { ok: false, state, reason: 'No such request.' };
  if (inGuild(state, userId)) return { ok: false, state: replaceGuild(state, { ...guild, requests: guild.requests.filter((r) => r.userId !== userId) }), reason: 'They joined another guild.' };
  if (guild.members.length >= GUILD.maxMembers) return { ok: false, state, reason: 'Your guild is full.' };
  return { ok: true, state: addMember(state, userId, guild.id, now) };
}

/** Rule 38: the longest-serving officer, then the longest-serving member, takes over. */
export function nextLeader(members, excludeUserId) {
  const pool = members.filter((m) => m.userId !== excludeUserId);
  const by = (role) => pool.filter((m) => m.role === role).sort((a, b) => a.joinedOn.localeCompare(b.joinedOn))[0];
  return by('officer') || by('member') || null;
}

export function handoverIfIdle(guild, lastActive, now) {
  const leader = guild.members.find((m) => m.role === 'leader');
  if (!leader || daysBetween(lastActive[leader.userId] || now, now) < GUILD.leaderIdleDays) return guild;
  const heir = nextLeader(guild.members, leader.userId);
  if (!heir) return guild;
  return {
    ...guild,
    members: guild.members.map((m) => {
      if (m.userId === heir.userId) return { ...m, role: 'leader' };
      if (m.userId === leader.userId) return { ...m, role: 'member' };
      return m;
    }),
    activity: logActivity(guild, { at: now, kind: 'leader', text: 'Leadership passed on: the leader was away 14 days.' }),
  };
}

/** Rule 31 + 43: leaving starts the 7-day wait. You still count for this war week. */
export function leave(state, userId, now) {
  const guild = inGuild(state, userId);
  if (!guild) return { ok: false, state, reason: 'You are not in a guild.' };
  const me = guild.members.find((m) => m.userId === userId);
  let members = guild.members.filter((m) => m.userId !== userId);
  if (me.role === 'leader') {
    const heir = nextLeader(guild.members, userId);
    members = members.map((m) => (heir && m.userId === heir.userId ? { ...m, role: 'leader' } : m));
  }
  const name = state.users[userId].name;
  const next = { ...guild, members, leftThisWeek: [...(guild.leftThisWeek || []), userId], activity: logActivity(guild, { at: now, kind: 'leave', text: `${name} left` }) };
  const users = { ...state.users, [userId]: { ...state.users[userId], leftGuildAt: now } };
  return { ok: true, state: { ...replaceGuild(state, next), users }, until: addDays(now, GUILD.leaveCooldownDays) };
}

/** Rule 37: at most 3 kicks a week; a kicked member cannot rejoin for 7 days. */
export function kick(state, actorId, targetId, now) {
  const guild = inGuild(state, actorId);
  if (!guild) return { ok: false, state, reason: 'Not in a guild.' };
  const actor = guild.members.find((m) => m.userId === actorId);
  const target = guild.members.find((m) => m.userId === targetId);
  if (!target) return { ok: false, state, reason: 'Not in your guild.' };
  if (!can(actor.role, 'kick')) return { ok: false, state, reason: 'Only the leader or an officer can remove someone.' };
  if (target.role === 'leader' || (actor.role === 'officer' && target.role === 'officer')) return { ok: false, state, reason: 'You cannot remove this member.' };
  if ((guild.kicksThisWeek || 0) >= GUILD.kicksPerWeek) return { ok: false, state, reason: `Your guild has used its ${GUILD.kicksPerWeek} removals this week.` };
  const name = state.users[targetId].name;
  const next = {
    ...guild,
    members: guild.members.filter((m) => m.userId !== targetId),
    kicksThisWeek: (guild.kicksThisWeek || 0) + 1,
    leftThisWeek: [...(guild.leftThisWeek || []), targetId],
    activity: logActivity(guild, { at: now, kind: 'kick', text: `${name} was removed` }),
  };
  const t = state.users[targetId];
  const users = { ...state.users, [targetId]: { ...t, kickedFrom: { ...(t.kickedFrom || {}), [guild.id]: now }, leftGuildAt: now } };
  return { ok: true, state: { ...replaceGuild(state, next), users } };
}

/** Leader promotes or demotes. Only one leader. */
export function setRole(state, actorId, targetId, role) {
  const guild = inGuild(state, actorId);
  if (!guild || !GUILD.roles.includes(role) || role === 'leader') return { ok: false, state, reason: 'Not allowed.' };
  const actor = guild.members.find((m) => m.userId === actorId);
  if (!can(actor.role, role === 'officer' ? 'promote' : 'demote')) return { ok: false, state, reason: 'Only the leader can change roles.' };
  if (targetId === actorId) return { ok: false, state, reason: 'Not allowed.' };
  const next = { ...guild, members: guild.members.map((m) => (m.userId === targetId ? { ...m, role } : m)) };
  return { ok: true, state: replaceGuild(state, next) };
}

/** Create a guild with branding. The creator becomes Leader. */
export function createGuild(state, userId, draft, now, placed, id) {
  const allowed = canCreate(state, userId, now, placed);
  if (!allowed.ok) return { ok: false, state, reason: allowed.reason, errors: {} };
  const v = validateDraft(draft);
  if (!v.ok) return { ok: false, state, reason: 'Check the form.', errors: v.errors };
  const taken = state.guilds.some((g) => g.name.toLowerCase() === v.clean.name.toLowerCase());
  if (taken) return { ok: false, state, reason: 'Check the form.', errors: { name: 'That name is taken.' } };
  const guild = {
    id, name: v.clean.name, motto: v.clean.motto, joinType: v.clean.joinType,
    banner: { shape: v.clean.shape, colour: v.clean.colour },
    country: state.users[userId].country, createdOn: now, warsOn: true, optUp: false,
    members: [{ userId, role: 'leader', joinedOn: now }], requests: [], kicksThisWeek: 0,
    weeksKept: 0, weeksKeptTotal: 0, record: { w: 0, d: 0, l: 0 }, scores: [], opponents: [],
    activity: [{ at: now, kind: 'create', text: `${state.users[userId].name} started the guild` }],
  };
  return { ok: true, state: { ...state, guilds: [...state.guilds, guild] }, guild };
}

/** Rule 39: met when 70% of the counted roster kept their week. */
export function objectiveMet(keptCount, countedCount) {
  if (countedCount < 1) return false;
  return keptCount / countedCount >= GUILD.objectiveShare;
}

/** Rule 40: banner pieces unlock at 1, 4, 12, 26, 52 Guild weeks kept. */
export function bannerPieces(weeksKeptTotal) {
  return BANNER_PIECES.map((p) => ({ ...p, unlocked: weeksKeptTotal >= p.at }));
}

/**
 * Rule 36: a report goes to the admin console. The leader's view never holds the reporter.
 */
export function makeReport({ reporterId, guildId, memberId = null, what, reason, now }) {
  const whats = ['name', 'motto', 'member'];
  const reasons = ['offensive', 'hate', 'impersonation', 'spam', 'cheating', 'other'];
  if (!whats.includes(what) || !reasons.includes(reason)) return { ok: false, error: 'Pick what and why.' };
  if (what === 'member' && !memberId) return { ok: false, error: 'Pick a member.' };
  return { ok: true, report: Object.freeze({ id: `report:${guildId}:${now}`, reporterId, guildId, memberId, what, reason, at: now, status: 'with admins' }) };
}

export function leaderViewOfReport(report) {
  const { reporterId, ...rest } = report;
  return rest;
}
