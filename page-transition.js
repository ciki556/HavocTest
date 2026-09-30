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
    // The pairs that get the ripple, in either direction. Anything not listed
    // here fades, including profile <-> pricing.
    const RIPPLE_PAIRS = [
        ['index.html', 'profile.html'],
        ['index.html', 'pricing.html']
    ];
    const RIPPLE_PAGES = RIPPLE_PAIRS.reduce(function (pages, pair) {
        pair.forEach(function (page) {
            if (pages.indexOf(page) === -1) pages.push(page);
        });
        return pages;
    }, []);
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
    const onRipplePage = RIPPLE_PAGES.includes(currentPage());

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

    // Buttons that navigate with JavaScript instead of being links.
    const BUTTON_TARGETS = [['.profile-btn', 'profile.html']];

    // Returns the page this click would go to, or null.
    function destinationFor(target) {
        for (const [selector, page] of BUTTON_TARGETS) {
            if (target.closest(selector)) return page;
        }

        const link = target.closest('a');
        if (!link || link.target === '_blank' || link.hasAttribute('download')) return null;
        const href = link.getAttribute('href') || '';
        if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
        const page = href.split('?')[0].split('#')[0];
        return /\.html$/.test(page) ? page : null;
    }

    function modeFor(destination) {
        const from = currentPage();
        const paired = RIPPLE_PAIRS.some(function (pair) {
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
            if (!href || href === currentPage()) return;

            const mode = modeFor(href);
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
