// One short message along the bottom of the screen, the same on every page:
// "Photo saved", "Request sent", with an optional button such as Undo.
// One at a time: a new message takes the place of the one showing.
//
// window.BroteinToast.show(text, { action, onAction, onClose, ms, tone }) -> { close() }
//   text and action are English; i18n.js translates them once they are on
//   the page, so a caller fills any {name} in a template itself first
//   (BroteinI18n.t). ms is how long it stays (4 s unless said).
//   onClose(reason) hears 'timeout', 'action' (the button was tapped),
//   'replaced' (another message took its place) or 'closed' (close()).
//   tone: 'error' puts a warning mark in place of the tick, so a failure
//   never reads as done.
(function () {
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.2 4.2L19 7.5"/></svg>';
    const WARN = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v4.6M12 16.2v.01"/></svg>';
    let box = null;
    let current = null;

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    // The one live region, made once so screen readers hear every message.
    function holder() {
        if (box && box.isConnected) return box;
        box = document.createElement('div');
        box.className = 'app-toast';
        box.setAttribute('role', 'status');
        box.setAttribute('aria-live', 'polite');
        document.body.appendChild(box);
        return box;
    }

    function show(text, options = {}) {
        const { action, onAction, onClose, tone } = options;
        const ms = Number(options.ms) > 0 ? Number(options.ms) : 4000;
        const el = holder();
        const showing = Boolean(current);
        if (current) current.finish('replaced', true);

        const error = tone === 'error';
        el.innerHTML = (error ? WARN : TICK) + '<span>' + escapeHtml(text) + '</span>' +
            (action ? '<button type="button">' + escapeHtml(action) + '</button>' : '');
        el.classList.toggle('has-action', Boolean(action));
        el.classList.toggle('is-error', error);
        // From below the first time; a message that replaces one stays put.
        if (!showing) void el.offsetWidth;
        el.classList.add('is-on');

        let done = false;
        let timer = null;
        const handle = {
            finish(reason, keepShowing) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                if (current === handle) current = null;
                if (!keepShowing) el.classList.remove('is-on');
                if (typeof onClose === 'function') {
                    try { onClose(reason); } catch (error) { console.error(error); }
                }
            },
            close() { handle.finish('closed'); }
        };
        current = handle;

        const start = () => { clearTimeout(timer); timer = setTimeout(() => handle.finish('timeout'), ms); };
        start();
        const button = el.querySelector('button');
        if (button) {
            button.addEventListener('click', () => {
                handle.finish('action');
                if (typeof onAction === 'function') onAction();
            });
            // Someone on a keyboard reaching for Undo gets the time to press it.
            button.addEventListener('focus', () => clearTimeout(timer));
            button.addEventListener('blur', () => { if (!done) start(); });
        }
        return { close: handle.close };
    }

    window.BroteinToast = { show };
})();
