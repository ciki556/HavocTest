// The security check (Cloudflare Turnstile) for pages that make an account
// without login.html: the intro's Start my free trial. Supabase turns the
// request away without its token. It recovers by itself from what a phone
// goes through (a weak signal, the app waking from the background): the
// script is fetched again if it failed, a widget that errors is reset and
// tried again, and a token older than four minutes is replaced when the app
// comes back. The page decides what to say while it waits.
//
// BroteinCaptcha.render(id, { onAsk }) runs the check in the element with
// that id. The element stays at zero height (brotein.css) unless Turnstile
// needs a tap, and closes again as soon as the tap is done, so most people
// never see it. onAsk(true) and onAsk(false) tell the page when the tap
// starts and ends, for a line that says why the box is there.
// BroteinCaptcha.token(id) waits for a token and gives '' when there is none
// in time. Each token works once, so the next token() after one was handed
// out starts a fresh check.
// login.html still has its own copy of this (to merge later).
(function () {
    const SITE_KEY = '0x4AAAAAAFLki3DWljUtqRr_';
    // The Turnstile key only allows brotein.net, so on a local server the
    // widget fails with "domain not allowed": no check there.
    const required = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const WAIT_MS = 10000;

    const widgets = {};    // id -> Turnstile widget id, null while it renders
    const tokens = {};     // id -> the latest token
    const handedOut = {};  // id -> its token was given to the page already
    const failures = {};   // id -> errors in a row
    const stale = {};      // id -> its token expired or never came
    const waiters = {};    // id -> token() calls waiting
    const boxes = {};      // id -> the element its widget was drawn in
    const asking = {};     // id -> Turnstile is waiting for a tap
    const onAsks = {};     // id -> the page's onAsk, kept for the render() in token()
    let loading = null;

    function load() {
        if (window.turnstile) return Promise.resolve(window.turnstile);
        if (!loading) {
            loading = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
                script.async = true;
                const timer = setTimeout(() => reject(new Error('timed out')), 15000);
                script.onload = () => {
                    clearTimeout(timer);
                    if (window.turnstile) resolve(window.turnstile); else reject(new Error('loaded without turnstile'));
                };
                script.onerror = () => { clearTimeout(timer); reject(new Error('did not load')); };
                document.head.appendChild(script);
            }).catch((error) => {
                // Next time it is fetched again instead of failing at once.
                loading = null;
                throw error;
            });
        }
        return loading;
    }

    function settle(id, ok) {
        (waiters[id] || []).splice(0).forEach((done) => done(ok));
    }

    // Turnstile wants a tap (on) or is done with it (off). The box opens only
    // in between (is-asking), and the page hears each change once.
    function ask(id, on) {
        const box = boxes[id] || document.getElementById(id);
        if (box) box.classList.toggle('is-asking', on);
        if (Boolean(asking[id]) === on) return;
        asking[id] = on;
        if (onAsks[id]) {
            try { onAsks[id](on); } catch (error) { console.warn('onAsk failed: ' + error.message); }
        }
    }

    function gotToken(id, token) {
        ask(id, false);
        tokens[id] = token;
        handedOut[id] = false;
        failures[id] = 0;
        stale[id] = false;
        settle(id, true);
    }

    function lostToken(id) {
        tokens[id] = '';
        handedOut[id] = false;
        stale[id] = true;
    }

    // A page that draws its screen again (the intro, back to the paywall) puts
    // a new, empty element in place of the old one, and the widget left in the
    // old one never answers again. It goes, with its token, so the next
    // render() or token() starts a fresh check in the element on the page.
    function forgetGone(id) {
        const box = boxes[id];
        if (!box || (box.isConnected && document.getElementById(id) === box)) return;
        if (widgets[id] && window.turnstile) {
            try { window.turnstile.remove(widgets[id]); } catch (error) { /* gone already */ }
        }
        ask(id, false);
        delete widgets[id];
        delete boxes[id];
        tokens[id] = '';
        handedOut[id] = false;
        stale[id] = false;
        failures[id] = 0;
    }

    async function render(id, options) {
        if (options && options.onAsk) onAsks[id] = options.onAsk;
        const box = document.getElementById(id);
        if (!required) {
            if (box) box.hidden = true;
            return;
        }
        forgetGone(id);
        if (!box || widgets[id] !== undefined) return;
        widgets[id] = null;
        try {
            const turnstile = await load();
            boxes[id] = document.getElementById(id);
            // Collapsed from the start: interaction-only keeps Turnstile out of
            // sight until it needs a tap, but after the tap it leaves its
            // "Success!" box on the page for good.
            if (boxes[id]) boxes[id].classList.add('is-quiet');
            widgets[id] = turnstile.render('#' + id, {
                sitekey: SITE_KEY,
                size: 'flexible',
                appearance: 'interaction-only',
                retry: 'auto',
                'retry-interval': 2000,
                'refresh-expired': 'auto',
                'refresh-timeout': 'auto',
                callback: (token) => gotToken(id, token),
                'before-interactive-callback': () => ask(id, true),
                'after-interactive-callback': () => ask(id, false),
                'expired-callback': () => lostToken(id),
                'timeout-callback': () => lostToken(id),
                'error-callback': (code) => {
                    lostToken(id);
                    failures[id] = (failures[id] || 0) + 1;
                    console.warn('Security check error ' + code + ' (try ' + failures[id] + ')');
                    // Turnstile tries again by itself; after three misses in a
                    // row, a token() that is waiting hears about it.
                    if (failures[id] >= 3) settle(id, false);
                    return true;   // handled here: no error box from Turnstile
                }
            });
        } catch (error) {
            delete widgets[id];
            console.warn('The security check could not load: ' + error.message);
            settle(id, false);
        }
    }

    // A fresh check. The box closes; if the new check needs a tap too,
    // Turnstile asks again and it opens.
    function reset(id) {
        lostToken(id);
        ask(id, false);
        if (widgets[id] !== undefined && widgets[id] !== null && window.turnstile) {
            try { window.turnstile.reset(widgets[id]); } catch (error) { delete widgets[id]; }
        }
    }

    // A token now, or one within waitMs. A widget that failed, or whose token
    // went stale or was used, starts a fresh check. '' when none came.
    function token(id, options) {
        if (!required) return Promise.resolve('');
        forgetGone(id);
        if (tokens[id] && !handedOut[id]) {
            handedOut[id] = true;
            return Promise.resolve(tokens[id]);
        }
        const waitMs = (options && options.waitMs) || WAIT_MS;
        return new Promise((resolve) => {
            const list = waiters[id] = waiters[id] || [];
            const timer = setTimeout(() => finish(false), waitMs);
            function finish(ok) {
                clearTimeout(timer);
                const i = list.indexOf(finish);
                if (i >= 0) list.splice(i, 1);
                if (ok && tokens[id] && !handedOut[id]) {
                    handedOut[id] = true;
                    resolve(tokens[id]);
                } else {
                    resolve('');
                }
            }
            list.push(finish);
            const widget = widgets[id];
            if (widget === undefined) {
                render(id);
            } else if (widget !== null && (stale[id] || failures[id] || handedOut[id]) && window.turnstile) {
                failures[id] = 0;
                lostToken(id);
                ask(id, false);
                try { window.turnstile.reset(widget); } catch (error) { delete widgets[id]; render(id); }
            }
        });
    }

    // Back from the background, or back to this page from the next one: a
    // check older than four minutes is about to expire, so start fresh.
    let hiddenAt = 0;
    function refreshAll() {
        if (!required || !window.turnstile) return;
        Object.keys(widgets).forEach((id) => {
            if (widgets[id] === undefined || widgets[id] === null) return;
            reset(id);
        });
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { hiddenAt = Date.now(); return; }
        if (hiddenAt && Date.now() - hiddenAt > 4 * 60 * 1000) refreshAll();
    });
    window.addEventListener('pageshow', (event) => { if (event.persisted) refreshAll(); });

    window.BroteinCaptcha = { required, render, token, reset };
})();
