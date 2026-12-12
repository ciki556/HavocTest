// Exercise forms: search the whole library and open any exercise's form guide
// (exercise-library.js draws the sheet). A row shows the start photo when the
// exercise has one, else a quiet kit glyph. exercises.html?id=0025 or
// ?name=Lat%20Pulldown opens that form straight away. The search box remembers
// nothing between visits.
//
// HAVOC layout (zz-havoc/concept-11/pages/exercises.html): the search sits in a
// short hero, the body part chips stick above the list, ruled rows, a loading
// skeleton, an error block with Try again and an empty block with two ways out.
// While a search is typed on a phone the hero steps aside (body.exf-is-searching).
(function () {
    const lib = window.BroteinExercises;
    const UI = window.HavocUI;
    const $ = (id) => document.getElementById(id);
    const PAGE = 30;            // rows drawn at a time: never the whole library
    const DEBOUNCE = 120;
    const SKELETON_ROWS = 7;
    const phone = window.matchMedia('(max-width: 1080px)');

    const input = $('exSearch');
    const form = $('exForm');
    const chips = $('exParts');
    const msg = $('exMsg');
    const list = $('exResults');
    const more = $('exMore');
    const moreButton = $('exMoreBtn');
    const none = $('exNone');
    const results = $('exList');
    const loadingBox = $('exLoading');
    const errorBox = $('exError');

    let part = '';
    let found = [];
    let shown = 0;
    let timer = 0;
    let loaded = false;
    let lastKey = null;   // what the list on screen was drawn for

    if (!input || !list) return;

    const fmt = (n) => (UI && UI.fmt ? UI.fmt(n) : String(n));

    function icon(name) {
        if (UI && UI.icon) return UI.icon(name);
        return window.FL_ICON ? window.FL_ICON(name) : '';
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function cap(text) {
        const s = String(text ?? '');
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }

    // The icons the markup names (data-exf-icon) come from the HAVOC set.
    function paintIcons(root) {
        (root || document).querySelectorAll('[data-exf-icon]').forEach((slot) => {
            const svg = icon(slot.dataset.exfIcon);
            if (svg) slot.outerHTML = svg;
        });
    }

    // ---- page states: loading, error, the list ----

    function show(state) {
        loadingBox.hidden = state !== 'loading';
        errorBox.hidden = state !== 'error';
        results.hidden = state !== 'list';
        document.body.dataset.exfState = state;
    }

    function drawSkeleton() {
        const box = $('exSkel');
        if (!box || box.childElementCount) return;
        let html = '';
        for (let i = 0; i < SKELETON_ROWS; i += 1) {
            html += '<div class="k-skel-row exf-skel-row"><span class="k-skel exf-skel-thumb"></span><span class="k-skel-text">' +
                `<span class="k-skel k-skel-line" style="width:${48 + (i * 13) % 34}%"></span>` +
                `<span class="k-skel k-skel-line" style="width:${30 + (i * 7) % 20}%"></span></span></div>`;
        }
        box.innerHTML = html;
    }

    // ---- body part chips ----

    function drawChips() {
        const parts = Array.from(new Set(lib.all().map((item) => item.part).filter(Boolean))).sort();
        chips.innerHTML = `<button type="button" class="k-chip" data-part="" aria-pressed="${part === ''}">All</button>` +
            parts.map((p) => `<button type="button" class="k-chip" data-part="${escapeHtml(p)}" aria-pressed="${p === part}"><span data-no-translate>${escapeHtml(cap(p))}</span></button>`).join('');
    }

    function markChips() {
        chips.querySelectorAll('[data-part]').forEach((chip) => {
            chip.setAttribute('aria-pressed', String(chip.dataset.part === part));
        });
    }

    // ---- rows ----

    // Quiet kit glyphs for an exercise without a photo. Muted, never amber.
    const GLYPHS = {
        barbell: '<path d="M2 12h20M5 8v8M8 6v12M16 6v12M19 8v8"/>',
        dumbbell: '<path d="M7 12h10M4 9v6M7 7v10M17 7v10M20 9v6"/>',
        kettlebell: '<path d="M9 8a3 3 0 0 1 6 0"/><path d="M8.5 8h7"/><path d="M12 20c-3.9 0-6-2.2-6-5.4C6 11.2 8.6 9 12 9s6 2.2 6 5.6c0 3.2-2.1 5.4-6 5.4z"/>',
        cable: '<path d="M5 3v18M19 3v18M5 4h14"/><path d="M12 4v9"/><path d="M9 13h6v4H9z"/>',
        band: '<path d="M6 6c4 3 8 9 12 12M6 18c4-3 8-9 12-12"/><circle cx="5" cy="5" r="1.6"/><circle cx="19" cy="19" r="1.6"/>',
        body: '<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M6 10l6-2 6 2M9 21l3-7 3 7"/>',
        machine: '<path d="M4 20h16M6 20V4h4v16"/><path d="M10 9h8M14 9v6h4"/>'
    };

    function glyphFor(equip) {
        const e = String(equip || '');
        if (/barbell|olympic|trap bar/.test(e)) return 'barbell';
        if (e === 'dumbbell' || e === 'weighted') return 'dumbbell';
        if (e === 'kettlebell') return 'kettlebell';
        if (/cable|rope/.test(e)) return 'cable';
        if (/band|assisted/.test(e)) return 'band';
        if (/machine|smith|sled|bike|ergometer/.test(e)) return 'machine';
        return 'body';
    }

    function glyphHtml(equip) {
        return `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[glyphFor(equip)]}</svg>`;
    }

    // A small square copy of the start photo; the sheet shows the full pair.
    function rowHtml(item) {
        const small = lib.thumb ? lib.thumb(item) : null;
        const thumb = small
            ? `<span class="exf-thumb" data-equip="${escapeHtml(item.equip)}"><img src="${escapeHtml(small)}" alt="" width="56" height="56" loading="lazy" decoding="async"></span>`
            : `<span class="exf-thumb" aria-hidden="true">${glyphHtml(item.equip)}</span>`;
        const muted = [cap(item.target), item.equip].filter(Boolean).join(', ');
        return `<li><button type="button" class="k-row exf-row" data-id="${escapeHtml(item.id)}">${thumb}` +
            `<span class="k-row-text" data-no-translate><b>${escapeHtml(lib.title(item))}</b><span>${escapeHtml(muted)}</span></span>` +
            `<span class="k-row-end" aria-hidden="true">${icon('caretRight')}</span></button></li>`;
    }

    function drawPage() {
        const next = found.slice(shown, shown + PAGE);
        list.insertAdjacentHTML('beforeend', next.map(rowHtml).join(''));
        shown += next.length;
        more.hidden = shown >= found.length;
    }

    function heading(query) {
        if (query) return 'Results';
        return part ? cap(part) : 'All exercises';
    }

    function run() {
        // Typing before the list has arrived waits for it: start() searches
        // then, and its loading or retry state stays up meanwhile.
        if (!loaded) return;
        // Same words and part as the list on screen (a trailing space, say): keep it.
        const query = input.value.trim();
        const key = query.toLowerCase().replace(/\s+/g, ' ') + '|' + part;
        if (key === lastKey) return;
        lastKey = key;
        found = lib.search(input.value, { part });
        shown = 0;
        list.replaceChildren();
        const head = $('exResH');
        head.textContent = heading(query);
        head.toggleAttribute('data-no-translate', !query && Boolean(part));
        $('exCount').textContent = found.length ? fmt(found.length) : '';
        none.hidden = found.length > 0;
        results.classList.toggle('is-none', !found.length);
        $('exNoneTip').textContent = part ? 'Try fewer words, or look in every body part.' : 'Try fewer words.';
        $('exNoneClear').hidden = !query;
        $('exNoneAll').hidden = !part;
        msg.textContent = found.length ? '' : 'No exercises match. Try fewer words.';
        searching();
        drawPage();
    }

    function start() {
        show('loading');
        msg.textContent = 'Loading exercises';
        if (!lib) {
            failed();
            return;
        }
        lib.ready().then(() => {
            loaded = true;
            lastKey = null;
            drawChips();
            show('list');
            run();
        }, (error) => {
            console.warn('Could not load the exercise list:', error && error.message ? error.message : error);
            failed();
        });
    }

    function failed() {
        show('error');
        // The alert banner says it; the status line stays quiet so it is not heard twice.
        msg.textContent = '';
    }

    // ---- searching: the hero steps aside on a phone so the results show ----

    function searching() {
        const on = Boolean(input.value.trim()) || (phone.matches && document.activeElement === input);
        document.body.classList.toggle('exf-is-searching', on);
    }

    input.addEventListener('focus', searching);
    input.addEventListener('blur', () => setTimeout(searching, 0));
    input.addEventListener('input', () => {
        searching();
        clearTimeout(timer);
        timer = setTimeout(run, DEBOUNCE);
    });
    input.addEventListener('keydown', (event) => {
        // Enter puts the phone keyboard away so the results can be seen.
        if (event.key !== 'Enter') return;
        event.preventDefault();
        clearTimeout(timer);
        run();
        if (phone.matches) input.blur();
    });
    if (form) form.addEventListener('submit', (event) => event.preventDefault());

    // HavocUI marks the pressed chip (data-k-single); the page keeps its own
    // click handler too, so the filter works even without the kit.
    chips.addEventListener('click', (event) => {
        const chip = event.target.closest('[data-part]');
        if (!chip) return;
        part = chip.dataset.part;
        markChips();
        clearTimeout(timer);
        run();
    });

    list.addEventListener('click', (event) => {
        const row = event.target.closest('[data-id]');
        if (!row) return;
        // iOS taps do not focus: the sheet gives focus back to the row it opened from.
        row.focus({ preventScroll: true });
        lib.openForm(lib.byId(row.dataset.id) || row.dataset.id);
    });

    // A photo that isn't there becomes the quiet glyph.
    list.addEventListener('error', (event) => {
        const img = event.target;
        if (!img || img.tagName !== 'IMG') return;
        const box = img.parentElement;
        box.setAttribute('aria-hidden', 'true');
        box.innerHTML = glyphHtml(box.dataset.equip);
    }, true);

    moreButton.addEventListener('click', () => {
        const first = shown;
        drawPage();
        // Keyboard users carry on from the first new row.
        list.children[first]?.querySelector('button')?.focus({ preventScroll: true });
    });

    $('exNoneClear').addEventListener('click', () => {
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        clearTimeout(timer);
        run();
        input.focus();
    });

    $('exNoneAll').addEventListener('click', () => {
        part = '';
        markChips();
        clearTimeout(timer);
        run();
    });

    $('exRetry').addEventListener('click', start);

    paintIcons(document);
    drawSkeleton();
    start();

    // A link straight to one exercise. Opened once ui.js (after this script)
    // is listening, so on a phone it arrives as a bottom sheet with its handle.
    function openLinked() {
        if (!lib) return;
        const params = new URLSearchParams(location.search);
        const wanted = (params.get('id') || params.get('name') || '').trim().slice(0, 120);
        if (wanted) {
            lib.openForm(wanted);
        } else if (!phone.matches && window.matchMedia('(pointer: fine)').matches) {
            input.focus({ preventScroll: true });
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinked, { once: true });
    else openLinked();
})();
