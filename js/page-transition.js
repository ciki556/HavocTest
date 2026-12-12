// Page transitions.
//
// On a desktop every move around the site gets a blur dissolve, where only the
// content layers take part: the background is fixed and identical on every
// page, so leaving it alone makes the site read as one surface. (The gradient
// ink that used to play on the way to the profile is switched off; see INK_TO.)
//
// On a phone (below 1080px, where the bottom bar shows) the browser's own page
// transitions take over when it has them: the old and the new page move at the
// same time, like a phone app. This script picks the move and page-transition.css
// draws it:
//   tab-next / tab-prev  another tab in the bottom bar, sliding from its side
//   push / pop           going deeper (a chat, someone's profile, My plans) and back
//   morph / morph-back   Start on the hub's Today card grows into the workout page
//   ripple               the Today circle in the dock floods the screen with the accent
//   swap                 anything else: a short crossfade
// Browsers without them keep the blur.
//
// Loaded in <head> (not deferred) so an incoming page can be dressed before it paints.
(function () {
    const KEY = 'brotein_transition';
    const INTENT_KEY = 'brotein_vt_intent';
    const VT_KEY = 'brotein_vt';
    const MORPHED_KEY = 'brotein_vt_morphed';
    // The gradient ink used to play on the way to your own profile. It is off
    // for now, so every move is the quiet blur and the rail reads as a menu
    // that stays put while the page changes. Add 'dashboard.html' to bring it back.
    const INK_TO = [];

    const COVER_MS = 520;
    const HOLD_MS = 160;
    const REVEAL_MS = 420;
    const FADE_OUT_MS = 320;
    const FADE_IN_MS = 420;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const root = document.documentElement;
    const phone = window.matchMedia('(max-width: 1080px)').matches;
    // The browser's own page transitions. Detected by their API, not by the
    // onpagereveal attribute, which some engines that support them lack.
    const native = phone && ('PageRevealEvent' in window || 'CSSViewTransitionRule' in window);

    // ---- where a page sits, for the phone moves ----------------------------
    // The bottom-bar tab it belongs to (Home 0, Tools 1, Today 2, Chats 3,
    // Profile 4) and how deep it is. Someone else's profile has no tab: it is
    // always one step in from wherever you came from.
    const PLACES = {
        'home.html': [0, 0],
        'calendar.html': [1, 0], 'plan.html': [1, 0], 'food-plan.html': [1, 0], 'gym-finder.html': [1, 0], 'calculators.html': [1, 0],
        'exercises.html': [1, 0], 'duels.html': [1, 0], 'ranked.html': [1, 0], 'toolbox.html': [1, 0], 'my-plans.html': [1, 1], 'workout-builder.html': [1, 1],
        'workout.html': [2, 0],
        'social.html': [3, 0],
        'dashboard.html': [4, 0],
        'achievements.html': [4, 1], 'settings.html': [4, 1], 'shop.html': [4, 1], 'upgrade.html': [4, 1], 'admin.html': [4, 1], 'referrals.html': [4, 1],
        'profile.html': [null, 1]
    };

    // The live site serves pages without .html (/home), the local server with
    // it (home.html); both mean home.html here.
    function pageName(pathname) {
        const last = String(pathname || '').split('/').pop();
        if (!last) return 'index.html';
        return last.includes('.') ? last : last + '.html';
    }

    function place(url) {
        let parsed;
        try {
            parsed = new URL(url, location.href);
        } catch (error) {
            return null;
        }
        if (parsed.origin !== location.origin) return null;
        const page = pageName(parsed.pathname);
        const spot = PLACES[page];
        if (!spot) return null;
        // A conversation is a step in from the list of chats.
        const thread = page === 'social.html' && /^#messages\/./.test(parsed.hash);
        return { page, tab: spot[0], depth: spot[1] + (thread ? 1 : 0) };
    }

    function kindFor(fromUrl, toUrl) {
        const from = place(fromUrl);
        const to = place(toUrl);
        if (!from || !to) return 'swap';
        if (to.depth > from.depth) return 'push';
        if (to.depth < from.depth) return 'pop';
        if (from.tab !== null && to.tab !== null && from.tab !== to.tab) return to.tab > from.tab ? 'tab-next' : 'tab-prev';
        return 'swap';
    }

    function takeJson(key, maxAge) {
        try {
            const raw = sessionStorage.getItem(key);
            sessionStorage.removeItem(key);
            if (!raw) return null;
            const data = JSON.parse(raw);
            return Date.now() - data.t < maxAge ? data : null;
        } catch (error) {
            return null;
        }
    }

    function putJson(key, data) {
        try {
            sessionStorage.setItem(key, JSON.stringify(Object.assign({ t: Date.now() }, data)));
        } catch (error) {
            // Private mode: the next page just plays the default move.
        }
    }

    // Elements given a transition name for one move, so the browser can carry
    // them across (Home's Training task and the workout page, their titles).
    const named = [];
    function name(element, value) {
        if (!element) return false;
        element.style.viewTransitionName = value;
        named.push(element);
        return true;
    }
    function clearNames() {
        while (named.length) named.pop().style.viewTransitionName = '';
    }

    // Home's session card: the Training task drawn by tasks.js, and its title
    // (the loading card has none yet, so its text stands in).
    function sessionCard() {
        return document.querySelector('.task-card.is-training');
    }
    function sessionTitle() {
        const card = sessionCard();
        return card && (card.querySelector('.task-title') || card.querySelector('.task-open'));
    }

    let ripple = null;
    function addRipple(x, y) {
        root.style.setProperty('--vt-x', (Number.isFinite(x) ? x : window.innerWidth / 2) + 'px');
        root.style.setProperty('--vt-y', (Number.isFinite(y) ? y : window.innerHeight - 40) + 'px');
        ripple = document.createElement('div');
        ripple.className = 'vt-ripple';
        ripple.setAttribute('aria-hidden', 'true');
        ripple.innerHTML = '<i class="ph ph-barbell"></i>';
        (document.body || root).appendChild(ripple);
    }

    window.BroteinTransition = { kind: '', native, place, kindFor, pageName };

    if (native) {
        // Leaving: say where the next page came from, and carry the Today card
        // (or, coming back from a workout that opened that way, the page) across.
        window.addEventListener('pageswap', function (event) {
            const intent = takeJson(INTENT_KEY, 6000);
            const activation = event.activation && event.activation.entry;
            const destination = (activation && activation.url) || (intent && intent.to) || '';
            const to = destination ? place(destination) : null;
            const here = place(location.href);
            let kind = intent && intent.kind;
            if (kind && !(to && to.page === 'workout.html')) kind = '';
            if (!kind && here && here.page === 'workout.html' && to && to.page === 'home.html') {
                try {
                    if (sessionStorage.getItem(MORPHED_KEY) === '1') kind = 'morph-back';
                } catch (error) {
                    // No storage: the plain move back.
                }
            }
            if (event.viewTransition && !reducedMotion) {
                if (kind === 'morph') {
                    name(sessionCard(), 'vt-session');
                    name(sessionTitle(), 'vt-session-title');
                } else if (kind === 'morph-back') {
                    name(document.querySelector('main'), 'vt-session');
                    name(document.getElementById('wkTitle'), 'vt-session-title');
                }
            }
            putJson(VT_KEY, {
                from: location.href,
                kind: kind || '',
                x: intent ? intent.x : null,
                y: intent ? intent.y : null,
                title: intent ? intent.title : ''
            });
        });

        // Arriving: pick the move and dress this page for it before it paints.
        window.addEventListener('pagereveal', function (event) {
            clearNames();
            const state = takeJson(VT_KEY, 6000);
            const transition = event.viewTransition;
            if (!transition) return;
            if (reducedMotion) {
                transition.skipTransition();
                return;
            }
            const here = place(location.href);
            let kind = state ? state.kind : '';
            if ((kind === 'morph' || kind === 'ripple') && !(here && here.page === 'workout.html')) kind = '';
            if (kind === 'morph-back' && !(here && here.page === 'home.html')) kind = '';

            if (kind === 'morph') {
                const title = document.getElementById('wkTitle');
                if (title && document.querySelector('main')) {
                    // The page fills in its own title later; start on the one the card showed.
                    if (state.title) title.textContent = state.title;
                    name(document.querySelector('main'), 'vt-session');
                    name(title, 'vt-session-title');
                } else {
                    kind = '';
                }
            } else if (kind === 'morph-back') {
                if (!(name(sessionCard(), 'vt-session') && name(sessionTitle(), 'vt-session-title'))) {
                    clearNames();
                    kind = '';
                }
            } else if (kind === 'ripple') {
                addRipple(state.x, state.y);
            }

            try {
                if (here && here.page === 'workout.html') {
                    if (kind === 'morph') sessionStorage.setItem(MORPHED_KEY, '1');
                    else sessionStorage.removeItem(MORPHED_KEY);
                }
            } catch (error) {
                // No storage: going back is the plain move.
            }

            if (!kind) kind = state ? kindFor(state.from, location.href) : 'swap';
            root.classList.add('vt-' + kind);
            window.BroteinTransition.kind = kind;
            window.dispatchEvent(new CustomEvent('brotein-transition', { detail: { kind } }));
            transition.finished.finally(function () {
                root.classList.remove('vt-' + kind);
                clearNames();
                if (ripple) {
                    ripple.remove();
                    ripple = null;
                }
            });
        });
    }

    // ---- the desktop blur and the ink -------------------------------------
    function readHandoff() {
        try {
            const raw = sessionStorage.getItem(KEY);
            sessionStorage.removeItem(KEY);
            if (!raw) return null;
            const data = JSON.parse(raw);
            // Ignore anything stale, e.g. a back button hours later.
            return Date.now() - data.t < 4000 ? data : null;
        } catch (error) {
            return null;
        }
    }

    function currentPage() {
        return pageName(location.pathname);
    }

    const leftover = readHandoff();
    const handoff = reducedMotion || native ? null : leftover;
    // Any page can now be one end of a ripple, since the Social tab sits in the
    // header everywhere, so every page builds the overlay.
    const onRipplePage = true;

    // Dress the page before the browser paints the new content.
    if (handoff && handoff.mode === 'ripple' && onRipplePage) {
        root.classList.add('pt-covered');
    } else if (handoff) {
        root.classList.add('pf-in');
    }

    function buildOverlay() {
        const overlay = document.createElement('div');
        overlay.className = 'pt-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        const word = document.createElement('span');
        word.className = 'pt-word';
        word.textContent = 'HAVOC';
        overlay.appendChild(word);
        document.body.appendChild(overlay);
        return overlay;
    }

    // requestAnimationFrame stops in a background or minimised window, which
    // would leave an arriving page sitting under the cover. Take whichever of
    // the next frame or a short timer comes first.
    function nextFrame(callback) {
        let done = false;
        const run = function () {
            if (done) return;
            done = true;
            callback();
        };
        requestAnimationFrame(run);
        setTimeout(run, 80);
    }

    function setOrigin(overlay, x, y) {
        const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        overlay.style.setProperty('--pt-x', x + 'px');
        overlay.style.setProperty('--pt-y', y + 'px');
        overlay.style.setProperty('--pt-r', radius + 'px');
    }

    // Buttons that navigate with JavaScript instead of being links. Without
    // these the account menu would jump straight there with no transition.
    const BUTTON_TARGETS = [
        ['.profile-btn', '/html/dashboard.html'],
        ['.plans-btn', '/html/my-plans.html'],
        ['.upgrade-btn', '/html/upgrade.html']
    ];

    // Returns the href this click would go to, or null. The query string is
    // kept: profile.html?u=someone has to survive the trip.
    function destinationFor(target) {
        for (const [selector, page] of BUTTON_TARGETS) {
            if (target.closest(selector)) return page;
        }

        const link = target.closest('a');
        if (!link || link.target === '_blank' || link.hasAttribute('download')) return null;
        const href = link.getAttribute('href') || '';
        if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
        return /\.html$/.test(pageName(pageOf(href))) ? href : null;
    }

    // The bare file name, which is what the two lists above are written in.
    function pageOf(href) {
        return href.split('?')[0].split('#')[0];
    }

    function modeFor(destination) {
        return INK_TO.indexOf(destination) !== -1 ? 'ripple' : 'fade';
    }

    function store(data) {
        try {
            sessionStorage.setItem(KEY, JSON.stringify(Object.assign({ t: Date.now() }, data)));
        } catch (error) {
            // Private mode: the next page just won't play its half.
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (native) {
            // The browser moves the pages itself; all this side has to do is
            // remember which button started a workout, and from where.
            document.addEventListener('click', function (event) {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                const link = event.target.closest('a[href]');
                if (!link || link.target === '_blank') return;
                let kind = '';
                if (link.matches('.tabbar a[data-tab="today"]')) kind = 'ripple';
                else if (link === sessionCard() && /(^|\/)workout\.html/.test(link.getAttribute('href') || '')) kind = 'morph';
                if (!kind) return;
                const box = (link.querySelector('i') || link).getBoundingClientRect();
                const title = sessionTitle();
                putJson(INTENT_KEY, {
                    kind,
                    to: link.href,
                    x: Math.round(box.left + box.width / 2),
                    y: Math.round(box.top + box.height / 2),
                    title: title ? title.textContent.trim() : ''
                });
            }, true);
            return;
        }
        if (phone) return;

        // Arriving on the quiet transition: let it finish, then get out of the way.
        if (root.classList.contains('pf-in')) {
            setTimeout(function () {
                root.classList.remove('pf-in');
            }, FADE_IN_MS);
        }

        const overlay = onRipplePage ? buildOverlay() : null;

        // Arriving on the ink: start fully covered, then dissolve the ink away.
        if (overlay && handoff && handoff.mode === 'ripple') {
            setOrigin(overlay, handoff.x, handoff.y);
            overlay.classList.add('is-covering', 'is-instant');
            // Next frame: swap the instant cover for the animated one and dissolve it.
            nextFrame(function () {
                overlay.classList.remove('is-instant');
                root.classList.remove('pt-covered');
                nextFrame(function () {
                    overlay.classList.add('is-dissolving');
                    setTimeout(function () {
                        // Parked and reset, ready to grow from the next click.
                        overlay.classList.add('is-idle');
                        overlay.classList.remove('is-covering', 'is-dissolving');
                    }, REVEAL_MS);
                });
            });
        } else if (overlay) {
            overlay.classList.add('is-idle');
        }

        // Leaving. Capture phase, so this runs before a page's own button handler
        // navigates on its own.
        document.addEventListener('click', function (event) {
            if (reducedMotion || event.defaultPrevented) return;
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

            const href = destinationFor(event.target);
            if (!href) return;

            // Same page with a different query (one profile to the next) is left
            // to the browser: there is nothing to transition between.
            const page = pageName(pageOf(href));
            if (page === currentPage()) return;

            const mode = modeFor(page);
            if (mode === 'ripple' && !overlay) return;

            event.preventDefault();
            event.stopPropagation();

            if (mode === 'ripple') {
                setOrigin(overlay, event.clientX, event.clientY);
                overlay.classList.remove('is-idle');
                nextFrame(function () {
                    overlay.classList.add('is-covering');
                });

                setTimeout(function () {
                    store({ mode: 'ripple', x: event.clientX, y: event.clientY });
                    window.location.href = href;
                }, COVER_MS + HOLD_MS);
                return;
            }

            root.classList.add('pf-out');
            setTimeout(function () {
                store({ mode: 'fade' });
                window.location.href = href;
            }, FADE_OUT_MS);
        }, true);

        // Coming back with the back button: make sure nothing is left covering the page.
        window.addEventListener('pageshow', function (event) {
            if (!event.persisted) return;
            root.classList.remove('pt-covered', 'pf-in', 'pf-out');
            if (overlay) {
                overlay.classList.remove('is-covering', 'is-dissolving');
                overlay.classList.add('is-idle');
            }
        });
    });
})();
