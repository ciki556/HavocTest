// Small shared behaviour: the Light / Dark / Auto and accent controls, cards
// that tilt under the pointer, numbers that count up when they scroll into
// view, and the progress ring. Nothing here listens to scroll; reveals use
// IntersectionObserver. Loaded at the end of every page.
(function () {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const appearance = window.BroteinAppearance;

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
        ring(circle, pct) {
            if (!circle) return;
            const r = Number(circle.getAttribute('r')), len = 2 * Math.PI * r;
            const target = Math.max(0, Math.min(100, Number(pct) || 0));
            if (!circle.style.strokeDasharray) circle.style.strokeDasharray = `0 ${len}`;
            requestAnimationFrame(() => requestAnimationFrame(() => { circle.style.strokeDasharray = `${len * target / 100} ${len}`; }));
        }
    };
    document.querySelectorAll('.ring .fill[data-pct]').forEach((c) => window.BroteinUI.ring(c, c.dataset.pct));
})();
