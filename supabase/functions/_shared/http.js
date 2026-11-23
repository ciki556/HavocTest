// @ts-check
// HTTP helpers for the payment functions: the sites allowed to call them
// (CORS), JSON answers, a body reader with a size cap, the date check and the
// one log line each request writes.

export const DEFAULT_ORIGIN = 'https://brotein.net';
const ALLOW_HEADERS = ['authorization', 'x-client-info', 'apikey', 'content-type'];
const ALLOW_METHODS = 'POST, OPTIONS';
// Seconds a browser may reuse a preflight answer (Chrome caps it at 7200).
const PREFLIGHT_MAX_AGE = '600';
// A later supabase-js may send a header of its own; a preflight from an
// allowed site gets the ones it names, within these limits.
const MAX_EXTRA_HEADERS = 16;
const HEADER_NAME = /^[a-z0-9-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_LOGGED_MESSAGE = 200;

/**
 * The site origins allowed to call the checkout function: SITE_ORIGINS
 * (comma separated), else https://brotein.net. Entries that are not a bare
 * http(s) origin are left out.
 * @param {(name: string) => string | undefined} env
 * @returns {string[]}
 */
export function allowedOrigins(env) {
    /** @type {string[]} */
    const listed = [];
    for (const item of (env('SITE_ORIGINS') || '').split(',')) {
        const origin = originOf(item.trim().replace(/\/+$/, ''));
        if (origin && !listed.includes(origin)) listed.push(origin);
    }
    return listed.length ? listed : [DEFAULT_ORIGIN];
}

/**
 * @param {string} value
 * @returns {string | null}
 */
function originOf(value) {
    if (!value) return null;
    try {
        const url = new URL(value);
        const web = url.protocol === 'https:' || url.protocol === 'http:';
        return web && url.origin.toLowerCase() === value.toLowerCase() ? url.origin : null;
    } catch {
        return null;
    }
}

/**
 * CORS headers for an answer to `origin`: an allowed site gets
 * Access-Control-Allow-Origin with its own origin; any other gets Vary only.
 * @param {string | null} origin
 * @param {string[]} allowed
 * @param {string | null} [requested] a preflight's Access-Control-Request-Headers
 * @returns {Record<string, string>}
 */
export function corsHeaders(origin, allowed, requested = null) {
    if (!origin || !allowed.includes(origin)) return { Vary: 'Origin' };
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': allowHeaders(requested).join(', '),
        'Access-Control-Allow-Methods': ALLOW_METHODS,
        'Access-Control-Max-Age': PREFLIGHT_MAX_AGE,
        Vary: 'Origin',
    };
}

/**
 * @param {string | null} requested
 * @returns {string[]}
 */
function allowHeaders(requested) {
    const asked = (requested || '').split(',')
        .map((name) => name.trim().toLowerCase())
        .filter((name) => HEADER_NAME.test(name) && !ALLOW_HEADERS.includes(name));
    return [...ALLOW_HEADERS, ...new Set(asked.slice(0, MAX_EXTRA_HEADERS))];
}

/**
 * A JSON answer that is never cached.
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [headers]
 * @returns {Response}
 */
export function json(status, body, headers = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
}

/**
 * The request body as bytes, or null when it is longer than maxBytes. The
 * body is read in chunks, so a long one is refused without holding it all.
 * @param {Request} req
 * @param {number} maxBytes
 * @returns {Promise<Uint8Array | null>}
 */
export async function readBytes(req, maxBytes) {
    if (Number(req.headers.get('content-length') || 0) > maxBytes) return null;
    if (!req.body) return new Uint8Array(0);
    const reader = req.body.getReader();
    /** @type {Uint8Array[]} */
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
            await reader.cancel().catch(() => {});
            return null;
        }
        chunks.push(value);
    }
    return joinBytes(chunks, size);
}

/**
 * @param {Uint8Array[]} chunks
 * @param {number} size
 * @returns {Uint8Array}
 */
function joinBytes(chunks, size) {
    const out = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
        out.set(chunk, at);
        at += chunk.byteLength;
    }
    return out;
}

/**
 * Bytes as JSON, or undefined when they are not UTF-8 or not JSON.
 * @param {Uint8Array} bytes
 * @returns {unknown}
 */
export function parseJsonBytes(bytes) {
    try {
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
        return undefined;
    }
}

/**
 * The request body as a JSON object, or null when it is too long, not UTF-8,
 * not JSON or not an object.
 * @param {Request} req
 * @param {number} maxBytes
 * @returns {Promise<Record<string, unknown> | null>}
 */
export async function readJson(req, maxBytes) {
    const bytes = await readBytes(req, maxBytes);
    const value = bytes ? parseJsonBytes(bytes) : undefined;
    return isObject(value) ? /** @type {Record<string, unknown>} */ (value) : null;
}

/**
 * True for a plain JSON object (not null, not an array).
 * @param {unknown} value
 * @returns {boolean}
 */
export function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * True for a real calendar day written YYYY-MM-DD (2026-02-30 is not one).
 * @param {unknown} value
 * @returns {value is string}
 */
export function isDay(value) {
    if (typeof value !== 'string' || !DAY.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * @typedef {object} Trace
 * @property {(more: Record<string, unknown>) => void} set   fields of the log line
 * @property {(note: Record<string, unknown>) => void} note  something that went wrong on the way
 * @property {(http: number) => Record<string, unknown>} line the finished line
 */

/**
 * The one log line a request writes: what it did and how it ended. Callers
 * put in ids, codes and outcomes only, never emails, names, tokens or keys.
 * A 500 or 502 is logged at level error, and so is anything a caller marks
 * with level 'error' (a misconfigured secret, an event of the wrong mode).
 * @param {string} fn
 * @returns {Trace}
 */
export function newTrace(fn) {
    /** @type {Record<string, unknown>} */
    let fields = { fn };
    /** @type {Record<string, unknown>[]} */
    let notes = [];
    return {
        set(more) {
            fields = { ...fields, ...more };
        },
        note(note) {
            notes = [...notes, note];
        },
        line(http) {
            const level = fields.level || (http >= 500 && http !== 503 ? 'error' : 'info');
            return { ...fields, level, http, ...(notes.length ? { notes } : {}) };
        },
    };
}

/**
 * An error's name and the start of its message, for a log line.
 * @param {unknown} error
 * @returns {string}
 */
export function describeError(error) {
    if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, MAX_LOGGED_MESSAGE);
    return String(error).slice(0, MAX_LOGGED_MESSAGE);
}

/**
 * Hands a finished line to the log without ever failing the request.
 * @param {(line: Record<string, unknown>) => void} log
 * @param {Record<string, unknown>} line
 */
export function writeLog(log, line) {
    try {
        log(line);
    } catch {
        // A broken logger must not turn a payment answer into an error.
    }
}
