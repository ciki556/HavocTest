// Supabase connection for HAVOC.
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
        let presenceHeartbeat = null;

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

        // No automatic sign-out: a member stays signed in until they press
        // Log out or Supabase ends the session (gate.js checks it). The old
        // 2-hour / 30-minute timers left keys behind; they are tidied once.
        try {
            Object.keys(localStorage)
                .filter((key) => key.indexOf('brotein_session_guard:') === 0)
                .forEach((key) => localStorage.removeItem(key));
        } catch (error) {
            // No storage: nothing to tidy.
        }

        window.broteinSupabase.auth.onAuthStateChange((event, session) => {
            if (!session) {
                stopPresenceHeartbeat();
                // Signed out: the access code (gate.js, login.html) is asked again next time.
                if (event === 'SIGNED_OUT') { try { localStorage.removeItem('brotein_access_ok'); } catch (error) { /* no storage */ } }
                return;
            }

            startPresenceHeartbeat();
        });

        window.broteinSupabase.auth.getSession().then(({ data: { session }, error }) => {
            if (error) console.warn('Could not initialize presence:', error.message);
            else if (session) startPresenceHeartbeat();
        }).catch((error) => console.warn('Could not initialize presence:', error));

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && presenceHeartbeat) updatePresenceHeartbeat();
        });
    }
} catch (error) {
    console.error('Supabase is not configured:', error.message);
}
