// Exercise forms: search the whole library and open any exercise's form guide
// (exercise-library.js draws the sheet). A row shows the start photo when the
// exercise has one. exercises.html?id=0025 or ?name=Lat%20Pulldown opens that
// form straight away. The search box remembers nothing between visits.
(function () {
    const lib = window.BroteinExercises;
    const $ = (id) => document.getElementById(id);
    const PAGE = 30;            // rows drawn at a time: never the whole library
    const DEBOUNCE = 120;
    const phone = window.matchMedia('(max-width: 1080px)');
    const VIOLET = document.documentElement.dataset.look === 'violet';

    const input = $('exSearch');
    const chips = $('exParts');
    const msg = $('exMsg');
    const list = $('exResults');
    const more = $('exMore');
    const moreButton = $('exMoreBtn');

    let part = '';
    let results = [];
    let shown = 0;
    let timer = 0;
    let loaded = false;
    let lastKey = null;   // what the list on screen was drawn for

    if (!input || !list) return;
    if (!lib) {
        msg.textContent = 'Couldn\'t load the exercises. Check your connection and try again.';
        return;
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function cap(text) {
        const s = String(text ?? '');
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }

    function drawChips() {
        const parts = Array.from(new Set(lib.all().map((item) => item.part).filter(Boolean))).sort();
        chips.innerHTML = '<button type="button" class="filter-chip" data-part="">All</button>' +
            parts.map((p) => `<button type="button" class="filter-chip" data-part="${escapeHtml(p)}"><span data-no-translate>${escapeHtml(cap(p))}</span></button>`).join('');
        markChips();
    }

    function markChips() {
        chips.querySelectorAll('[data-part]').forEach((chip) => {
            const on = chip.dataset.part === part;
            chip.classList.toggle('is-on', on);
            chip.setAttribute('aria-pressed', String(on));
        });
    }

    // A small copy of the start photo; the sheet shows the full pair.
    function rowHtml(item) {
        if (VIOLET) return violetRowHtml(item);
        const small = lib.thumb ? lib.thumb(item) : null;
        const thumb = small
            ? `<span class="ex-thumb"><img src="${escapeHtml(small)}" alt="" width="56" height="38" loading="lazy" decoding="async"></span>`
            : '<span class="ex-thumb" aria-hidden="true"><i class="ph ph-barbell"></i></span>';
        const muted = [cap(item.target), item.equip].filter(Boolean).join(' · ');
        return `<li><button type="button" class="ex-row" data-id="${escapeHtml(item.id)}">${thumb}` +
            `<span class="ex-row-text" data-no-translate><b>${escapeHtml(lib.title(item))}</b><small>${escapeHtml(muted)}</small></span>` +
            '<i class="ph ph-caret-right" aria-hidden="true"></i></button></li>';
    }

    // The violet look's row: a card with a square photo (a plain tile without
    // one), the name and the muscle, and a round chevron.
    function violetRowHtml(item) {
        const small = lib.thumb ? lib.thumb(item) : null;
        const thumb = small
            ? `<span class="ex-thumb"><img src="${escapeHtml(small)}" alt="" width="64" height="64" loading="lazy" decoding="async"></span>`
            : '<span class="ex-thumb" aria-hidden="true"><i class="ph ph-barbell"></i></span>';
        const muted = [cap(item.target), item.equip].filter(Boolean).join(' · ');
        return `<li><button type="button" class="ex-row" data-id="${escapeHtml(item.id)}">${thumb}` +
            `<span class="ex-row-text" data-no-translate><b>${escapeHtml(lib.title(item))}</b><small>${escapeHtml(muted)}</small></span>` +
            '<span class="v-chev" aria-hidden="true"></span></button></li>';
    }

    function drawPage() {
        const next = results.slice(shown, shown + PAGE);
        list.insertAdjacentHTML('beforeend', next.map(rowHtml).join(''));
        shown += next.length;
        more.hidden = shown >= results.length;
    }

    function run() {
        // Typing before the list has arrived waits for it: start() searches
        // then, and its loading or retry message stays up meanwhile.
        if (!loaded) return;
        // Same words and part as the list on screen (a trailing space, say): keep it.
        const key = input.value.trim().toLowerCase().replace(/\s+/g, ' ') + '|' + part;
        if (key === lastKey) return;
        lastKey = key;
        results = lib.search(input.value, { part });
        shown = 0;
        list.replaceChildren();
        msg.textContent = results.length ? '' : 'No exercises match. Try fewer words.';
        drawPage();
    }

    function start() {
        msg.textContent = 'Loading exercises';
        lib.ready().then(() => {
            loaded = true;
            drawChips();
            run();
        }, () => {
            msg.innerHTML = 'Couldn\'t load the exercises. Check your connection and try again.<br>' +
                '<button type="button" class="btn quiet xs"><i class="ph ph-arrow-clockwise" aria-hidden="true"></i> Try again</button>';
            msg.querySelector('button').addEventListener('click', start);
        });
    }

    input.addEventListener('input', () => {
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
        if (row) lib.openForm(lib.byId(row.dataset.id) || row.dataset.id);
    });

    // A photo that isn't there becomes the plain placeholder.
    list.addEventListener('error', (event) => {
        const img = event.target;
        if (!img || img.tagName !== 'IMG') return;
        const box = img.parentElement;
        box.setAttribute('aria-hidden', 'true');
        box.innerHTML = '<i class="ph ph-barbell"></i>';
    }, true);

    moreButton.addEventListener('click', () => {
        const first = shown;
        drawPage();
        // Keyboard users carry on from the first new row.
        list.children[first]?.querySelector('button')?.focus({ preventScroll: true });
    });

    start();

    // A link straight to one exercise. Opened once ui.js (after this script)
    // is listening, so on a phone it arrives as a bottom sheet with its handle.
    function openLinked() {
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
