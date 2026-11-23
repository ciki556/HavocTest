// @ts-check
// The stripe-webhook function: Stripe's events for saved weeks.
// Every event is checked against its Stripe-Signature over the raw bytes,
// handled once (stripe_events), and answered 200 only after every change it
// causes has been written. Anything that fails answers 500, the event stays
// unhandled and Stripe sends it again; every step gives the same answer the
// second time. No CORS: browsers never call this.
// Contract: PART2-SPEC 4.5 and 4.6.

import { json, readBytes, parseJsonBytes, isObject, newTrace, describeError, writeLog } from './http.js';
import { stripeSecrets } from './stripe.js';
import { verifyStripeSignature } from './signature.js';
import {
    rpc, settleSession, sessionFacts, chargeFacts, disputeFacts, intentOf, outcomeIn, isPaymentId,
} from './payments.js';

/** @typedef {import('./types.js').Deps} Deps */
/** @typedef {import('./http.js').Trace} Trace */
/** @typedef {import('./payments.js').PayContext} PayContext */
/** @typedef {import('./payments.js').Result} Result */
/** @typedef {{ id: string, type: string, livemode: boolean, created: number | null, object: Record<string, any> }} StripeEvent */

// Stripe's events are a few kilobytes; anything near this is not one.
const MAX_BODY = 1024 * 1024;
const EVENT_ID = /^evt_[A-Za-z0-9]+$/;
const OBJECT_ID = /^[A-Za-z0-9_]{1,255}$/;
const MAX_TYPE = 100;
/** @type {Map<string, (ctx: PayContext, object: Record<string, any>, event: StripeEvent) => Promise<Result>>} */
const HANDLERS = new Map([
    ['checkout.session.completed', settleSession],
    ['checkout.session.async_payment_succeeded', settleSession],
    ['checkout.session.expired', sessionExpired],
    ['charge.refunded', chargeRefunded],
    ['charge.dispute.created', disputeCreated],
]);

/**
 * @param {Request} req
 * @param {Deps} deps
 * @returns {Promise<Response>}
 */
export async function handleWebhook(req, deps) {
    const trace = newTrace('stripe-webhook');
    /** @type {Response} */
    let response;
    try {
        response = await route(req, deps, trace);
    } catch (error) {
        trace.note({ crash: describeError(error) });
        response = json(500, { received: false });
    }
    writeLog(deps.log, trace.line(response.status));
    return response;
}

/**
 * PART2-SPEC 4.5, steps 1 to 6.
 * @param {Request} req
 * @param {Deps} deps
 * @param {Trace} trace
 * @returns {Promise<Response>}
 */
async function route(req, deps, trace) {
    /** @param {number} status @param {string} outcome */
    const answer = (status, outcome) => {
        trace.set({ outcome });
        return json(status, { received: status === 200, outcome });
    };
    if (req.method !== 'POST') return json(405, { received: false, outcome: 'method_not_allowed' }, { Allow: 'POST' });
    const secrets = stripeSecrets(deps.env);
    if (!secrets.ok) {
        // Stripe keeps the event and tries again for days.
        trace.set({ level: 'error', problem: secrets.problem });
        return answer(503, 'not_configured');
    }
    const bytes = await readBytes(req, MAX_BODY);
    if (!bytes) return answer(400, 'too_large');
    const nowSeconds = Math.floor(deps.now() / 1000);
    const signed = await verifyStripeSignature(bytes, req.headers.get('stripe-signature'), secrets.webhookSecret, nowSeconds);
    if (!signed.ok) {
        trace.set({ signature: signed.why });
        return answer(400, 'bad_signature');
    }
    const event = eventOf(parseJsonBytes(bytes));
    if (!event) return answer(400, 'bad_event');
    trace.set({ event: event.id, type: event.type });
    if (event.livemode !== (secrets.mode === 'live')) {
        // A test event sent to a live setup, or the other way round: the
        // Dashboard's endpoint and the secrets do not belong together.
        trace.set({ level: 'error', problem: 'mode_mismatch' });
        return answer(400, 'wrong_mode');
    }
    /** @type {PayContext} */
    const ctx = { db: deps.db, fetch: deps.fetch, key: secrets.key, mode: secrets.mode, now: deps.now, trace };
    return handleEvent(ctx, event, answer);
}

/**
 * A verified event's id, type, mode, creation time and object, or null when
 * it is not shaped like a Stripe event. created (epoch seconds, when Stripe
 * made the event) is null when it is missing or not a positive whole number.
 * @param {unknown} value
 * @returns {StripeEvent | null}
 */
function eventOf(value) {
    if (!isObject(value)) return null;
    const event = /** @type {Record<string, any>} */ (value);
    const ok = typeof event.id === 'string' && EVENT_ID.test(event.id)
        && typeof event.type === 'string' && event.type.length > 0 && event.type.length <= MAX_TYPE
        && typeof event.livemode === 'boolean'
        && isObject(event.data) && isObject(event.data.object);
    if (!ok) return null;
    const created = Number.isSafeInteger(event.created) && event.created > 0 ? event.created : null;
    return { id: event.id, type: event.type, livemode: event.livemode, created, object: event.data.object };
}

/**
 * Logs the event, skips it when it was handled before, otherwise handles it
 * and marks it done once every side effect succeeded.
 * @param {PayContext} ctx
 * @param {StripeEvent} event
 * @param {(status: number, outcome: string) => Response} answer
 * @returns {Promise<Response>}
 */
async function handleEvent(ctx, event, answer) {
    const objectId = typeof event.object.id === 'string' && OBJECT_ID.test(event.object.id) ? event.object.id : null;
    const seen = await rpc(ctx, 'stripe_event_seen', {
        p_id: event.id, p_type: event.type, p_livemode: event.livemode,
        p_object: objectId, p_payment_intent: intentOf(event.object),
    });
    if (!seen.ok) return answer(500, 'db_error');
    if (seen.data === true) return answer(200, 'duplicate');
    const handler = HANDLERS.get(event.type);
    const result = handler ? await handler(ctx, event.object, event) : { done: true, outcome: 'ignored', status: null };
    if (!result.done) return answer(500, result.outcome);
    const done = await rpc(ctx, 'stripe_event_done', { p_id: event.id, p_outcome: result.outcome });
    if (!done.ok) return answer(500, 'db_error');
    return answer(200, result.outcome);
}

/**
 * checkout.session.expired: the hold of that session lapses (the month is
 * free again). Sessions of other products are 'ignored' in SQL.
 * @param {PayContext} ctx
 * @param {Record<string, any>} session
 * @returns {Promise<Result>}
 */
async function sessionExpired(ctx, session) {
    const expired = await rpc(ctx, 'saved_week_expired', { p_session: sessionFacts(session) });
    if (!expired.ok) return { done: false, outcome: 'db_error', status: null };
    notePayment(ctx, expired.data);
    return { done: true, outcome: outcomeIn(expired.data), status: null };
}

/**
 * charge.refunded: a refund we made (already recorded: 'already'), or one
 * made in Stripe's Dashboard. A charge of an unknown payment stays logged
 * with its payment intent; a later settle applies it. The event's created
 * time is when Stripe made the refund: SQL judges "before the start" at that
 * moment, so a refund recorded late (the cancel's own record failed, a
 * webhook outage) still ends a week it was made before.
 * @param {PayContext} ctx
 * @param {Record<string, any>} charge
 * @param {StripeEvent} event
 * @returns {Promise<Result>}
 */
async function chargeRefunded(ctx, charge, event) {
    const facts = { ...chargeFacts(charge), refunded_at: event.created };
    const recorded = await rpc(ctx, 'payments_record_refund', { p_charge: facts, p_reason: null });
    if (!recorded.ok) return { done: false, outcome: 'db_error', status: null };
    notePayment(ctx, recorded.data);
    return { done: true, outcome: outcomeIn(recorded.data), status: null };
}

/**
 * charge.dispute.created: the payment is disputed and the member's buying
 * pauses; a week that has not started is taken back.
 * @param {PayContext} ctx
 * @param {Record<string, any>} dispute
 * @returns {Promise<Result>}
 */
async function disputeCreated(ctx, dispute) {
    const recorded = await rpc(ctx, 'payments_record_dispute', { p_dispute: disputeFacts(dispute) });
    if (!recorded.ok) return { done: false, outcome: 'db_error', status: null };
    notePayment(ctx, recorded.data);
    return { done: true, outcome: outcomeIn(recorded.data), status: null };
}

/**
 * Puts the payment id a SQL answer names into the log line.
 * @param {PayContext} ctx
 * @param {unknown} data
 */
function notePayment(ctx, data) {
    const id = isObject(data) ? /** @type {Record<string, unknown>} */ (data).payment_id : null;
    if (isPaymentId(id)) ctx.trace.set({ payment: id });
}
