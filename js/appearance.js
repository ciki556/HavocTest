// Theme and accent. Loaded in <head> on every page so the choice is applied
// before anything paints: data-theme (light | dark, absent for auto) and
// data-accent (lime | cobalt | pink | custom, absent for orange) on <html>.
//
// The choice is kept in this browser straight away and, once Supabase has
// loaded, mirrored to profiles.appearance so it follows a member between
// devices. Settings calls BroteinAppearance.set(); everything else reads.
(function () {
    var root = document.documentElement;
    var THEME_KEY = 'brotein-theme';
    var ACCENT_KEY = 'brotein-accent';
    var CUSTOM_ACCENT_KEY = 'brotein-custom-accent';
    var PENDING_SYNC_KEY = 'brotein-appearance-pending';
    var LOCAL_REVISION_KEY = 'brotein-appearance-revision';
    var LANGUAGE_KEY = 'brotein-language';
    var THEMES = ['auto', 'light', 'dark'];
    var ACCENTS = ['lime', 'orange', 'cobalt', 'pink', 'custom'];
    var LANGUAGES = ['auto', 'en', 'es', 'fr', 'de'];
    var DEFAULT_CUSTOM_ACCENT = '#b7d83a';
    // The look every page wears: data-look on <html>, styled by css/violet.css
    // and read by the page scripts as they load. It is always dark with its
    // own violet accent, so the theme and accent picked in Settings stay saved
    // for the default look but are not painted. '' brings the default look back.
    var LOOK = 'violet';
    // HAVOC (css/havoc.css on top of violet.css) is dark only: light mode and the
    // accent colours are "coming soon" in Settings. The saved choices are kept
    // untouched so colorways can use them later. The strip behind the clock in
    // the home-screen app is the orange look's page colour (--edge-bg).
    var LOOK_STRIP = '#1C1C1E';

    function validHex(value) {
        return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    }

    function readCustomAccent() {
        try {
            var value = localStorage.getItem(CUSTOM_ACCENT_KEY);
            return validHex(value) ? value : DEFAULT_CUSTOM_ACCENT;
        } catch (error) {
            return DEFAULT_CUSTOM_ACCENT;
        }
    }

    function rgb(value) {
        return [
            parseInt(value.slice(1, 3), 16),
            parseInt(value.slice(3, 5), 16),
            parseInt(value.slice(5, 7), 16)
        ];
    }

    function hex(color) {
        return '#' + color.map(function (value) {
            return Math.round(value).toString(16).padStart(2, '0');
        }).join('');
    }

    function mix(first, second, amount) {
        return first.map(function (value, index) {
            return value + (second[index] - value) * amount;
        });
    }

    function luminance(color) {
        var channels = color.map(function (value) {
            var channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
        });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }

    function contrast(first, second) {
        var values = [luminance(first), luminance(second)].sort(function (a, b) { return b - a; });
        return (values[0] + 0.05) / (values[1] + 0.05);
    }

    function readableAccentText(accent, background) {
        var black = [18, 19, 22];
        var white = [255, 255, 255];
        var target = contrast(black, background) >= contrast(white, background) ? black : white;
        if (contrast(accent, background) >= 4.5) return hex(accent);
        var low = 0;
        var high = 1;
        for (var i = 0; i < 16; i += 1) {
            var middle = (low + high) / 2;
            if (contrast(mix(accent, target, middle), background) >= 4.5) high = middle;
            else low = middle;
        }
        return hex(mix(accent, target, high));
    }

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
        accent: read(ACCENT_KEY, ACCENTS, 'orange'),
        customAccent: readCustomAccent(),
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

    function paintCustomAccent() {
        var properties = ['--accent', '--accent-strong', '--accent-ink', '--accent-text', '--accent-soft'];
        if (state.accent !== 'custom' || LOOK) {
            properties.forEach(function (property) { root.style.removeProperty(property); });
            return;
        }

        var color = rgb(state.customAccent);
        var dark = state.theme === 'dark' ||
            (state.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        var background = dark ? [0, 0, 0] : [243, 243, 239];
        var black = [18, 19, 22];
        var white = [255, 255, 255];
        root.style.setProperty('--accent', state.customAccent);
        root.style.setProperty('--accent-strong', hex(mix(color, black, 0.12)));
        root.style.setProperty('--accent-ink', contrast(color, black) >= contrast(color, white) ? hex(black) : hex(white));
        root.style.setProperty('--accent-text', readableAccentText(color, background));
        root.style.setProperty('--accent-soft', dark
            ? 'rgba(' + color.join(', ') + ', 0.16)'
            : hex(mix(background, color, 0.16)));
    }

    function paint() {
        if (LOOK) {
            root.setAttribute('data-look', LOOK);
            root.setAttribute('data-theme', 'dark');
            root.removeAttribute('data-accent');
        } else {
            if (state.theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', state.theme);
            if (state.accent === 'orange') root.removeAttribute('data-accent'); else root.setAttribute('data-accent', state.accent);
        }
        paintCustomAccent();
        root.lang = resolvedLanguage();
        // Both theme-color tags (one per system scheme) follow the theme you picked.
        var dark = state.theme === 'dark' || (state.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        var themeColor = LOOK ? LOOK_STRIP : (dark ? '#000000' : '#f3f3ef');
        Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (meta) {
            meta.setAttribute('content', themeColor);
        });
        document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: state.theme, accent: state.accent } }));
        document.dispatchEvent(new CustomEvent('languagechange', { detail: { preference: state.language, language: resolvedLanguage() } }));
    }

    function remember() {
        try {
            localStorage.setItem(THEME_KEY, state.theme);
            localStorage.setItem(ACCENT_KEY, state.accent);
            localStorage.setItem(CUSTOM_ACCENT_KEY, state.customAccent);
            localStorage.setItem(LANGUAGE_KEY, state.language);
        } catch (error) {
            // Storage blocked: the choice lasts for this page only.
        }
    }

    function pendingSync() {
        try {
            return localStorage.getItem(PENDING_SYNC_KEY) || '';
        } catch (error) {
            return '';
        }
    }

    function localRevision() {
        try {
            var saved = JSON.parse(localStorage.getItem(LOCAL_REVISION_KEY) || 'null');
            var updatedAt = Number(saved && saved.updatedAt);
            if (!Number.isFinite(updatedAt) || updatedAt <= 0) return null;
            return { userId: typeof saved.userId === 'string' ? saved.userId : '', updatedAt: updatedAt };
        } catch (error) {
            return null;
        }
    }

    function rememberRevision(updatedAt, userId) {
        try {
            localStorage.setItem(LOCAL_REVISION_KEY, JSON.stringify({
                userId: userId || '',
                updatedAt: updatedAt
            }));
        } catch (error) {
            // The account copy remains available if local storage is blocked.
        }
    }

    function forgetRevision() {
        try {
            localStorage.removeItem(LOCAL_REVISION_KEY);
        } catch (error) {
            // The account copy remains available if local storage is blocked.
        }
    }

    // Mirrors the choice to the profile. The column arrives with schema.sql;
    // localStorage remains available if the account update cannot be saved.
    function sync() {
        var db = window.broteinSupabase;
        if (!db) return Promise.resolve(false);
        var revision = localRevision();
        var updatedAt = revision ? revision.updatedAt : Date.now();
        var preferences = {
            theme: state.theme, accent: state.accent,
            customAccent: state.customAccent, language: state.language,
            updatedAt: updatedAt
        };
        return db.auth.getSession().then(function (result) {
            var session = result.data.session;
            if (!session) return false;
            try {
                if (localStorage.getItem(PENDING_SYNC_KEY)) {
                    localStorage.setItem(PENDING_SYNC_KEY, session.user.id);
                }
            } catch (error) {
                // Local storage is optional; the account update can still proceed.
            }
            rememberRevision(updatedAt, session.user.id);
            return db.from('profiles').update({ appearance: preferences })
                .eq('id', session.user.id)
                .select('appearance')
                .maybeSingle()
                .then(function (response) {
                    if (response.error) throw response.error;
                    var saved = response.data && response.data.appearance;
                    if (!saved || saved.accent !== preferences.accent ||
                        saved.customAccent !== preferences.customAccent ||
                        Number(saved.updatedAt) !== updatedAt) {
                        throw new Error('The account did not confirm the appearance update.');
                    }
                    try {
                        if (localStorage.getItem(PENDING_SYNC_KEY) === session.user.id) {
                            localStorage.removeItem(PENDING_SYNC_KEY);
                        }
                    } catch (error) {
                        // The account is saved even if the local retry marker cannot be cleared.
                    }
                    return true;
                });
        }).catch(function (error) {
            console.error('Could not save appearance preferences:', error);
            document.dispatchEvent(new CustomEvent('appearanceerror', { detail: { message: error.message } }));
            return false;
        });
    }

    // On load, the newer local or account revision wins.
    function pull() {
        var db = window.broteinSupabase;
        if (!db) return;
        db.auth.getSession().then(function (result) {
            var session = result.data.session;
            if (!session) return;
            var pending = pendingSync();
            if (pending) {
                if (pending === 'pending' || pending === session.user.id) {
                    return sync().then(function () {
                        try { sessionStorage.setItem('brotein_appearance_pulled', session.user.id); } catch (error) { /* no storage */ }
                    });
                }
                try { localStorage.removeItem(PENDING_SYNC_KEY); } catch (error) { /* no storage */ }
            }
            try {
                if (sessionStorage.getItem('brotein_appearance_pulled') === session.user.id) return;
            } catch (error) {
                // No storage: check every time, as before.
            }
            return db.from('profiles').select('appearance, package, premium_expires_at').eq('id', session.user.id).maybeSingle().then(function (res) {
                if (res.error) return;
                try { sessionStorage.setItem('brotein_appearance_pulled', session.user.id); } catch (error) { /* no storage */ }
                var saved = res.data && res.data.appearance;
                if (!saved || typeof saved !== 'object') saved = {};
                var theme = THEMES.indexOf(saved.theme) !== -1 ? saved.theme : state.theme;
                var accent = ACCENTS.indexOf(saved.accent) !== -1 ? saved.accent : state.accent;
                var language = LANGUAGES.indexOf(saved.language) !== -1 ? saved.language : state.language;
                var customAccent = validHex(saved.customAccent) ? saved.customAccent : state.customAccent;
                var isPremium = window.BroteinPremium && window.BroteinPremium.isActive(res.data);
                if (accent === 'custom' && !isPremium) accent = 'lime';

                var revision = localRevision();
                var remoteUpdatedAt = Number(saved.updatedAt) || 0;
                var sameUserRevision = revision && revision.userId === session.user.id;
                var localDiffers = theme !== state.theme || accent !== state.accent ||
                    customAccent !== state.customAccent || language !== state.language;
                if (sameUserRevision && revision.updatedAt >= remoteUpdatedAt && localDiffers &&
                    (state.accent !== 'custom' || isPremium)) {
                    try { localStorage.setItem(PENDING_SYNC_KEY, session.user.id); } catch (error) { /* no storage */ }
                    return sync().then(function () {
                        try { sessionStorage.setItem('brotein_appearance_pulled', session.user.id); } catch (error) { /* no storage */ }
                    });
                }

                // Older local choices predate revision tracking. Preserve a
                // non-default accent over an unversioned/default account value.
                if (!revision && state.accent !== 'orange' && accent === 'orange' &&
                    (state.accent !== 'custom' || isPremium)) {
                    state.theme = theme;
                    state.language = language;
                    if (state.accent !== 'custom') state.customAccent = customAccent;
                    var migratedAt = Math.max(Date.now(), remoteUpdatedAt + 1);
                    remember();
                    rememberRevision(migratedAt, session.user.id);
                    paint();
                    try { localStorage.setItem(PENDING_SYNC_KEY, session.user.id); } catch (error) { /* no storage */ }
                    return sync().then(function () {
                        try { sessionStorage.setItem('brotein_appearance_pulled', session.user.id); } catch (error) { /* no storage */ }
                    });
                }

                if (theme === state.theme && accent === state.accent &&
                    customAccent === state.customAccent && language === state.language) return;
                state.theme = theme;
                state.accent = accent;
                state.customAccent = customAccent;
                state.language = language;
                remember();
                if (remoteUpdatedAt > 0) rememberRevision(remoteUpdatedAt, session.user.id);
                else forgetRevision();
                paint();
            });
        }).catch(function () {});
    }

    window.BroteinAppearance = {
        // Light mode and accents are not offered yet (Settings shows "coming soon").
        darkOnly: Boolean(LOOK),
        THEMES: THEMES,
        ACCENTS: ACCENTS,
        LANGUAGES: LANGUAGES,
        get: function () {
            return {
                theme: state.theme, accent: state.accent, customAccent: state.customAccent,
                language: state.language, resolvedLanguage: resolvedLanguage()
            };
        },
        previewCustomAccent: function (value) {
            if (!validHex(value)) return false;
            state.accent = 'custom';
            state.customAccent = value;
            remember();
            paint();
            return true;
        },
        set: function (next) {
            if (next && THEMES.indexOf(next.theme) !== -1) state.theme = next.theme;
            if (next && ACCENTS.indexOf(next.accent) !== -1) state.accent = next.accent;
            if (next && validHex(next.customAccent)) state.customAccent = next.customAccent;
            if (next && LANGUAGES.indexOf(next.language) !== -1) state.language = next.language;
            remember();
            var revision = localRevision();
            rememberRevision(Math.max(Date.now(), revision ? revision.updatedAt + 1 : 0), revision && revision.userId);
            try { localStorage.setItem(PENDING_SYNC_KEY, 'pending'); } catch (error) { /* no storage */ }
            paint();
            return sync();
        }
    };

    paint();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
    document.addEventListener('DOMContentLoaded', pull);
})();

// The installed iPhone app's solid edges (css/havoc.css, "the installed iPhone app's edges"):
// a strip behind the clock (.k-edge) and a base under the dock pill (.k-edge-foot), as the first
// children of body on every page. They stay display: none outside the home-screen app on iOS.
// html.has-k-edge hides the html::after fallback strip, so the two never stack.
(function () {
    var EDGES = ['k-edge', 'k-edge-foot'];

    function addEdges() {
        var body = document.body;
        if (!body || body.querySelector(':scope > .k-edge')) return;
        EDGES.slice().reverse().forEach(function (name) {
            var edge = document.createElement('div');
            edge.className = name;
            edge.setAttribute('aria-hidden', 'true');
            body.insertBefore(edge, body.firstChild);
        });
        document.documentElement.classList.add('has-k-edge');
    }

    if (document.body) addEdges();
    else document.addEventListener('DOMContentLoaded', addEdges);
})();
