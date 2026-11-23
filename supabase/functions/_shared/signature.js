// @ts-check
// Stripe's webhook signature, checked by hand with Web Crypto (no SDK).
// Stripe-Signature is "t=<unix seconds>,v1=<hex HMAC-SHA256>[,v1=...]"; the
// HMAC is over "<t>." followed by the raw body bytes, keyed with the whole
// whsec_... secret. During a secret roll Stripe sends two v1 values, so the
// one configured secret keeps verifying.

const SIGNATURE_BYTES = 32;

/**
 * @typedef {{ ok: true, t: number } | { ok: false, why: 'missing' | 'malformed' | 'timestamp' | 'signature' }} SignatureCheck
 */

/**
 * True when the Stripe-Signature header signs these exact bytes, within
 * `tolerance` seconds of now. v0 and unknown schemes are ignored; upper-case
 * hex is refused (Stripe sends lower case). Each candidate is compared in
 * constant time.
 * @param {Uint8Array} bodyBytes   the raw body, before any parsing
 * @param {string | null} header
 * @param {string | null | undefined} secret
 * @param {number} nowSeconds
 * @param {number} [tolerance]
 * @returns {Promise<SignatureCheck>}
 */
export async function verifyStripeSignature(bodyBytes, header, secret, nowSeconds, tolerance = 300) {
    if (!header || !secret) return { ok: false, why: 'missing' };
    let t = null;
    /** @type {string[]} */
    const sigs = [];
    for (const part of header.split(',')) {
        const i = part.indexOf('=');
        if (i < 1) continue;
        const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
        if (k === 't' && /^\d{1,12}$/.test(v)) t = Number(v);
        if (k === 'v1' && /^[0-9a-f]{64}$/.test(v)) sigs.push(v);
    }
    if (t === null || sigs.length === 0) return { ok: false, why: 'malformed' };
    if (Math.abs(nowSeconds - t) > tolerance) return { ok: false, why: 'timestamp' };
    const want = await hmac(secret, t, bodyBytes);
    let ok = false;
    for (const hex of sigs) {
        let diff = 0;
        for (let i = 0; i < SIGNATURE_BYTES; i++) diff |= want[i] ^ parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        ok = ok || diff === 0;
    }
    return ok ? { ok: true, t } : { ok: false, why: 'signature' };
}

/**
 * HMAC-SHA256 of "<t>." + body with the secret.
 * @param {string} secret
 * @param {number} t
 * @param {Uint8Array} bodyBytes
 * @returns {Promise<Uint8Array>}
 */
async function hmac(secret, t, bodyBytes) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const prefix = enc.encode(t + '.');
    const signed = new Uint8Array(prefix.length + bodyBytes.length);
    signed.set(prefix);
    signed.set(bodyBytes, prefix.length);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, signed));
}
