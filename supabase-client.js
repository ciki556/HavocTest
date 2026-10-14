// Supabase connection for Brotein.
// Fill these in from Supabase dashboard -> Project Settings -> API.
// The anon (public) key is meant to be used in the browser; never put the service_role key here.
const SUPABASE_URL = 'https://hpemrvjavsvvfxrnifgn.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_afMjg5owhWJv8FWe5HAp0A_TyQURvfr';
window.BROTEIN_GIPHY_API_KEY = 'nA4okfBQ9QyT5QFKT3XHARThIpccDNbN';

window.broteinSupabase = null;
window.BroteinPremium = Object.freeze({
    isActive(profile) {
        const packageName = typeof profile === 'string' ? profile : profile?.package;
        if (String(packageName || 'FREE').toUpperCase() !== 'PREMIUM') return false;
        if (typeof profile === 'string' || profile?.premium_expires_at == null) return true;
        const expiresAt = Date.parse(profile.premium_expires_at);
        return Number.isFinite(expiresAt) && expiresAt > Date.now();
    },
    packageName(profile) {
        return this.isActive(profile) ? 'PREMIUM' : 'FREE';
    }
});
try {
    if (window.supabase) {
        window.broteinSupabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        let presenceHeartbeat = null;

        // Sessions are not timed out here: a member stays signed in until they
        // log out or Supabase's own session ends. (An idle and a maximum
        // session timer used to live here; the keys they left behind are
        // cleared below.)
        try {
            Object.keys(localStorage).filter((key) => key.indexOf('brotein_session_guard:') === 0).forEach((key) => localStorage.removeItem(key));
        } catch (error) {
            // No storage: nothing to clear.
        }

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
            updatePresenceHeartbeat();
            presenceHeartbeat = window.setInterval(updatePresenceHeartbeat, 25000);
        }

        function stopPresenceHeartbeat() {
            if (presenceHeartbeat) window.clearInterval(presenceHeartbeat);
            presenceHeartbeat = null;
        }

        window.broteinSupabase.auth.onAuthStateChange((event, session) => {
            if (!session) { stopPresenceHeartbeat(); return; }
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
