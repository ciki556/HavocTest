/* Gym finder: the real map (Leaflet + OpenStreetMap tiles), drawn dark in the HAVOC look.
   window.HavocGymMap, used by js/gym-finder.js. Loaded right before it.

   Leaflet 1.9.4 comes from cdnjs with its SRI hashes, only once the page asks for it. The map
   lives inside #gf-map, over the drawn map, which stays underneath as the placeholder. If
   Leaflet or the tiles cannot load (offline, blocked), start() resolves false, everything it
   made is removed and the page keeps the drawn map. Tiles come from the standard OpenStreetMap
   address and only for what is on screen (no prefetch), as the tile usage policy asks. */
(function () {
    'use strict';

    const LEAFLET_JS = {
        href: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
        integrity: 'sha512-puJW3E/qXDqYp9IfhAI54BJEaWIfloJ7JWs7OeD5i6ruC9JZL1gERT1wjtwXFlh7CjE7ZJ+/vcRZRkIYIb6p4g=='
    };
    const LEAFLET_CSS = {
        href: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
        integrity: 'sha512-h9FcoyWjHcOcmEVkxOfTLnmZFWIH0iZhZT1H2TbOq55xssQGEJHEaIm+PgoUaZbRvQTNTluNOEfb1ZRy6D3BOw=='
    };
    const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    const OSM_COPYRIGHT = 'https://www.openstreetmap.org/copyright';
    const START_VIEW = { center: [50, 10], zoom: 3 };
    const MAX_ZOOM = 19;
    const GYM_ZOOM = 16;
    const PAN_MIN_ZOOM = 15;
    const FIT_MAX_ZOOM = 16;
    const FIT_PAD_PX = 36;
    const TILE_ERRORS_TO_GIVE_UP = 3;   // tile errors with not one tile loaded: the tile server is out of reach
    const TILE_WAIT_MS = 12000;          // nothing loaded in this long: treat it the same
    const MARKER_PX = 44;                // the tap target; the dot inside is drawn by css/havoc-gyms.css
    const YOU_PX = 28;
    const YOU_Z = 500;                   // over the gyms (it takes no taps), under the selected one
    const SELECTED_Z = 1000;

    let loading = null;
    let map = null;
    let host = null;
    let opts = null;
    let gymLayer = null;
    let youLayer = null;
    let markers = new Map();
    let lastFitKey = '';

    function addTag(tag, attrs) {
        const el = document.createElement(tag);
        Object.keys(attrs).forEach((key) => { el[key] = attrs[key]; });
        return el;
    }

    // One promise for the script and its stylesheet; a failure forgets itself so a later try loads again.
    function loadLeaflet() {
        if (loading) return loading;
        if (window.L && window.L.map) return Promise.resolve();
        const css = addTag('link', { rel: 'stylesheet', href: LEAFLET_CSS.href, integrity: LEAFLET_CSS.integrity, crossOrigin: 'anonymous', referrerPolicy: 'no-referrer' });
        const script = addTag('script', { src: LEAFLET_JS.href, integrity: LEAFLET_JS.integrity, crossOrigin: 'anonymous', referrerPolicy: 'no-referrer', async: true });
        loading = Promise.all([
            new Promise((resolve, reject) => {
                css.onload = resolve;
                css.onerror = () => reject(new Error('The Leaflet stylesheet could not be loaded.'));
            }),
            new Promise((resolve, reject) => {
                script.onload = () => (window.L && window.L.map ? resolve() : reject(new Error('Leaflet did not start.')));
                script.onerror = () => reject(new Error('Leaflet could not be loaded.'));
            })
        ]).catch((error) => {
            loading = null;
            css.remove();
            script.remove();
            throw error;
        });
        // Before the page's own stylesheet, so its .gf-map rules come after Leaflet's.
        const pageCss = document.querySelector('link[href*="havoc-gyms"]');
        document.head.insertBefore(css, pageCss || null);
        document.head.appendChild(script);
        return loading;
    }

    function reduced() { return !!(opts && opts.reduced && opts.reduced()); }

    // Resolves true once the first tile is on screen; false (and nothing left behind) when it never comes.
    function waitForTiles(tiles) {
        return new Promise((resolve) => {
            let errors = 0;
            const done = (ok) => {
                clearTimeout(timer);
                tiles.off('tileload', onLoad);
                tiles.off('tileerror', onError);
                resolve(ok);
            };
            const onLoad = () => done(true);
            const onError = () => { errors += 1; if (errors >= TILE_ERRORS_TO_GIVE_UP) done(false); };
            const timer = setTimeout(() => done(false), TILE_WAIT_MS);
            tiles.on('tileload', onLoad);
            tiles.on('tileerror', onError);
        });
    }

    function destroy() {
        if (map) map.remove();
        map = null;
        markers = new Map();
        lastFitKey = '';
        const box = document.getElementById('gf-leaflet');
        if (box) box.remove();
        if (opts && opts.onMode) opts.onMode(false);
    }

    /* start({ host, t, reduced, onPick(id, el), onMode(isReal) }) -> Promise<boolean> */
    async function start(options) {
        if (map) return true;
        opts = options;
        host = options.host;
        try {
            await loadLeaflet();
        } catch (error) {
            console.warn('Gym map: Leaflet failed to load, keeping the drawn map.', error);
            return false;
        }
        if (map) return true;
        const L = window.L;
        const t = options.t;
        const box = document.createElement('div');
        box.id = 'gf-leaflet';
        box.className = 'gf-leaflet';
        host.appendChild(box);
        // The frame takes its real-map size first, so Leaflet measures the right box.
        options.onMode(true);
        const still = reduced();
        map = L.map(box, {
            zoomControl: false,
            attributionControl: false,
            scrollWheelZoom: false,      // the mouse wheel scrolls the page, as everywhere else
            zoomAnimation: !still,
            fadeAnimation: !still,
            markerZoomAnimation: !still,
            worldCopyJump: true
        }).setView(START_VIEW.center, START_VIEW.zoom);
        L.control.zoom({ position: 'topright', zoomInTitle: t('Zoom in'), zoomOutTitle: t('Zoom out') }).addTo(map);
        L.control.attribution({ position: 'bottomright', prefix: false })
            .addAttribution('&copy; <a href="' + OSM_COPYRIGHT + '" target="_blank" rel="noopener noreferrer">' + escapeText(t('OpenStreetMap contributors')) + '</a>')
            .addTo(map);
        const tiles = L.tileLayer(TILE_URL, { maxZoom: MAX_ZOOM }).addTo(map);
        youLayer = L.layerGroup().addTo(map);
        gymLayer = L.layerGroup().addTo(map);

        const ok = await waitForTiles(tiles);
        if (!ok) {
            console.warn('Gym map: map tiles could not be loaded, keeping the drawn map.');
            destroy();
            return false;
        }
        return true;
    }

    function escapeText(text) {
        const span = document.createElement('span');
        span.textContent = String(text);
        return span.innerHTML;
    }

    function gymIcon(g, selected) {
        return window.L.divIcon({
            className: 'gf-mk is-' + g.status + (g.saved ? ' is-saved' : '') + (selected ? ' is-selected' : ''),
            html: '<span class="gf-mk-dot"></span>',
            iconSize: [MARKER_PX, MARKER_PX]
        });
    }

    function drawYou(place, radiusKm) {
        const L = window.L;
        youLayer.clearLayers();
        if (!place) return;
        L.circle([place.lat, place.lon], { radius: radiusKm * 1000, className: 'gf-mk-ring', interactive: false }).addTo(youLayer);
        if (!place.isUser) return;
        L.marker([place.lat, place.lon], {
            icon: L.divIcon({ className: 'gf-mk-you', html: '<span class="gf-mk-you-dot"></span>', iconSize: [YOU_PX, YOU_PX] }),
            interactive: false,
            keyboard: false,
            zIndexOffset: YOU_Z
        }).addTo(youLayer);
    }

    function drawGyms(gyms, selected) {
        const L = window.L;
        gymLayer.clearLayers();
        markers = new Map();
        gyms.forEach((g) => {
            const isSel = g.id === selected;
            const marker = L.marker([g.lat, g.lon], {
                icon: gymIcon(g, isSel),
                keyboard: true,
                riseOnHover: true,
                zIndexOffset: isSel ? SELECTED_Z : 0
            }).addTo(gymLayer);
            const el = marker.getElement();
            if (el) {
                el.setAttribute('role', 'button');
                el.setAttribute('aria-label', g.label);
                el.setAttribute('data-mk', g.id);
                el.removeAttribute('title');
            }
            if (isSel) {
                const tip = document.createElement('span');
                tip.textContent = g.name;
                tip.setAttribute('data-no-translate', '');
                marker.bindTooltip(tip, { permanent: true, direction: 'top', offset: [0, -14], className: 'gf-mk-tip' });
            }
            const pick = () => { if (opts && opts.onPick) opts.onPick(g.id, marker.getElement()); };
            marker.on('click', pick);
            // Leaflet 1.9 turns Enter into a 'keypress' on the marker, not a click: a role="button" takes Enter and Space.
            marker.on('keypress', (e) => {
                const key = e.originalEvent && e.originalEvent.key;
                if (key !== 'Enter' && key !== ' ') return;
                e.originalEvent.preventDefault();
                pick();
            });
            markers.set(g.id, marker);
        });
    }

    function placeBounds(place, radiusKm) {
        return window.L.latLng(place.lat, place.lon).toBounds(radiusKm * 2000);
    }

    function fitTo(place, gyms, radiusKm) {
        const L = window.L;
        const animate = !reduced();
        if (!gyms.length) {
            map.fitBounds(placeBounds(place, radiusKm), { animate });
            return;
        }
        const points = gyms.map((g) => [g.lat, g.lon]).concat([[place.lat, place.lon]]);
        map.fitBounds(L.latLngBounds(points), { padding: [FIT_PAD_PX, FIT_PAD_PX], maxZoom: FIT_MAX_ZOOM, animate });
    }

    /* update({ place, radiusKm, gyms: [{ id, name, lat, lon, status, saved, label }], selected, phase, fresh })
       fresh: new results came in, so the map fits them (or goes to the selected gym). */
    function update(state) {
        if (!map) return;
        const place = state.place;
        drawYou(place, state.radiusKm);
        drawGyms(state.phase === 'results' ? state.gyms : [], state.selected);
        if (!place) return;
        const key = place.lat + ',' + place.lon + ',' + state.radiusKm + ',' + state.phase;
        if (!state.fresh && key === lastFitKey) return;
        lastFitKey = key;
        if (state.phase === 'loading') {
            map.fitBounds(placeBounds(place, state.radiusKm), { animate: !reduced() });
            return;
        }
        if (state.phase !== 'results') return;
        const sel = state.selected && state.gyms.find((g) => g.id === state.selected);
        if (sel) map.setView([sel.lat, sel.lon], GYM_ZOOM, { animate: !reduced() });
        else fitTo(place, state.gyms, state.radiusKm);
    }

    // A row or saved gym was tapped: bring its marker into view (no fly, a plain pan or jump).
    function focus(id, zoom) {
        const marker = map && markers.get(id);
        if (!marker) return false;
        const z = zoom || Math.max(map.getZoom(), PAN_MIN_ZOOM);
        map.setView(marker.getLatLng(), z, { animate: !reduced() });
        return true;
    }

    function resize() { if (map) map.invalidateSize({ pan: false }); }

    window.HavocGymMap = {
        start,
        update,
        focus,
        resize,
        get active() { return !!map; }
    };
})();
