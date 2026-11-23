// @ts-check
// Who is calling: the member behind the request's Supabase access token.

/** @typedef {import('./types.js').Db} Db */
/** @typedef {{ id: string, isAnonymous: boolean, email: string | null }} Member */

// A JWT (three base64url parts). The site's publishable key, which supabase-js
// sends when nobody is signed in, is not one and is refused without a lookup.
const BEARER = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HEADER = 8192;

/**
 * The member whose access token the request carries, checked by Supabase Auth
 * (auth.getUser also refuses the token of a session that has signed out).
 * Null when the token is missing or not valid. Throws when Auth cannot be
 * reached, so the caller answers 500 rather than asking the member to sign in.
 * The user id, is_anonymous and email come only from this answer.
 * @param {Request} req
 * @param {Db} db
 * @returns {Promise<Member | null>}
 */
export async function userFromRequest(req, db) {
    const header = (req.headers.get('authorization') || '').trim();
    const match = header.length <= MAX_HEADER ? BEARER.exec(header) : null;
    if (!match) return null;
    const { data, error } = await db.auth.getUser(match[1]);
    if (error) {
        if (authUnavailable(error)) throw new Error('Supabase Auth did not answer');
        return null;
    }
    const user = data && data.user;
    if (!user || typeof user.id !== 'string' || !UUID.test(user.id)) return null;
    return {
        id: user.id,
        isAnonymous: user.is_anonymous === true,
        email: typeof user.email === 'string' && user.email ? user.email : null,
    };
}

/**
 * Auth down or unreachable, as opposed to a token it refused.
 * @param {any} error
 * @returns {boolean}
 */
function authUnavailable(error) {
    const status = Number(error && error.status);
    return (error && error.name === 'AuthRetryableFetchError') || status === 0 || status >= 500;
}
