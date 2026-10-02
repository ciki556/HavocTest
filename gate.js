// Who may see what. Signed-out visitors get the home page and the pages
// around it: pricing, collaborations, contact, the legal pages and log in.
// Everything else sends them to log in and brings them back afterwards.
// Signed-in visitors skip the home page and land on their hub.
//
// Loaded in <head> on every page, so a redirect happens before anything
// paints. The class it sets on <html> lets the stylesheet hide the tools
// menu and the Social link from people who can't use them yet.
(function () {
    var PUBLIC = ['index.html', 'login.html', 'pricing.html', 'collaborations.html', 'contact.html', 'privacy.html', 'tos.html', 'upgrade.html'];
    var KEY = 'brotein_current_user';
    var rawPage = location.pathname.split('/').pop() || 'index.html';
    // Some hosts serve clean URLs (e.g. "/login" instead of "/login.html"),
    // so compare and store names without the extension to avoid a redirect loop.
    var page = /\.html$/i.test(rawPage) ? rawPage : rawPage + '.html';
    if (rawPage === '') page = 'index.html';
    var here = rawPage + location.search + location.hash;

    function localMember() {
        try {
            var user = JSON.parse(localStorage.getItem(KEY) || 'null');
            return Boolean(user && user.loggedIn && !user.guest);
        } catch (error) {
            return false;
        }
    }

    // Supabase keeps its session in localStorage as sb-<project>-auth-token,
    // which is there even when the mirror above was never written.
    function hasSession() {
        try {
            for (var i = 0; i < localStorage.length; i++) {
                if (/^sb-.*-auth-token$/.test(localStorage.key(i))) return true;
            }
        } catch (error) {
            // Storage blocked: treat as signed out.
        }
        return false;
    }

    var member = localMember() || hasSession();
    var isPublic = PUBLIC.indexOf(page) !== -1;
    document.documentElement.classList.add(member ? 'is-member' : 'is-guest');

    function toLogin() {
        if (page === 'login.html') return;
        location.replace('login.html?next=' + encodeURIComponent(here));
    }

    if (!member && !isPublic) {
        toLogin();
        return;
    }
    if (member && page === 'index.html') {
        location.replace('home.html');
        return;
    }

    // A token can be stale. Once Supabase has loaded, make sure it still stands.
    if (!isPublic) {
        document.addEventListener('DOMContentLoaded', function () {
            var db = window.broteinSupabase;
            if (!db) return;
            db.auth.getSession().then(function (result) {
                if (!result.data.session) {
                    localStorage.removeItem(KEY);
                    toLogin();
                }
            }).catch(function () {});
        });
    }
})();
