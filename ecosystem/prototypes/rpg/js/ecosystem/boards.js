// System 3 (Ecosystem): boards, inspect and the loadout (RPG verdict sections G and A).
// Reads character snapshots (havoc.character-snapshot/1). Never writes to them.
// Level never ranks anyone. The pace bar is never shown.

import { BOARDS } from './config/ecosystem-rules.js';
import { bandFor } from './wars.js';

const NOTES = Object.freeze({
  friends: 'Ranked RP, you and your friends. Everyone on your friends list shows here.',
  guild: 'Kept weeks this season inside your guild. No lifts, so the strongest member has no edge.',
  region: 'Ranked RP inside your country. Needs a 7-day-old account, Ranked placement and no review open.',
  global: `The existing top ${BOARDS.globalSize}. Same rules as Region.`,
  guilds: 'Guild weeks kept this season, inside your band, so small guilds only meet small guilds.',
});

export function boardNote(tab) {
  return NOTES[tab] || '';
}

const competitive = (snap) => Boolean(snap?.eligibility?.competitive);

function rankRows(rows, value) {
  const sorted = [...rows].sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name));
  let place = 0;
  let last = null;
  return sorted.map((r, i) => {
    const v = value(r);
    if (v !== last) { place = i + 1; last = v; }
    return { ...r, place, value: v };
  });
}

/**
 * ctx = { meId, people: [{ id, name, country, snapshot, guildId }], friends: [id],
 *         guilds: [{ id, name, weeksKept, counted, optUp, banner }], myGuildId, tier }
 * Returns { tab, rows, note, me: { shown, why } }.
 */
export function buildBoard(tab, ctx) {
  if (!BOARDS.tabs.includes(tab)) throw new Error(`Unknown board ${tab}`);
  const me = ctx.people.find((p) => p.id === ctx.meId);
  const tierOk = (p) => !ctx.tier || ctx.tier === 'all' || p.snapshot.rank.key === ctx.tier;
  const withMe = (rows, why) => {
    const shown = rows.some((r) => r.id === ctx.meId);
    return { shown, why: shown ? null : why };
  };

  if (tab === 'guilds') {
    const mine = ctx.guilds.find((g) => g.id === ctx.myGuildId);
    const band = ctx.band ?? (mine ? bandFor(mine.counted, mine.optUp) : 0);
    const rows = rankRows(ctx.guilds.filter((g) => bandFor(g.counted, g.optUp) === band).map((g) => ({ ...g, isMe: g.id === ctx.myGuildId })), (g) => g.weeksKept);
    return { tab, band, rows, note: NOTES.guilds, me: { shown: Boolean(mine), why: mine ? null : 'Join a guild to see it here.' } };
  }

  let pool;
  let value;
  let why = null;
  if (tab === 'friends') {
    pool = ctx.people.filter((p) => p.id === ctx.meId || ctx.friends.includes(p.id));
    value = (p) => p.snapshot.rp;
  } else if (tab === 'guild') {
    if (!ctx.myGuildId) return { tab, rows: [], note: NOTES.guild, me: { shown: false, why: 'Join a guild to see this board.' } };
    pool = ctx.people.filter((p) => p.guildId === ctx.myGuildId && competitive(p.snapshot));
    value = (p) => p.snapshot.season.keptWeeks;
  } else if (tab === 'region') {
    pool = ctx.people.filter((p) => p.country === me.country && competitive(p.snapshot));
    value = (p) => p.snapshot.rp;
  } else {
    pool = ctx.people.filter((p) => competitive(p.snapshot));
    value = (p) => p.snapshot.rp;
  }
  if (tab !== 'guild') pool = pool.filter(tierOk);
  let rows = rankRows(pool.map((p) => ({ id: p.id, name: p.name, country: p.country, rank: p.snapshot.rank.key, level: p.snapshot.level, isMe: p.id === ctx.meId, score: value(p) })), (r) => r.score);
  if (tab === 'global') rows = rows.slice(0, BOARDS.globalSize);
  if (me && !rows.some((r) => r.isMe)) {
    if (me.snapshot.eligibility.underReview) why = 'You are under review, so you are hidden from this board until it clears.';
    else if (!competitive(me.snapshot)) why = 'Boards need a 7-day-old account and Ranked placement.';
    else if (ctx.tier && ctx.tier !== 'all' && me.snapshot.rank.key !== ctx.tier) why = 'You are in another tier.';
    else if (tab === 'global') why = `You are outside the top ${BOARDS.globalSize}.`;
  }
  return { tab, rows, note: NOTES[tab], me: { ...withMe(rows, why), why } };
}

/**
 * Rule 61: what a viewer may see of another member.
 * Guildmates: face, name, rank, Level, title, kept weeks this season and the radar.
 * Strangers: face, name, rank, Level and title. Lifts only with show_records on.
 * Never: pace bar, bodyweight, age, sex.
 */
export function inspectView({ viewerGuildId, target, snapshot, loadout, records }) {
  const guildmate = Boolean(viewerGuildId) && target.guildId === viewerGuildId;
  const view = {
    name: target.name,
    initials: target.initials,
    country: target.country,
    rank: snapshot.rank.key,
    rp: snapshot.rp,
    level: snapshot.level,
    title: loadout?.title || null,
    frame: loadout?.frame || null,
    guildmate,
    underReview: snapshot.eligibility.underReview,
  };
  if (guildmate) {
    view.keptWeeks = snapshot.season.keptWeeks;
    view.radar = Object.fromEntries(Object.entries(snapshot.stats).map(([k, s]) => [k, { value: s.value, baseline: s.baseline, rated: s.rated, source: s.source }]));
  }
  if (target.showRecords && records) view.records = records.map((r) => ({ ...r }));
  return Object.freeze(view);
}

/** Loadout: equip only what you own, one per slot. Returns a new loadout. */
export const SLOTS = Object.freeze(['title', 'frame', 'nameplate', 'badge', 'bannerPiece']);

export function equip(loadout, slot, itemId, owned) {
  if (!SLOTS.includes(slot)) return { ok: false, loadout, reason: 'Unknown slot.' };
  if (itemId !== null && !owned.some((o) => o.id === itemId && o.slot === slot)) return { ok: false, loadout, reason: 'You do not own this yet.' };
  return { ok: true, loadout: Object.freeze({ ...loadout, [slot]: itemId }) };
}
