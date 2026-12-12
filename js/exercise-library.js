// The exercise library: every exercise in exercise-index.json, a way to find the
// one a plan means, and two sheets any page can open. The form sheet shows two
// photos flipping between the start and end of the movement (when there are
// photos) and numbered steps; the picker searches the library to choose one.
// The list (about 200 KB) and the steps (one file per language) are fetched
// the first time they are needed, never with a <script> tag.
//
// window.BroteinExercises
//   ready()                    Promise: loads exercise-index.json once; a failed load
//                              rejects and the next call tries again.
//   all()                      every item: { id, name, part, equip, target, also, photo }
//   byId(id)                   the item, or null
//   find(name)                 the item for a name used in plans: the aliases table first,
//                              then the same name ignoring case, or null
//   search(query, { part })    every word must start a word of the name, target or equipment;
//                              best first. An empty query lists the part (or all) by name.
//   steps(id)                  Promise of the steps in the interface language (English when
//                              that language has none)
//   photos(item)               [startUrl, endUrl], or null
//   title(item)                the name to show
//   openForm(nameOrItemOrId)   opens the form sheet
//   openPicker({ title, exclude = [], onPick })
//                              opens the picker; exclude hides names (ignoring case); onPick(item)
//                              runs once the picker has closed
// all, byId, find and search answer from memory: before ready() has resolved
// they return nothing and start the load.
//
// Photos: free-exercise-db (public domain). Steps: exercises-dataset (MIT).
(function () {
    // In the site root: the upload has dropped subfolders before.
    const INDEX_URL = '/data/exercise-index.json';
    const STEPS_URL = (lang) => `/data/exercise-steps-${lang}.json`;
    // List thumbnails: the start photo, shrunk by wsrv.nl (a free image proxy
    // that caches for a year), so a list of 30 doesn't fetch 30 full photos.
    // The violet look draws them as squares, so it asks for a square copy.
    const VIOLET = document.documentElement.dataset.look === 'violet';
    const THUMB_URL = VIOLET
        ? (photo) => `https://wsrv.nl/?url=${encodeURIComponent(photo.replace(/^https?:\/\//, ''))}&w=144&h=144&fit=cover&q=60`
        : (photo) => `https://wsrv.nl/?url=${encodeURIComponent(photo.replace(/^https?:\/\//, ''))}&w=112&h=74&fit=cover&q=60`;
    const VERSION = 4;   // set by tools/build-exercise-data.py whenever the data changes
    const PAGE = 30;            // rows drawn at a time: never the whole library
    const DEBOUNCE = 120;
    const phone = window.matchMedia('(max-width: 1080px)');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // HAVOC: the sheets' own styles, added to any page that opens one (exercises.html
    // links it already). Bump this number with the file's ?v= in exercises.html.
    const SHEET_CSS = '/css/havoc-exercises.css?v=2';
    // HAVOC: a close X beside the sheet title (shown on computers; phones get ui.js's X).
    const HEAD_X = VIOLET ? '<button type="button" class="icon-btn ex-form-x" data-sheet-cancel aria-label="Close"><i class="ph ph-x" aria-hidden="true"></i></button>' : '';
    const FLIP_MS = 1200;       // start and end photo each show this long
    const finePointer = window.matchMedia('(pointer: fine)');
    const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

    let loading = null;
    let loaded = false;
    let items = [];
    let byName = [];            // every item, in the order an empty search lists them
    let parts = [];
    let photoBase = '';
    let aliases = {};
    const ids = new Map();
    const names = new Map();    // lower-case name -> item
    const loose = new Map();    // name without case, accents or punctuation -> item
    const aliasesLoose = new Map();
    const keys = new Map();     // item -> its search words
    const stepFiles = {};       // language -> Promise of { id: [steps] }

    // ---- data ----

    function fetchJson(path) {
        return fetch(path, { credentials: 'same-origin' }).then((response) => {
            if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
            return response.json();
        });
    }

    // Lower case, no accents, every run of punctuation one space: "Pull-Up" and
    // "pull up" read the same.
    function normalize(text) {
        return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
            .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    // The words, plus each pair run together, so "pullup" finds "Pull-Up".
    function wordsOf(text) {
        const words = normalize(text).split(' ').filter(Boolean);
        for (let i = 0, n = words.length; i + 1 < n; i++) words.push(words[i] + words[i + 1]);
        return words;
    }

    function take(data) {
        if (!data || !Array.isArray(data.items)) throw new Error('The exercise list is not in the expected shape.');
        items = data.items.filter((item) => item && item.id != null && item.name);
        photoBase = typeof data.photoBase === 'string' ? data.photoBase : '';
        aliases = data.aliases && typeof data.aliases === 'object' ? data.aliases : {};
        items.forEach((item) => {
            item.id = String(item.id);
            if (!Array.isArray(item.also)) item.also = [];
            ids.set(item.id, item);
            const lower = item.name.toLowerCase();
            if (!names.has(lower)) names.set(lower, item);
            const plain = normalize(item.name);
            if (!loose.has(plain)) loose.set(plain, item);
            const nameWords = wordsOf(item.name);
            keys.set(item, {
                names: [plain],
                nameWords,
                all: nameWords.concat(wordsOf(item.target), wordsOf(item.equip))
            });
        });
        Object.keys(aliases).forEach((key) => {
            const plain = normalize(key);
            if (!aliasesLoose.has(plain)) aliasesLoose.set(plain, String(aliases[key]));
            // The name our plans use is a second name to search by: "Hip Thrust"
            // finds the entry the dataset calls a glute bridge on a bench.
            const target = ids.get(String(aliases[key]));
            const key2 = target && keys.get(target);
            if (key2) {
                const more = wordsOf(key);
                key2.names.push(plain);
                key2.nameWords.push(...more);
                key2.all.push(...more);
            }
        });
        // With a photo first, then the most commonly done, then by name.
        byName = items.slice().sort(listOrder);
        parts = Array.isArray(data.parts) && data.parts.length
            ? data.parts.slice()
            : Array.from(new Set(items.map((item) => item.part).filter(Boolean))).sort();
        loaded = true;
    }

    function ready() {
        if (!loading) {
            loading = fetchJson(`${INDEX_URL}?v=${VERSION}`).then(take).catch((error) => {
                loading = null;
                throw error;
            });
        }
        return loading;
    }

    // For the calls that answer at once: start the load, and let a failure wait
    // for the next ready().
    function warm() {
        ready().catch(() => {});
    }

    function all() {
        if (!loaded) { warm(); return []; }
        return items.slice();
    }

    function byId(id) {
        if (!loaded) { warm(); return null; }
        return ids.get(String(id ?? '').trim()) || null;
    }

    function find(name) {
        if (!loaded) { warm(); return null; }
        const raw = String(name ?? '').trim();
        if (!raw) return null;
        const plain = normalize(raw);
        const alias = Object.prototype.hasOwnProperty.call(aliases, raw) ? String(aliases[raw]) : aliasesLoose.get(plain);
        if (alias && ids.has(alias)) return ids.get(alias);
        return names.get(raw.toLowerCase()) || loose.get(plain) || null;
    }

    // Lower is better. 1: every word of the query is a whole word of the name
    // (or of the name our plans use for it); then one more for each word that
    // only starts a word of the name; last: found only through the muscle or
    // the equipment. Equally good matches are then listed like the full list:
    // a photo first, then the most commonly done.
    function tier(key, query, words) {
        let partial = 0;
        for (const w of words) {
            if (key.nameWords.includes(w)) continue;
            if (!key.nameWords.some((x) => x.startsWith(w))) return 100;
            partial += 1;
        }
        return 1 + partial;
    }

    function listOrder(a, b, shortFirst) {
        return (b.photo ? 1 : 0) - (a.photo ? 1 : 0)
            || (Number(b.pop) || 0) - (Number(a.pop) || 0)
            || (shortFirst ? a.name.length - b.name.length : 0)
            || collator.compare(a.name, b.name);
    }

    function search(query, options) {
        if (!loaded) { warm(); return []; }
        const part = options && options.part ? String(options.part).toLowerCase() : '';
        const pool = part ? byName.filter((item) => item.part === part) : byName;
        const q = normalize(query);
        if (!q) return pool.slice();
        const words = q.split(' ');
        const hits = [];
        pool.forEach((item) => {
            const key = keys.get(item);
            if (!words.every((w) => key.all.some((x) => x.startsWith(w)))) return;
            hits.push({ item, tier: tier(key, q, words) });
        });
        // Best match first; among equally good matches the same order as the
        // full list: a photo, then popularity, then the shorter name.
        hits.sort((a, b) => a.tier - b.tier || listOrder(a.item, b.item, true));
        return hits.map((hit) => hit.item);
    }

    // es and fr have their own steps; German and anything else read English.
    function language() {
        let lang = '';
        try {
            lang = window.BroteinI18n?.getLanguage?.() || window.BroteinAppearance?.get?.().resolvedLanguage || document.documentElement.lang || 'en';
        } catch (error) {
            lang = 'en';
        }
        lang = String(lang).slice(0, 2).toLowerCase();
        return lang === 'es' || lang === 'fr' ? lang : 'en';
    }

    function stepFile(lang) {
        if (!stepFiles[lang]) {
            stepFiles[lang] = fetchJson(`${STEPS_URL(lang)}?v=${VERSION}`).catch((error) => {
                delete stepFiles[lang];
                throw error;
            });
        }
        return stepFiles[lang];
    }

    // The steps and the language they are in, so the list can say so.
    async function stepsIn(id) {
        const key = String(id ?? '');
        const lang = language();
        if (lang !== 'en') {
            try {
                const table = await stepFile(lang);
                if (Array.isArray(table[key]) && table[key].length) return { lang, list: table[key].slice() };
            } catch (error) {
                // That language's file failed: English below still might not.
            }
        }
        const english = await stepFile('en');
        return { lang: 'en', list: Array.isArray(english[key]) ? english[key].slice() : [] };
    }

    function steps(id) {
        return stepsIn(id).then((found) => found.list);
    }

    function photos(item) {
        const it = typeof item === 'string' ? ids.get(item) : item;
        if (!it || !it.photo || !photoBase) return null;
        const folder = photoBase + encodeURIComponent(it.photo);
        return [`${folder}/0.jpg`, `${folder}/1.jpg`];
    }

    function muscleGroup(item) {
        const part = normalize(item.part);
        const muscles = normalize([item.target, ...(item.also || [])].join(' '));
        if (part === 'waist' || /\b(abs|abdominals?|core)\b/.test(muscles)) return 'abs';
        if (part === 'chest' || /\b(chest|pectorals?)\b/.test(muscles)) return 'chest';
        if (part.includes('arms') || /\b(biceps|triceps|forearms?)\b/.test(muscles)) return 'arms';
        if (part.includes('legs') || /\b(hamstrings?|quadriceps?|quads|glutes|calves|adductors?|abductors?)\b/.test(muscles)) return 'legs';
        if (part === 'back' || /\b(back|lats|rhomboids?|traps|trapezius)\b/.test(muscles)) return 'back';
        return '';
    }

    function photoForDay(names) {
        if (!loaded || !Array.isArray(names)) return null;
        const dayExercises = names.map(find).filter(Boolean);
        for (const item of dayExercises) {
            const urls = photos(item);
            if (urls) return urls[0];
        }
        const group = dayExercises.length ? muscleGroup(dayExercises[0]) : '';
        if (!group) return null;
        const similar = items.find((item) => muscleGroup(item) === group && photos(item));
        const urls = similar ? photos(similar) : null;
        return urls ? urls[0] : null;
    }

    // A small copy of the start photo for lists.
    function thumb(item) {
        const urls = photos(item);
        return urls ? THUMB_URL(urls[0]) : null;
    }

    function title(item) {
        if (typeof item === 'string') return item;
        return item && item.name ? String(item.name) : '';
    }

    // ---- shared sheet behaviour ----

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function cap(text) {
        const s = String(text ?? '');
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    }

    function line(item) {
        return [cap(item.target), item.equip].filter(Boolean).join(', ');
    }

    function isOpen(sheet) {
        return Boolean(sheet && sheet.classList.contains('is-open'));
    }

    // ui.js lets a sheet that fits be dragged from anywhere and one that scrolls
    // only from its handle, and decides when the sheet opens. These fill in
    // after that, so decide again once they have.
    function fit(card) {
        // Sheets always scroll by themselves now (ui.js drags them by their
        // top bar), so nothing is switched off here any more.
        if (card && card.style.touchAction === 'none') card.style.touchAction = '';
    }

    function addSheetStyles() {
        if (!VIOLET || document.querySelector('link[href*="havoc-exercises.css"]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = SHEET_CSS;
        document.head.appendChild(link);
    }

    // Added as soon as this script runs, so the first sheet never opens unstyled.
    addSheetStyles();

    function makeSheet(className, labelId, inner) {
        const sheet = document.createElement('div');
        sheet.className = `sheet ex-sheet ${className}`;
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', labelId);
        sheet.innerHTML = `<div class="sheet-card" tabindex="-1">${inner}</div>`;
        document.body.appendChild(sheet);
        return sheet;
    }

    // A click on the dim backdrop closes; a text selection that ends there does
    // not, and neither does the second click of a double click on the button
    // that opened the sheet (it lands on the backdrop).
    function closeOnBackdrop(sheet, close) {
        let downOnBackdrop = false;
        sheet.addEventListener('pointerdown', (event) => { downOnBackdrop = event.target === sheet; });
        sheet.addEventListener('click', (event) => {
            if (event.target === sheet && downOnBackdrop && !(event.detail > 1)) close();
            downOnBackdrop = false;
        });
    }

    // The picker is gone after a pick, so the second tap of a double tap would
    // land on the page under it (a set's tick on Today). Swallow that one.
    function swallowSecondClick() {
        const swallow = (event) => {
            if (!(event.detail > 1)) return;
            event.stopPropagation();
            event.preventDefault();
        };
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true), 500);
    }

    function focusQuietly(element) {
        if (element && element.isConnected && typeof element.focus === 'function') {
            try { element.focus({ preventScroll: true }); } catch (error) { /* gone meanwhile */ }
        }
    }

    // ---- the form sheet ----

    const form = { sheet: null, card: null, token: 0, back: null, flip: 0 };

    function stopFlip() {
        clearInterval(form.flip);
        form.flip = 0;
    }

    function formSheet() {
        if (form.sheet) return form;
        const sheet = makeSheet('ex-form-sheet', 'exFormTitle', `
            <div class="ex-form-head">
                <h3 id="exFormTitle" data-no-translate></h3>
                ${HEAD_X}
                <p class="ex-shown" hidden>Shown: <span data-no-translate></span></p>
                <div class="ex-meta" data-no-translate></div>
                <p class="ex-also" hidden>Also works: <span data-no-translate></span></p>
            </div>
            <div class="ex-form-body"></div>
            <div class="sheet-actions">
                <p class="ex-credit"><span>Photos: <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener" data-no-translate>free-exercise-db</a>, public domain.</span>
                    <span>Steps: <a href="https://github.com/hasaneyldrm/exercises-dataset" target="_blank" rel="noopener" data-no-translate>exercises-dataset</a>, MIT licence.</span></p>
                <button class="btn quiet sm" type="button" data-sheet-cancel>Close</button>
            </div>`);
        form.sheet = sheet;
        form.card = sheet.querySelector('.sheet-card');
        form.title = sheet.querySelector('#exFormTitle');
        form.shown = sheet.querySelector('.ex-shown');
        form.meta = sheet.querySelector('.ex-meta');
        form.also = sheet.querySelector('.ex-also');
        form.body = sheet.querySelector('.ex-form-body');
        sheet.querySelectorAll('[data-sheet-cancel]').forEach((button) => button.addEventListener('click', closeForm));
        closeOnBackdrop(sheet, closeForm);
        // Dragged down on a phone (ui.js): close this sheet only, not the picker under it.
        form.card._sheetDismiss = closeForm;
        return form;
    }

    function closeForm() {
        if (!form.sheet || !isOpen(form.sheet)) return;
        form.token++;
        stopFlip();
        form.sheet.classList.remove('is-open', 'is-stacked');
        const back = form.back;
        form.back = null;
        focusQuietly(back);
    }

    function message(text) {
        const p = document.createElement('p');
        p.className = 'ex-none';
        p.textContent = text;
        return p;
    }

    function failure(retry) {
        const box = document.createElement('div');
        box.className = 'ex-fail';
        box.setAttribute('role', 'status');
        box.innerHTML = '<p>Couldn\'t load the steps. Check your connection and try again.</p>' +
            '<button type="button" class="btn quiet xs"><i class="ph ph-arrow-clockwise" aria-hidden="true"></i> Try again</button>';
        box.querySelector('button').addEventListener('click', retry);
        return box;
    }

    function loadingLine() {
        const p = document.createElement('p');
        p.className = 'status ex-loading';
        p.setAttribute('role', 'status');
        p.textContent = 'Loading the steps';
        return p;
    }

    // Two photos on top of each other; the end one shows and hides on a hard
    // cut once both have arrived. If either is missing, no frame.
    // HAVOC: the page flips them itself (data-at) and a Start / End switch under
    // the frame shows which one is up; pressing it stops the flip. With reduced
    // motion nothing flips: both photos show side by side (brotein.css) and the
    // switch is not drawn. The old look keeps its CSS flip.
    function photoFrame(urls) {
        const frame = document.createElement('div');
        frame.className = 'ex-photo';
        const flips = VIOLET && !reducedMotion.matches;
        let seg = null;
        let waiting = 2;
        const setAt = (at) => {
            frame.dataset.at = at;
            if (seg) seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === at)));
        };
        const done = () => {
            waiting -= 1;
            if (waiting !== 0) return;
            frame.classList.add('is-ready');
            if (!flips) return;
            if (seg) seg.hidden = false;
            stopFlip();
            form.flip = setInterval(() => {
                if (!frame.isConnected) { stopFlip(); return; }
                setAt(frame.dataset.at === 'end' ? 'start' : 'end');
            }, FLIP_MS);
        };
        const broken = () => {
            stopFlip();
            (frame.parentElement && frame.parentElement.classList.contains('ex-photo-wrap') ? frame.parentElement : frame).remove();
            fit(form.card);
        };
        [['Start', 'Start position'], ['End', 'End position']].forEach(([label, alt], i) => {
            const figure = document.createElement('figure');
            const img = document.createElement('img');
            img.alt = alt;
            img.width = 850;
            img.height = 567;
            img.decoding = 'async';
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', broken, { once: true });
            img.src = urls[i];
            const caption = document.createElement('figcaption');
            caption.textContent = label;
            figure.append(img, caption);
            frame.append(figure);
        });
        if (!flips) return frame;
        frame.classList.add('is-js');
        frame.dataset.at = 'start';
        const wrap = document.createElement('div');
        wrap.className = 'ex-photo-wrap';
        seg = document.createElement('div');
        seg.className = 'k-seg ex-photo-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Photo');
        seg.hidden = true;
        seg.innerHTML = '<button type="button" aria-pressed="true" data-value="start">Start</button>' +
            '<button type="button" aria-pressed="false" data-value="end">End</button>';
        seg.addEventListener('click', (event) => {
            const button = event.target.closest('button[data-value]');
            if (!button) return;
            stopFlip();   // the person chose: stop flipping
            setAt(button.dataset.value);
        });
        wrap.append(frame, seg);
        return wrap;
    }

    function fillSteps(box, item, token) {
        box.replaceChildren(loadingLine());
        fit(form.card);
        stepsIn(item.id).then((found) => {
            if (token !== form.token) return;
            if (!found.list.length) {
                // Nothing to read: say so, unless there are photos to look at.
                box.replaceChildren();
                if (!form.body.querySelector('.ex-photo')) box.append(message('No form guide for this exercise yet.'));
            } else {
                const list = document.createElement('ol');
                list.className = 'ex-steps';
                list.setAttribute('role', 'list');
                list.setAttribute('data-no-translate', '');
                list.lang = found.lang;
                found.list.forEach((text) => {
                    const li = document.createElement('li');
                    li.textContent = text;
                    list.append(li);
                });
                box.replaceChildren(list);
            }
            fit(form.card);
        }, () => {
            if (token !== form.token) return;
            box.replaceChildren(failure(() => fillSteps(box, item, token)));
            fit(form.card);
        });
    }

    // What was asked for: an item, { id, name } from a plan, an id or a name.
    function resolve(what) {
        if (what && typeof what === 'object') {
            return (what.id != null && ids.get(String(what.id))) || (what.name ? find(what.name) : null);
        }
        const text = String(what ?? '').trim();
        return ids.get(text) || find(text);
    }

    // The name the page uses, when it is a name and not an id ("0025", "F-...").
    function askedName(what) {
        if (what && typeof what === 'object') return String(what.name || '').trim();
        const text = String(what ?? '').trim();
        return ids.has(text) || /^(\d{4}|F-\S+)$/.test(text) ? '' : text;
    }

    function renderHead(name, item) {
        const shownName = item && name && name.toLowerCase() !== item.name.toLowerCase() ? item.name : '';
        form.title.textContent = name || (item ? item.name : '');
        form.shown.hidden = !shownName;
        form.shown.querySelector('span').textContent = shownName;
        form.meta.innerHTML = item
            ? [cap(item.target), cap(item.equip)].filter(Boolean).map((text) => `<span class="tag">${escapeHtml(text)}</span>`).join('')
            : '';
        // The violet look marks each chip like Workout's: the muscle, then the kit.
        if (VIOLET && item) {
            form.meta.innerHTML = [['ph-target', cap(item.target)], [equipIcon(item.equip), cap(item.equip)]].filter(([, text]) => text)
                .map(([icon, text]) => `<span class="tag">${icon ? `<i class="ph ${icon}" aria-hidden="true"></i>` : ''}${escapeHtml(text)}</span>`).join('');
        }
        const also = item ? item.also.filter(Boolean) : [];
        form.also.hidden = !also.length;
        form.also.querySelector('span').textContent = also.join(', ');
    }

    function renderForm(what, token) {
        stopFlip();
        const item = resolve(what);
        renderHead(askedName(what), item);
        form.body.replaceChildren();
        if (!item) {
            form.body.append(message('No form guide for this exercise yet.'));
            fit(form.card);
            return;
        }
        const urls = photos(item);
        if (urls) form.body.append(photoFrame(urls));
        const box = document.createElement('div');
        box.className = 'ex-form-steps';
        form.body.append(box);
        fillSteps(box, item, token);
    }

    function openForm(what) {
        const f = formSheet();
        const token = ++f.token;
        const wasOpen = isOpen(f.sheet);
        if (!wasOpen) f.back = document.activeElement;
        f.sheet.classList.toggle('is-stacked', isOpen(pick.sheet));
        f.sheet.classList.add('is-open');
        f.card.scrollTop = 0;
        if (loaded) {
            renderForm(what, token);
        } else {
            renderHead(askedName(what), null);
            f.body.replaceChildren(loadingLine());
            ready().then(() => {
                if (token === f.token) renderForm(what, token);
            }, () => {
                if (token !== f.token) return;
                f.body.replaceChildren(failure(() => openForm(what)));
                fit(f.card);
            });
        }
        if (!wasOpen) focusQuietly(f.card);
    }

    // ---- the picker ----

    const pick = { sheet: null, card: null, part: '', results: [], shown: 0, exclude: new Set(), onPick: null, back: null, timer: 0 };

    function pickerSheet() {
        if (pick.sheet) return pick;
        const sheet = makeSheet('ex-picker', 'exPickTitle', `
            <div class="ex-pick-head">
                <div class="ex-pick-top">
                    <h3 id="exPickTitle"></h3>
                    ${HEAD_X}
                    <div class="sheet-actions"><button class="btn quiet sm" type="button" data-sheet-cancel>Close</button></div>
                </div>
                <label class="ex-search-wrap">
                    <i class="ph ph-magnifying-glass" aria-hidden="true"></i>
                    <input class="inp ex-search" type="search" placeholder="Search exercises" aria-label="Search exercises"
                        autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
                </label>
                <div class="chip-row ex-parts" role="group" aria-label="Body part"></div>
            </div>
            <p class="ex-msg" role="status" aria-live="polite"></p>
            <ul class="ex-results"></ul>
            <div class="ex-more" hidden><button class="btn quiet sm" type="button">Show more</button></div>`);
        pick.sheet = sheet;
        pick.card = sheet.querySelector('.sheet-card');
        pick.title = sheet.querySelector('#exPickTitle');
        pick.input = sheet.querySelector('.ex-search');
        pick.chips = sheet.querySelector('.ex-parts');
        pick.msg = sheet.querySelector('.ex-msg');
        pick.list = sheet.querySelector('.ex-results');
        pick.more = sheet.querySelector('.ex-more');

        sheet.querySelectorAll('[data-sheet-cancel]').forEach((button) => button.addEventListener('click', () => closePicker()));
        closeOnBackdrop(sheet, () => closePicker());
        pick.card._sheetDismiss = () => closePicker();

        pick.input.addEventListener('input', () => {
            clearTimeout(pick.timer);
            pick.timer = setTimeout(runSearch, DEBOUNCE);
        });
        pick.input.addEventListener('keydown', (event) => {
            // Enter puts the phone keyboard away so the results can be seen.
            if (event.key === 'Enter') {
                event.preventDefault();
                clearTimeout(pick.timer);
                runSearch();
                if (phone.matches) pick.input.blur();
            }
        });
        pick.chips.addEventListener('click', (event) => {
            const chip = event.target.closest('[data-part]');
            if (!chip) return;
            pick.part = chip.dataset.part;
            markChips();
            clearTimeout(pick.timer);
            runSearch();
        });
        pick.list.addEventListener('click', (event) => {
            const formButton = event.target.closest('[data-ex-form]');
            if (formButton) {
                openForm(ids.get(formButton.dataset.exForm));
                return;
            }
            const row = event.target.closest('[data-ex-pick]');
            if (row) choose(ids.get(row.dataset.exPick));
        });
        // The violet look's rows carry a photo: one that isn't there becomes the plain tile.
        if (VIOLET) {
            pick.list.addEventListener('error', (event) => {
                const img = event.target;
                if (img && img.tagName === 'IMG' && img.parentElement) img.parentElement.innerHTML = '<i class="ph ph-barbell"></i>';
            }, true);
        }
        pick.more.querySelector('button').addEventListener('click', () => {
            const first = pick.shown;
            drawPage();
            // Keyboard users carry on from the first new row.
            pick.list.children[first]?.querySelector('[data-ex-pick]')?.focus({ preventScroll: true });
        });
        return pick;
    }

    function drawChips() {
        if (!loaded) {
            pick.chips.innerHTML = '';
            return;
        }
        pick.chips.innerHTML = '<button type="button" class="filter-chip" data-part="">All</button>' +
            parts.map((part) => `<button type="button" class="filter-chip" data-part="${escapeHtml(part)}"><span data-no-translate>${escapeHtml(cap(part))}</span></button>`).join('');
        markChips();
    }

    function markChips() {
        pick.chips.querySelectorAll('[data-part]').forEach((chip) => {
            const on = chip.dataset.part === pick.part;
            chip.classList.toggle('is-on', on);
            chip.setAttribute('aria-pressed', String(on));
        });
    }

    // The violet look's kit chip icon: a dumbbell for free weights, a figure
    // for body weight, a cable, a machine or a ball; none for the rest.
    function equipIcon(equip) {
        const kit = String(equip || '');
        if (/\b(body weight|assisted)\b/.test(kit)) return 'ph-person-simple';
        if (/\b(cable|rope)\b/.test(kit)) return 'ph-link-simple';
        if (/\b(machine|bike|ergometer)\b/.test(kit)) return 'ph-gear-six';
        if (/\bball\b/.test(kit)) return 'ph-circle';
        if (/\b(barbell|dumbbell|kettlebell|trap bar|weighted)\b/.test(kit)) return 'ph-barbell';
        return '';
    }

    function rowHtml(item) {
        const label = `exk-${escapeHtml(item.id)}`;
        if (VIOLET) {
            // A card per exercise: the start photo, the name, and How to do it as a round button.
            const small = thumb(item);
            const photo = small ? `<img src="${escapeHtml(small)}" alt="" width="56" height="56" loading="lazy" decoding="async">` : '<i class="ph ph-barbell"></i>';
            return `<li class="ex-item">
            <button type="button" class="ex-item-name" data-ex-pick="${escapeHtml(item.id)}"><span class="ex-thumb" aria-hidden="true">${photo}</span><span data-no-translate><b id="${label}">${escapeHtml(item.name)}</b><small>${escapeHtml(line(item))}</small></span></button>
            <button type="button" class="v-icon-btn ex-item-form" data-ex-form="${escapeHtml(item.id)}" aria-label="How to do it" aria-describedby="${label}"><i class="ph ph-book-open-text" aria-hidden="true"></i></button>
        </li>`;
        }
        return `<li class="ex-item">
            <button type="button" class="ex-item-name" data-ex-pick="${escapeHtml(item.id)}"><span data-no-translate><b id="${label}">${escapeHtml(item.name)}</b><small>${escapeHtml(line(item))}</small></span></button>
            <button type="button" class="btn quiet xs" data-ex-form="${escapeHtml(item.id)}" aria-describedby="${label}"><i class="ph ph-info" aria-hidden="true"></i> Form</button>
        </li>`;
    }

    function drawPage() {
        const next = pick.results.slice(pick.shown, pick.shown + PAGE);
        pick.list.insertAdjacentHTML('beforeend', next.map(rowHtml).join(''));
        pick.shown += next.length;
        pick.more.hidden = pick.shown >= pick.results.length;
        fit(pick.card);
    }

    function runSearch() {
        if (!pick.sheet) return;
        if (!loaded) return;
        const exclude = pick.exclude;
        pick.results = search(pick.input.value, { part: pick.part }).filter((item) => !exclude.has(item.name.toLowerCase()));
        pick.shown = 0;
        pick.list.replaceChildren();
        pick.msg.replaceChildren();
        if (!pick.results.length) pick.msg.textContent = 'No exercises match. Try fewer words.';
        // New results start at the top, under the search box.
        pick.card.scrollTop = 0;
        drawPage();
    }

    function loadPicker() {
        pick.msg.textContent = 'Loading exercises';
        pick.list.replaceChildren();
        pick.more.hidden = true;
        ready().then(() => {
            if (!isOpen(pick.sheet)) return;
            drawChips();
            runSearch();
        }, () => {
            if (!isOpen(pick.sheet)) return;
            pick.msg.innerHTML = 'Couldn\'t load the exercises. Check your connection and try again.<br>' +
                '<button type="button" class="btn quiet xs"><i class="ph ph-arrow-clockwise" aria-hidden="true"></i> Try again</button>';
            pick.msg.querySelector('button').addEventListener('click', loadPicker);
            fit(pick.card);
        });
    }

    function closePicker() {
        if (!pick.sheet || !isOpen(pick.sheet)) return;
        clearTimeout(pick.timer);
        if (isOpen(form.sheet)) closeForm();
        pick.sheet.classList.remove('is-open');
        pick.onPick = null;
        const back = pick.back;
        pick.back = null;
        focusQuietly(back);
    }

    // Closed first, so focus is back on the page before onPick asks anything.
    function choose(item) {
        if (!item) return;
        const onPick = pick.onPick;
        closePicker();
        swallowSecondClick();
        if (!onPick) return;
        try {
            const result = onPick(item);
            if (result && typeof result.catch === 'function') result.catch((error) => console.error(error));
        } catch (error) {
            console.error(error);
        }
    }

    function openPicker(options) {
        const opts = options || {};
        const p = pickerSheet();
        if (isOpen(form.sheet)) closeForm();
        const wasOpen = isOpen(p.sheet);
        if (!wasOpen) p.back = document.activeElement;
        p.onPick = typeof opts.onPick === 'function' ? opts.onPick : null;
        p.exclude = new Set((Array.isArray(opts.exclude) ? opts.exclude : [])
            .map((name) => String(name ?? '').trim().toLowerCase()).filter(Boolean));
        p.title.textContent = opts.title ? String(opts.title) : 'Choose an exercise';
        clearTimeout(p.timer);
        p.input.value = '';
        p.part = '';
        drawChips();
        p.sheet.classList.add('is-open');
        p.card.scrollTop = 0;
        if (loaded) {
            runSearch();
        } else {
            loadPicker();
        }
        // The keyboard would cover half a phone screen, so only a desktop types at once.
        if (!phone.matches && finePointer.matches) focusQuietly(p.input);
        else if (!wasOpen) focusQuietly(p.card);
    }

    // Escape closes the top sheet: the form when it sits on the picker. A notice
    // (ui.js) above them takes its own Escape.
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        if (document.querySelector('dialog[open]')) return;
        if (isOpen(form.sheet)) {
            event.preventDefault();
            closeForm();
        } else if (isOpen(pick.sheet)) {
            event.preventDefault();
            // The first Escape clears a search, the next one closes.
            if (event.target === pick.input && pick.input.value) {
                pick.input.value = '';
                clearTimeout(pick.timer);
                runSearch();
                return;
            }
            closePicker();
        }
    });

    window.BroteinExercises = { ready, all, byId, find, search, steps, photos, photoForDay, thumb, title, openForm, openPicker };
})();
