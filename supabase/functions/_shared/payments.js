// @ts-check
// The money side both functions share: settling a Checkout Session (the
// grant in SQL, then what its answer asks for: expiring the member's
// superseded checkout and making the refund the database says is owed),
// recording refunds, and database calls that note their failures in the
// request's log line. PART2-SPEC 3.6, 4.5 and 4.6.
//
// What Stripe sends is passed to SQL as "facts": only the fields SQL reads,
// each with the type SQL expects or null. Stripe's objects also carry names,
// emails and addresses; they never leave here. A field of the wrong shape
// becomes null, so SQL's checks fail (and the money goes back) instead of a
// cast error failing the settle on every retry.

import { stripe, isSessionId, isIntentId } from './stripe.js';
import { describeError, isDay, isObject, MAX_LOGGED_MESSAGE } from './http.js';

/** @typedef {import('./types.js').Db} Db */
/** @typedef {import('./types.js').FetchLike} FetchLike */
/** @typedef {import('./http.js').Trace} Trace */
/** @typedef {import('./stripe.js').StripeAnswer} StripeAnswer */

/**
 * What a request works with once its secrets are known.
 * @typedef {object} PayContext
 * @property {Db} db
 * @property {FetchLike} fetch
 * @property {string} key           the Stripe key
 * @property {'test' | 'live'} mode the key's mode
 * @property {() => number} now
 * @property {Trace} trace
 */

/**
 * How a settle or a refund ended. done is false when a step failed that must
 * be tried again (the webhook then answers 500 and Stripe sends the event
 * again; every step gives the same answer the second time).
 * @typedef {object} Result
 * @property {boolean} done
 * @property {string} outcome
 * @property {string | null} status   the payment's status afterwards, when known
 * @property {string | null} [reason] why a payment was refunded, when it was
 * @property {unknown} [paymentId]
 * @property {unknown} [startsOn]
 * @property {unknown} [endsOn]
 */

/**
 * A refund the database says is owed (saved_week_settle's `refund`).
 * @typedef {object} Owed
 * @property {unknown} payment_intent
 * @property {unknown} amount_cents
 * @property {unknown} [reason]         month_used, overlap, mismatch, account_deleted, unknown
 * @property {unknown} [stripe_reason]  'duplicate' or null
 */

const DUPLICATE_REASONS = new Set(['month_used', 'overlap']);
const REFUNDED = new Set(['refunded', 'already']);
const PAYMENT_ID = /^[1-9]\d{0,15}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY = /^[a-z]{3}$/i;
const WORD = /^[a-z0-9_]{1,64}$/;
const OBJECT_ID = /^[A-Za-z0-9_]{1,255}$/;

/**
 * One database call. Never throws: a failure is noted in the log line (its
 * code and the start of its message) and comes back as {ok: false}.
 * @param {PayContext} ctx
 * @param {string} fn
 * @param {Record<string, unknown>} args
 * @returns {Promise<{ ok: boolean, data: any }>}
 */
export async function rpc(ctx, fn, args) {
    try {
        const { data, error } = await ctx.db.rpc(fn, args);
        if (!error) return { ok: true, data };
        ctx.trace.note({ db: fn, code: error.code || null, message: String(error.message || '').slice(0, MAX_LOGGED_MESSAGE) });
    } catch (error) {
        ctx.trace.note({ db: fn, code: 'thrown', message: describeError(error) });
    }
    return { ok: false, data: null };
}

/**
 * Notes a failed Stripe call: what was asked, the status, Stripe's error
 * type and code. Never its message, which can echo an email.
 * @param {PayContext} ctx
 * @param {string} what
 * @param {StripeAnswer} answer
 */
export function noteStripe(ctx, what, answer) {
    const error = answer.error || { type: null, code: null };
    ctx.trace.note({ stripe: what, status: answer.status, type: error.type, code: error.code });
}

/**
 * A payment row's id: a positive integer, or its digits.
 * @param {unknown} id
 * @returns {boolean}
 */
export function isPaymentId(id) {
    return (typeof id === 'number' || typeof id === 'string') && PAYMENT_ID.test(String(id));
}

// ---- facts: what SQL reads of Stripe's objects --------------------------

/**
 * @param {unknown} value
 * @returns {any}
 */
function asObject(value) {
    return isObject(value) ? value : {};
}

/** @param {unknown} v */
const word = (v) => (typeof v === 'string' && WORD.test(v) ? v : null);
/** @param {unknown} v */
const cents = (v) => (Number.isSafeInteger(v) && Number(v) >= 0 ? v : null);
/** @param {unknown} v */
const bool = (v) => (typeof v === 'boolean' ? v : null);
/** @param {unknown} v */
const uuid = (v) => (typeof v === 'string' && UUID.test(v) ? v : null);
/** @param {unknown} v */
const objectId = (v) => (typeof v === 'string' && OBJECT_ID.test(v) ? v : null);

/**
 * The payment intent a Stripe object names (as an id or expanded), if any.
 * @param {unknown} object
 * @returns {string | null}
 */
export function intentOf(object) {
    const value = asObject(object).payment_intent;
    const id = isObject(value) ? value.id : value;
    return isIntentId(id) ? id : null;
}

/**
 * The fields of a Checkout Session saved_week_settle and saved_week_expired read.
 * @param {unknown} session
 * @returns {Record<string, unknown>}
 */
export function sessionFacts(session) {
    const s = asObject(session);
    return {
        id: isSessionId(s.id) ? s.id : null,
        object: s.object === 'checkout.session' ? s.object : null,
        mode: word(s.mode),
        status: word(s.status),
        payment_status: word(s.payment_status),
        amount_total: cents(s.amount_total),
        currency: typeof s.currency === 'string' && CURRENCY.test(s.currency) ? s.currency.toLowerCase() : null,
        client_reference_id: uuid(s.client_reference_id),
        livemode: bool(s.livemode),
        payment_intent: intentOf(s),
        metadata: ourMetadata(s.metadata),
    };
}

/**
 * Only the metadata the checkout function writes, each value in its shape.
 * @param {unknown} metadata
 * @returns {Record<string, string>}
 */
function ourMetadata(metadata) {
    const m = asObject(metadata);
    return {
        ...(typeof m.payment_id === 'string' && PAYMENT_ID.test(m.payment_id) ? { payment_id: m.payment_id } : {}),
        ...(uuid(m.user_id) ? { user_id: m.user_id } : {}),
        ...(word(m.product) ? { product: m.product } : {}),
        ...(isDay(m.starts_on) ? { starts_on: m.starts_on } : {}),
    };
}

/**
 * The fields of a Charge payments_record_refund reads.
 * @param {unknown} charge
 * @returns {Record<string, unknown>}
 */
export function chargeFacts(charge) {
    const c = asObject(charge);
    return {
        id: objectId(c.id),
        payment_intent: intentOf(c),
        amount: cents(c.amount),
        amount_refunded: cents(c.amount_refunded),
        refunded: bool(c.refunded),
        livemode: bool(c.livemode),
    };
}

/**
 * The fields of a Dispute payments_record_dispute reads.
 * @param {unknown} dispute
 * @returns {Record<string, unknown>}
 */
export function disputeFacts(dispute) {
    const d = asObject(dispute);
    return {
        id: objectId(d.id),
        payment_intent: intentOf(d),
        amount: cents(d.amount),
        reason: word(d.reason),
        status: word(d.status),
        livemode: bool(d.livemode),
    };
}

/**
 * True for a Checkout Session that is complete and paid.
 * @param {any} session
 * @returns {boolean}
 */
export function isPaidSession(session) {
    return isObject(session) && session.status === 'complete' && session.payment_status === 'paid';
}

/**
 * The outcome a SQL function answered: {outcome: '...'} or the bare word.
 * @param {unknown} data
 * @returns {string}
 */
export function outcomeIn(data) {
    if (typeof data === 'string') return data;
    const outcome = asObject(data).outcome;
    return typeof outcome === 'string' ? outcome : 'unknown';
}

// ---- settling a paid session --------------------------------------------

/**
 * Settles a Checkout Session read from Stripe or sent in an event: the grant
 * (or why there is none) in SQL, then the follow-ups its answer asks for.
 * The member's superseded checkouts are expired first (best effort), then a
 * refund the database says is owed is made and recorded.
 * @param {PayContext} ctx
 * @param {unknown} session
 * @returns {Promise<Result>}
 */
export async function settleSession(ctx, session) {
    const settle = await rpc(ctx, 'saved_week_settle', { p_session: sessionFacts(session) });
    const answer = settle.ok && isObject(settle.data) ? settle.data : null;
    if (!answer) return { done: false, outcome: 'db_error', status: null };
    if (isPaymentId(answer.payment_id)) ctx.trace.set({ payment: answer.payment_id });
    await expireSessions(ctx, answer.expire_sessions);
    const refund = isObject(answer.refund) ? answer.refund : null;
    const known = {
        paymentId: answer.payment_id ?? null,
        startsOn: answer.starts_on ?? null,
        endsOn: answer.ends_on ?? null,
        reason: refund && typeof refund.reason === 'string' ? refund.reason : null,
    };
    if (!refund) return { done: true, outcome: outcomeIn(answer), status: answer.status ?? null, ...known };
    return { ...(await refundOwed(ctx, answer.payment_id, refund)), ...known };
}

/**
 * The refund a refund_due payment row is owed (for confirm's retry).
 * @param {any} payment  a saved_week_latest payment
 * @returns {Owed}
 */
export function owedFromPayment(payment) {
    const reason = typeof payment.reason === 'string' ? payment.reason : null;
    return {
        payment_intent: payment.payment_intent,
        amount_cents: payment.amount_cents,
        reason,
        stripe_reason: reason && DUPLICATE_REASONS.has(reason) ? 'duplicate' : null,
    };
}

/**
 * A refund's Idempotency-Key, new for every attempt. Stripe saves a key's
 * first answer once the call starts running, a 500 included, and replays it
 * for at least a day: one key per payment would turn a single Stripe failure
 * into a day of failed retries (owed refunds stuck, cancels refused). A second
 * attempt needs no key to be safe: these refunds name no amount, so Stripe
 * refunds what is left, and answers charge_already_refunded when nothing is,
 * which every caller counts as done. PART2-SPEC 4.6, DP1.
 * @param {unknown} paymentId
 * @returns {string}
 */
export function refundKey(paymentId) {
    return `refund-${paymentId}-${crypto.randomUUID()}`;
}

/**
 * Makes a refund the database says is owed, then records it. Stripe saying
 * the charge is already refunded counts as done; a disputed charge is left to
 * the dispute (Stripe refuses to refund it). Any other failure is not done:
 * the webhook answers 500 and Stripe sends the event again, and confirm tries
 * again on the member's next check. Each attempt has a key of its own
 * (refundKey), so a retry is never handed an earlier attempt's saved failure,
 * and a retry after a refund Stripe made but never confirmed is told the
 * charge is already refunded.
 * @param {PayContext} ctx
 * @param {unknown} paymentId
 * @param {Owed} owed
 * @returns {Promise<Result>}
 */
export async function refundOwed(ctx, paymentId, owed) {
    const intent = owed && owed.payment_intent;
    if (!isPaymentId(paymentId) || !isIntentId(intent)) {
        ctx.trace.set({ level: 'error' });
        ctx.trace.note({ refund: 'nothing_to_refund' });
        return { done: true, outcome: 'refund_failed', status: 'refund_due' };
    }
    const reason = typeof owed.reason === 'string' ? owed.reason : null;
    const res = await stripe(ctx, 'POST', '/v1/refunds', {
        payment_intent: intent,
        reason: owed.stripe_reason === 'duplicate' ? 'duplicate' : null,
        metadata: { payment_id: String(paymentId), why: reason || 'refund' },
    }, refundKey(paymentId));
    const code = res.error && res.error.code;
    if (res.ok || code === 'charge_already_refunded') return recordFullRefund(ctx, intent, owed.amount_cents, reason);
    noteStripe(ctx, 'refund', res);
    if (code === 'charge_disputed') return { done: true, outcome: 'refund_disputed', status: 'refund_due' };
    return { done: false, outcome: 'refund_failed', status: 'refund_due' };
}

/**
 * Records a payment as refunded in full. The refunds made here never name an
 * amount, so Stripe refunds whatever was left and the charge is then fully
 * refunded.
 * @param {PayContext} ctx
 * @param {string} paymentIntent
 * @param {unknown} amountCents   the payment row's amount
 * @param {string | null} reason
 * @returns {Promise<Result>}
 */
export async function recordFullRefund(ctx, paymentIntent, amountCents, reason) {
    const amount = cents(amountCents);
    if (amount === null || amount === 0) {
        ctx.trace.note({ refund: 'bad_amount' });
        return { done: false, outcome: 'db_error', status: 'refund_due' };
    }
    const recorded = await rpc(ctx, 'payments_record_refund', {
        p_charge: { payment_intent: paymentIntent, amount, amount_refunded: amount },
        p_reason: reason,
    });
    if (!recorded.ok) return { done: false, outcome: 'db_error', status: 'refund_due' };
    const outcome = outcomeIn(recorded.data);
    return REFUNDED.has(outcome)
        ? { done: true, outcome: 'refunded', status: 'refunded' }
        : { done: true, outcome, status: 'refund_due' };
}

// ---- sessions at Stripe ---------------------------------------------------

/**
 * Expires checkouts a payment made pointless. Best effort: a failure is noted
 * and otherwise ignored (a payment on one would still be settled).
 * @param {PayContext} ctx
 * @param {unknown} ids
 * @returns {Promise<void>}
 */
export async function expireSessions(ctx, ids) {
    for (const id of Array.isArray(ids) ? ids : []) await expireSession(ctx, id);
}

/**
 * Expires one Checkout Session at Stripe, so it can no longer be paid. Best
 * effort: true when Stripe expired it.
 * @param {PayContext} ctx
 * @param {unknown} id
 * @returns {Promise<boolean>}
 */
export async function expireSession(ctx, id) {
    if (!isSessionId(id)) return false;
    const res = await stripe(ctx, 'POST', `/v1/checkout/sessions/${id}/expire`);
    if (!res.ok) noteStripe(ctx, 'expire', res);
    return res.ok;
}

/**
 * Reads one Checkout Session from Stripe. An answer about another session
 * counts as a failure.
 * @param {PayContext} ctx
 * @param {string} id   checked with isSessionId first
 * @returns {Promise<StripeAnswer>}
 */
export async function readSession(ctx, id) {
    const res = await stripe(ctx, 'GET', `/v1/checkout/sessions/${id}`);
    if (res.ok && !(isObject(res.body) && res.body.id === id)) {
        const wrong = { ok: false, status: res.status, body: null, error: { type: 'api_error', code: 'unexpected_answer', message: '' } };
        noteStripe(ctx, 'read_session', wrong);
        return wrong;
    }
    if (!res.ok) noteStripe(ctx, 'read_session', res);
    return res;
}
