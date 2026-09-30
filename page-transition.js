// Page transitions.
//
// A few pairs of pages get the ink ripple: a circle grows from the click with
// the logo in the middle, and opens again from the same point on the other side.
// Every other move around the site gets a quiet fade and lift, where only the
// content layers move -- the ribbons are fixed and identical on every page, so
// leaving them alone makes the site read as one surface.
//
// Loaded in <head> (not deferred) so an incoming page can be dressed before it paints.
(function () {
    const KEY = 'brotein_transition';
    // The site is two places: the home site (the tools and the pages around
    // them) and the profile site (your profile, your plans, the social rooms).
    // Crossing between them plays the ink ripple; moving around inside one of
    // them gets the quiet fade.
    const PROFILE_SITE = ['profile.html', 'my-plans.html', 'social.html', 'friends.html', 'chat.html', 'achievements.html'];

    // Pairs that ripple even though both sides sit in the same place.
    const EXTRA_RIPPLE_PAIRS = [
        ['index.html', 'pricing.html']
    ];

    function siteOf(page) {
        return PROFILE_SITE.indexOf(page) === -1 ? 'home' : 'profile';
    }

    const COVER_MS = 560;
    const HOLD_MS = 140;
    const REVEAL_MS = 560;
    const FADE_OUT_MS = 180;
    const FADE_IN_MS = 300;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const root = document.documentElement;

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
        return location.pathname.split('/').pop() || 'index.html';
    }

    const handoff = reducedMotion ? null : readHandoff();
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
        const logo = document.createElement('img');
        logo.src = 'broteinlogo.png';
        logo.alt = '';
        overlay.appendChild(logo);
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
        ['.profile-btn', 'profile.html'],
        ['.plans-btn', 'my-plans.html'],
        ['.upgrade-btn', 'upgrade.html']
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
        return /\.html$/.test(pageOf(href)) ? href : null;
    }

    // The bare file name, which is what the two lists above are written in.
    function pageOf(href) {
        return href.split('?')[0].split('#')[0];
    }

    function modeFor(destination) {
        const from = currentPage();
        if (siteOf(from) !== siteOf(destination)) return 'ripple';

        const paired = EXTRA_RIPPLE_PAIRS.some(function (pair) {
            return (pair[0] === from && pair[1] === destination) ||
                (pair[1] === from && pair[0] === destination);
        });
        return paired ? 'ripple' : 'fade';
    }

    function store(data) {
        try {
            sessionStorage.setItem(KEY, JSON.stringify(Object.assign({ t: Date.now() }, data)));
        } catch (error) {
            // Private mode: the next page just won't play its half.
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        // Arriving on the quiet transition: let it finish, then get out of the way.
        if (root.classList.contains('pf-in')) {
            setTimeout(function () {
                root.classList.remove('pf-in');
            }, FADE_IN_MS);
        }

        const overlay = onRipplePage ? buildOverlay() : null;

        // Arriving on the ripple: start covered, then open away from the click point.
        if (overlay && handoff && handoff.mode === 'ripple') {
            setOrigin(overlay, handoff.x, handoff.y);
            overlay.classList.add('is-covering', 'is-instant');
            // Next frame: swap the instant cover for the animated one and open it.
            nextFrame(function () {
                overlay.classList.remove('is-instant');
                root.classList.remove('pt-covered');
                nextFrame(function () {
                    overlay.classList.remove('is-covering');
                    setTimeout(function () {
                        overlay.classList.add('is-idle');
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
            const page = pageOf(href);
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
                overlay.classList.remove('is-covering');
                overlay.classList.add('is-idle');
            }
        });
    });
})();
