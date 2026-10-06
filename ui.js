// Small shared behaviour: the Light / Dark / Auto and accent controls, cards
// that tilt under the pointer, numbers that count up when they scroll into
// view, and the progress ring. Nothing here listens to scroll; reveals use
// IntersectionObserver. Loaded at the end of every page.
(function () {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const appearance = window.BroteinAppearance;
    const noticeStyles = document.createElement('link');
    noticeStyles.rel = 'stylesheet';
    noticeStyles.href = 'notifications.css?v=2';
    document.head.appendChild(noticeStyles);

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
