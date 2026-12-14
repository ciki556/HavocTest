// System 3 (Ecosystem): guild wars (RPG verdict section F). Pure functions, no DOM.
// Score out of 100: half for showing up, half for beating your own usual.
// Averages, never totals, so a big or strong guild has no edge. No RP, no stat growth.

import { WAR } from './config/ecosystem-rules.js';

const DAY_MS = 86400000;
const r1 = (n) => Math.round(n * 10) / 10;
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * One member's war week (from weekly_activity + the character snapshot's eligibility):
 * { userId, kept, excused, accountAgeDays, flagged, index, weightedSets, history: [index, ...] }
 * history = earlier weeks' big-lift index this season, oldest first (null = no lifts that week).
 */

/** Rules 44 + 45: who counts. New accounts and flagged members do not; excused are taken out. */
export function countedRoster(rows) {
  const out = { counted: [], excused: [], notCounted: [], flagged: [] };
  for (const row of rows) {
    if (row.accountAgeDays < WAR.newAccountDays) out.notCounted.push({ ...row, why: 'Account under 7 days old' });
    else if (row.joinedThisWeek) out.notCounted.push({ ...row, why: 'Joined this week: counts from next week' });
    else if (row.flagged) { out.flagged.push(row); out.notCounted.push({ ...row, why: 'Under review' }); }
    else if (row.excused) out.excused.push({ ...row, why: row.excusedWhy || 'Holiday or saver: not a miss' });
    else out.counted.push(row);
  }
  return out;
}

/** Baseline = the higher of the last 4 weeks' average and 80% of the best 4-week stretch. */
export function usualBaseline(history) {
  const weeks = (history || []).filter((v) => v > 0);
  if (weeks.length < WAR.minHistoryWeeks) return null;
  const last = avg(weeks.slice(-WAR.baselineWeeks));
  let best = 0;
  for (let i = 0; i + WAR.baselineWeeks <= weeks.length; i += 1) best = Math.max(best, avg(weeks.slice(i, i + WAR.baselineWeeks)));
  if (best === 0) best = avg(weeks);
  return Math.max(last, WAR.bestStretchShare * best);
}

/** 0.95 or lower scores 0, 1.00 scores 25, 1.05 or higher scores 50, straight lines between. */
export function ratioPoints(ratio) {
  if (!(ratio > WAR.ratioLow)) return 0;
  if (ratio >= WAR.ratioHigh) return WAR.beatingUsual;
  const half = WAR.beatingUsual / 2;
  if (ratio <= WAR.ratioMid) return ((ratio - WAR.ratioLow) / (WAR.ratioMid - WAR.ratioLow)) * half;
  return half + ((ratio - WAR.ratioMid) / (WAR.ratioHigh - WAR.ratioMid)) * half;
}

/** One member's "beating your usual" points. Under 3 weeks of history or no weighted sets: 25. */
export function memberBeating(row) {
  const base = usualBaseline(row.history);
  if (base === null || !(row.weightedSets > 0) || !(row.index > 0)) return { points: WAR.neutralScore, ratio: null, neutral: true };
  const ratio = row.index / base;
  return { points: ratioPoints(ratio), ratio, neutral: false };
}

/** A guild's score for one week, out of 100. Rules 46, 47, 64. */
export function warScore(rows) {
  const roster = countedRoster(rows);
  const counted = roster.counted.length;
  const eligible = counted + roster.flagged.length;
  const keptRows = roster.counted.filter((r) => r.kept);
  const members = [
    ...roster.counted.map((r) => ({ userId: r.userId, state: r.kept ? 'kept' : 'not_yet', beating: r.kept ? memberBeating(r) : null })),
    ...roster.excused.map((r) => ({ userId: r.userId, state: 'excused', why: r.why })),
    ...roster.notCounted.map((r) => ({ userId: r.userId, state: 'not_counted', why: r.why })),
  ];
  if (eligible > 0 && roster.flagged.length / eligible >= WAR.voidFlaggedShare) {
    return { status: 'void', counted, kept: keptRows.length, showingUp: 0, beating: 0, total: 0, members };
  }
  if (counted < WAR.minCounted) return { status: 'sat_out', counted, kept: keptRows.length, showingUp: 0, beating: 0, total: 0, members };
  const showingUp = WAR.showingUp * (keptRows.length / counted);
  const beating = keptRows.length ? avg(keptRows.map((r) => memberBeating(r).points)) : 0;
  return { status: 'scored', counted, kept: keptRows.length, showingUp: r1(showingUp), beating: r1(beating), total: r1(showingUp + beating), members };
}

/** Rule 49: higher total, then higher "beating your usual", then the smaller roster, then a draw. */
export function compareScores(a, b) {
  if (a.status === 'void' && b.status !== 'void') return 'b';
  if (b.status === 'void' && a.status !== 'void') return 'a';
  const cmp = [[a.total, b.total, 1], [a.beating, b.beating, 1], [a.counted, b.counted, -1]];
  for (const [x, y, dir] of cmp) {
    if (Math.abs(x - y) >= 0.05) return (x > y) === (dir > 0) ? 'a' : 'b';
  }
  return 'draw';
}

/** Rule 52: the Shadow is the guild's own average over its last 4 settled weeks (50 at first). */
export function shadowScore(pastTotals) {
  const settled = (pastTotals || []).filter((t) => typeof t === 'number');
  if (!settled.length) return WAR.shadowStart;
  return r1(avg(settled.slice(-WAR.shadowWeeks)));
}

export function shadowResult(total, shadow) {
  if (Math.abs(total - shadow) < WAR.drawWithin) return 'draw';
  return total >= shadow + WAR.drawWithin ? 'win' : 'loss';
}

/** Rule 50: band by counted roster; a guild may opt up one band, never down. */
export function bandFor(countedSize, optUp = false) {
  const size = Math.max(WAR.bands[0][0], Math.min(countedSize, WAR.bands[WAR.bands.length - 1][1]));
  const idx = WAR.bands.findIndex(([lo, hi]) => size >= lo && size <= hi);
  return Math.min(WAR.bands.length - 1, idx + (optUp ? 1 : 0));
}

export function bandLabel(idx) {
  const [lo, hi] = WAR.bands[idx];
  return `${lo}-${hi}`;
}

/**
 * Rules 51 + 53: pair inside one band by closest 4-week average, no rematch inside 4 weeks while
 * another opponent exists. Real pairing only when 4+ guilds in the band are eligible.
 * guilds = [{ id, avg4, recent: [opponentId, ...newest first], eligible, warsOn }]
 */
export function pairBand(guilds) {
  const playing = guilds.filter((g) => g.warsOn !== false && g.eligible);
  if (playing.length < WAR.pairingMinGuilds) return { pairs: [], shadows: playing.map((g) => g.id), realPairing: false };
  const pool = [...playing].sort((a, b) => a.avg4 - b.avg4 || a.id.localeCompare(b.id));
  const pairs = [];
  const used = new Set();
  for (const g of pool) {
    if (used.has(g.id)) continue;
    const free = pool.filter((o) => o.id !== g.id && !used.has(o.id));
    if (!free.length) break;
    const byGap = (list) => [...list].sort((a, b) => Math.abs(a.avg4 - g.avg4) - Math.abs(b.avg4 - g.avg4) || a.id.localeCompare(b.id))[0];
    const fresh = free.filter((o) => !(g.recent || []).slice(0, WAR.rematchBlockWeeks).includes(o.id));
    const pick = byGap(fresh.length ? fresh : free);
    used.add(g.id); used.add(pick.id);
    pairs.push([g.id, pick.id]);
  }
  return { pairs, shadows: pool.filter((g) => !used.has(g.id)).map((g) => g.id), realPairing: true };
}

/** Rule 42: settle is Monday 12:00 UTC. Returns the next settle moment after `now` as ISO. */
export function nextSettle(nowIso) {
  const now = new Date(nowIso);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), WAR.settleHourUtc));
  const shift = (WAR.settleDay - d.getUTCDay() + 7) % 7;
  let at = d.getTime() + shift * DAY_MS;
  if (at <= now.getTime()) at += 7 * DAY_MS;
  return new Date(at).toISOString();
}

/**
 * Rule 56: one preset nudge, at most one per sender per person per week. Never to excused
 * members, anyone who kept their week, or anyone who muted nudges.
 */
export function canNudge({ senderId, target, sent = [], weekStart }) {
  if (!target || target.userId === senderId) return { ok: false, reason: 'Not allowed.' };
  if (target.state === 'kept') return { ok: false, reason: 'Already kept their week.' };
  if (target.state === 'excused') return { ok: false, reason: 'Excused this week.' };
  if (target.state === 'not_counted') return { ok: false, reason: 'Not counted this week.' };
  if (target.muted) return { ok: false, reason: 'Has nudges muted.' };
  const already = sent.filter((n) => n.from === senderId && n.to === target.userId && n.weekStart === weekStart).length;
  if (already >= WAR.nudgesPerSenderPerWeek) return { ok: false, reason: 'Nudged this week.' };
  return { ok: true, reason: null, text: 'Your guild is counting on you this week' };
}

/** Rule 57: personal war honours (Ecosystem titles), from war weeks you kept. */
export function warHonours(keptWarWeeks) {
  return WAR.honours.map((n) => ({ id: `honour.war_${n}`, name: `Kept ${n} war weeks`, at: n, earned: keptWarWeeks >= n }));
}

/** Update a war record from one result. Returns a new record. */
export function addResult(record, result) {
  const key = { win: 'w', draw: 'd', loss: 'l' }[result];
  return key ? { ...record, [key]: (record[key] || 0) + 1 } : { ...record };
}
