// Page transitions.
//
// Crossing between the two sites gets the gradient ink: a circle of the
// gradient grows from the click with the wordmark in the middle, and dissolves
// away once the other page is underneath it. Every other move around the site
// gets a blur dissolve, where only the content layers take part -- the
// background is fixed and identical on every page, so leaving it alone makes
// the site read as one surface.
//
// Loaded in <head> (not deferred) so an incoming page can be dressed before it paints.
(function () {
    const KEY = 'brotein_transition';
    // The gradient ink is kept for one move: going to your own profile. Every
    // other move, including between the two halves of the site, is the quiet
    // blur, so the rail reads as a menu that stays put while the page changes.
    const INK_TO = ['dashboard.html'];

    const COVER_MS = 520;
    const HOLD_MS = 160;
    const REVEAL_MS = 420;
    const FADE_OUT_MS = 320;
    const FADE_IN_MS = 420;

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
        const word = document.createElement('span');
        word.className = 'pt-word';
        word.textContent = 'BROTEIN';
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
        ['.profile-btn', 'dashboard.html'],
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
                overlay.classList.remove('is-covering', 'is-dissolving');
                overlay.classList.add('is-idle');
            }
        });
    });
})();
