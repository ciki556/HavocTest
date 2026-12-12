// Who may see what. Signed-out visitors get the intro (index.html, where a
// new person answers the plan questions and starts the free trial) and the
// pages around it: pricing, collaborations, contact, the legal pages, log
// in, and the page Stripe's checkout returns to (payment.html). Everything else sends them to the intro, or to log in when this device
// has had a saved account before, and brings them back afterwards.
// Signed-in visitors skip the intro and land on their hub.
//
// Loaded in <head> on every page, so a redirect happens before anything
// paints. The class it sets on <html> lets the stylesheet hide the tools
// menu and the Social link from people who can't use them yet.
(function () {
    var PUBLIC = ['index.html', 'login.html', 'pricing.html', 'collaborations.html', 'contact.html', 'privacy.html', 'tos.html', 'credits.html', 'upgrade.html', 'payment.html'];
    var KEY = 'brotein_current_user';
    // The intro's answers while someone goes through it (intro.js).
    var INTRO_KEY = 'brotein_intro';
    // Set once this device has logged in to a saved account (login.html, account.js, gate.js).
    var RETURNING_KEY = 'brotein_returning';
    var rawPage = location.pathname.split('/').pop() || 'index.html';
    // Some hosts serve clean URLs (e.g. "/login" instead of "/login.html"),
    // so compare and store names without the extension to avoid a redirect loop.
    var page = /\.html$/i.test(rawPage) ? rawPage : rawPage + '.html';
    if (rawPage === '') page = 'index.html';
    var here = page + location.search + location.hash;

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
    // While HAVOC is in testing, a signed-in member also needs to have
    // entered the access code. The code counts for one login only: it is
    // saved with the id of the Supabase login session, and every new login
    // gets a new id, so after any logout (the button, Supabase ending the
    // session, five wrong codes) the code is asked again.
    // Without it every member page goes to that step: login.html for a saved
    // account, the intro's code screen for an account that is not saved yet.
    //
    // A new person types the code before there is any account (the intro's
    // first screen). It is then remembered on this device for two hours and
    // moves onto the account the moment the trial starts, so logging in from
    // the welcome screen in that time does not ask again either. Set ACCESS
    // to false to switch the code off everywhere.
    var ACCESS = true;
    var ACCESS_KEY = 'brotein_access_ok';
    var LOCK_KEY = 'brotein_access_lock';
    // Only a scrambled form of the code is here, never the code itself.
    var ACCESS_HASH = '0ed4ee2c';
    var DEVICE_MS = 2 * 60 * 60 * 1000;
    var CARRY_MS = 10 * 60 * 1000;
    var LOCK_MS = 15 * 60 * 1000;
    var MAX_TRIES = 5;

    // What brotein_access_ok can hold:
    //   { user, session, at }         accepted for this login session
    //   { device: true, at }          accepted on this device before any account (2 h)
    //   { user, session, at, carry }  as the first; until carry (a time in ms) a new
    //                                 session of the same user takes it over, because
    //                                 saving the account starts a new session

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

    function readJson(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || 'null');
        } catch (error) {
            return null;
        }
    }

    function writeJson(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* no storage */ }
    }

    function accessHash(text) {
        var h = 0x811c9dc5;
        var s = 'brotein-access:' + text;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return ('0000000' + h.toString(16)).slice(-8);
    }

    function checkCode(code) {
        if (!ACCESS) return true;
        return accessHash(String(code == null ? '' : code).replace(/\s+/g, '')) === ACCESS_HASH;
    }

    function accessOk() {
        if (!ACCESS) return true;
        var ok = readJson(ACCESS_KEY);
        var id = sessionId();
        if (!ok || !ok.at || !id) return false;
        if (ok.session && ok.session === id) return true;
        // Saving the account started a new session for the same person.
        if (ok.carry && ok.carry > Date.now() && ok.user && ok.user === sessionUserId()) {
            writeJson(ACCESS_KEY, { user: ok.user, session: id, at: Date.now() });
            return true;
        }
        return false;
    }

    // The code typed on this device before any account, within two hours,
    // or the code of the session that is signed in now.
    function deviceOk() {
        if (!ACCESS) return true;
        var ok = readJson(ACCESS_KEY);
        if (ok && ok.device === true && ok.at && ok.at <= Date.now() && Date.now() - ok.at < DEVICE_MS) return true;
        return accessOk();
    }

    // Remembers the code for this session, or for this device when there is
    // no account yet. A right code also ends any count of wrong ones.
    function accept(session) {
        if (session && session.user && session.user.id) {
            writeJson(ACCESS_KEY, { user: session.user.id, session: sessionIdOf(session), at: Date.now() });
        } else {
            writeJson(ACCESS_KEY, { device: true, at: Date.now() });
        }
        try { localStorage.removeItem(LOCK_KEY); } catch (error) { /* no storage */ }
    }

    // Before saving the account (Google, the email code): the session that
    // comes back may keep the code for the next ten minutes.
    function carry() {
        if (!ACCESS || !accessOk()) return false;
        var ok = readJson(ACCESS_KEY);
        if (!ok) return false;
        ok.carry = Date.now() + CARRY_MS;
        writeJson(ACCESS_KEY, ok);
        return true;
    }

    // The intro's code screens: five wrong codes in a row lock them for 15
    // minutes, kept in storage so a reload does not start the count again.
    // (login.html keeps its own count, which signs the account out.)
    function attempt(code) {
        var lock = readJson(LOCK_KEY) || {};
        var now = Date.now();
        if (lock.until && lock.until > now) return { ok: false, left: 0, lockedUntil: lock.until };
        var tries = lock.until ? 0 : (Number(lock.n) || 0);
        if (checkCode(code)) {
            accept(savedSession());
            return { ok: true };
        }
        tries += 1;
        if (tries >= MAX_TRIES) {
            var until = now + LOCK_MS;
            writeJson(LOCK_KEY, { n: tries, until: until });
            return { ok: false, left: 0, lockedUntil: until };
        }
        writeJson(LOCK_KEY, { n: tries, until: 0 });
        return { ok: false, left: MAX_TRIES - tries };
    }

    // ---- accounts that are not saved yet ----------------------------------
    // The intro makes a Supabase anonymous account when the trial starts.
    // Until it is saved with Google or an email it lives on this device only.
    function isAnonymous() {
        var session = savedSession();
        return Boolean(session && session.user && session.user.is_anonymous === true);
    }

    // Not saved yet: anonymous, or an intro account whose email is confirmed
    // but that has no password and no Google yet (account.js 'needs-password').
    // login.html has no way back in for either, so the app never signs them
    // out. Checks the user given, or else the one signed in on this device.
    function isUnsaved(user) {
        if (!user) {
            var session = savedSession();
            user = session && session.user;
        }
        if (!user) return false;
        if (user.is_anonymous === true) return true;
        var meta = user.user_metadata || {};
        var google = (user.identities || []).some(function (identity) { return identity.provider === 'google'; });
        return meta.brotein_intro === true && !meta.password_set && !google;
    }

    // The account exists but the intro has not finished (the trial or the
    // plan did not save yet): it has to end there, the trial cannot be skipped.
    function introPending(uid) {
        if (!isAnonymous()) return false;
        var draft = readJson(INTRO_KEY);
        if (!draft || typeof draft !== 'object') return false;
        var id = uid || sessionUserId();
        return !draft.user || draft.user === id;
    }

    function returning() {
        try {
            return localStorage.getItem(RETURNING_KEY) === '1';
        } catch (error) {
            return false;
        }
    }

    // A device signed in to a saved account counts as returning too, also
    // when that login happened before login.html started marking it.
    var signedIn = savedSession();
    if (signedIn && !isUnsaved(signedIn.user) && !returning()) {
        try { localStorage.setItem(RETURNING_KEY, '1'); } catch (error) { /* no storage */ }
    }

    window.BroteinAccess = {
        on: ACCESS, key: ACCESS_KEY, ok: accessOk, userId: sessionUserId, sessionId: sessionId, idOf: sessionIdOf,
        check: checkCode, attempt: attempt, accept: accept, deviceOk: deviceOk, carry: carry,
        isAnonymous: isAnonymous, isUnsaved: isUnsaved, introPending: introPending
    };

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
    if (isAnonymous()) document.documentElement.classList.add('is-anon');

    // A member who has not entered the code yet sees only the code step and
    // the legal pages (credits too), so nothing (Premium, contact, the hub) works before it.
    var CODE_FREE = ['login.html', 'privacy.html', 'tos.html', 'credits.html'];
    function needsCode() {
        return CODE_FREE.indexOf(page) === -1 && (localMember() || hasSession()) && !accessOk();
    }

    // Pages an account whose intro is still running may open.
    var INTRO_OPEN = ['index.html', 'privacy.html', 'tos.html', 'credits.html'];

    // Someone with no account: the intro, or log in on a device that has
    // had a saved account before.
    function toEntry() {
        if (page === 'index.html' || page === 'login.html') return;
        location.replace(returning() ? '/html/login.html?next=' + encodeURIComponent(here) : '/index.html');
    }

    function toCode() {
        location.replace('/html/login.html?access=1&next=' + encodeURIComponent(page === 'index.html' ? 'home.html' : here));
    }

    // The code again, for an account that is not saved yet: never log in,
    // where the only way back would sign it out and lose it. On the intro
    // itself intro.js shows the code screen. True when it moved the page.
    function toAnonymousCode() {
        if (page === 'index.html') return false;
        location.replace('/index.html?access=1&next=' + encodeURIComponent(here));
        return true;
    }

    // Everything a page checks before it shows: false when it sent the
    // visitor somewhere else.
    function route() {
        // Stripe's return page: a member goes straight on to the shop, which confirms the payment.
        if (page === 'payment.html' && (localMember() || hasSession())) {
            location.replace('/html/shop.html' + location.search);
            return false;
        }
        if (!isPublic && !localMember() && !hasSession()) {
            toEntry();
            return false;
        }
        if (introPending() && INTRO_OPEN.indexOf(page) === -1) {
            location.replace('/index.html');
            return false;
        }
        if (needsCode()) {
            if (isUnsaved()) return !toAnonymousCode();
            toCode();
            return false;
        }
        // On the intro a member only stays while their own intro is running,
        // or for the code screen of an account that is not saved yet (above).
        if (page === 'index.html' && (localMember() || hasSession()) && !introPending()) {
            location.replace('/html/home.html');
            return false;
        }
        return true;
    }

    // A page that is already open checks again when another tab logs out,
    // logs in or enters the code, and when Back brings it out of the
    // browser's page cache, so a new login never skips the code there.
    if (page !== 'login.html') {
        var recheck = function () {
            dropStaleMember();
            route();
        };
        window.addEventListener('storage', function (event) {
            if (event.key === null || event.key === KEY || event.key === ACCESS_KEY || event.key === INTRO_KEY || /^sb-.*-auth-token$/.test(event.key)) recheck();
        });
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) recheck();
        });
    }

    // startup.js reads this: a page that is leaving lets the next one play the startup.
    var stays = route();
    window.BroteinAccess.leaving = !stays;
    if (!stays) return;

    // A token can be stale. Once Supabase has loaded, make sure it still stands.
    // Only when Supabase has dropped the login: offline, or while it cannot be
    // reached, it answers with no session but keeps the token, and leaving
    // then would bounce between this page and the intro for as long as that lasts.
    if (!isPublic) {
        document.addEventListener('DOMContentLoaded', function () {
            var db = window.broteinSupabase;
            if (!db) return;
            db.auth.getSession().then(function (result) {
                if (!result.data.session && !hasSession()) {
                    localStorage.removeItem(KEY);
                    toEntry();
                }
            }).catch(function () {});
        });
    }
})();
