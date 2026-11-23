// @ts-check
// Calls to Stripe's API with plain fetch (no SDK): a Bearer key, form-encoded
// bodies, an Idempotency-Key on every write that needs one, 10 s at most.
// No API version is pinned: every field the functions read exists in all
// recent versions.

const API = 'https://api.stripe.com';
const TIMEOUT_MS = 10000;
const PATH = /^\/v1\/[A-Za-z0-9_/]+$/;
const KEY = /^(?:sk|rk)_(test|live)_[A-Za-z0-9_]+$/;
// Only the prefix is checked: it catches the usual mix-up (the API key pasted
// as the signing secret) without betting on the characters Stripe uses.
const WEBHOOK_SECRET = /^whsec_\S+$/;
const SESSION_ID = /^cs_[A-Za-z0-9_]+$/;
const INTENT_ID = /^pi_[A-Za-z0-9_]+$/;

/** @typedef {import('./types.js').FetchLike} FetchLike */

/**
 * @typedef {object} StripeContext
 * @property {FetchLike} fetch
 * @property {string} key   the secret or restricted key
 */

/**
 * @typedef {object} StripeError
 * @property {string} type      Stripe's error type, or 'timeout' / 'network' / 'invalid_path'
 * @property {string | null} code
 * @property {string} message   kept for callers; never logged (it can echo an email)
 */

/**
 * @typedef {object} StripeAnswer
 * @property {boolean} ok
 * @property {number} status      HTTP status, 0 when Stripe did not answer
 * @property {any} body           the parsed answer, null when there is none
 * @property {StripeError | null} error
 */

/**
 * The mode a key works in: test (sk_test_, rk_test_), live (sk_live_,
 * rk_live_), or null for anything else (a misconfigured secret).
 * @param {string | null | undefined} key
 * @returns {'test' | 'live' | null}
 */
export function keyMode(key) {
    const match = KEY.exec(key || '');
    return match ? /** @type {'test' | 'live'} */ (match[1]) : null;
}

/**
 * @typedef {{ ok: true, key: string, webhookSecret: string, mode: 'test' | 'live' }
 *   | { ok: false, problem: 'secrets_missing' | 'misconfigured' }} StripeSecrets
 */

/**
 * Both Stripe secrets from the environment, or why they cannot be used:
 * missing, or present but not a Stripe key and a whsec_ secret. Both
 * functions need both: nothing is sold while the webhook cannot be verified.
 * @param {(name: string) => string | undefined} env
 * @returns {StripeSecrets}
 */
export function stripeSecrets(env) {
    const key = (env('STRIPE_SECRET_KEY') || '').trim();
    const webhookSecret = (env('STRIPE_WEBHOOK_SECRET') || '').trim();
    if (!key || !webhookSecret) return { ok: false, problem: 'secrets_missing' };
    const mode = keyMode(key);
    if (!mode || !WEBHOOK_SECRET.test(webhookSecret)) return { ok: false, problem: 'misconfigured' };
    return { ok: true, key, webhookSecret, mode };
}

/**
 * @param {unknown} id
 * @returns {id is string}
 */
export function isSessionId(id) {
    return typeof id === 'string' && SESSION_ID.test(id);
}

/**
 * @param {unknown} id
 * @returns {id is string}
 */
export function isIntentId(id) {
    return typeof id === 'string' && INTENT_ID.test(id);
}

/**
 * Stripe's form encoding: nested objects and arrays become a[b][0][c]=v;
 * null and undefined values are left out.
 * @param {Record<string, unknown>} params
 * @returns {string}
 */
export function formEncode(params) {
    return new URLSearchParams(flatten('', params)).toString();
}

/**
 * @param {string} prefix
 * @param {unknown} value
 * @returns {[string, string][]}
 */
function flatten(prefix, value) {
    if (value === null || value === undefined) return [];
    if (Array.isArray(value)) return value.flatMap((item, i) => flatten(`${prefix}[${i}]`, item));
    if (typeof value === 'object') {
        return Object.entries(value).flatMap(([name, item]) => flatten(prefix ? `${prefix}[${name}]` : name, item));
    }
    return [[prefix, String(value)]];
}

/**
 * One call to Stripe. Never throws: a failure comes back as {ok: false} with
 * Stripe's error type and code.
 * @param {StripeContext} ctx
 * @param {'GET' | 'POST'} method
 * @param {string} path        starting /v1/
 * @param {Record<string, unknown> | null} [params]
 * @param {string | null} [idemKey]
 * @returns {Promise<StripeAnswer>}
 */
export async function stripe(ctx, method, path, params = null, idemKey = null) {
    if (!PATH.test(path)) return failed(0, 'invalid_path', 'The path is not a Stripe API path');
    const headers = {
        Authorization: `Bearer ${ctx.key}`,
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idemKey ? { 'Idempotency-Key': idemKey } : {}),
    };
    const body = method === 'POST' ? formEncode(params || {}) : undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        // Called unbound: a browser's fetch refuses any `this` but the window.
        const send = ctx.fetch;
        const response = await send(API + path, { method, headers, body, signal: controller.signal });
        const parsed = await response.json().catch(() => null);
        if (response.ok) return { ok: true, status: response.status, body: parsed, error: null };
        return { ok: false, status: response.status, body: parsed, error: stripeError(parsed) };
    } catch {
        return controller.signal.aborted
            ? failed(0, 'timeout', 'Stripe did not answer in time')
            : failed(0, 'network', 'Stripe could not be reached');
    } finally {
        clearTimeout(timer);
    }
}

/**
 * @param {any} parsed
 * @returns {StripeError}
 */
function stripeError(parsed) {
    const error = parsed && typeof parsed === 'object' ? parsed.error || {} : {};
    return {
        type: typeof error.type === 'string' ? error.type : 'api_error',
        code: typeof error.code === 'string' ? error.code : null,
        message: typeof error.message === 'string' ? error.message : '',
    };
}

/**
 * @param {number} status
 * @param {string} type
 * @param {string} message
 * @returns {StripeAnswer}
 */
function failed(status, type, message) {
    return { ok: false, status, body: null, error: { type, code: null, message } };
}
