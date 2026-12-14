/* The collection side of the drops engine: copies, sets, Fuse, unlocks, the parked Swap
   check. Pure functions. They take a state and return new values; nothing is changed. */

import { RULES, PRINTS, RANK_SET } from '../rules.js';

/* Sets a member can complete (rule 42). Earned-only kinds (moment, rival, mythic) are not sets. */
export const SET_IDS = Object.freeze(['lift', 'habit', 'season', 'rank']);
const EARNED_SETS = Object.freeze(['moment', 'rank', 'rival', 'mythic']);

export function isEarnedSet(set) {
  return EARNED_SETS.includes(set);
}

export function rankSubject(rank) {
  return 'rank-' + rank;
}

export function seasonCatalogue(catalogue, season) {
  return (catalogue.seasons && catalogue.seasons[season]) || null;
}

/* The subjects of one set: [{ id, name, ... }]. */
export function subjectsOf(catalogue, set, season) {
  if (set === 'lift') return catalogue.lift;
  if (set === 'habit') return catalogue.habit;
  if (set === 'season') {
    const s = seasonCatalogue(catalogue, season);
    return s ? s.subjects : [];
  }
  if (set === 'rank') return RANK_SET.map((rank) => ({ id: rankSubject(rank), rank, name: rank }));
  return [];
}

/* How many copies of a subject a member has or has waiting (sealed). Pickers use this so
   two sealed drops never both "fill the gap" with the same subject. */
export function heldCount(state, subject) {
  const cards = state.cards.filter((c) => c.subject === subject).length;
  const sealed = state.drops.filter((d) => d.status === 'sealed' && d.card.subject === subject).length;
  return cards + sealed;
}

export function cardsOf(state, subject) {
  return state.cards.filter((c) => c.subject === subject);
}

/* Rolled copies that match exactly (duplicates, rule 38). Earned cards never count. */
export function copies(state, { subject, print, season }) {
  return state.cards.filter((c) => !c.earned && c.subject === subject && c.print === print && c.season === season);
}

/* Duplicate stacks: one row per subject + print + season, with its count. */
export function stacks(state) {
  const map = new Map();
  for (const card of state.cards) {
    const key = card.subject + '|' + card.print + '|' + card.season;
    const row = map.get(key);
    map.set(key, row ? { ...row, count: row.count + 1, cards: [...row.cards, card] } : { key, subject: card.subject, print: card.print, season: card.season, set: card.set, earned: card.earned, count: 1, cards: [card] });
  }
  return [...map.values()];
}

export function bestPrint(cards) {
  return cards.reduce((best, c) => (best === null || PRINTS.indexOf(c.print) > PRINTS.indexOf(best) ? c.print : best), null);
}

/* Set meter (rule 5, 42): any print counts. */
export function setProgress(state, catalogue, set, season) {
  const subjects = subjectsOf(catalogue, set, season).map((s) => {
    const owned = state.cards.filter((c) => c.subject === s.id && (set !== 'season' || c.season === season));
    return { ...s, count: owned.length, owned: owned.length > 0, best: bestPrint(owned) };
  });
  const have = subjects.filter((s) => s.owned).length;
  return { set, season, have, total: subjects.length, done: subjects.length > 0 && have === subjects.length, subjects };
}

export function percent(progress) {
  return progress.total ? Math.round((progress.have / progress.total) * 100) : 0;
}

/* ---------- serials (rule 32): per subject, print and season ---------- */

export function serialKey(subject, print, season) {
  return subject + '|' + print + '|' + season;
}

export function nextSerial(serials, subject, print, season) {
  const key = serialKey(subject, print, season);
  const n = (serials[key] || 0) + 1;
  return { serial: n, serials: { ...serials, [key]: n } };
}

export function formatSerial(n) {
  return '#' + String(n).padStart(4, '0');
}

/* ---------- Fuse (rules 39 to 41) ---------- */

export function nextPrint(print) {
  const ladder = RULES.fuse.ladder;
  const i = ladder.indexOf(print);
  return i >= 0 && i < ladder.length - 1 ? ladder[i + 1] : null;
}

export function canFuse(state, { subject, print, season }) {
  const sample = state.cards.find((c) => c.subject === subject && c.print === print && c.season === season);
  if (!sample) return { ok: false, reason: 'none', text: 'You do not own this card.' };
  if (sample.earned) return { ok: false, reason: 'earned', text: 'Earned cards never fuse.' };
  const up = nextPrint(print);
  if (!up) return { ok: false, reason: 'top', text: print === 'legendary' ? 'Legendary is the top rolled print. It cannot fuse.' : 'This print cannot fuse.' };
  const have = copies(state, { subject, print, season }).length;
  const need = RULES.fuse.copies;
  if (have < need) return { ok: false, reason: 'short', have, need, text: 'Needs ' + need + ' copies. You have ' + have + '.' };
  return { ok: true, have, need, to: up };
}

/* Uses exactly 3 copies, the oldest first. Returns { ok, state, card, used } or { ok:false, ... }. */
export function fuse(state, query, day) {
  const check = canFuse(state, query);
  if (!check.ok) return { ...check, state };
  const used = copies(state, query).slice(0, RULES.fuse.copies);
  const usedIds = new Set(used.map((c) => c.id));
  const { serial, serials } = nextSerial(state.serials, query.subject, check.to, query.season);
  const seq = state.seq + 1;
  const card = {
    id: 'c' + seq, dropId: null, subject: query.subject, set: used[0].set, print: check.to,
    season: query.season, serial, earned: false, origin: 'fuse', day: day || state.today,
    why: { type: 'fuse', from: query.print, count: RULES.fuse.copies, serials: used.map((c) => c.serial) },
    extra: null
  };
  const next = { ...state, seq, serials, cards: [...state.cards.filter((c) => !usedIds.has(c.id)), card] };
  return { ok: true, state: next, card, used };
}

/* ---------- accessories (rules 43 to 47): worked out from the cards, never stored ---------- */

export function unlocks(state, catalogue, rewards, ranks) {
  const titles = [];
  const frames = [];
  for (const set of SET_IDS) {
    const season = set === 'season' ? state.season : undefined;
    if (setProgress(state, catalogue, set, season).done) {
      const r = set === 'season' ? seasonReward(rewards, season) : rewards[set];
      titles.push({ id: 'title-' + set, name: r.title, from: set });
      frames.push({ id: r.frame, name: r.frameName, from: set });
    }
  }
  const banners = state.cards.filter((c) => c.set === 'mythic' || c.subject === rankSubject('olympian'))
    .map((c) => ({ id: 'banner-' + c.subject.replace(/^mythic-|^rank-/, ''), from: c.subject, season: c.season }));
  const nameplates = (ranks || []).filter((rank) => state.cards.some((c) => c.subject === rankSubject(rank)))
    .map((rank) => ({ id: 'plate-' + rank, rank }));
  return { titles, frames, banners: dedupe(banners), nameplates };
}

function seasonReward(rewards, season) {
  return { title: 'Season ' + season, frame: 'season-' + season, frameName: 'Season ' + season, ...(rewards['season-' + season] || {}) };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
}

/* ---------- Swap: PARKED, mock only (rule 75.7) ----------
   me: { age, accountDays, placed, swapsThisWeek }  friend: { isFriend }
   mine / theirs: stacks ({ subject, print, earned, count }). Returns every guard rail with ok/text. */
export function checkSwap({ me, friend, mine, theirs }) {
  const s = RULES.swap;
  const rails = [
    { id: 'friend', ok: Boolean(friend && friend.isFriend), text: 'Friends only' },
    { id: 'age', ok: Boolean(me && me.age >= s.minAge), text: s.minAge + ' or older' },
    { id: 'account', ok: Boolean(me && me.accountDays >= s.minAccountDays), text: 'Account ' + s.minAccountDays + ' days old' },
    { id: 'placed', ok: Boolean(me && me.placed), text: 'Placed in Ranked' },
    { id: 'week', ok: Boolean(me && me.swapsThisWeek < s.perWeek), text: s.perWeek + ' swaps a week' }
  ];
  if (mine) {
    rails.push({ id: 'dupe-mine', ok: mine.count >= 2, text: 'You give a duplicate (you keep one)' });
    rails.push({ id: 'print-mine', ok: s.prints.includes(mine.print) && !mine.earned, text: 'Common or Rare only, never earned cards' });
  }
  if (mine && theirs) {
    rails.push({ id: 'dupe-theirs', ok: theirs.count >= 2, text: 'They give a duplicate too' });
    rails.push({ id: 'same-print', ok: mine.print === theirs.print, text: '1 for 1, same print' });
    rails.push({ id: 'different', ok: mine.subject !== theirs.subject, text: 'A different card from yours' });
  }
  return { ok: rails.every((r) => r.ok), rails };
}

/* PARKED mock only: give one rolled duplicate, get one card of the same print. In v1 cards
   never move between accounts (rule 50); this exists so the Swap screen can be clicked. */
export function swapMock(state, { give, receive, day }) {
  const card = state.cards.find((c) => c.id === give);
  if (!card || card.earned || card.print !== receive.print) return { ok: false, state, text: 'Swap refused by the guard rails.' };
  const { serial, serials } = nextSerial(state.serials, receive.subject, receive.print, receive.season);
  const seq = state.seq + 1;
  const got = { id: 'c' + seq, dropId: null, subject: receive.subject, set: receive.set, print: receive.print, season: receive.season, serial, earned: false, origin: 'swap', day: day || state.today, why: { type: 'swap', from: receive.from }, extra: null };
  return { ok: true, card: got, state: { ...state, seq, serials, cards: [...state.cards.filter((c) => c.id !== give), got] } };
}
