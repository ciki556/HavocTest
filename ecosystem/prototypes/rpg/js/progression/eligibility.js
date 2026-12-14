// System 2 (Progression): anti-cheat tiers (RPG verdict section H). Pure functions, no DOM.
// Works only from log summaries the server makes. Never device data, GPS or ID (rule 67).

import { ELIGIBILITY } from './config/progression-rules.js';

const F = ELIGIBILITY.flags;

/** The four log checks that raise a flag (rule 63). Each reason has a plain line for the person. */
export const FLAG_REASONS = Object.freeze({
  typo_drops: `${F.typoDrops} or more big-lift entries were set aside as likely typos in ${F.typoWindowWeeks} weeks.`,
  set_cap: 'A day reached the 300-set limit.',
  fast_sets: `${F.fastRunSets} or more sets in a row were logged under ${F.fastGapSeconds} seconds apart.`,
  twin_logs: `Your logs matched another account's exercises, kg and reps exactly on ${F.twinDays} or more days.`,
});

/** logs = { typoDrops4w, setCapHits, longestFastRun, twinDays } */
export function detectFlags(logs) {
  const l = { typoDrops4w: 0, setCapHits: 0, longestFastRun: 0, twinDays: 0, ...logs };
  const out = [];
  if (l.typoDrops4w >= F.typoDrops) out.push('typo_drops');
  if (l.setCapHits >= F.setCapHits) out.push('set_cap');
  if (l.longestFastRun >= F.fastRunSets) out.push('fast_sets');
  if (l.twinDays >= F.twinDays) out.push('twin_logs');
  return Object.freeze(out);
}

/**
 * input = { accountAgeDays, placed, logs, cleanDaysSinceFlag, adminReviewPassed, flagRaisedOn }
 * Tier 1 casual is always on (today's guards already run on every log).
 * Tier 2 competitive: 7+ days, placed, not under review.
 * Tier 3 valuable: 30+ days, competitive, and a manual admin review passed.
 */
export function eligibility(input) {
  const i = { accountAgeDays: 0, placed: false, logs: {}, cleanDaysSinceFlag: 0, adminReviewPassed: false, ...input };
  const flags = detectFlags(i.logs);
  const cleared = flags.length > 0 && i.cleanDaysSinceFlag >= ELIGIBILITY.clearAfterCleanDays;
  const underReview = flags.length > 0 && !cleared;
  const oldEnough = i.accountAgeDays >= ELIGIBILITY.competitiveAccountDays;
  const competitive = oldEnough && i.placed && !underReview;
  const valuable = competitive && i.accountAgeDays >= ELIGIBILITY.valuableAccountDays && i.adminReviewPassed;
  const blockers = [];
  if (!oldEnough) blockers.push(`Account is under ${ELIGIBILITY.competitiveAccountDays} days old.`);
  if (!i.placed) blockers.push('Not placed in Ranked yet.');
  if (underReview) blockers.push('Under review.');
  return Object.freeze({
    casual: true,
    competitive,
    valuable,
    underReview,
    flags: underReview ? flags : Object.freeze([]),
    reasons: Object.freeze((underReview ? flags : []).map((f) => FLAG_REASONS[f])),
    blockers: Object.freeze(blockers),
    clearsInDays: underReview ? ELIGIBILITY.clearAfterCleanDays - i.cleanDaysSinceFlag : 0,
  });
}

/**
 * The appeal ("Ask for a review"). Validates the person's input and returns a new request.
 * Only preset reasons plus an optional short note; nothing else is asked for.
 */
export const APPEAL_REASONS = Object.freeze({
  real_session: 'These were real sessions. I can explain them.',
  logged_late: 'I logged a whole session at once after training.',
  shared_plan: 'I train with a friend and we follow the same plan.',
  other: 'Something else.',
});
export const APPEAL_NOTE_MAX = 280;

export function makeAppeal({ userId, reason, note = '', nowIso }) {
  if (!APPEAL_REASONS[reason]) return { ok: false, error: 'Pick one of the reasons.' };
  const text = String(note).trim();
  if (text.length > APPEAL_NOTE_MAX) return { ok: false, error: `Keep the note under ${APPEAL_NOTE_MAX} characters.` };
  const sent = Date.parse(nowIso);
  if (Number.isNaN(sent)) return { ok: false, error: 'Bad clock.' };
  const answerBy = new Date(sent + ELIGIBILITY.appealAnswerDays * 86400000).toISOString();
  return { ok: true, appeal: Object.freeze({ id: `appeal:${userId}:${nowIso}`, userId, reason, note: text, sentAt: nowIso, answerBy, status: 'waiting' }) };
}
