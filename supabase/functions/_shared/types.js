// @ts-check
// Shapes shared by the payment functions (JSDoc only; nothing here runs).
// The functions get everything from the outside world through Deps, so the
// tests (zz-pay-fn.html) can run them in a browser with a fake database, a
// fake Stripe and a fixed clock.

/**
 * fetch as the functions use it (Stripe only).
 * @typedef {(input: string, init?: RequestInit) => Promise<Response>} FetchLike
 */

/**
 * The Supabase client with the service role, as far as the functions use it.
 * @typedef {object} Db
 * @property {(fn: string, args?: any) => PromiseLike<{ data: any, error: any }>} rpc
 * @property {{ getUser: (jwt?: string) => Promise<{ data: { user: any } | null, error: any }> }} auth
 */

/**
 * @typedef {object} Deps
 * @property {(name: string) => string | undefined} env   a secret or a setting (Deno.env.get)
 * @property {Db} db
 * @property {FetchLike} fetch
 * @property {() => number} now                          the clock, in milliseconds
 * @property {(line: Record<string, unknown>) => void} log  one JSON line per request
 */

export {};
