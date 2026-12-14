// Read models for the screens, built from the backend state with the Ecosystem engine.
// (In the app these would be server RPCs; here the fake backend's data is enough.)

import { warScore, shadowScore, bandFor, pairBand, nextSettle } from '../ecosystem/wars.js';
import { objectiveMet } from '../ecosystem/guilds.js';

export const myGuild = (api) => api.state.eco.guilds.find((g) => g.members.some((m) => m.userId === api.ME.id)) || null;
export const guildById = (api, id) => api.state.eco.guilds.find((g) => g.id === id) || null;
export const myRole = (api, guild) => guild?.members.find((m) => m.userId === api.ME.id)?.role || null;
export const personName = (api, id) => (id === api.ME.id ? 'You' : api.person(id)?.name || 'Someone');

/** Counted roster size at the last settle, or the roster size for a brand-new guild. */
export function countedSize(guild) {
  const last = guild.wars?.[0];
  return last ? last.score.counted : guild.members.length;
}

/** The roster is frozen at settle: people who left this week still count (rule 43). */
function frozenRoster(guild) {
  return [...guild.members.map((m) => m.userId), ...(guild.leftThisWeek || [])];
}

export function liveScore(api, guild) {
  const rows = frozenRoster(guild).map((id) => api.liveRow(id, guild));
  return { rows, score: warScore(rows) };
}

/** This week's pairing for every guild (rules 50 to 53). */
export function livePairing(api) {
  const guilds = api.state.eco.guilds;
  const out = {};
  for (let band = 0; band < 3; band += 1) {
    const inBand = guilds.filter((g) => bandFor(countedSize(g), g.optUp) === band);
    const plan = pairBand(inBand.map((g) => ({
      id: g.id,
      avg4: avgLast4(g.scores),
      recent: g.opponents || [],
      eligible: Boolean(g.wars?.[0]) && g.wars[0].score.counted >= 3,
      warsOn: g.warsOn,
    })));
    plan.pairs.forEach(([a, b]) => { out[a] = { opponent: b, band, real: true }; out[b] = { opponent: a, band, real: true }; });
    inBand.forEach((g) => {
      if (out[g.id]) return;
      if (!g.warsOn) out[g.id] = { opponent: null, band, off: true };
      else out[g.id] = { opponent: 'shadow', band, real: plan.realPairing, waitingForBand: !plan.realPairing };
    });
    out[`band${band}`] = { count: inBand.length, eligible: inBand.filter((g) => g.wars?.[0]?.score.counted >= 3).length, realPairing: plan.realPairing };
  }
  return out;
}

function avgLast4(scores = []) {
  const s = scores.filter((x) => typeof x === 'number').slice(-4);
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 50;
}

/** The full live war for one guild. */
export function liveWar(api, guild) {
  const pairing = livePairing(api)[guild.id] || { opponent: 'shadow', band: 0 };
  const mine = liveScore(api, guild);
  let them = null;
  if (pairing.opponent && pairing.opponent !== 'shadow') {
    const og = guildById(api, pairing.opponent);
    them = { guild: og, ...liveScore(api, og) };
  } else if (pairing.opponent === 'shadow') {
    them = { guild: null, shadow: shadowScore(guild.scores) };
  }
  return { guild, pairing, mine, them, settleAt: nextSettle(api.clock()), weekStart: api.SIM.weekStart, objective: objectiveMet(mine.score.kept, mine.score.counted) };
}
