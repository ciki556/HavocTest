// @ts-check
// The checkout function: the shop's four actions for a saved week.
//   start    hold the week in SQL and open a Stripe Checkout Session for it
//   confirm  back from Stripe: what became of the member's newest payment
//   release  back from Stripe without paying: expire the checkout, free the month
//   cancel   a booked week that has not started: a full refund
// The member comes only from the access token, never from the body.
// Contract: PART2-SPEC 4.3 and 4.4.

import { allowedOrigins, corsHeaders, json, readJson, isDay, isObject, newTrace, describeError, writeLog } from './http.js';
import { userFromRequest } from './auth.js';
import { stripe, stripeSecrets, isSessionId, isIntentId } from './stripe.js';
import { pickLang, productName, productDescription, submitMessage, dashboardDescription } from './copy.js';
import {
    rpc, noteStripe, isPaymentId, isPaidSession, sessionFacts, settleSession, refundOwed, refundKey,
    owedFromPayment, recordFullRefund, expireSession, readSession,
} from './payments.js';

/** @typedef {import('./types.js').Deps} Deps */
/** @typedef {import('./auth.js').Member} Member */
/** @typedef {import('./http.js').Trace} Trace */
/** @typedef {import('./payments.js').PayContext & { siteOrigin: string }} Ctx */
/** @typedef {{ status: number, body: Record<string, unknown> }} Reply */
/** @typedef {Record<string, unknown>} Body */
/** @typedef {(ctx: Ctx, member: Member, body: Body) => Promise<Reply>} Action */
/** @typedef {{ status: string, reason?: unknown, startsOn?: unknown, endsOn?: unknown }} State */

const MAX_BODY = 4096;
// saved_week_hold's and saved_week_cancel_check's refusals, with their HTTP
// status. busy: another request of the member's is at Stripe for this right
// now (a start making its page, a cancel refunding); try again in a moment.
// cancel_limit: 3 weeks cancelled in 30 days, with the day booking opens again.
const HOLD_REFUSALS = new Map([
    ['coming_soon', 503], ['save_account', 403], ['paused', 403], ['cancel_limit', 409], ['bad_date', 422],
    ['month_used', 409], ['overlap', 409], ['too_many', 429], ['busy', 409],
]);
const CANCEL_REFUSALS = new Map([['not_found', 404], ['not_paid', 409], ['started', 409], ['wrong_mode', 409], ['busy', 409]]);
// Stripe keeps a session open 30 minutes to 24 hours; saved_week_rules() says 31.
const SESSION_MINUTES = Object.freeze({ fallback: 31, min: 31, max: 23 * 60 });
const CURRENCY = /^[a-z]{3}$/;
/** @type {Map<string, Action>} */
const ACTIONS = new Map([['start', start], ['confirm', confirm], ['release', releaseAction], ['cancel', cancel]]);

/**
 * @param {Request} req
 * @param {Deps} deps
 * @returns {Promise<Response>}
 */
export async function handleCheckout(req, deps) {
    const origin = req.headers.get('origin');
    const allowed = allowedOrigins(deps.env);
    const preflight = req.method === 'OPTIONS';
    const cors = corsHeaders(origin, allowed, preflight ? req.headers.get('access-control-request-headers') : null);
    const trace = newTrace('checkout');
    /** @type {Response} */
    let response;
    try {
        response = await route(req, deps, origin, allowed, cors, trace);
    } catch (error) {
        trace.note({ crash: describeError(error) });
        response = json(500, { ok: false, code: 'server_error' }, cors);
    }
    writeLog(deps.log, trace.line(response.status));
    return response;
}

/**
 * The common steps of PART2-SPEC 4.3, in order, then the action.
 * @param {Request} req
 * @param {Deps} deps
 * @param {string | null} origin
 * @param {string[]} allowed
 * @param {Record<string, string>} cors
 * @param {Trace} trace
 * @returns {Promise<Response>}
 */
async function route(req, deps, origin, allowed, cors, trace) {
    const knownOrigin = origin !== null && allowed.includes(origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: knownOrigin ? 204 : 403, headers: cors });
    if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed' }, { ...cors, Allow: 'POST, OPTIONS' });
    /** @param {number} status @param {string} code */
    const refuse = (status, code) => {
        trace.set({ outcome: code });
        return json(status, { ok: false, code }, cors);
    };
    // A browser on another site gets no CORS headers, so it cannot read even this.
    if (origin !== null && !knownOrigin) {
        trace.set({ outcome: 'bad_origin' });
        return json(400, { ok: false, code: 'bad_request' });
    }
    const body = await readJson(req, MAX_BODY);
    const action = body && typeof body.action === 'string' ? ACTIONS.get(body.action) : undefined;
    if (body && action) trace.set({ action: body.action });
    if (!body) return refuse(400, 'bad_request');
    const secrets = stripeSecrets(deps.env);
    if (!secrets.ok) {
        if (secrets.problem === 'misconfigured') trace.set({ level: 'error', problem: 'misconfigured' });
        return refuse(503, 'coming_soon');
    }
    const member = await userFromRequest(req, deps.db);
    if (!member) return refuse(401, 'sign_in');
    if (!action || !isDay(body.today)) return refuse(400, 'bad_request');
    /** @type {Ctx} */
    const ctx = {
        db: deps.db, fetch: deps.fetch, key: secrets.key, mode: secrets.mode, now: deps.now, trace,
        siteOrigin: knownOrigin && origin ? origin : allowed[0],
    };
    const result = await action(ctx, member, body);
    return json(result.status, result.body, cors);
}

/**
 * @param {number} status
 * @param {Record<string, unknown>} body
 * @returns {Reply}
 */
function reply(status, body) {
    return { status, body };
}

/** @returns {Reply} */
function serverError() {
    return reply(500, { ok: false, code: 'server_error' });
}

/**
 * @param {Ctx} ctx
 * @returns {boolean}
 */
function liveKey(ctx) {
    return ctx.mode === 'live';
}

/**
 * The payment object of a SQL answer, or null.
 * @param {any} data
 * @returns {any}
 */
function paymentIn(data) {
    return isObject(data) && isObject(data.payment) ? data.payment : null;
}

/**
 * A hold whose start is still making its Stripe page: no page yet, and SQL
 * says it was made in the last opening_seconds (saved_week_latest's opening).
 * It is left alone, because its start attaches the page in a moment; letting
 * it go would make that start fail. Older SQL never says so.
 * @param {any} payment   a saved_week_latest payment
 * @returns {boolean}
 */
function isOpening(payment) {
    return payment.status === 'pending' && !isSessionId(payment.checkout_session) && payment.opening === true;
}

/**
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {unknown} paymentId
 * @param {string} reason
 */
function releaseHold(ctx, member, paymentId, reason) {
    return rpc(ctx, 'saved_week_release', { p_user: member.id, p_payment: paymentId, p_reason: reason });
}

// ---- start --------------------------------------------------------------

/**
 * start: hold the week in SQL, then open a Stripe Checkout Session for it.
 * A second tap for the same day gets the same open page back.
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {Body} body
 * @returns {Promise<Reply>}
 */
async function start(ctx, member, body) {
    if (!isDay(body.starts_on)) return reply(400, { ok: false, code: 'bad_request' });
    const args = { p_user: member.id, p_start: body.starts_on, p_today: body.today, p_livemode: liveKey(ctx) };
    let hold = await holdWeek(ctx, args);
    if (hold && hold.code === 'pending_other') {
        const stop = await replacePending(ctx, member, hold);
        if (stop) return stop;
        hold = await holdWeek(ctx, args);
    }
    if (!hold) return serverError();
    if (hold.ok === true && typeof hold.resume_url === 'string') {
        ctx.trace.set({ outcome: 'resumed' });
        return reply(200, { ok: true, url: hold.resume_url, resumed: true });
    }
    if (hold.ok !== true) return holdRefusal(ctx, hold);
    return openCheckout(ctx, member, hold.payment, pickLang(body.lang));
}

/**
 * saved_week_hold's answer, or null when the call failed.
 * @param {Ctx} ctx
 * @param {Record<string, unknown>} args
 * @returns {Promise<any>}
 */
async function holdWeek(ctx, args) {
    const hold = await rpc(ctx, 'saved_week_hold', args);
    return hold.ok && isObject(hold.data) ? hold.data : null;
}

/**
 * A refused hold as its HTTP answer, with the details the shop shows.
 * Anything not in HOLD_REFUSALS (a second pending_other included) is a 500.
 * @param {Ctx} ctx
 * @param {any} hold
 * @returns {Reply}
 */
function holdRefusal(ctx, hold) {
    const code = typeof hold.code === 'string' ? hold.code : 'server_error';
    ctx.trace.set({ outcome: code });
    const status = HOLD_REFUSALS.get(code);
    if (!status) return serverError();
    if (code === 'month_used') return reply(status, { ok: false, code, month: hold.month ?? null });
    if (code === 'overlap') return reply(status, { ok: false, code, from: hold.from ?? null, to: hold.to ?? null, kind: hold.kind ?? null });
    if (code === 'cancel_limit') return reply(status, { ok: false, code, book_from: hold.book_from ?? null });
    return reply(status, { ok: false, code });
}

/**
 * The member's open checkout is for another day, or about to lapse. Paid
 * meanwhile: settle it and stop with 409 paid. Otherwise expire it at Stripe
 * (errors ignored) and release its hold, so the caller can hold again. A
 * payment that still lands on the released hold is settled by the webhook
 * (granted while its month is free, refunded otherwise).
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {any} hold   saved_week_hold's pending_other answer
 * @returns {Promise<Reply | null>}  an answer to stop with, or null to go on
 */
async function replacePending(ctx, member, hold) {
    const sessionId = hold.session;
    if (isSessionId(sessionId)) {
        const read = await readSession(ctx, sessionId);
        if (read.ok && isPaidSession(read.body)) {
            const settled = await settleSession(ctx, read.body);
            ctx.trace.set({ outcome: 'paid', settled: settled.outcome });
            return reply(409, { ok: false, code: 'paid' });
        }
        await expireSession(ctx, sessionId);
    }
    const payment = paymentIn(hold);
    if (!payment || !isPaymentId(payment.id)) return serverError();
    const released = await releaseHold(ctx, member, payment.id, 'replaced');
    return released.ok ? null : serverError();
}

/**
 * Opens the Checkout Session for a new hold and attaches it to the hold. Any
 * failure releases the hold, so the month is free again at once.
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {any} payment   the hold's payment
 * @param {import('./copy.js').Lang} lang
 * @returns {Promise<Reply>}
 */
async function openCheckout(ctx, member, payment, lang) {
    if (!validHold(payment)) {
        ctx.trace.set({ outcome: 'bad_hold' });
        if (isObject(payment) && isPaymentId(payment.id)) await releaseHold(ctx, member, payment.id, 'server_error');
        return serverError();
    }
    ctx.trace.set({ payment: payment.id });
    const expiresAt = Math.floor(ctx.now() / 1000) + (await sessionMinutes(ctx)) * 60;
    const params = sessionParams(member, payment, lang, ctx.siteOrigin, expiresAt);
    const created = await stripe(ctx, 'POST', '/v1/checkout/sessions', params, `checkout-${payment.id}`);
    const session = created.ok && isObject(created.body) ? created.body : null;
    if (!session || !isSessionId(session.id) || typeof session.url !== 'string' || !session.url.startsWith('https://')) {
        noteStripe(ctx, 'create_session', created);
        await releaseHold(ctx, member, payment.id, 'stripe_error');
        ctx.trace.set({ outcome: 'stripe_error' });
        return reply(502, { ok: false, code: 'stripe_error' });
    }
    const attached = await rpc(ctx, 'saved_week_attach', {
        p_payment: payment.id, p_session: session.id, p_url: session.url,
        p_expires_at: new Date((Number.isSafeInteger(session.expires_at) ? session.expires_at : expiresAt) * 1000).toISOString(),
    });
    if (!attached.ok) {
        await expireSession(ctx, session.id);
        await releaseHold(ctx, member, payment.id, 'server_error');
        ctx.trace.set({ outcome: 'attach_failed' });
        return serverError();
    }
    ctx.trace.set({ outcome: 'opened' });
    return reply(200, { ok: true, url: session.url });
}

/**
 * A hold's payment that can be charged: an id, a positive whole amount in
 * cents, a three-letter currency and its two days.
 * @param {any} payment
 * @returns {boolean}
 */
function validHold(payment) {
    return isObject(payment) && isPaymentId(payment.id)
        && Number.isSafeInteger(payment.amount_cents) && payment.amount_cents > 0
        && typeof payment.currency === 'string' && CURRENCY.test(payment.currency)
        && isDay(payment.starts_on) && isDay(payment.ends_on);
}

/**
 * How long Stripe keeps the page open: saved_week_rules().session_minutes,
 * inside Stripe's limits; 31 when the rules cannot be read.
 * @param {Ctx} ctx
 * @returns {Promise<number>}
 */
async function sessionMinutes(ctx) {
    const rules = await rpc(ctx, 'saved_week_rules', {});
    const minutes = Number(rules.ok && isObject(rules.data) ? rules.data.session_minutes : NaN);
    if (!Number.isInteger(minutes)) return SESSION_MINUTES.fallback;
    return Math.min(SESSION_MINUTES.max, Math.max(SESSION_MINUTES.min, minutes));
}

/**
 * The Checkout Session of PART2-SPEC 4.4. The price comes from the hold
 * (saved_week_rules() in SQL), so what the shop shows is what Stripe charges.
 * @param {Member} member
 * @param {any} payment
 * @param {import('./copy.js').Lang} lang
 * @param {string} origin
 * @param {number} expiresAt   unix seconds
 * @returns {Record<string, unknown>}
 */
function sessionParams(member, payment, lang, origin, expiresAt) {
    const paymentId = String(payment.id);
    return {
        mode: 'payment',
        line_items: [{
            quantity: 1,
            price_data: {
                currency: payment.currency,
                unit_amount: payment.amount_cents,
                product_data: {
                    name: productName(lang),
                    description: productDescription(lang, payment.starts_on, payment.ends_on),
                },
            },
        }],
        payment_method_types: ['card'],
        client_reference_id: member.id,
        metadata: { payment_id: paymentId, user_id: member.id, product: 'saved_week', starts_on: payment.starts_on },
        payment_intent_data: {
            metadata: { payment_id: paymentId, product: 'saved_week' },
            description: dashboardDescription(payment.starts_on, payment.ends_on),
        },
        customer_email: member.email,
        locale: lang,
        submit_type: 'pay',
        custom_text: { submit: { message: submitMessage(lang, payment.starts_on, payment.starts_today === true) } },
        expires_at: expiresAt,
        adaptive_pricing: { enabled: false },
        success_url: `${origin}/html/payment.html?checkout=done`,
        cancel_url: `${origin}/html/payment.html?checkout=back`,
    };
}

// ---- confirm ------------------------------------------------------------

/**
 * confirm: what became of the member's newest payment. Stripe is read at most
 * once every 2 s per payment (saved_week_latest's may_read); a paid session
 * is settled at once, so the week shows even before the webhook comes.
 * @param {Ctx} ctx
 * @param {Member} member
 * @returns {Promise<Reply>}
 */
async function confirm(ctx, member) {
    const latest = await rpc(ctx, 'saved_week_latest', { p_user: member.id });
    if (!latest.ok) return serverError();
    const payment = paymentIn(latest.data);
    if (!payment) {
        ctx.trace.set({ outcome: 'none' });
        return reply(200, { ok: true, status: 'none', payment_id: null, starts_on: null, ends_on: null, reason: null });
    }
    ctx.trace.set({ payment: payment.id });
    const state = await freshState(ctx, member, payment, latest.data.may_read === true);
    const status = state.status === 'pending' ? 'open' : state.status;
    ctx.trace.set({ outcome: status });
    return reply(200, {
        ok: true, status, payment_id: payment.id,
        starts_on: state.startsOn ?? payment.starts_on ?? null,
        ends_on: state.endsOn ?? payment.ends_on ?? null,
        reason: state.reason ?? payment.reason ?? null,
    });
}

/**
 * A payment's state after asking Stripe, when it may be asked: a refund owed
 * is tried again, a hold's session is read and settled, expired or left
 * open. A hold that never got a session is released, unless its start is
 * still making the page (then it is open).
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {any} payment
 * @param {boolean} mayRead
 * @returns {Promise<State>}
 */
async function freshState(ctx, member, payment, mayRead) {
    const status = String(payment.status);
    const hasSession = isSessionId(payment.checkout_session);
    if (status === 'pending' && !hasSession) return isOpening(payment) ? { status } : releaseLapsed(ctx, member, payment);
    // A key of the other mode cannot see this payment at Stripe.
    if (!mayRead || payment.livemode !== liveKey(ctx)) return { status };
    if (status === 'refund_due') {
        const refunded = await refundOwed(ctx, payment.id, owedFromPayment(payment));
        return { status: refunded.status || status };
    }
    if ((status === 'pending' || status === 'expired') && hasSession) return sessionState(ctx, payment);
    return { status };
}

/**
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {any} payment   pending, with no session
 * @returns {Promise<State>}
 */
async function releaseLapsed(ctx, member, payment) {
    const released = await releaseHold(ctx, member, payment.id, 'lapsed');
    const answer = released.ok && isObject(released.data) ? released.data : {};
    if (answer.released === true) return { status: 'expired' };
    return { status: typeof answer.status === 'string' ? answer.status : 'pending' };
}

/**
 * @param {Ctx} ctx
 * @param {any} payment   pending or expired, with a session
 * @returns {Promise<State>}
 */
async function sessionState(ctx, payment) {
    const read = await readSession(ctx, payment.checkout_session);
    if (!read.ok) return { status: payment.status };
    if (isPaidSession(read.body)) {
        const settled = await settleSession(ctx, read.body);
        return { status: settled.status || payment.status, reason: settled.reason, startsOn: settled.startsOn, endsOn: settled.endsOn };
    }
    if (read.body.status === 'expired') {
        const expired = await rpc(ctx, 'saved_week_expired', { p_session: sessionFacts(read.body) });
        return { status: expired.ok ? 'expired' : payment.status };
    }
    return { status: payment.status };
}

// ---- release ------------------------------------------------------------

/**
 * release: back from Stripe without paying. The member's hold is let go in
 * SQL first, so the month is free at once, and only the request that let it
 * go closes its page at Stripe: taps that arrive together reach Stripe once
 * (the row lock in saved_week_release decides). A hold the webhook settled
 * meanwhile answers 'paid' (the shop then asks confirm what became of it). A
 * hold whose start is still making its page is left alone: 'none'.
 * @param {Ctx} ctx
 * @param {Member} member
 * @returns {Promise<Reply>}
 */
async function releaseAction(ctx, member) {
    const latest = await rpc(ctx, 'saved_week_latest', { p_user: member.id });
    if (!latest.ok) return serverError();
    const payment = paymentIn(latest.data);
    if (!payment || payment.status !== 'pending' || isOpening(payment)) {
        ctx.trace.set({ outcome: 'none' });
        return reply(200, { ok: true, status: 'none' });
    }
    ctx.trace.set({ payment: payment.id });
    const released = await releaseHold(ctx, member, payment.id, 'released');
    if (!released.ok) return serverError();
    const answer = isObject(released.data) ? released.data : {};
    const status = answer.released === true ? await closePage(ctx, payment) : answer.status === 'paid' ? 'paid' : 'none';
    ctx.trace.set({ outcome: status });
    return reply(200, { ok: true, status });
}

/**
 * Closes the page of a hold this request let go, so it can no longer be
 * paid. When Stripe will not close it (paid at the last moment, or Stripe
 * failed), the page is read: a paid one is settled, which grants the week
 * while its month is free (D24), and 'paid' is answered. Otherwise the hold
 * stays released; a payment that still lands on the page reaches the webhook.
 * @param {Ctx} ctx
 * @param {any} payment   the hold just released
 * @returns {Promise<'released' | 'paid'>}
 */
async function closePage(ctx, payment) {
    const sessionId = payment.checkout_session;
    // A key of the other mode cannot see this page at Stripe.
    if (!isSessionId(sessionId) || payment.livemode !== liveKey(ctx)) return 'released';
    if (await expireSession(ctx, sessionId)) return 'released';
    const read = await readSession(ctx, sessionId);
    if (!read.ok || !isPaidSession(read.body)) return 'released';
    const settled = await settleSession(ctx, read.body);
    ctx.trace.set({ settled: settled.outcome });
    return 'paid';
}

// ---- cancel -------------------------------------------------------------

/**
 * cancel: a booked week that has not started, refunded in full. Works
 * whatever the sales switch says, so turning sales off never strands a week.
 * SQL lets one cancel of a week through at a time (busy for the others, for
 * read_every_seconds); a second refund that still reaches Stripe is told the
 * charge is already refunded, which counts as done.
 * @param {Ctx} ctx
 * @param {Member} member
 * @param {Body} body
 * @returns {Promise<Reply>}
 */
async function cancel(ctx, member, body) {
    const paymentId = isPaymentId(body.payment_id) ? Number(body.payment_id) : null;
    if (paymentId === null || !Number.isSafeInteger(paymentId)) return reply(400, { ok: false, code: 'bad_request' });
    ctx.trace.set({ payment: paymentId });
    const check = await rpc(ctx, 'saved_week_cancel_check', {
        p_user: member.id, p_payment: paymentId, p_today: body.today, p_livemode: liveKey(ctx),
    });
    if (!check.ok || !isObject(check.data)) return serverError();
    if (check.data.ok !== true) return cancelRefusal(ctx, check.data);
    const intent = check.data.payment_intent;
    if (!isIntentId(intent)) return serverError();
    const refund = await stripe(ctx, 'POST', '/v1/refunds', {
        payment_intent: intent,
        reason: 'requested_by_customer',
        metadata: { payment_id: String(paymentId), why: 'cancelled' },
    }, refundKey(paymentId));
    if (!refund.ok && !(refund.error && refund.error.code === 'charge_already_refunded')) {
        noteStripe(ctx, 'refund', refund);
        ctx.trace.set({ outcome: 'stripe_error' });
        return reply(502, { ok: false, code: 'stripe_error' });
    }
    // Stripe has refunded: if this record fails, the charge.refunded webhook writes it.
    const recorded = await recordFullRefund(ctx, intent, check.data.amount_cents, 'cancelled');
    ctx.trace.set({ outcome: recorded.done ? 'cancelled' : 'cancelled_unrecorded' });
    const cents = refund.ok && isObject(refund.body) && Number.isSafeInteger(refund.body.amount)
        ? refund.body.amount : check.data.amount_cents;
    return reply(200, { ok: true, refunded_cents: cents });
}

/**
 * @param {Ctx} ctx
 * @param {any} check   saved_week_cancel_check's refusal
 * @returns {Reply}
 */
function cancelRefusal(ctx, check) {
    const code = typeof check.code === 'string' ? check.code : 'server_error';
    ctx.trace.set({ outcome: code });
    const status = CANCEL_REFUSALS.get(code);
    return status ? reply(status, { ok: false, code }) : serverError();
}
