/* Gym finder page (html/gym-finder.html), Floodlight II (zz-havoc/concept-11/pages/gym-finder.*).
   The search and the reading of OpenStreetMap live in js/gym-finder-data.js (HavocGymData);
   this file draws the page and talks to Supabase: favourite gyms (favorite_gyms), ratings
   (gym_ratings), reviews (save_gym_review, gym_reviews_for_gym), likes and replies.

   The map is a real one you can pan and zoom (js/gym-finder-map.js, HavocGymMap: Leaflet and
   OpenStreetMap tiles, drawn dark). Until it is ready, and for good if Leaflet or the tiles cannot
   load, the drawn hero stands in: you in the amber light, each gym a pin at its real direction and
   distance (scaled so the search radius is the dotted ring). A tap on a marker, a pin or a row
   opens the gym's sheet; Directions opens Google Maps. */
(function () {
    'use strict';

    const D = window.HavocGymData;
    const UI = window.HavocUI;
    const db = window.broteinSupabase;
    const REAL = window.HavocGymMap || null;
    if (!D || !UI) {
        console.error('Gym finder: HavocGymData or HavocUI is missing.');
        return;
    }
    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
    const esc = UI.esc;
    const icon = UI.icon;
    const t = UI.t;

    const LAST_QUERY_KEY = 'brotein_last_gym_query';
    const UNIT_KEY = 'brotein_gym_unit';
    const LOGIN_URL = '/html/login.html';
    const SUGGEST_DEBOUNCE_MS = 450;
    const SUGGEST_MIN_CHARS = 3;
    const PIN_MAX = 40;
    const RESIZE_MS = 150;
    const MAP_W = 390;
    const STREET_ORIGIN = { x: 195, y: 128 };
    const BASE_RADIUS_KM = 5;
    const GYM_ZOOM = 16;
    const PIN_GAP = 22;          // drawing units between two pins (a dot with its ring is about 20 wide)
    const PIN_FROM_YOU = 22;     // drawing units between a pin and the "you" dot
    const PIN_PUSH_STEP = 2;
    const PIN_PUSH_MAX = 80;     // steps before a pin is left where it is
    const PIN_EDGE = 10;
    const LABEL_EDGE_PX = 6;
    const STARS_HINT = 'Pick a star rating to post your review.';
    const ALREADY_REVIEWED = 'You have already reviewed this gym.';
    const SEARCH_BUSY = 'The gym search service is busy right now. Please try again in a moment.';
    const LOCATION_BLOCKED = 'Location access was blocked. Allow location for this site in your browser settings, or search for a city instead.';
    const ORDER = { open: 0, unknown: 1, closed: 2 };

    const view = {
        place: null,        // { lat, lon, label, isUser }
        phase: 'start',     // start | loading | results | error
        radius: 5,
        unit: readStore(UNIT_KEY) === 'mi' ? 'mi' : 'km',
        sort: 'open',
        filters: [],
        selected: null,
        banner: null,       // { text, retry, hint }
        now: null,
        clockKnown: false   // false for a searched place while the time-zone lookup is not loaded
    };
    let lastGyms = [];
    let ratingsMap = {};
    let favorites = [];
    let favoriteIds = new Set();
    let currentUserId = null;
    let busy = false;
    let searchToken = 0;
    let openGymId = null;
    let returnTo = null;
    let newPins = false;

    function readStore(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
    function writeStore(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode: not remembered */ } }

    /* ---------- small helpers ---------- */
    const dist = (km) => D.formatDistance(km, view.unit);
    const radiusText = (km) => D.radiusText(km, view.unit);
    // Both forms are i18n keys ("gym" / "gyms", "filter" / "filters"), so the word is translated whole.
    const plural = (n, word) => UI.fmt(n) + ' ' + t(n === 1 ? word : word + 's');
    const findGym = (id) => lastGyms.find((g) => g.id === id) || null;
    const isSaved = (id) => favoriteIds.has(id);
    const matches = (g) => view.filters.every((key) => g.features.has.includes(D.FILTER_LABELS[key]));
    const hoursKnown = () => lastGyms.some((g) => g.today.status !== 'unknown');

    function shown() {
        return lastGyms.filter(matches).sort((a, b) => {
            if (view.sort === 'open' && ORDER[a.today.status] !== ORDER[b.today.status]) return ORDER[a.today.status] - ORDER[b.today.status];
            return a.distance - b.distance;
        });
    }

    // One short line for today: "Open now, until 23:00", "Closed now, opens 06:00", "Hours not listed".
    function todayLine(g) {
        const m = /^Today (\d\d:\d\d)–(\d\d:\d\d)$/.exec(g.today.text);
        if (g.today.status === 'open') {
            return m ? '<span class="gf-open">' + esc(t('Open now')) + '</span>, ' + esc(t('until')) + ' ' + m[2]
                : '<span class="gf-open">' + esc(t(g.today.text === 'Open 24 hours today' ? g.today.text : 'Open now')) + '</span>';
        }
        if (g.today.status === 'closed') {
            // "opens 06:00" only while that is still ahead today.
            const ahead = m && view.now && D.formatClock(view.now) < m[1];
            return ahead ? '<span class="gf-closed">' + esc(t('Closed now')) + '</span>, ' + esc(t('opens')) + ' ' + m[1]
                : '<span class="gf-closed">' + esc(t(g.today.text === 'Closed today' ? g.today.text : 'Closed now')) + '</span>';
        }
        return esc(t(g.today.text));
    }

    function setStatus(text, kind) {
        const el = $('#gymStatus');
        el.textContent = text || '';
        el.className = 'gf-status' + (kind ? ' is-' + kind : '');
    }

    function setBusy(on) {
        busy = on;
        $('#gymLocateButton').disabled = on;
        $('#gf-locate-mini').disabled = on;
        $$('#gymRadius button').forEach((b) => { b.disabled = on; });
    }

    /* ---------- the drawn map ---------- */
    function rng(seed) {
        let s = seed;
        return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    }
    const STREETS = (function () {
        const r = rng(29);
        let minor = '';
        for (let i = 0; i < 34; i += 1) {
            const x = -220 + r() * 830;
            const y = -170 + r() * 640;
            const a = (r() < 0.5 ? 0.18 : 1.75) + (r() - 0.5) * 0.3;
            const len = 70 + r() * 170;
            minor += 'M' + x.toFixed(0) + ' ' + y.toFixed(0) + 'l' + (Math.cos(a) * len).toFixed(0) + ' ' + (Math.sin(a) * len).toFixed(0);
        }
        const major = 'M-240 60 C 40 80, 160 40, 620 110M120 -200 C 150 20, 190 200, 170 520' +
            'M-200 330 C 60 260, 260 200, 640 -40M330 -180 C 300 60, 360 260, 420 520';
        const river = 'M-260 260 C -40 200, 80 250, 190 206 S 360 150, 660 196';
        const park = 'M250 40 q40 -24 76 4 q18 30 -6 52 q-44 18 -70 -10z M40 -10 q30 -20 60 0 q10 24 -14 40 q-36 6 -46 -14z';
        return '<path class="gf-park" d="' + park + '"/><path class="gf-river" d="' + river + '"/>' +
            '<path class="gf-minor" d="' + minor + '"/><path class="gf-major" d="' + major + '"/>';
    })();

    // The map's frame in drawing units: always 390 wide, as tall as the box is on screen.
    function frame() {
        const box = $('#gf-map');
        const w = box.clientWidth || MAP_W;
        const h = box.clientHeight || 220;
        const height = Math.max(120, Math.round(MAP_W * h / w));
        return { h: height, ox: MAP_W / 2, oy: Math.round(height * 0.42), ring: Math.min(112, Math.round(height * 0.36)) };
    }

    function pinFor(g, f) {
        const scale = f.ring / view.radius;
        return { x: f.ox + g.dx * scale, y: f.oy + g.dy * scale };
    }

    // Gyms a few hundred metres apart would sit on top of each other (and on the "you" dot).
    // Keep each pin's direction and push it outwards, nearest first, until it has room.
    function spreadPins(list, f) {
        const placed = [];
        const out = new Map();
        list.map((g) => {
            const p = pinFor(g, f);
            const vx = p.x - f.ox;
            const vy = p.y - f.oy;
            const r = Math.hypot(vx, vy);
            return { id: g.id, r, ux: r ? vx / r : 0, uy: r ? vy / r : -1 };
        }).sort((a, b) => a.r - b.r).forEach((pin) => {
            const at = (r) => ({ x: f.ox + pin.ux * r, y: f.oy + pin.uy * r });
            const crowded = (q) => placed.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < PIN_GAP);
            let r = Math.max(pin.r, PIN_FROM_YOU);
            for (let step = 0; step < PIN_PUSH_MAX && crowded(at(r)); step += 1) r += PIN_PUSH_STEP;
            const q = at(r);
            const pos = {
                x: Math.min(MAP_W - PIN_EDGE, Math.max(PIN_EDGE, q.x)),
                y: Math.min(f.h - PIN_EDGE, Math.max(PIN_EDGE, q.y))
            };
            placed.push(pos);
            out.set(pin.id, pos);
        });
        return out;
    }

    // The selected pin's name stays inside the map: shifted sideways at the edges, below the pin near the top.
    function fitLabel(pins) {
        const label = pins.querySelector('.gf-pin-label');
        if (!label) return;
        const box = $('#gf-map').getBoundingClientRect();
        label.style.maxWidth = Math.max(80, box.width - 2 * LABEL_EDGE_PX) + 'px';
        let rect = label.getBoundingClientRect();
        if (rect.top < box.top) {
            label.classList.add('is-below');
            rect = label.getBoundingClientRect();
        }
        let shift = 0;
        if (rect.left < box.left + LABEL_EDGE_PX) shift = box.left + LABEL_EDGE_PX - rect.left;
        else if (rect.right > box.right - LABEL_EDGE_PX) shift = box.right - LABEL_EDGE_PX - rect.right;
        if (shift) label.style.transform = 'translateX(calc(-50% + ' + shift.toFixed(1) + 'px))';
    }

    function pinsToDraw() {
        const list = shown().slice().sort((a, b) => a.distance - b.distance).slice(0, PIN_MAX);
        const sel = view.selected && findGym(view.selected);
        if (sel && list.indexOf(sel) === -1 && matches(sel)) list.push(sel);
        return list;
    }

    // The real map gets the same gyms the drawn one would pin (all of them, not only the first PIN_MAX).
    function drawRealMap(fresh) {
        const has = !!view.place && view.phase !== 'error';
        REAL.update({
            place: has ? view.place : null,
            radiusKm: view.radius,
            phase: view.phase,
            selected: view.selected,
            fresh,
            gyms: has && view.phase === 'results' ? shown().map((g) => ({
                id: g.id, name: g.name, lat: g.lat, lon: g.lon, status: g.today.status, saved: isSaved(g.id),
                label: g.name + ', ' + dist(g.distance) + ', ' + t(g.today.text)
            })) : []
        });
    }

    function drawMap() {
        if (REAL && REAL.active) {
            const fresh = newPins;
            newPins = false;
            $('#gf-pins').innerHTML = '';
            drawRealMap(fresh);
            drawMapNote();
            return;
        }
        const f = frame();
        const has = !!view.place && view.phase !== 'error';
        const k = BASE_RADIUS_KM / view.radius;
        const svg = $('#gf-map-svg');
        svg.setAttribute('viewBox', '0 0 ' + MAP_W + ' ' + f.h);
        svg.innerHTML =
            '<defs><radialGradient id="gf-light" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0" style="stop-color:var(--you)" stop-opacity=".34"/><stop offset=".55" style="stop-color:var(--you)" stop-opacity=".08"/>' +
            '<stop offset="1" style="stop-color:var(--you)" stop-opacity="0"/></radialGradient></defs>' +
            '<rect class="gf-ground" width="' + MAP_W + '" height="' + f.h + '"/>' +
            '<g transform="translate(' + f.ox + ' ' + f.oy + ') scale(' + k + ') translate(' + (-STREET_ORIGIN.x) + ' ' + (-STREET_ORIGIN.y) + ')">' + STREETS + '</g>' +
            '<circle cx="' + f.ox + '" cy="' + f.oy + '" r="190" fill="url(#gf-light)"/>' +
            (has ? '<circle class="gf-ring" cx="' + f.ox + '" cy="' + f.oy + '" r="' + f.ring + '"/>' : '') +
            '<circle class="gf-you-halo" cx="' + f.ox + '" cy="' + f.oy + '" r="14"/>' +
            '<circle class="gf-you" cx="' + f.ox + '" cy="' + f.oy + '" r="6"/>';

        const pins = $('#gf-pins');
        let html = '';
        if (has && view.phase === 'results') {
            const list = pinsToDraw();
            const spots = spreadPins(list, f);
            list.forEach((g, i) => {
                const p = spots.get(g.id);
                const sel = view.selected === g.id;
                html += '<button type="button" class="gf-pin is-' + g.today.status + (sel ? ' is-selected' : '') + (isSaved(g.id) ? ' is-saved' : '') + '"' +
                    ' style="left:' + (p.x / MAP_W * 100).toFixed(2) + '%;top:' + (p.y / f.h * 100).toFixed(2) + '%;--i:' + i + '"' +
                    ' data-gym="' + esc(g.id) + '" aria-label="' + esc(g.name + ', ' + dist(g.distance) + ', ' + t(g.today.text)) + '">' +
                    '<span class="gf-pin-dot" aria-hidden="true"></span>' +
                    (sel ? '<span class="gf-pin-label" aria-hidden="true" data-no-translate>' + esc(g.name) + '</span>' : '') + '</button>';
            });
        }
        pins.innerHTML = html;
        fitLabel(pins);
        pins.classList.toggle('is-new', newPins);
        newPins = false;
        drawMapNote();
    }

    function drawMapNote() {
        const note = $('#gf-map-note');
        note.hidden = view.phase !== 'loading';
        note.textContent = view.phase === 'loading' ? t('Looking for gyms') : '';
    }

    /* ---------- hero words ---------- */
    function drawHero() {
        const kicker = $('#gf-kicker');
        const title = $('#gf-title');
        const line = $('#gf-line');
        if (!view.place || view.phase === 'error') {
            kicker.textContent = t('Gyms near you');
            title.textContent = t('Find a gym');
            line.innerHTML = esc(t('Search a city or address, or use your location.')) + ' <span class="muted">' + esc(t("Open ones first, with today's hours.")) + '</span>';
            return;
        }
        const where = view.place.isUser ? t('Near you') : t('Near') + ' ' + view.place.label;
        kicker.textContent = where + ', ' + t('within') + ' ' + radiusText(view.radius);
        title.textContent = t('Gym finder');
        if (view.phase === 'loading') {
            line.innerHTML = '<span class="muted">' + esc(t('Looking for gyms within') + ' ' + radiusText(view.radius) + '.') + '</span>';
            return;
        }
        const open = lastGyms.filter((g) => g.today.status === 'open').length;
        const hits = shown().length;
        if (!lastGyms.length) line.innerHTML = '<span class="muted">' + esc(t('No gyms in this area yet.')) + '</span>';
        else if (view.filters.length) line.innerHTML = esc((hits || t('None')) + ' ' + t('of') + ' ' + plural(lastGyms.length, 'gym') + ' ' + t('match your filters.'));
        else if (hoursKnown()) {
            line.innerHTML = esc(open + ' ' + t('of') + ' ' + plural(lastGyms.length, 'gym') + ' ' + t('open now.')) +
                (view.clockKnown ? ' <span class="muted">' + esc(t('Local time') + ' ' + D.formatClock(view.now) + '.') + '</span>' : '');
        }
        else line.innerHTML = esc(plural(lastGyms.length, 'gym') + ' ' + t('found.')) + ' <span class="muted">' + esc(t('Tap one for its hours.')) + '</span>';
    }

    /* ---------- saved gyms ---------- */
    function drawSaved() {
        const box = $('#gf-saved');
        box.hidden = !favorites.length || view.phase === 'loading';
        $('#gf-saved-list').innerHTML = favorites.map((row) =>
            '<li class="gf-saved-row">' +
            '<button class="k-row gf-row-main" type="button" data-show="' + esc(row.gym_osm_id) + '" aria-label="' + esc(t('Show') + ' ' + row.name + ' ' + t('on the map')) + '">' +
            '<span class="k-row-icon gf-star-on">' + icon('star') + '</span>' +
            '<span class="k-row-text"><b data-no-translate>' + esc(row.name) + '</b>' + (row.address ? '<span data-no-translate>' + esc(row.address) + '</span>' : '') + '</span></button>' +
            '<button class="icon-btn gf-unsave" type="button" data-unsave="' + esc(row.gym_osm_id) + '" aria-label="' + esc(t('Remove') + ' ' + row.name + ' ' + t('from saved gyms')) + '">' + icon('x') + '</button>' +
            '</li>').join('');
    }

    /* ---------- results ---------- */
    function skeleton() {
        let s = '';
        for (let i = 0; i < 4; i += 1) {
            s += '<li><div class="k-skel-row"><span class="k-skel-text">' +
                '<span class="k-skel k-skel-line" style="width:' + (48 + (i * 9) % 22) + '%"></span>' +
                '<span class="k-skel k-skel-line" style="width:' + (62 + (i * 13) % 26) + '%"></span></span></div></li>';
        }
        return s;
    }

    function drawActive() {
        const box = $('#gf-active');
        box.hidden = !view.filters.length;
        box.innerHTML = view.filters.map((key) => {
            const label = t(D.FILTER_LABELS[key]);
            return '<button class="k-chip" type="button" aria-pressed="true" data-drop="' + key + '" aria-label="' + esc(t('Remove filter') + ' ' + label) + '">' + esc(label) + icon('x') + '</button>';
        }).join('') + (view.filters.length > 1 ? '<button class="k-link gf-clear-all" type="button" data-clear-filters>' + esc(t('Clear all')) + '</button>' : '');
    }

    function rowHtml(g) {
        const sel = view.selected === g.id;
        return '<li><button class="k-row gf-row' + (sel ? ' is-selected' : '') + '" type="button" data-gym="' + esc(g.id) + '">' +
            '<span class="gf-dot is-' + g.today.status + '" aria-hidden="true"></span>' +
            '<span class="k-row-text"><b><span data-no-translate>' + esc(g.name) + '</span>' + (isSaved(g.id) ? ' <span class="gf-saved-mark">' + icon('star') + '<span class="sr-only">' + esc(t('Saved')) + '</span></span>' : '') + '</b>' +
            '<span>' + todayLine(g) + '</span></span>' +
            '<span class="k-row-end"><b class="k-num">' + esc(dist(g.distance)) + '</b>' + icon('caretRight') + '</span>' +
            '</button></li>';
    }

    function drawList() {
        const box = $('#gymResults');
        const none = $('#gf-none');
        const list = $('#gymList');
        $('#gf-start').hidden = !!view.place && view.phase !== 'error';
        box.hidden = !view.place || view.phase === 'error';
        if (box.hidden) return;

        $('#gf-results-h').textContent = view.place.isUser ? t('Near you') : view.place.label;
        $('#gf-radius-btn').textContent = t('Within') + ' ' + radiusText(view.radius);
        drawActive();

        if (view.phase === 'loading') {
            $('#gymCount').textContent = '';
            list.innerHTML = skeleton();
            list.setAttribute('aria-busy', 'true');
            none.innerHTML = '';
            $('#gymSortToggle').hidden = true;
            return;
        }
        list.removeAttribute('aria-busy');
        const rows = shown();
        $('#gymSortToggle').hidden = rows.length < 2;
        $('#gymCount').textContent = !rows.length ? '' : view.filters.length
            ? rows.length + ' ' + t('of') + ' ' + plural(lastGyms.length, 'gym') + ' ' + t('match your filters')
            : plural(lastGyms.length, 'gym') + ' ' + t('found');
        list.innerHTML = rows.map(rowHtml).join('');

        none.innerHTML = '';
        if (rows.length) return;
        if (view.filters.length && lastGyms.length) {
            none.innerHTML = '<div class="gf-none"><h3>' + esc(t('No gyms match your filters')) + '</h3><p>' + esc(t('Try clearing some.')) + '</p>' +
                '<button class="k-btn is-block" type="button" data-clear-filters>' + esc(t('Clear filters')) + '</button></div>';
            return;
        }
        const next = D.RADII[D.RADII.indexOf(view.radius) + 1];
        none.innerHTML = '<div class="gf-none"><h3>' + esc(t('No gyms in this area')) + '</h3><p>' +
            esc(t('Nothing within') + ' ' + radiusText(view.radius) + ' ' + t('of') + ' ' + (view.place.isUser ? t('you') : view.place.label) + '. ' + t('Try a bigger radius.')) + '</p>' +
            (next ? '<button class="k-btn is-block" type="button" data-widen="' + next + '">' + esc(t('Search within') + ' ' + radiusText(next)) + '</button>' : '') + '</div>';
    }

    function drawBanner() {
        const box = $('#gf-banner');
        box.hidden = !view.banner;
        if (!view.banner) { box.innerHTML = ''; return; }
        box.innerHTML = '<div class="k-banner" role="alert">' + icon('warning') + '<span>' + esc(t(view.banner.text)) + '</span></div>' +
            (view.banner.retry ? '<button class="k-cta gf-retry" type="button" data-retry>' + esc(t('Try again')) + '</button>' : '');
        $('#gymSearchForm').classList.toggle('is-hint', !!view.banner.hint);
    }

    function render() {
        // A search on screen, or a banner whose fix is the main action: keep only the small locate button.
        const quiet = (!!view.place && view.phase !== 'error') || !!view.banner;
        $('#gymLocateButton').hidden = quiet;
        $('#gf-locate-mini').hidden = !quiet;
        drawHero();
        drawMap();
        drawBanner();
        drawSaved();
        drawList();
        $('#gf-options-go').textContent = view.place && view.phase === 'results' ? t('Show') + ' ' + plural(shown().length, 'gym') : t('Done');
    }

    /* ---------- searching ---------- */
    async function searchAround(origin, opts) {
        const options = opts || {};
        const token = ++searchToken;
        hideSuggest();
        view.place = origin;
        view.banner = null;
        view.selected = null;
        view.phase = 'loading';
        const radiusKm = view.radius;
        setBusy(true);
        setStatus(t('Looking for gyms within') + ' ' + radiusText(radiusKm) + '...', 'ok');
        render();

        try {
            const results = await D.fetchGyms(origin.lat, origin.lon, radiusKm, (step, total) => {
                if (token === searchToken) setStatus(t('Busy area. Searching part') + ' ' + step + ' ' + t('of') + ' ' + total, 'ok');
            });
            if (token !== searchToken) return;
            const timeZone = origin.isUser ? Intl.DateTimeFormat().resolvedOptions().timeZone : D.timeZoneAt(origin.lat, origin.lon);
            const now = D.localNow(timeZone);
            // Without the time-zone lookup a searched place would show the phone's clock: leave the time out.
            const clockKnown = !!(origin.isUser || timeZone);
            const seen = new Set();
            const gyms = results
                .map((result) => D.toGym(result, origin, now))
                .filter((gym) => {
                    if (!gym || gym.distance > radiusKm) return false;
                    // Same gym can come back from overlapping searches, or be mapped twice (building + point).
                    const key = `${gym.name.toLowerCase()}|${gym.lat.toFixed(3)}|${gym.lon.toFixed(3)}`;
                    if (seen.has(gym.id) || seen.has(key)) return false;
                    seen.add(gym.id);
                    seen.add(key);
                    return true;
                });
            if (options.pin && !gyms.some((g) => g.id === options.pin.id)) gyms.push(options.pin);

            const ratings = await fetchRatingsForGymIds(gyms.map((g) => g.id));
            if (token !== searchToken) return;
            lastGyms = gyms;
            ratingsMap = ratings;
            view.now = now;
            view.clockKnown = clockKnown;
            view.phase = 'results';
            view.selected = options.select || null;
            newPins = true;
            const openCount = gyms.filter((gym) => gym.today.status === 'open').length;
            const place = origin.isUser ? t('near you') : t('near') + ' ' + origin.label;
            setStatus(hoursKnown()
                ? `${t('Showing gyms')} ${place}. ${openCount} ${t('open now')}${clockKnown ? ` (${t('local time')} ${D.formatClock(now)})` : ''}${view.sort === 'open' ? ', ' + t('shown first.') : '.'}`
                : `${t('Showing gyms')} ${place}.`, 'ok');
            render();
            if (window.HM) HM.play('screen-transitions', $('#gymResults'), { dir: 'forward' });
        } catch (error) {
            if (token !== searchToken) return;
            console.error('Gym search failed:', error);
            lastGyms = [];
            view.phase = 'error';
            view.banner = { text: SEARCH_BUSY, retry: true };
            setStatus('');
            render();
        } finally {
            if (token === searchToken) setBusy(false);
        }
    }

    function locate() {
        if (!navigator.geolocation) {
            setStatus(t("Your browser can't share your location. Search for a city instead."), 'bad');
            return;
        }
        if (!window.isSecureContext) {
            setStatus(t('Location only works over HTTPS (or localhost). Open this page via a secure URL, or search for a city instead.'), 'bad');
            return;
        }
        if (busy) return;
        hideSuggest();
        setBusy(true);
        setStatus(t('Getting your location...'), 'ok');
        navigator.geolocation.getCurrentPosition(
            (position) => {
                $('#gymSearchInput').value = '';
                $('#gf-clear').hidden = true;
                searchAround({ lat: position.coords.latitude, lon: position.coords.longitude, label: t('your location'), isUser: true });
            },
            (error) => {
                setBusy(false);
                if (error.code === error.PERMISSION_DENIED) {
                    setStatus('');
                    view.banner = { text: LOCATION_BLOCKED, hint: true };
                    render();
                    return;
                }
                setStatus(t("Couldn't get your location. Search for a city or address instead."), 'bad');
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    }

    async function runQuery() {
        hideSuggest();
        if (busy) return;
        const input = $('#gymSearchInput');
        const place = input.value.trim();
        if (!place) {
            setStatus(t('Type a city or address to search.'), 'bad');
            input.focus();
            return;
        }
        setBusy(true);
        setStatus(t('Finding') + ' ' + place + '...', 'ok');
        try {
            const origin = await D.geocode(place);
            if (!origin) {
                setBusy(false);
                setStatus(`${t("Couldn't find")} "${place}". ${t('Try a different spelling or a nearby city.')}`, 'bad');
                return;
            }
            writeStore(LAST_QUERY_KEY, place);
            searchAround(origin);
        } catch (error) {
            console.error('Place search failed:', error);
            setBusy(false);
            setStatus(t('The place search service is busy right now. Please try again in a moment.'), 'bad');
        }
    }

    /* ---------- suggestions ---------- */
    let suggestDebounce = null;
    let suggestResults = [];

    function hideSuggest() {
        clearTimeout(suggestDebounce);
        const box = $('#gymSuggestions');
        box.hidden = true;
        box.innerHTML = '';
        $('#gymSearchInput').setAttribute('aria-expanded', 'false');
    }

    function renderSuggestions(results) {
        suggestResults = results || [];
        if (!suggestResults.length) { hideSuggest(); return; }
        $('#gymSuggestions').innerHTML = suggestResults.map((r, i) =>
            '<li role="option"><button type="button" data-gf-place="' + i + '">' + icon('mapPin') + '<span>' + esc(r.display_name) + '</span></button></li>').join('');
        $('#gymSuggestions').hidden = false;
        $('#gymSearchInput').setAttribute('aria-expanded', 'true');
    }

    async function fetchSuggestions(query) {
        try {
            const results = await D.suggest(query);
            // The query can change while we were waiting on the throttled request.
            if ($('#gymSearchInput').value.trim() === query) renderSuggestions(results);
        } catch (error) {
            console.error('Suggestion search failed:', error);
        }
    }

    function pickSuggestion(index) {
        const result = suggestResults[index];
        if (!result) return;
        const label = result.display_name.split(',').slice(0, 2).join(',');
        $('#gymSearchInput').value = label;
        writeStore(LAST_QUERY_KEY, label);
        hideSuggest();
        searchAround({ lat: Number(result.lat), lon: Number(result.lon), label, isUser: false });
    }

    /* ---------- Supabase: who, favourites, ratings ---------- */
    async function ensureCurrentUserId() {
        if (!db || currentUserId) return currentUserId;
        const { data: { session } } = await db.auth.getSession();
        currentUserId = session?.user?.id || null;
        return currentUserId;
    }

    async function loadFavorites() {
        if (!db || !currentUserId) return;
        const { data, error } = await db.from('favorite_gyms').select('*').eq('user_id', currentUserId);
        if (error) {
            console.error('Could not load favorite gyms:', error.message);
            return;
        }
        favorites = data || [];
        favoriteIds = new Set(favorites.map((row) => row.gym_osm_id));
    }

    async function toggleFavorite(gym, isCurrentlyFavorite) {
        if (!currentUserId) {
            UI.toast(t('Log in to save favorite gyms.'));
            return false;
        }
        const before = favoriteIds;
        if (isCurrentlyFavorite) {
            favoriteIds = new Set(Array.from(before).filter((id) => id !== gym.id));
            const { error } = await db.from('favorite_gyms').delete().eq('user_id', currentUserId).eq('gym_osm_id', gym.id);
            if (error) {
                console.error('Could not remove favorite gym:', error.message);
                favoriteIds = before;
                UI.toast(t('Could not remove the gym. Try again.'));
                return false;
            }
        } else {
            favoriteIds = new Set(before).add(gym.id);
            const { error } = await db.from('favorite_gyms').upsert({
                user_id: currentUserId,
                gym_osm_id: gym.id,
                name: gym.name,
                lat: gym.lat,
                lon: gym.lon,
                address: gym.address || null
            }, { onConflict: 'user_id,gym_osm_id' });
            if (error) {
                console.error('Could not save favorite gym:', error.message);
                favoriteIds = before;
                UI.toast(t('Could not save the gym. Try again.'));
                return false;
            }
        }
        await loadFavorites();
        return true;
    }

    async function fetchRatingsForGymIds(gymIds) {
        if (!db || !gymIds || !gymIds.length) return {};
        try {
            const userId = await ensureCurrentUserId();
            const { data, error } = await db.from('gym_ratings').select('gym_osm_id,rating,user_id').in('gym_osm_id', gymIds);
            if (error) { console.error('fetchRatingsForGymIds', error); return {}; }
            const out = {};
            (data || []).forEach((row) => {
                const id = row.gym_osm_id;
                if (!out[id]) out[id] = { sum: 0, count: 0, byUser: null };
                out[id].sum += row.rating;
                out[id].count += 1;
                if (userId && row.user_id === userId) out[id].byUser = row.rating;
            });
            Object.keys(out).forEach((id) => { out[id].avg = +(out[id].sum / out[id].count).toFixed(1); });
            return out;
        } catch (err) {
            console.error(err);
            return {};
        }
    }

    /* ---------- show on the map ---------- */
    function showOnMap(id) {
        const inList = shown().some((g) => g.id === id);
        UI.closeSheet('gf-gym');
        if (view.place && view.phase === 'results' && inList) {
            view.selected = id;
            render();
            const onReal = REAL && REAL.active && REAL.focus(id, GYM_ZOOM);
            returnTo = onReal ? '#gf-leaflet [data-mk="' + cssId(id) + '"]' : '#gf-pins [data-gym="' + cssId(id) + '"]';
            window.scrollTo({ top: 0, behavior: UI.reduced() ? 'auto' : 'smooth' });
            setStatus(t('Showing') + ' ' + findGym(id).name + ' ' + t('on the map') + '.', 'ok');
            return;
        }
        // A saved gym outside the current results: search around it, with a pin just for it.
        const fav = favorites.find((row) => row.gym_osm_id === id);
        const lat = Number(fav && fav.lat);
        const lon = Number(fav && fav.lon);
        if (!fav || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
        const origin = { lat, lon, label: fav.name, isUser: false };
        const pin = {
            id, name: fav.name, lat, lon, dx: 0, dy: 0, distance: 0, address: fav.address || '', hours: '', website: null, phone: '',
            today: { status: 'unknown', text: 'Hours not listed' }, features: { training: [], has: [], hasNot: [] },
            osmUrl: 'https://www.openstreetmap.org/' + id
        };
        view.filters = [];
        syncOptions();
        window.scrollTo({ top: 0, behavior: UI.reduced() ? 'auto' : 'smooth' });
        searchAround(origin, { select: id, pin });
    }

    function cssId(id) { return String(id).replace(/["\\]/g, '\\$&'); }

    /* ---------- options sheet ---------- */
    function syncSeg(sel, value) {
        $$(sel + ' button').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-value') === String(value))));
    }
    function syncOptions() {
        syncSeg('#gymSortToggle', view.sort);
        syncSeg('#gf-sort2', view.sort);
        syncSeg('#gymUnitToggle', view.unit);
        $('#gymRadius').innerHTML = D.RADII.map((r) =>
            '<button type="button" aria-pressed="' + (r === view.radius) + '" data-value="' + r + '"' + (busy ? ' disabled' : '') + '>' + esc(radiusText(r)) + '</button>').join('');
        $('#gymFilters').innerHTML = Object.keys(D.FILTER_LABELS).map((key) =>
            '<button class="k-chip" type="button" data-value="' + key + '" aria-pressed="' + view.filters.includes(key) + '">' + esc(t(D.FILTER_LABELS[key])) + '</button>').join('');
        const btn = $('#gf-opt-btn');
        btn.classList.toggle('has-filters', view.filters.length > 0);
        btn.setAttribute('aria-label', t('Search options') + (view.filters.length ? ', ' + plural(view.filters.length, 'filter') + ' ' + t('on') : ''));
    }

    function setFilters(list) {
        view.filters = list;
        syncOptions();
        render();
    }

    /* ---------- wiring ---------- */
    function wire() {
        const input = $('#gymSearchInput');
        $('#gymSearchForm').addEventListener('submit', (e) => { e.preventDefault(); runQuery(); });
        input.addEventListener('input', () => {
            clearTimeout(suggestDebounce);
            $('#gymSearchForm').classList.remove('is-hint');
            const query = input.value.trim();
            // The "location blocked" banner asks for a city: once one is being typed it has done its job.
            if (query && view.banner && view.banner.hint) {
                view.banner = null;
                render();
            }
            if (query.length < SUGGEST_MIN_CHARS) { hideSuggest(); return; }
            suggestDebounce = setTimeout(() => fetchSuggestions(query), SUGGEST_DEBOUNCE_MS);
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') hideSuggest();
            if (e.key === 'ArrowDown' && !$('#gymSuggestions').hidden) { e.preventDefault(); $('#gymSuggestions button').focus(); }
        });
        $('#gymSuggestions').addEventListener('keydown', (e) => {
            const items = $$('#gymSuggestions button');
            const i = items.indexOf(document.activeElement);
            if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); items[i + 1].focus(); }
            if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? items[i - 1] : input).focus(); }
            if (e.key === 'Escape') { hideSuggest(); input.focus(); }
        });
        $('#gymLocateButton').addEventListener('click', locate);
        $('#gf-locate-mini').addEventListener('click', locate);

        const onSort = (e) => { view.sort = e.detail.value; syncOptions(); render(); };
        $('#gymSortToggle').addEventListener('k:change', onSort);
        $('#gf-sort2').addEventListener('k:change', onSort);
        $('#gymUnitToggle').addEventListener('k:change', (e) => {
            view.unit = e.detail.value === 'mi' ? 'mi' : 'km';
            writeStore(UNIT_KEY, view.unit);
            syncOptions();
            render();
        });
        $('#gymRadius').addEventListener('k:change', (e) => {
            if (busy) { syncOptions(); return; }
            view.radius = Number(e.detail.value) || 5;
            syncOptions();
            if (view.place && view.phase !== 'error') searchAround(view.place); else render();
        });
        $('#gymFilters').addEventListener('k:change', (e) => {
            const key = e.detail.value;
            setFilters(e.detail.on ? view.filters.concat(key) : view.filters.filter((x) => x !== key));
        });

        document.addEventListener('click', onDocumentClick);
        document.addEventListener('input', (e) => {
            if (e.target.id === 'gf-review-text') updateRateState();
        });
        document.addEventListener('keydown', onStarKeys);
        document.addEventListener('submit', onReplySubmit);

        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => { if (REAL) REAL.resize(); drawMap(); }, RESIZE_MS);
        });

        // Focus goes back to the row or pin that opened the sheet, even after a redraw.
        new MutationObserver(() => {
            const sheet = $('#gf-gym');
            if (sheet.classList.contains('is-on') || !returnTo) return;
            const target = $(returnTo);
            returnTo = null;
            if (target) target.focus({ preventScroll: true });
        }).observe($('#gf-gym'), { attributes: true, attributeFilter: ['class'] });
    }

    function onDocumentClick(e) {
        const el = e.target;
        if (!el.closest('.gf-search')) hideSuggest();
        let hit;
        if ((hit = el.closest('[data-gf-place]'))) { pickSuggestion(Number(hit.getAttribute('data-gf-place'))); return; }
        if ((hit = el.closest('[data-gym]'))) { openGym(hit.getAttribute('data-gym'), hit); return; }
        if ((hit = el.closest('[data-show]'))) { showOnMap(hit.getAttribute('data-show')); return; }
        if ((hit = el.closest('[data-unsave]'))) { unsave(hit.getAttribute('data-unsave')); return; }
        if ((hit = el.closest('[data-save]'))) { saveFromSheet(hit); return; }
        if ((hit = el.closest('[data-drop]'))) { const key = hit.getAttribute('data-drop'); setFilters(view.filters.filter((x) => x !== key)); return; }
        if (el.closest('[data-clear-filters]')) { setFilters([]); UI.toast(t('Filters cleared.')); return; }
        if ((hit = el.closest('[data-widen]'))) { view.radius = Number(hit.getAttribute('data-widen')); syncOptions(); searchAround(view.place); return; }
        if (el.closest('[data-retry]')) { retry(); return; }
        if ((hit = el.closest('.gf-star'))) { pickStar(Number(hit.getAttribute('data-star'))); return; }
        if (el.closest('[data-rate-save]')) { saveRating(); return; }
        if ((hit = el.closest('[data-like]'))) { toggleLike(hit); return; }
        if ((hit = el.closest('[data-replies]'))) toggleThread(hit);
    }

    function retry() {
        if (view.place) { searchAround(view.place); return; }
        view.banner = null;
        view.phase = 'start';
        runQuery();
    }

    async function unsave(id) {
        const row = favorites.find((f) => f.gym_osm_id === id);
        if (!row) return;
        const done = await toggleFavorite({ id, name: row.name, lat: Number(row.lat), lon: Number(row.lon), address: row.address }, true);
        if (!done) return;
        drawSaved();
        if (view.phase === 'results') { drawList(); drawMap(); }
        UI.toast(t('Removed') + ' ' + row.name + ' ' + t('from saved gyms') + '.');
    }

    async function saveFromSheet(btn) {
        const g = findGym(btn.getAttribute('data-save'));
        if (!g) return;
        const was = isSaved(g.id);
        btn.disabled = true;
        const done = await toggleFavorite(g, was);
        btn.disabled = false;
        if (!done) return;
        const now = isSaved(g.id);
        btn.setAttribute('aria-pressed', String(now));
        btn.classList.toggle('is-saved', now);
        btn.querySelector('span').textContent = t(now ? 'Saved' : 'Save gym');
        if (returnTo === null) returnTo = '#gymList [data-gym="' + cssId(g.id) + '"]';
        drawSaved();
        drawList();
        drawMap();
        UI.toast(now ? t('Saved') + ' ' + g.name + '.' : t('Removed') + ' ' + g.name + ' ' + t('from saved gyms') + '.');
    }

    /* ---------- the gym sheet (drawn by js/gym-finder-sheet.js) ---------- */
    function openGym(id, from) {
        const g = findGym(id);
        if (!g) return;
        const host = from && from.closest('#gymList, #gf-pins, #gf-leaflet');
        const attr = host && host.id === 'gf-leaflet' ? 'data-mk' : 'data-gym';
        returnTo = host ? '#' + host.id + ' [' + attr + '="' + cssId(id) + '"]' : null;
        openGymId = id;
        view.selected = id;
        $$('#gymList .gf-row').forEach((r) => r.classList.toggle('is-selected', r.getAttribute('data-gym') === id));
        // On the real map the gym is marked and brought into view behind the sheet.
        if (REAL && REAL.active) { drawMap(); REAL.focus(id); }
        $('#gf-gym-body').innerHTML = window.GymSheet.html(g);
        window.GymSheet.updateRateState();
        UI.openSheet('gf-gym');
        window.GymSheet.loadReviews(g).catch((error) => console.error('Could not load gym reviews:', error));
    }

    function pickStar(n) { window.GymSheet.pickStar(n); }
    function saveRating() { window.GymSheet.save(); }
    function updateRateState() { window.GymSheet.updateRateState(); }
    function onStarKeys(e) { window.GymSheet.onStarKeys(e); }
    function toggleLike(btn) { window.GymSheet.toggleLike(btn); }
    function toggleThread(btn) { window.GymSheet.toggleThread(btn); }
    function onReplySubmit(e) { window.GymSheet.onReplySubmit(e); }

    /* ---------- static icons, first draw ---------- */
    function paintIcons() {
        $('#gf-back').innerHTML = icon('caretLeft');
        $('#gf-opt-btn').innerHTML = icon('sliders') + '<span class="gf-opt-dot" aria-hidden="true"></span>';
        $('#gf-search-ic').outerHTML = icon('search');
        $('#gf-clear').innerHTML = icon('x');
        $('#gf-options-x').innerHTML = icon('x');
        $('#gymLocateButton').innerHTML = icon('target') + '<span>' + esc(t('Use my location')) + '</span>';
        $('#gf-locate-mini').innerHTML = icon('target');
        $('#gf-start-ic1').innerHTML = icon('clock');
        $('#gf-start-ic2').innerHTML = icon('star');
        $('#gf-start-ic3').innerHTML = icon('mapPin');
    }

    // What the sheet module needs from the page.
    window.GymPage = {
        view, t, esc, icon, dist, $, $$,
        findGym, isSaved,
        get openGymId() { return openGymId; },
        get currentUserId() { return currentUserId; },
        get ratings() { return ratingsMap; },
        db, LOGIN_URL, STARS_HINT, ALREADY_REVIEWED,
        fetchRatingsForGymIds,
        setRating(id, info) { ratingsMap = Object.assign({}, ratingsMap, { [id]: info }); },
        todayLine
    };

    // The real map replaces the drawn one once Leaflet and the first tile are in; if not, the drawn one stays.
    function startRealMap() {
        if (!REAL) return;
        REAL.start({
            host: $('#gf-map'),
            t,
            reduced: UI.reduced,
            onPick: (id, el) => openGym(id, el),
            onMode: (on) => {
                $('#gf-map').classList.toggle('is-real', on);
                $('.gf-hero').classList.toggle('has-real', on);
                drawMap();
            }
        }).then((ok) => { if (ok) drawMap(); })
            .catch((error) => console.error('Gym map could not start:', error));
    }

    async function boot() {
        paintIcons();
        const last = readStore(LAST_QUERY_KEY);
        if (last) $('#gymSearchInput').value = last;
        $('#gf-clear').hidden = !$('#gymSearchInput').value;
        syncOptions();
        render();
        wire();
        startRealMap();
        try {
            await ensureCurrentUserId();
            await loadFavorites();
        } catch (error) {
            console.error('Could not read the session or saved gyms:', error);
        }
        drawSaved();
    }

    boot();
})();
