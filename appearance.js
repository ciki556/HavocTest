// Theme and accent. Loaded in <head> on every page so the choice is applied
// before anything paints: data-theme (light | dark, absent for auto) and
// data-accent (orange | cobalt | pink, absent for lime) on <html>.
//
// The choice is kept in this browser straight away and, once Supabase has
// loaded, mirrored to profiles.appearance so it follows a member between
// devices. Settings calls BroteinAppearance.set(); everything else reads.
(function () {
    var root = document.documentElement;
    var THEME_KEY = 'brotein-theme';
    var ACCENT_KEY = 'brotein-accent';
    var LANGUAGE_KEY = 'brotein-language';
    var THEMES = ['auto', 'light', 'dark'];
    var ACCENTS = ['lime', 'orange', 'cobalt', 'pink'];
    var LANGUAGES = ['auto', 'en', 'es', 'fr', 'de'];

    function read(key, allowed, fallback) {
        try {
            var value = localStorage.getItem(key);
            return allowed.indexOf(value) !== -1 ? value : fallback;
        } catch (error) {
            return fallback;
        }
    }

    var state = {
        theme: read(THEME_KEY, THEMES, 'auto'),
        accent: read(ACCENT_KEY, ACCENTS, 'lime'),
        language: read(LANGUAGE_KEY, LANGUAGES, 'auto')
    };

    function detectedLanguage() {
        var countryLanguage = {
            ES: 'es', MX: 'es', AR: 'es', BO: 'es', CL: 'es', CO: 'es',
            CR: 'es', CU: 'es', DO: 'es', EC: 'es', GT: 'es', HN: 'es',
            NI: 'es', PA: 'es', PE: 'es', PR: 'es', PY: 'es', SV: 'es',
            UY: 'es', VE: 'es',
            FR: 'fr', BE: 'fr', LU: 'fr', MC: 'fr',
            DE: 'de', AT: 'de', CH: 'de', LI: 'de'
        };
        var supported = ['es', 'fr', 'de'];
        var locales = navigator.languages && navigator.languages.length
            ? navigator.languages : [navigator.language || ''];
        for (var i = 0; i < locales.length; i += 1) {
            var parts = String(locales[i]).replace(/_/g, '-').split('-');
            var language = parts[0].toLowerCase();
            // English stops the search, so a region like en-CH or a later
            // language in the list does not translate the page for an English reader.
            if (language === 'en') return 'en';
            var region = parts.slice(1).find(function (part) { return /^[A-Za-z]{2}$/.test(part); });
            if (supported.indexOf(language) !== -1) return language;
            if (region && countryLanguage[region.toUpperCase()]) return countryLanguage[region.toUpperCase()];
        }
        return 'en';
    }

    function resolvedLanguage() {
        return state.language === 'auto' ? detectedLanguage() : state.language;
    }

    function paint() {
        if (state.theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', state.theme);
        if (state.accent === 'lime') root.removeAttribute('data-accent'); else root.setAttribute('data-accent', state.accent);
        root.lang = resolvedLanguage();
        // Both theme-color tags (one per system scheme) follow the theme you picked.
        var dark = state.theme === 'dark' || (state.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (meta) {
            meta.setAttribute('content', dark ? '#121316' : '#f3f3ef');
        });
        document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: state.theme, accent: state.accent } }));
        document.dispatchEvent(new CustomEvent('languagechange', { detail: { preference: state.language, language: resolvedLanguage() } }));
    }

    function remember() {
        try {
            localStorage.setItem(THEME_KEY, state.theme);
            localStorage.setItem(ACCENT_KEY, state.accent);
            localStorage.setItem(LANGUAGE_KEY, state.language);
        } catch (error) {
            // Storage blocked: the choice lasts for this page only.
        }
    }

    // Mirrors the choice to the profile. The column arrives with schema.sql;
    // localStorage remains available if the account update cannot be saved.
    function sync() {
        var db = window.broteinSupabase;
        if (!db) return Promise.resolve(false);
        return db.auth.getSession().then(function (result) {
            var session = result.data.session;
            if (!session) return false;
            return db.from('profiles').update({ appearance: { theme: state.theme, accent: state.accent, language: state.language } })
                .eq('id', session.user.id).then(function (response) {
                    if (response.error) throw response.error;
                    return true;
                });
        }).catch(function (error) {
            console.error('Could not save appearance preferences:', error);
            document.dispatchEvent(new CustomEvent('appearanceerror', { detail: { message: error.message } }));
            return false;
        });
    }

    // On load: if the profile remembers a different choice (set on another
    // device), take that one.
    function pull() {
        var db = window.broteinSupabase;
        if (!db) return;
        db.auth.getSession().then(function (result) {
            var session = result.data.session;
            if (!session) return;
            try {
                if (sessionStorage.getItem('brotein_appearance_pulled') === session.user.id) return;
            } catch (error) {
                // No storage: check every time, as before.
            }
            return db.from('profiles').select('appearance').eq('id', session.user.id).maybeSingle().then(function (res) {
                if (res.error) return;
                try { sessionStorage.setItem('brotein_appearance_pulled', session.user.id); } catch (error) { /* no storage */ }
                var saved = res.data && res.data.appearance;
                if (!saved || typeof saved !== 'object') return;
                var theme = THEMES.indexOf(saved.theme) !== -1 ? saved.theme : state.theme;
                var accent = ACCENTS.indexOf(saved.accent) !== -1 ? saved.accent : state.accent;
                var language = LANGUAGES.indexOf(saved.language) !== -1 ? saved.language : state.language;
                if (theme === state.theme && accent === state.accent && language === state.language) return;
                state.theme = theme;
                state.accent = accent;
                state.language = language;
                remember();
                paint();
            });
        }).catch(function () {});
    }

    window.BroteinAppearance = {
        THEMES: THEMES,
        ACCENTS: ACCENTS,
        LANGUAGES: LANGUAGES,
        get: function () { return { theme: state.theme, accent: state.accent, language: state.language, resolvedLanguage: resolvedLanguage() }; },
        set: function (next) {
            if (next && THEMES.indexOf(next.theme) !== -1) state.theme = next.theme;
            if (next && ACCENTS.indexOf(next.accent) !== -1) state.accent = next.accent;
            if (next && LANGUAGES.indexOf(next.language) !== -1) state.language = next.language;
            remember();
            paint();
            return sync();
        }
    };

    paint();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
    document.addEventListener('DOMContentLoaded', pull);
})();
