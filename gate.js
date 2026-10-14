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

    // ---- temporary: the access code -------------------------------------
    // While Brotein is in testing, a signed-in member also needs to have
    // entered the access code (login.html asks for it after signing in).
    // The code counts for one login only: it is saved with the id of the
    // Supabase login session, and every new login gets a new id, so after
    // any logout (the button, the automatic logout, Supabase ending the
    // session, five wrong codes) the code is asked again. Without it every
    // member page goes to that step. Set ACCESS to false to switch the code
    // off everywhere.
    var ACCESS = true;
    var ACCESS_KEY = 'brotein_access_ok';

    // The login session's id, read from its access token. It stays the
    // same when the token is refreshed and changes on every new login.
    function sessionIdOf(session) {
        if (!session || !session.user || !session.user.id) return null;
        try {
            var payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            var id = JSON.parse(atob(payload)).session_id;
            if (id) return String(id);
        } catch (error) {
            // No readable token: fall back to the account below.
        }
        return 'user:' + session.user.id;
    }

    // The session Supabase keeps in localStorage (sb-<project>-auth-token).
    function savedSession() {
        try {
            for (var i = 0; i < localStorage.length; i++) {
                var key = localStorage.key(i);
                if (!/^sb-.*-auth-token$/.test(key)) continue;
                var saved = JSON.parse(localStorage.getItem(key) || 'null');
                var session = saved && (saved.currentSession || saved);
                if (session && session.user && session.user.id) return session;
            }
        } catch (error) {
            // Storage blocked.
        }
        return null;
    }

    function sessionUserId() {
        var session = savedSession();
        return session ? session.user.id : null;
    }

    function sessionId() {
        return sessionIdOf(savedSession());
    }

    function accessOk() {
        if (!ACCESS) return true;
        try {
            var ok = JSON.parse(localStorage.getItem(ACCESS_KEY) || 'null');
            var id = sessionId();
            return Boolean(ok && ok.at && ok.session && id && ok.session === id);
        } catch (error) {
            return false;
        }
    }
    window.BroteinAccess = { on: ACCESS, key: ACCESS_KEY, ok: accessOk, userId: sessionUserId, sessionId: sessionId, idOf: sessionIdOf };

    // Supabase already ended the session (signed out on another device, the
    // login ran out): the copy of the member left behind is stale. login.html
    // keeps it, because the return from Google reuses what it saved.
    function dropStaleMember() {
        if (page === 'login.html' || hasSession() || !localMember()) return;
        try { localStorage.removeItem(KEY); } catch (error) { /* no storage */ }
    }
    dropStaleMember();

    var member = localMember() || hasSession();
    var isPublic = PUBLIC.indexOf(page) !== -1;
    document.documentElement.classList.add(member ? 'is-member' : 'is-guest');

    // A member who has not entered the code yet sees only the code step and
    // the legal pages, so nothing (Premium, contact, the hub) works before it.
    var CODE_FREE = ['login.html', 'privacy.html', 'tos.html'];
    function needsCode() {
        return CODE_FREE.indexOf(page) === -1 && (localMember() || hasSession()) && !accessOk();
    }

    function toLogin() {
        if (page === 'login.html') return;
        location.replace('login.html?next=' + encodeURIComponent(here));
    }

    function toCode() {
        location.replace('login.html?access=1&next=' + encodeURIComponent(page === 'index.html' ? 'home.html' : here));
    }

    // A page that is already open checks again when another tab logs out,
    // logs in or enters the code, and when Back brings it out of the
    // browser's page cache, so a new login never skips the code there.
    if (page !== 'login.html') {
        var recheck = function () {
            dropStaleMember();
            if (!isPublic && !localMember() && !hasSession()) toLogin();
            else if (needsCode()) toCode();
        };
        window.addEventListener('storage', function (event) {
            if (event.key === null || event.key === KEY || event.key === ACCESS_KEY || /^sb-.*-auth-token$/.test(event.key)) recheck();
        });
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) recheck();
        });
    }

    if (!member && !isPublic) {
        toLogin();
        return;
    }
    if (needsCode()) {
        toCode();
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
