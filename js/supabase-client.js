// Supabase connection for Brotein.
// Fill these in from Supabase dashboard -> Project Settings -> API.
// The anon (public) key is meant to be used in the browser; never put the service_role key here.
const SUPABASE_URL = 'https://hpemrvjavsvvfxrnifgn.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_afMjg5owhWJv8FWe5HAp0A_TyQURvfr';
window.BROTEIN_GIPHY_API_KEY = 'nA4okfBQ9QyT5QFKT3XHARThIpccDNbN';

window.broteinSupabase = null;
window.BroteinPremium = Object.freeze({
    // What the pages show. Billing is not live yet: nothing is charged.
    PRICES: Object.freeze({ monthly: 7.99, yearly: 59.99, yearlyPerMonth: 5, yearlySaving: 37 }),
    isActive(profile) {
        const packageName = typeof profile === 'string' ? profile : profile?.package;
        if (String(packageName || 'FREE').toUpperCase() !== 'PREMIUM') return false;
        if (typeof profile === 'string' || profile?.premium_expires_at == null) return true;
        const expiresAt = Date.parse(profile.premium_expires_at);
        return Number.isFinite(expiresAt) && expiresAt > Date.now();
    },
    packageName(profile) {
        return this.isActive(profile) ? 'PREMIUM' : 'FREE';
    },
    // 'trial' while the 7-day free trial runs (start_premium_trial in
    // schema.sql), 'premium', 'trial-over' once a trial has ended, or 'free'.
    // The trial is Premium that ends about 7 days after it started; anything
    // longer (a referral reward on top, the test upgrade) counts as Premium.
    state(profile) {
        const active = this.isActive(profile);
        const started = Date.parse(profile?.trial_started_at || '');
        const ends = Date.parse(profile?.premium_expires_at || '');
        if (active && Number.isFinite(started) && Number.isFinite(ends) && ends <= started + 7 * 864e5 + 36e5) return 'trial';
        if (active) return 'premium';
        if (Number.isFinite(started)) return 'trial-over';
        return 'free';
    },
    // When the trial ends (or ended) as a Date, while the state is 'trial'
    // or 'trial-over'; null otherwise, and for a trial cancelled early.
    trialEndsAt(profile) {
        const state = this.state(profile);
        if (state !== 'trial' && state !== 'trial-over') return null;
        const ends = Date.parse(profile?.premium_expires_at || '');
        return Number.isFinite(ends) ? new Date(ends) : null;
    }
});

try {
    if (window.supabase) {
        window.broteinSupabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        // Logging out always ends the login on this browser. Offline, with an
        // expired token, Supabase answers with an error and keeps the session,
        // so the next visit would still be signed in; drop it here instead.
        const supabaseSignOut = window.broteinSupabase.auth.signOut.bind(window.broteinSupabase.auth);
        window.broteinSupabase.auth.signOut = async (options) => {
            let result;
            try {
                result = await supabaseSignOut(options);
            } catch (error) {
                result = { error };
            }
            if (!(options && options.scope === 'others')) {
                try {
                    // An intro that did not finish belongs to the account that just left.
                    const draft = JSON.parse(localStorage.getItem('brotein_intro') || 'null');
                    if (draft && draft.user) localStorage.removeItem('brotein_intro');
                    if (result && result.error) {
                        Object.keys(localStorage)
                            .filter((key) => /^sb-.*-auth-token(-user|-code-verifier)?$/.test(key))
                            .forEach((key) => localStorage.removeItem(key));
                        localStorage.removeItem('brotein_access_ok');
                    }
                } catch (error) {
                    // No storage.
                }
            }
            return result;
        };
        const MAX_SESSION_MS = 2 * 60 * 60 * 1000;
        const IDLE_SESSION_MS = 30 * 60 * 1000;
        const GUARD_PREFIX = 'brotein_session_guard:';
        let activeGuardKey = null;
        let guardState = null;
        let signingOutForExpiry = false;
        let lastGuardWriteAt = 0;
        let presenceHeartbeat = null;
        // An account the intro made that is not saved yet: no Google or email,
        // or an email but no password (gate.js isUnsaved).
        let activeIsUnsaved = false;

        function updatePresenceHeartbeat() {
            // Nobody is looking while the app is in the background, and moving
            // between pages would otherwise send one ping per page.
            if (document.hidden) return;
            try {
                const last = Number(localStorage.getItem('brotein_presence_at')) || 0;
                if (Date.now() - last < 20000) return;
                localStorage.setItem('brotein_presence_at', String(Date.now()));
            } catch (error) {
                // No storage: ping as before.
            }
            window.broteinSupabase.rpc('heartbeat_presence').then(({ error }) => {
                if (error) console.warn('Presence heartbeat failed:', error.message);
            }).catch((error) => console.warn('Presence heartbeat failed:', error));
        }

        function startPresenceHeartbeat() {
            if (presenceHeartbeat) return;
            // Not online until the access code is in (gate.js, login.html).
            if (window.BroteinAccess && !window.BroteinAccess.ok()) return;
            updatePresenceHeartbeat();
            presenceHeartbeat = window.setInterval(updatePresenceHeartbeat, 25000);
        }

        function stopPresenceHeartbeat() {
            if (presenceHeartbeat) window.clearInterval(presenceHeartbeat);
            presenceHeartbeat = null;
        }

        function sessionGuardKey(session) {
            let sessionId = '';
            try {
                const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
                sessionId = JSON.parse(atob(payload)).session_id || '';
            } catch (error) {
                // Fall back to a per-user key if the token payload is unavailable.
            }
            return GUARD_PREFIX + session.user.id + ':' + sessionId;
        }

        function readGuard(key) {
            try {
                const value = JSON.parse(localStorage.getItem(key) || 'null');
                if (value && Number.isFinite(value.startedAt) && Number.isFinite(value.lastActiveAt)) return value;
            } catch (error) {
                // Start a fresh local timer if browser storage is unavailable.
            }
            const now = Date.now();
            return { startedAt: now, lastActiveAt: now };
        }

        function saveGuard() {
            if (!activeGuardKey || !guardState) return;
            try {
                localStorage.setItem(activeGuardKey, JSON.stringify(guardState));
                lastGuardWriteAt = Date.now();
            } catch (error) {
                // Supabase session policy remains the authoritative expiry control.
            }
        }

        // This page as gate.js names it ("/home" is home.html), to come back to.
        function currentPage() {
            const raw = location.pathname.split('/').pop() || 'index.html';
            return (/\.html$/i.test(raw) ? raw : raw + '.html') + location.search + location.hash;
        }

        async function expireSession() {
            if (signingOutForExpiry) return;
            // An account that is not saved yet (or saved with an email but no
            // password yet) lives only in this session, so signing it out would
            // lose it for good. While the access code exists, the intro's code
            // screen asks for it again instead and the session stays; without
            // the code there is nothing to ask.
            if (activeIsUnsaved) {
                if (!window.BroteinAccess || !window.BroteinAccess.on) {
                    guardState = { startedAt: Date.now(), lastActiveAt: Date.now() };
                    saveGuard();
                    return;
                }
                if (!window.BroteinAccess.ok()) return;   // already locked: the code screen is open
                signingOutForExpiry = true;
                try {
                    localStorage.removeItem('brotein_access_ok');
                    if (activeGuardKey) localStorage.removeItem(activeGuardKey);
                } catch (error) {
                    // No storage: the code screen still opens.
                }
                stopPresenceHeartbeat();
                window.location.replace('/index.html?access=1&next=' + encodeURIComponent(currentPage()));
                return;
            }
            signingOutForExpiry = true;
            try {
                localStorage.removeItem('brotein_current_user');
                localStorage.removeItem('brotein_access_ok');
                if (activeGuardKey) localStorage.removeItem(activeGuardKey);
                // Only this browser: the member's other devices stay signed in.
                await window.broteinSupabase.auth.signOut({ scope: 'local' });
            } catch (error) {
                // Redirect even if the browser is offline.
            } finally {
                window.location.replace('/html/login.html?expired=1');
            }
        }

        function checkSessionAge() {
            if (!guardState) return;
            const now = Date.now();
            if (now - guardState.startedAt >= MAX_SESSION_MS || now - guardState.lastActiveAt >= IDLE_SESSION_MS) {
                expireSession();
            }
        }

        function noteActivity() {
            if (!guardState) return;
            checkSessionAge();
            if (signingOutForExpiry) return;
            guardState.lastActiveAt = Date.now();
            if (Date.now() - lastGuardWriteAt >= 10000) saveGuard();
        }

        window.broteinSupabase.auth.onAuthStateChange((event, session) => {
            const user = session && session.user;
            activeIsUnsaved = Boolean(user && (window.BroteinAccess && window.BroteinAccess.isUnsaved
                ? window.BroteinAccess.isUnsaved(user) : user.is_anonymous));
            if (!session) {
                stopPresenceHeartbeat();
                // Signed out: the access code (gate.js, login.html) is asked again next time.
                if (event === 'SIGNED_OUT') { try { localStorage.removeItem('brotein_access_ok'); } catch (error) { /* no storage */ } }
                if (activeGuardKey) localStorage.removeItem(activeGuardKey);
                activeGuardKey = null;
                guardState = null;
                return;
            }

            startPresenceHeartbeat();

            const key = sessionGuardKey(session);
            if (key !== activeGuardKey) {
                activeGuardKey = key;
                let storedGuard = null;
                try {
                    storedGuard = localStorage.getItem(key);
                } catch (error) {
                    storedGuard = null;
                }
                guardState = readGuard(key);
                if (!storedGuard) {
                    guardState = { startedAt: Date.now(), lastActiveAt: Date.now() };
                    saveGuard();
                }
            }
            checkSessionAge();
        });

        window.broteinSupabase.auth.getSession().then(({ data: { session }, error }) => {
            if (error) console.warn('Could not initialize presence:', error.message);
            else if (session) startPresenceHeartbeat();
        }).catch((error) => console.warn('Could not initialize presence:', error));

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && presenceHeartbeat) updatePresenceHeartbeat();
        });

        ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((eventName) => {
            window.addEventListener(eventName, noteActivity, { passive: true });
        });
        window.addEventListener('storage', (event) => {
            if (event.key === activeGuardKey && event.newValue) {
                try {
                    guardState = JSON.parse(event.newValue);
                } catch (error) {
                    checkSessionAge();
                }
            }
        });
        window.addEventListener('focus', checkSessionAge);
        document.addEventListener('visibilitychange', checkSessionAge);
        window.setInterval(checkSessionAge, 30000);
    }
} catch (error) {
    console.error('Supabase is not configured:', error.message);
}
