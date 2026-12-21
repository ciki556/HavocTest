// Duels' pinned top bar (html/duels.html, #duTop). At the top of the page it is clear: only
// the page head is under it, and the big title sits beside Back on the bar's row. The moment
// the page scrolls it turns solid (the page colour and a hairline, css/havoc-duels.css), so
// nothing ever shows through it half-dimmed (no fade, no blur). The big title lives on the
// bar's row, so from that moment it is under the solid bar: the bar's small title takes over.
(function () {
    'use strict';
    const SOLID_AFTER_PX = 1;   // any scroll at all: something is now under the bar
    const bar = document.getElementById('duTop');
    if (!bar) return;
    let frame = 0;
    function sync() {
        frame = 0;
        const solid = window.scrollY >= SOLID_AFTER_PX;
        if (bar.classList.contains('is-stuck') !== solid) bar.classList.toggle('is-stuck', solid);
    }
    // Checked in the scroll event itself (before the frame is drawn), so a fast flick never
    // shows a line of the page under the clear bar; a resize or a redraw waits a frame.
    const soon = () => { if (!frame) frame = requestAnimationFrame(sync); };
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', soon);
    window.addEventListener('pageshow', soon);
    sync();
})();
