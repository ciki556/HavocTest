// The credits page: the recipes we adapted from UniTools and every food photo
// with its author and licence, read from the same recipe files the food plan
// uses. The fixed sentences are in credits.html; this fills in the lists, with
// dish names in the reader's language when that text file exists.
(function () {
    const $ = (id) => document.getElementById(id);
    // The violet look's sign-up intro uses photos of its own (intro-photos.js):
    // in that look they are credited here too, after the food photos.
    const VIOLET = document.documentElement.dataset.look === 'violet';
    // The build writes the data version here, so the files come from the same
    // cache entry as the food plan's.
    const version = ($('main') && $('main').dataset.version) || '1';

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // Links only ever go to https addresses from our own data.
    function safeUrl(value) {
        return /^https:\/\//.test(value || '') ? value : '';
    }

    function t(text) {
        return window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    }

    function fetchJson(url) {
        return fetch(url).then((response) => {
            if (!response.ok) throw new Error(`${url}: ${response.status}`);
            return response.json();
        });
    }

    function link(url, text) {
        const href = safeUrl(url);
        return href
            ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`
            : escapeHtml(text);
    }

    // The text of one recipe: the reader's language first, then English.
    function entryOf(text, id) {
        return (text.local && text.local.recipes && text.local.recipes[id]) || text.en.recipes[id] || {};
    }

    function nameOf(text, id) {
        return entryOf(text, id).name || id;
    }

    // A dish name, then what we changed in UniTools' recipe (it is recipe text,
    // so it is not run through the page translation).
    function adaptedRow(recipe, text) {
        const entry = entryOf(text, recipe.id);
        return `<li class="cr-row">
            <b data-no-translate>${escapeHtml(nameOf(text, recipe.id))}</b>
            ${entry.changed ? `<span class="cr-note" data-no-translate>${escapeHtml(entry.changed)}</span>` : ''}
        </li>`;
    }

    // A dish name, then the photo's author, its licence and its Commons page.
    function photoRow(recipe, text) {
        const photo = recipe.photo;
        return `<li class="cr-row">
            <b data-no-translate>${escapeHtml(nameOf(text, recipe.id))}</b>
            <span class="cr-note"><span data-no-translate>${escapeHtml(photo.by)}</span><span class="cr-dot" aria-hidden="true">·</span><span data-no-translate>${link(photo.licUrl, photo.lic)}</span><span class="cr-dot" aria-hidden="true">·</span>${link(photo.page, t('File page'))}</span>
        </li>`;
    }

    function byName(text) {
        return (a, b) => nameOf(text, a.id).localeCompare(nameOf(text, b.id), text.lang);
    }

    // A long list shows its first rows, then one button that opens the rest in place
    // (the HAVOC credits page, zz-havoc/concept-11/pages/credits.js).
    const FIRST_ROWS = 6;
    function fill(id, rows, empty) {
        const list = $(id);
        const old = list.nextElementSibling;
        if (old && old.classList.contains('cr-more')) old.remove();
        list.removeAttribute('aria-busy');
        if (!rows.length) {
            list.innerHTML = `<li class="cr-empty">${escapeHtml(t(empty))}</li>`;
            return;
        }
        list.innerHTML = rows.slice(0, FIRST_ROWS).join('');
        if (rows.length <= FIRST_ROWS) return;
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'k-btn is-block cr-more';
        more.setAttribute('aria-controls', id);
        more.innerHTML = `<span>${escapeHtml(t('Show all {n}').replace('{n}', rows.length.toLocaleString('en-GB')))}</span>${icon('caretDown')}`;
        more.addEventListener('click', () => {
            list.insertAdjacentHTML('beforeend', rows.slice(FIRST_ROWS).join(''));
            more.remove();
            const next = list.children[FIRST_ROWS];
            if (next) {
                next.setAttribute('tabindex', '-1');
                next.focus({ preventScroll: true });
            }
        });
        list.insertAdjacentElement('afterend', more);
    }

    function icon(name) {
        return window.HavocUI ? window.HavocUI.icon(name) : '';
    }

    function count(id, n) {
        const el = $(id);
        if (el) el.textContent = n ? n.toLocaleString('en-GB') : '';
    }

    let drawn = false;
    function draw(index, text) {
        const recipes = index.recipes || [];
        const adapted = recipes.filter((r) => r.src === 'unitools');
        count('crAdaptedCount', adapted.length);
        fill('crAdapted', adapted.sort(byName(text)).map((r) => adaptedRow(r, text)),
            'No adapted recipes yet.');
        const photos = recipes.filter((r) => r.photo);
        count('crPhotosCount', photos.length);
        fill('crPhotos', photos.sort(byName(text)).map((r) => photoRow(r, text)),
            'No photos yet.');
        $('crCiqual').hidden = !Object.values(index.foods || {}).some((food) => /ciqual:/.test(food.src));
        $('crNames').hidden = !recipes.some((r) => r.wikidata);
        $('crStatus').hidden = true;
        // The browser jumps to #photos before the lists are in, so the card ends up
        // far below: go there again once they are (and the fonts, which change the
        // line breaks), the first time only.
        if (!drawn) {
            drawn = true;
            const target = location.hash && document.getElementById(location.hash.slice(1));
            if (target) document.fonts.ready.then(() => target.scrollIntoView());
        }
    }

    function failed() {
        ['crAdapted', 'crPhotos'].forEach((id) => {
            $(id).innerHTML = '';
            $(id).removeAttribute('aria-busy');
            const more = $(id).nextElementSibling;
            if (more && more.classList.contains('cr-more')) more.remove();
        });
        const status = $('crStatus');
        status.innerHTML = `<div class="k-banner">${icon('warning')}<span>${escapeHtml(t('The credits could not load. Check your connection.'))}</span></div>
            <button type="button" class="k-btn is-primary is-block" id="crRetry">${escapeHtml(t('Try again'))}</button>`;
        status.hidden = false;
        $('crRetry').addEventListener('click', load);
    }

    function language() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : 'en';
    }

    function load() {
        $('crStatus').hidden = true;
        ['crAdapted', 'crPhotos'].forEach((id) => {
            if ($(id).children.length) return;
            $(id).setAttribute('aria-busy', 'true');
            $(id).innerHTML = `<li class="cr-empty">${escapeHtml(t('Loading the list'))}</li>`;
        });
        const lang = language();
        // A language without its own recipe text yet simply shows English.
        const local = lang === 'en' ? Promise.resolve(null)
            : fetchJson(`/data/recipe-text-${lang}.json?v=${version}`).catch(() => null);
        Promise.all([
            fetchJson(`/data/recipe-index.json?v=${version}`),
            fetchJson(`/data/recipe-text-en.json?v=${version}`),
            local
        ]).then(([index, en, translated]) => draw(index, { lang, en, local: translated })).catch(failed);
    }

    // The sign-up photos (the violet look): each one's subject, its
    // photographer, its licence and its page, from the intro's own list.
    function introPhotos() {
        const after = $('photos');
        if (!after || $('crIntro')) return;
        const draw = () => {
            const list = window.BroteinIntroPhotos ? window.BroteinIntroPhotos.list : [];
            if (!list.length || $('crIntro')) return;
            const rows = list.slice().sort((a, b) => a.subject.localeCompare(b.subject)).map((photo) => `<li class="cr-row">
                <b data-no-translate>${escapeHtml(photo.subject)}</b>
                <span class="cr-note"><span data-no-translate>${escapeHtml(photo.by)}, ${escapeHtml(photo.source)}</span><span class="cr-dot" aria-hidden="true">·</span><span data-no-translate>${link(photo.licenceUrl, photo.licence)}</span><span class="cr-dot" aria-hidden="true">·</span>${link(photo.page, t('Photo page'))}</span>
            </li>`);
            const section = document.createElement('section');
            section.className = 'cr-card';
            section.id = 'crIntro';
            section.setAttribute('aria-labelledby', 'crIntroTitle');
            section.innerHTML = `<h2 id="crIntroTitle">${escapeHtml(t('Sign-up photos'))}</h2>
                <p>${escapeHtml(t('The photos on the sign-up screens come from Unsplash and Pexels, used under their licences. Credit is not required; it is given here anyway.'))}</p>
                <ul class="cr-rows" id="crIntroRows"></ul>`;
            after.insertAdjacentElement('afterend', section);
            fill('crIntroRows', rows, 'No photos yet.');
        };
        if (window.BroteinIntroPhotos) {
            draw();
            return;
        }
        const script = document.createElement('script');
        script.src = '/js/intro-photos.js?v=2';
        script.onload = draw;
        document.head.appendChild(script);
    }

    // i18n.js is deferred, so the first language is known once the page has parsed.
    let shown = null;
    function loadFor() {
        if (shown === language()) return;
        shown = language();
        load();
    }
    document.addEventListener('languagechange', loadFor);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadFor);
    else loadFor();
    if (VIOLET) introPhotos();
})();
