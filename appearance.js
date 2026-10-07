// Theme and accent. Loaded in <head> on every page so the choice is applied
// before anything paints: data-theme (light | dark, absent for auto) and
// data-accent (orange | cobalt, absent for lime) on <html>.
//
// The choice is kept in this browser straight away and, once Supabase has
// loaded, mirrored to profiles.appearance so it follows a member between
// devices. Settings calls BroteinAppearance.set(); everything else reads.
(function () {
    var root = document.documentElement;
    var THEME_KEY = 'brotein-theme';
    var ACCENT_KEY = 'brotein-accent';
    var THEMES = ['auto', 'light', 'dark'];
    var ACCENTS = ['lime', 'orange', 'cobalt'];

    function read(key, allowed, fallback) {
        try {
            var value = localStorage.getItem(key);
            return allowed.indexOf(value) !== -1 ? value : fallback;
        } catch (error) {
            return fallback;
        }
    }

    var state = { theme: read(THEME_KEY, THEMES, 'auto'), accent: read(ACCENT_KEY, ACCENTS, 'lime') };

    function paint() {
        if (state.theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', state.theme);
        if (state.accent === 'lime') root.removeAttribute('data-accent'); else root.setAttribute('data-accent', state.accent);
        // Both theme-color tags (one per system scheme) follow the theme you picked.
        var dark = state.theme === 'dark' || (state.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (meta) {
            meta.setAttribute('content', dark ? '#121316' : '#f3f3ef');
        });
        document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: state.theme, accent: state.accent } }));
    }

    function remember() {
        try {
            localStorage.setItem(THEME_KEY, state.theme);
            localStorage.setItem(ACCENT_KEY, state.accent);
        } catch (error) {
            // Storage blocked: the choice lasts for this page only.
        }
    }

    // Mirrors the choice to the profile. The column arrives with schema.sql;
    // until then the update fails quietly and the choice stays local.
    function sync() {
        var db = window.broteinSupabase;
        if (!db) return;
        db.auth.getSession().then(function (result) {
            var session = result.data.session;
            if (!session) return;
            db.from('profiles').update({ appearance: { theme: state.theme, accent: state.accent } }).eq('id', session.user.id).then(function () {});
        }).catch(function () {});
    }

    // On load: if the profile remembers a different choice (set on another
    // device), take that one.
    function pull() {
        var db = window.broteinSupabase;
        if (!db) return;
        db.auth.getSession().then(function (result) {
            var session = result.data.session;
            if (!session) return;
            return db.from('profiles').select('appearance').eq('id', session.user.id).maybeSingle().then(function (res) {
                var saved = res.data && res.data.appearance;
                if (!saved || typeof saved !== 'object') return;
                var theme = THEMES.indexOf(saved.theme) !== -1 ? saved.theme : state.theme;
                var accent = ACCENTS.indexOf(saved.accent) !== -1 ? saved.accent : state.accent;
                if (theme === state.theme && accent === state.accent) return;
                state.theme = theme;
                state.accent = accent;
                remember();
                paint();
            });
        }).catch(function () {});
    }

    window.BroteinAppearance = {
        THEMES: THEMES,
        ACCENTS: ACCENTS,
        get: function () { return { theme: state.theme, accent: state.accent }; },
        set: function (next) {
            if (next && THEMES.indexOf(next.theme) !== -1) state.theme = next.theme;
            if (next && ACCENTS.indexOf(next.accent) !== -1) state.accent = next.accent;
            remember();
            paint();
            sync();
        }
    };

    paint();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
    document.addEventListener('DOMContentLoaded', pull);
})();
