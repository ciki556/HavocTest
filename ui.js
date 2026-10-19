// Small shared behaviour: the Light / Dark / Auto and accent controls, cards
// that tilt under the pointer, numbers that count up when they scroll into
// view, and the progress ring. Nothing here listens to scroll; reveals use
// IntersectionObserver. Loaded at the end of every page.
(function () {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const appearance = window.BroteinAppearance;

    const noticeQueue = [];
    let activeNotice = null;
    const noticeDialog = document.createElement('dialog');
    noticeDialog.className = 'app-notice';
    noticeDialog.setAttribute('aria-labelledby', 'appNoticeTitle');
    noticeDialog.setAttribute('aria-describedby', 'appNoticeMessage');
    noticeDialog.innerHTML = '<section class="app-notice__panel">' +
        '<span class="app-notice__brand">Brotein</span>' +
        '<h2 id="appNoticeTitle"></h2><p id="appNoticeMessage"></p>' +
        '<div class="app-notice__actions">' +
        '<button type="button" class="btn quiet" data-notice-cancel>Cancel</button>' +
        '<button type="button" class="btn accent" data-notice-confirm>Okay</button>' +
        '</div></section>';
    document.body.appendChild(noticeDialog);

    const noticeTitle = noticeDialog.querySelector('#appNoticeTitle');
    const noticeMessage = noticeDialog.querySelector('#appNoticeMessage');
    const noticeCancel = noticeDialog.querySelector('[data-notice-cancel]');
    const noticeConfirm = noticeDialog.querySelector('[data-notice-confirm]');

    function openNextNotice() {
        if (activeNotice || !noticeQueue.length) return;
        activeNotice = noticeQueue.shift();
        noticeTitle.textContent = activeNotice.options.title || (activeNotice.type === 'confirm' ? 'Please confirm' : 'Notice');
        noticeMessage.textContent = activeNotice.message;
        noticeCancel.hidden = activeNotice.type !== 'confirm';
        noticeCancel.textContent = activeNotice.options.cancelLabel || 'Cancel';
        noticeConfirm.textContent = activeNotice.options.confirmLabel || (activeNotice.type === 'confirm' ? 'Continue' : 'Okay');
        noticeConfirm.classList.toggle('is-danger', Boolean(activeNotice.options.danger));
        // Escape closes without setting a value, so clear the last answer
        // first or it would count as this dialog's "yes".
        noticeDialog.returnValue = '';
        noticeDialog.showModal();
        (activeNotice.type === 'confirm' ? noticeCancel : noticeConfirm).focus();
    }

    function enqueueNotice(type, message, options = {}) {
        return new Promise((resolve) => {
            noticeQueue.push({ type, message: String(message ?? ''), options, resolve });
            openNextNotice();
        });
    }

    // The second click of a double click lands on the dialog that the first
    // one opened; it must neither confirm nor dismiss it.
    noticeCancel.addEventListener('click', () => noticeDialog.close('cancel'));
    noticeConfirm.addEventListener('click', (event) => {
        if (event.detail > 1) return;
        noticeDialog.close('confirm');
    });
    noticeDialog.addEventListener('click', (event) => {
        if (event.target === noticeDialog && event.detail < 2) noticeDialog.close('cancel');
    });
    noticeDialog.addEventListener('close', () => {
        const finished = activeNotice;
        activeNotice = null;
        finished?.resolve(noticeDialog.returnValue === 'confirm');
        window.setTimeout(openNextNotice, 0);
    });

    // ---- theme and accent controls ----
    function reflect() {
        if (!appearance) return;
        const now = appearance.get();
        document.querySelectorAll('[data-theme-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themePick === now.theme)));
        document.querySelectorAll('[data-accent-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accentPick === now.accent)));
    }
    document.addEventListener('click', (e) => {
        if (!appearance) return;
        const t = e.target.closest('[data-theme-pick]');
        if (t) appearance.set({ theme: t.dataset.themePick });
        const a = e.target.closest('[data-accent-pick]');
        if (a) appearance.set({ accent: a.dataset.accentPick });
    });
    document.addEventListener('themechange', reflect);
    reflect();

    // ---- tilt: a pointer makes the card lean like a physical object ----
    if (!reduced && matchMedia('(hover: hover)').matches) {
        document.querySelectorAll('.tilt').forEach((el) => {
            el.addEventListener('pointermove', (e) => {
                const r = el.getBoundingClientRect();
                const x = (e.clientX - r.left) / r.width - 0.5;
                const y = (e.clientY - r.top) / r.height - 0.5;
                el.style.transform = `perspective(900px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg) translateY(-2px)`;
            });
            el.addEventListener('pointerleave', () => { el.style.transform = ''; });
        });
    }

    // ---- numbers that count up when they come into view ----
    const counters = document.querySelectorAll('[data-count]');
    if (counters.length) {
        const run = (el) => {
            const to = Number(el.dataset.count), dec = Number(el.dataset.decimals || 0), suffix = el.dataset.suffix || '';
            const compact = el.dataset.format === 'compact' ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }) : null;
            const fmt = (n) => (compact ? compact.format(n) : n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec })) + suffix;
            if (reduced) { el.textContent = fmt(to); return; }
            const t0 = performance.now(), dur = 900;
            const step = (t) => {
                const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
                el.textContent = fmt(to * e);
                if (k < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        };
        const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } }), { threshold: 0.4 });
        counters.forEach((el) => io.observe(el));
    }

    // ---- the ring: data-pct on the fill circle ----
    window.BroteinUI = {
        notify(message, options) {
            return enqueueNotice('alert', message, options);
        },
        confirm(message, options) {
            return enqueueNotice('confirm', message, options);
        },
        ring(circle, pct) {
            if (!circle) return;
            const r = Number(circle.getAttribute('r')), len = 2 * Math.PI * r;
            const target = Math.max(0, Math.min(100, Number(pct) || 0));
            if (!circle.style.strokeDasharray) circle.style.strokeDasharray = `0 ${len}`;
            requestAnimationFrame(() => requestAnimationFrame(() => { circle.style.strokeDasharray = `${len * target / 100} ${len}`; }));
        }
    };
    window.alert = (message) => { window.BroteinUI.notify(message); };
    document.querySelectorAll('.ring .fill[data-pct]').forEach((c) => window.BroteinUI.ring(c, c.dataset.pct));
})();

// ---- sheets on phones ----
// Below 1080px every popup is a sheet along the bottom (brotein.css). Opening
// one slides it up. Its top bar stays in view while the sheet scrolls and
// holds the handle and a close button; dragging the bar down follows the
// finger, closes past a third of the height or on a flick, and springs back
// otherwise. Tapping the dim backdrop closes it too. The sheet itself always
// scrolls natively, and the page behind is held still while one is open.
(function () {
    const phone = window.matchMedia('(max-width: 1080px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const CARDS = '.tools-card, .sheet-card, .plan-modal-card, dialog.app-notice, dialog.gif-picker, dialog.emoji-picker, dialog.chat-report-dialog';
    // These get a close button in their top bar (a notice keeps its own buttons).
    const CLOSABLE = '.sheet-card, .plan-modal-card, dialog.gif-picker, dialog.emoji-picker, dialog.chat-report-dialog';
    // Anything open that should hold the page behind it still.
    const OPEN = '.sheet.is-open, .plan-modal:not([hidden]), .bq-backdrop, .tools-pop.is-open, dialog.app-notice[open], dialog.gif-picker[open], dialog.emoji-picker[open], dialog.chat-report-dialog[open]';
    const ARRIVE = 'cubic-bezier(0.16, 1, 0.3, 1)';
    const LEAVE = 'cubic-bezier(0.4, 0, 1, 1)';

    function hostOf(card) {
        if (card.tagName === 'DIALOG') return card;
        return card.closest('.tools-pop, .sheet, .plan-modal, .bq-backdrop') || card.parentElement;
    }

    function isOpen(card) {
        const host = hostOf(card);
        if (card.tagName === 'DIALOG') return card.open;
        if (host.matches('.tools-pop, .sheet')) return host.classList.contains('is-open');
        if (host.matches('.plan-modal')) return !host.hidden;
        return host.isConnected;
    }

    // The top bar: the handle, and a close button on sheets that have one.
    function addHandle(card) {
        if (!card.querySelector(':scope > .sheet-top')) {
            const top = document.createElement('div');
            top.className = 'sheet-top';
            top.innerHTML = '<span class="sheet-handle" aria-hidden="true"></span>' +
                (card.matches(CLOSABLE) ? '<button type="button" class="sheet-x" aria-label="Close"><i class="ph ph-x" aria-hidden="true"></i></button>' : '');
            card.prepend(top);
            const close = top.querySelector('.sheet-x');
            if (close) close.addEventListener('click', () => dismiss(card));
        }
        // The sheet always scrolls by itself; only the bar takes the drag.
        card.style.touchAction = '';
        card.addEventListener('pointermove', onMove, { capture: true, passive: true });
    }

    // Holds the page behind still while anything is open (html.sheet-open).
    function syncLock() {
        document.documentElement.classList.toggle('sheet-open', phone.matches && Boolean(document.querySelector(OPEN)));
    }

    // Closes a sheet the way its own Cancel would.
    function dismiss(card) {
        const host = hostOf(card);
        if (typeof card._sheetDismiss === 'function') {
            card._sheetDismiss();
            return;
        }
        if (card.tagName === 'DIALOG') {
            card.close('cancel');
            return;
        }
        const cancel = card.querySelector('[data-sheet-cancel], [data-action="cancel"]');
        if (cancel) {
            cancel.click();
            return;
        }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        if (!isOpen(card)) return;
        if (host.matches('.sheet')) host.classList.remove('is-open');
        else if (host.matches('.plan-modal')) {
            host.hidden = true;
            document.body.style.overflow = '';
        } else if (host.matches('.bq-backdrop')) host.remove();
    }

    function enter(card) {
        if (!phone.matches) return;
        addHandle(card);
        // The Tools menu has its own slide in brotein.css.
        if (reduced || card.matches('.tools-card') || !card.animate) return;
        card.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 420, easing: ARRIVE });
        hostOf(card).animate([{ '--sheet-dim': 0 }, { '--sheet-dim': 1 }], { duration: 320, easing: 'ease' });
    }

    // Opening: a class, the hidden attribute or a dialog's open attribute
    // changes, or the body-stats sheet is added.
    new MutationObserver((records) => {
        syncLock();
        if (!phone.matches) return;
        records.forEach((record) => {
            if (record.type === 'childList') {
                record.addedNodes.forEach((node) => {
                    if (node.nodeType === 1 && node.matches('.bq-backdrop')) {
                        const card = node.querySelector('.sheet-card');
                        if (card) enter(card);
                    }
                });
                return;
            }
            const el = record.target;
            const before = record.oldValue;
            if (record.attributeName === 'class' && el.matches('.sheet, .tools-pop') &&
                el.classList.contains('is-open') && !/(^|\s)is-open(\s|$)/.test(before || '')) {
                const card = el.querySelector('.sheet-card, .tools-card');
                if (card) enter(card);
            } else if (record.attributeName === 'hidden' && el.matches('.plan-modal') && !el.hidden && before !== null) {
                const card = el.querySelector('.plan-modal-card');
                if (card) enter(card);
            } else if (record.attributeName === 'open' && el.matches(CARDS) && el.open && before === null) {
                enter(el);
            }
        });
    }).observe(document.documentElement, {
        subtree: true, childList: true, attributes: true,
        attributeFilter: ['class', 'hidden', 'open'], attributeOldValue: true
    });

    let drag = null;

    function settle(d) {
        d.card.style.transform = '';
        d.card.style.transition = '';
        d.host.style.removeProperty('--sheet-dim');
        d.host.classList.remove('is-dragging');
    }

    document.addEventListener('pointerdown', (event) => {
        if (!phone.matches || event.button !== 0 || drag) return;
        const card = event.target.closest(CARDS);
        if (!card || !isOpen(card)) return;
        // For a sheet that opened before the observer ran, or at desktop width.
        card.addEventListener('pointermove', onMove, { capture: true, passive: true });
        // Only the top bar drags; its close button is a button.
        if (!event.target.closest('.sheet-top') || event.target.closest('.sheet-x')) return;
        const box = card.getBoundingClientRect();
        drag = {
            card, host: hostOf(card), id: event.pointerId,
            startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp,
            speed: 0, offset: 0, height: box.height, active: false
        };
    }, { capture: true, passive: true });

    // On the card, not the document: a non-passive pointer listener makes iOS
    // wait for the main thread before every scroll it covers.
    function onMove(event) {
        if (!drag || event.pointerId !== drag.id) return;
        const dy = event.clientY - drag.startY;
        if (!drag.active) {
            if (Math.abs(dy) < 8) return;
            // An upward swipe is not a drag.
            if (dy < 0) {
                drag = null;
                return;
            }
            drag.active = true;
            try { drag.card.setPointerCapture(drag.id); } catch (error) { /* already released */ }
            drag.card.getAnimations().forEach((animation) => animation.cancel());
            drag.card.style.transition = 'none';
            drag.host.classList.add('is-dragging');
        }
        const dt = Math.max(1, event.timeStamp - drag.lastT);
        drag.speed = (event.clientY - drag.lastY) / dt;
        drag.lastY = event.clientY;
        drag.lastT = event.timeStamp;
        // A little give upwards, all the way down.
        drag.offset = dy > 0 ? dy : dy / 4;
        drag.card.style.transform = `translateY(${drag.offset}px)`;
        drag.host.style.setProperty('--sheet-dim', String(Math.max(0, 1 - Math.max(0, drag.offset) / drag.height)));
    }

    // A tap on the dim backdrop above a sheet closes it (not a text selection
    // that ends there, and not the second tap of a double tap).
    let downOnBackdrop = null;
    document.addEventListener('pointerdown', (event) => {
        downOnBackdrop = phone.matches && event.target.matches && event.target.matches('.sheet.is-open, .bq-backdrop') ? event.target : null;
    }, { capture: true, passive: true });
    document.addEventListener('click', (event) => {
        const host = event.target;
        const was = downOnBackdrop;
        downOnBackdrop = null;
        if (!phone.matches || host !== was || event.detail > 1) return;
        const card = host.querySelector('.sheet-card');
        if (card && isOpen(card)) dismiss(card);
    });
    phone.addEventListener('change', syncLock);

    function release(event) {
        if (!drag || event.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        if (!d.active) return;
        // A drag is not a click on whatever was under the finger.
        const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, true), 0);

        const shut = event.type !== 'pointercancel' && (d.offset > d.height / 3 || (d.speed > 0.6 && d.offset > 12));
        const dimNow = Math.max(0, 1 - Math.max(0, d.offset) / d.height);
        if (shut && d.card.matches('.tools-card')) {
            // It folds away where the finger left it (brotein.css); the drag
            // offset is dropped once it is out of sight.
            d.card.style.transition = '';
            d.host.style.removeProperty('--sheet-dim');
            d.host.classList.remove('is-dragging');
            dismiss(d.card);
            setTimeout(() => { d.card.style.transform = ''; }, 220);
            return;
        }
        if (shut) {
            const out = d.card.animate([{ transform: `translateY(${d.offset}px)` }, { transform: `translateY(${d.height + 40}px)` }],
                { duration: reduced ? 1 : 200, easing: LEAVE, fill: 'forwards' });
            d.host.animate([{ '--sheet-dim': dimNow }, { '--sheet-dim': 0 }], { duration: reduced ? 1 : 200, fill: 'forwards' });
            out.finished.then(() => {
                dismiss(d.card);
                settle(d);
                d.card.getAnimations().forEach((animation) => animation.cancel());
                d.host.getAnimations().forEach((animation) => animation.cancel());
            });
            return;
        }
        settle(d);
        if (reduced) return;
        d.card.animate([{ transform: `translateY(${d.offset}px)` }, { transform: 'translateY(-6px)', offset: 0.7 }, { transform: 'translateY(0)' }],
            { duration: 380, easing: ARRIVE });
        d.host.animate([{ '--sheet-dim': dimNow }, { '--sheet-dim': 1 }], { duration: 300, easing: 'ease' });
    }
    // Passive and on the document: none of these cancels the pointer event,
    // and a release outside the card must still end the drag.
    document.addEventListener('pointerup', release, { capture: true, passive: true });
    document.addEventListener('pointercancel', release, { capture: true, passive: true });

    window.BroteinSheet = { dismiss, enter };
})();

// The home-screen app's offline helper (sw.js). Pages still come from the
// network; it keeps versioned files and shows a page when there is no connection.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch((error) => console.warn('Offline support is not available:', error.message));
    });
}

// The PDF library (jsPDF, about 360 KB) is only needed when a plan is saved
// as a PDF. Pages with a PDF button carry data-pdf on <body>; there it loads in
// the background once the page is up, and the button waits for it only if it
// is not there yet. The workout plan asks for it at the last quiz step instead.
// Kept by the service worker after the first time.
(function () {
    const SRC = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
    let loading = null;

    function ready() {
        if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf);
        if (!loading) {
            loading = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = SRC;
                script.crossOrigin = 'anonymous';
                script.onload = () => (window.jspdf ? resolve(window.jspdf) : reject(new Error('The PDF library did not start.')));
                script.onerror = () => {
                    loading = null;
                    script.remove();
                    reject(new Error('The PDF library could not be loaded.'));
                };
                document.head.appendChild(script);
            });
        }
        return loading;
    }

    window.BroteinPdf = { ready };
    if (document.body && document.body.hasAttribute('data-pdf')) {
        const later = () => setTimeout(() => ready().catch(() => {}), 1200);
        if (document.readyState === 'complete') later();
        else window.addEventListener('load', later, { once: true });
    }
})();
