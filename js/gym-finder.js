// Marker colours follow the page theme (brotein.css tokens).
function themeColor(name, fallback) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
}

// Gym Finder: finds gyms around the user's location (or a searched place) using
// OpenStreetMap's free Nominatim search. No API keys; the location is only used in the
// browser to search and is never saved.
(function () {
    const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
    const NOMINATIM_MAX_RESULTS = 40;
    // Nominatim's usage policy allows at most one request per second.
    const MIN_REQUEST_GAP_MS = 1100;
    let lastRequestAt = 0;

    const db = window.broteinSupabase;
    const LAST_QUERY_KEY = 'brotein_last_gym_query';
    const UNIT_KEY = 'brotein_gym_unit';

    const statusEl = document.getElementById('gymStatus');
    const listEl = document.getElementById('gymList');
    const countEl = document.getElementById('gymCount');
    const radiusEl = document.getElementById('gymRadius');
    const searchForm = document.getElementById('gymSearchForm');
    const searchInput = document.getElementById('gymSearchInput');
    const locateButton = document.getElementById('gymLocateButton');
    const suggestionsEl = document.getElementById('gymSuggestions');
    const filtersEl = document.getElementById('gymFilters');
    const sortToggleEl = document.getElementById('gymSortToggle');
    const unitToggleEl = document.getElementById('gymUnitToggle');
    const mapSkeletonEl = document.getElementById('gymMapSkeleton');
    const favoritesSection = document.getElementById('gymFavorites');
    const favoritesListEl = document.getElementById('gymFavoritesList');

    let map = null;
    let resultsLayer = null;
    // Holds the single pin dropped when a favourite is opened on the map.
    let favoriteLayer = null;
    const markersByGymId = new Map();
    let lastSearch = null;
    let lastGyms = [];
    let sortMode = 'open';
    let unit = localStorage.getItem(UNIT_KEY) || 'km';
    const activeFilters = new Set();
    let currentUserId = null;
    let favoriteIds = new Set();

    function setStatus(message, type = '') {
        statusEl.textContent = message;
        statusEl.className = 'gym-status' + (type ? ` ${type}` : '');
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function setBusy(busy) {
        locateButton.disabled = busy;
        searchForm.querySelector('button').disabled = busy;
        radiusEl.disabled = busy;
    }

    // Leaflet (about 150 KB) is only needed once a search or a saved gym opens
    // the map, so it loads then instead of holding up the page. The service
    // worker keeps it after the first time.
    const LEAFLET_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
    const MAP_LOAD_ERROR = 'The map could not load. Check your connection and try again.';
    let leafletLoading = null;

    function loadLeaflet() {
        // The load in progress first: its script can be ready before its stylesheet.
        if (leafletLoading) return leafletLoading;
        if (window.L) return Promise.resolve();
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = LEAFLET_BASE + 'leaflet.min.css';
        css.crossOrigin = 'anonymous';
        const script = document.createElement('script');
        script.src = LEAFLET_BASE + 'leaflet.min.js';
        script.crossOrigin = 'anonymous';
        leafletLoading = Promise.all([
            // Without its stylesheet the map only looks off, so that never stops it.
            new Promise((resolve) => { css.onload = css.onerror = resolve; }),
            new Promise((resolve, reject) => {
                script.onload = () => (window.L ? resolve() : reject(new Error('Leaflet did not start.')));
                script.onerror = () => reject(new Error('Leaflet could not be loaded.'));
            })
        ]).catch((error) => {
            // Forget the failed try so the next search or tap loads it again.
            leafletLoading = null;
            css.remove();
            script.remove();
            throw error;
        });
        // Before the page's own <style>, so its #gymMap overrides still come after Leaflet's rules.
        document.head.insertBefore(css, document.head.querySelector(':scope > style'));
        document.head.appendChild(script);
        return leafletLoading;
    }

    // Resolves to false when Leaflet cannot be loaded; callers show why.
    async function initMap() {
        if (map) return true;
        try {
            await loadLeaflet();
        } catch (error) {
            console.error('Map failed to load:', error);
            return false;
        }
        // Two taps can wait on the same load; only the first builds the map.
        if (map) return true;
        map = L.map('gymMap', { scrollWheelZoom: false }).setView([50, 10], 4);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
        }).addTo(map);
        resultsLayer = L.layerGroup().addTo(map);
        favoriteLayer = L.layerGroup().addTo(map);
        return true;
    }

    function distanceKm(lat1, lon1, lat2, lon2) {
        const toRad = (deg) => deg * Math.PI / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function formatDistance(km) {
        if (unit === 'mi') {
            const miles = km * 0.621371;
            return miles < 0.1 ? `${Math.round(miles * 5280)} ft` : `${miles.toFixed(1)} mi`;
        }
        return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
    }

    function safeUrl(value) {
        if (!value) return null;
        const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
        try {
            const parsed = new URL(url);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
        } catch (error) {
            return null;
        }
    }

    async function nominatimSearch(params) {
        const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        lastRequestAt = Date.now();

        const response = await fetch(`${NOMINATIM_URL}?${new URLSearchParams({ format: 'jsonv2', ...params })}`, {
            headers: { 'Accept-Language': navigator.language || 'en' }
        });
        if (!response.ok) throw new Error(`Server responded ${response.status}`);
        return response.json();
    }

    function boxAround(lat, lon, radiusKm) {
        const dLat = radiusKm / 111;
        const dLon = radiusKm / (111 * Math.cos(lat * Math.PI / 180));
        return { west: lon - dLon, east: lon + dLon, north: lat + dLat, south: lat - dLat };
    }

    function gymsInBox(box) {
        return nominatimSearch({
            q: '[leisure=fitness_centre]',
            viewbox: `${box.west},${box.north},${box.east},${box.south}`,
            bounded: '1',
            limit: String(NOMINATIM_MAX_RESULTS),
            addressdetails: '1',
            extratags: '1'
        });
    }

    async function fetchGyms(lat, lon, radiusKm, onProgress) {
        const box = boxAround(lat, lon, radiusKm);
        let results = await gymsInBox(box);

        // Hit the result cap: search each quarter of the area too, so busy cities aren't cut short.
        if (results.length >= NOMINATIM_MAX_RESULTS) {
            const midLat = (box.north + box.south) / 2;
            const midLon = (box.west + box.east) / 2;
            const quarters = [
                { west: box.west, east: midLon, north: box.north, south: midLat },
                { west: midLon, east: box.east, north: box.north, south: midLat },
                { west: box.west, east: midLon, north: midLat, south: box.south },
                { west: midLon, east: box.east, north: midLat, south: box.south }
            ];
            for (let i = 0; i < quarters.length; i++) {
                if (onProgress) onProgress(i + 1, quarters.length);
                results = results.concat(await gymsInBox(quarters[i]));
            }
        }

        return results;
    }

    function buildAddress(address = {}) {
        const street = [address.road, address.house_number].filter(Boolean).join(' ');
        const city = address.city || address.town || address.village || address.suburb;
        return [street, city].filter(Boolean).join(', ');
    }

    const SPORT_LABELS = {
        fitness: 'Gym & fitness',
        weightlifting: 'Weightlifting',
        crossfit: 'CrossFit',
        bodybuilding: 'Bodybuilding',
        yoga: 'Yoga',
        pilates: 'Pilates',
        boxing: 'Boxing',
        martial_arts: 'Martial arts',
        kickboxing: 'Kickboxing',
        gymnastics: 'Gymnastics',
        climbing: 'Climbing',
        swimming: 'Swimming',
        dance: 'Dance',
        aerobics: 'Aerobics'
    };

    function isYes(value) {
        return ['yes', 'only', 'designated'].includes(String(value || '').toLowerCase());
    }

    // Turns the OpenStreetMap tags we get back into a short list of what the gym offers.
    // Only includes what's actually recorded; most gyms have little beyond their sport.
    function describeFeatures(tags) {
        const training = String(tags.sport || '')
            .split(';')
            .map((sport) => sport.trim())
            .filter(Boolean)
            .map((sport) => SPORT_LABELS[sport] || sport.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()));

        const has = [];
        const hasNot = [];
        const add = (condition, label) => { if (condition) has.push(label); };
        const addNot = (value, label) => { if (String(value || '').toLowerCase() === 'no') hasNot.push(label); };

        add(String(tags.opening_hours || '').trim() === '24/7', 'Open 24/7');
        add(isYes(tags.sauna), 'Sauna');
        addNot(tags.sauna, 'Sauna');
        add(isYes(tags.swimming_pool) || /(^|;)\s*swimming/.test(tags.sport || ''), 'Swimming pool');
        addNot(tags.swimming_pool, 'Swimming pool');
        add(isYes(tags.shower), 'Showers');
        add(isYes(tags.personal_trainer), 'Personal trainers');
        add(tags.female === 'only', 'Women only');
        add(isYes(tags.air_conditioning), 'Air conditioning');
        add(['wlan', 'wifi', 'yes'].includes(String(tags.internet_access || '').toLowerCase()), 'Wi-Fi');
        add(tags.wheelchair === 'yes', 'Wheelchair accessible');
        add(tags.wheelchair === 'limited', 'Limited wheelchair access');
        addNot(tags.wheelchair, 'Wheelchair access');
        add(isYes(tags.parking), 'Parking');
        add(isYes(tags['payment:credit_cards']) || isYes(tags['payment:debit_cards']) || isYes(tags['payment:contactless']), 'Card payments');
        add(String(tags.fee || '').toLowerCase() === 'no', 'Free entry');

        return { training, has, hasNot };
    }

    // Current wall-clock time at the searched place, as a Date whose local fields
    // (getDay/getHours) match that place. opening_hours.js reads those fields.
    function localNow(timeZone) {
        if (!timeZone) return new Date();
        try {
            const parts = {};
            new Intl.DateTimeFormat('en-US', {
                timeZone, hourCycle: 'h23',
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
            }).formatToParts(new Date()).forEach((part) => { parts[part.type] = part.value; });
            return new Date(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
        } catch (error) {
            return new Date();
        }
    }

    function timeZoneAt(lat, lon) {
        try {
            return typeof window.tzlookup === 'function' ? window.tzlookup(lat, lon) : null;
        } catch (error) {
            return null;
        }
    }

    function formatClock(date) {
        return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }

    // Reads the OpenStreetMap opening_hours value and works out today's hours and
    // whether the gym is open right now. status: 'open' | 'closed' | 'unknown'.
    function hoursToday(value, now, place) {
        const unknown = { status: 'unknown', text: 'Hours not listed' };
        if (!value || typeof window.opening_hours !== 'function') return unknown;

        try {
            const oh = new window.opening_hours(value, place);
            const dayStart = new Date(now);
            dayStart.setHours(0, 0, 0, 0);
            const dayEnd = new Date(dayStart);
            dayEnd.setDate(dayEnd.getDate() + 1);

            const intervals = oh.getOpenIntervals(dayStart, dayEnd).filter(([from, to]) => to > from);
            let text;
            if (!intervals.length) {
                text = 'Closed today';
            } else if (intervals.length === 1 && intervals[0][0] <= dayStart && intervals[0][1] >= dayEnd) {
                text = 'Open 24 hours today';
            } else {
                text = 'Today ' + intervals
                    .map(([from, to]) => `${formatClock(from)}–${to >= dayEnd ? '24:00' : formatClock(to)}`)
                    .join(', ');
            }

            const status = oh.getUnknown(now) ? 'unknown' : (oh.getState(now) ? 'open' : 'closed');
            return { status, text };
        } catch (error) {
            // Hours written in a way the parser doesn't understand.
            return { status: 'unknown', text: 'Hours: see details' };
        }
    }

    function toGym(result, originLat, originLon, now) {
        const lat = Number(result.lat);
        const lon = Number(result.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        const extra = result.extratags || {};
        return {
            id: `${result.osm_type}/${result.osm_id}`,
            name: result.name || extra.brand || 'Gym (no name listed)',
            lat,
            lon,
            distance: distanceKm(originLat, originLon, lat, lon),
            address: buildAddress(result.address),
            hours: extra.opening_hours || '',
            website: safeUrl(extra.website || extra['contact:website']),
            phone: extra.phone || extra['contact:phone'] || '',
            today: hoursToday(extra.opening_hours, now, {
                lat,
                lon,
                address: {
                    country_code: result.address?.country_code || '',
                    state: result.address?.state || ''
                }
            }),
            features: describeFeatures(extra),
            osmUrl: `https://www.openstreetmap.org/${result.osm_type}/${result.osm_id}`
        };
    }

    async function geocode(place) {
        const results = await nominatimSearch({ limit: '1', q: place });
        if (!results.length) return null;
        return { lat: Number(results[0].lat), lon: Number(results[0].lon), label: results[0].name || results[0].display_name.split(',')[0] };
    }

    function directionsUrl(gym) {
        return `https://www.google.com/maps/dir/?api=1&destination=${gym.lat},${gym.lon}`;
    }

    function popupContent(gym, ratingInfo, reviewRows = []) {
        const wrap = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = gym.name;
        wrap.appendChild(title);
        const rating = document.createElement('div');
        rating.textContent = ratingInfo && ratingInfo.count
            ? `Average rating ${Number(ratingInfo.avg).toFixed(1)} / 5 (${ratingInfo.count} ratings)`
            : 'No ratings yet';
        wrap.appendChild(rating);
        const otherReviews = reviewRows.filter((review) => !review.mine).slice(0, 2);
        otherReviews.forEach((review) => {
            const excerpt = document.createElement('div');
            const body = String(review.body || '');
            excerpt.textContent = `${review.name || review.username}: ${body.slice(0, 180)}${body.length > 180 ? '…' : ''}`;
            wrap.appendChild(excerpt);
        });
        if (reviewRows.length && !otherReviews.length) {
            const note = document.createElement('div');
            note.textContent = 'No other reviews yet.';
            wrap.appendChild(note);
        }
        const meta = document.createElement('div');
        meta.textContent = [formatDistance(gym.distance), gym.today.text, gym.address].filter(Boolean).join(' • ');
        wrap.appendChild(meta);
        const reviews = document.createElement('a');
        reviews.href = '#gym-reviews-' + encodeURIComponent(gym.id);
        reviews.textContent = 'Read reviews';
        reviews.addEventListener('click', (event) => {
            event.preventDefault();
            openGymReviews(gym.id);
        });
        wrap.appendChild(reviews);
        const link = document.createElement('a');
        link.href = directionsUrl(gym);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Directions';
        wrap.appendChild(link);
        return wrap;
    }

    const STARS_HINT = 'Pick a star rating to post your review.';

    function reviewCardHtml(review) {
        const id = escapeHtml(review.id);
        const gymId = escapeHtml(review.gym_osm_id);
        const rating = Number(review.rating) || 0;
        const stars = starSvg(13).repeat(Math.max(0, Math.min(5, rating)));
        const date = new Date(review.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        return '<article class="gym-review" data-review-id="' + id + '">' +
            '<div class="gym-review-head"><div><a class="gym-review-gym" href="#gym-reviews-' + encodeURIComponent(review.gym_osm_id) + '" data-open-gym-reviews="' + gymId + '">' + escapeHtml(review.gym_name) + '</a>' +
            '<span class="gym-review-author">' + escapeHtml(review.name || review.username) + ' · ' + escapeHtml(date) + '</span></div>' +
            '<span class="gym-review-stars" aria-label="' + rating + ' out of 5 stars">' + stars + '</span></div>' +
            '<p class="gym-review-body">' + escapeHtml(review.body) + '</p>' +
            '<div class="gym-review-actions"><button type="button" class="gym-review-action' + (review.liked_by_me ? ' is-liked' : '') + '" data-review-like="' + id + '" aria-pressed="' + Boolean(review.liked_by_me) + '">' +
            '<i class="ph ph-heart" aria-hidden="true"></i> Like <span data-review-like-count>' + (Number(review.like_count) || 0) + '</span></button>' +
            '<button type="button" class="gym-review-action" data-review-replies="' + id + '" aria-expanded="false"><i class="ph ph-chat-circle" aria-hidden="true"></i> Reply <span data-review-reply-count>' + (Number(review.reply_count) || 0) + '</span></button></div>' +
            '<div class="gym-review-thread" data-review-thread hidden><div class="gym-review-reply-list" data-review-reply-list></div>' +
            '<form class="gym-review-reply-form" data-review-reply-form data-review-id="' + id + '">' +
            '<input class="inp" type="text" maxlength="1000" placeholder="Write a reply" aria-label="Write a reply" required />' +
            '<button class="btn accent" type="submit" aria-label="Send reply" title="Send reply"><i class="ph ph-paper-plane-right" aria-hidden="true"></i></button></form>' +
            '<p class="gym-review-reply-status" data-review-reply-status aria-live="polite"></p></div></article>';
    }

    async function loadGymReviews(gymId, item) {
        const panel = item.querySelector('.gym-reviews');
        const list = panel.querySelector('.gym-review-list');
        panel.dataset.loading = 'true';
        const { data, error } = await db.rpc('gym_reviews_for_gym', { p_gym_osm_id: gymId });
        if (error) {
            delete panel.dataset.loading;
            list.textContent = 'Reviews could not be loaded.';
            console.error('Could not load gym reviews:', error.message);
            return null;
        }

        const reviews = data || [];
        delete panel.dataset.loading;
        item._gymReviewRows = reviews;
        panel.querySelector('summary').textContent = `Reviews (${reviews.length})`;
        list.innerHTML = reviews.map(reviewCardHtml).join('') || '<p class="gym-review-empty">No written reviews yet.</p>';
        panel.dataset.loaded = 'true';

        const ownReview = reviews.find((review) => review.mine);
        const input = item.querySelector('.gym-review-input');
        if (ownReview) {
            input.value = ownReview.body;
            input.disabled = true;
            item.querySelector('.save-rating-btn').hidden = true;
            // Their review is in the list below, so there is nothing more to write.
            item.querySelector('.gym-review-btn').hidden = true;
            const status = item.querySelector('.gym-review-status');
            if (status.textContent !== 'Review posted.') {
                status.textContent = 'You have already reviewed this gym.';
                status.classList.remove('is-success');
                status.classList.add('is-info');
            }
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return reviews;
    }

    async function loadGymReviewReplies(reviewId, card) {
        const { data, error } = await db.rpc('gym_review_replies', { p_review_id: Number(reviewId) });
        const list = card.querySelector('[data-review-reply-list]');
        const status = card.querySelector('[data-review-reply-status]');
        if (error) {
            status.textContent = error.message;
            return false;
        }
        status.textContent = '';
        list.innerHTML = (data || []).map((reply) => '<div class="gym-review-reply"><b>' + escapeHtml(reply.name || reply.username) + '</b><p>' + escapeHtml(reply.body) + '</p></div>').join('') || '<p class="gym-review-empty">No replies yet.</p>';
        card.querySelector('[data-review-thread]').dataset.loaded = 'true';
        return true;
    }

    async function openGymReviews(gymId) {
        const item = Array.from(listEl.querySelectorAll('.gym-item')).find((candidate) => candidate.dataset.gymId === gymId);
        if (!item) return;
        const panel = item.querySelector('.gym-reviews');
        panel.open = true;
        const reviews = panel.dataset.loaded === 'true' ? (item._gymReviewRows || []) : await loadGymReviews(gymId, item);
        const marker = markersByGymId.get(gymId);
        if (marker && map) {
            const gym = lastGyms.find((candidate) => candidate.id === gymId);
            marker.setPopupContent(popupContent(gym, item._ratingInfo, reviews || []));
            map.setView(marker.getLatLng(), 16);
            marker.openPopup();
            highlightListItem(gymId);
        }
        panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // Opens a saved gym on the map: its own marker if it is in the current
    // results, otherwise a pin dropped just for it.
    async function showFavoriteOnMap(favorite) {
        if (!await initMap()) {
            setStatus(MAP_LOAD_ERROR, 'error');
            return;
        }

        const lat = Number(favorite.lat);
        const lon = Number(favorite.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

        document.getElementById('gymResults').hidden = false;
        map.invalidateSize();

        const existing = markersByGymId.get(favorite.gym_osm_id);
        if (existing) {
            favoriteLayer.clearLayers();
            map.setView(existing.getLatLng(), 16);
            existing.openPopup();
            highlightListItem(favorite.gym_osm_id);
        } else {
            favoriteLayer.clearLayers();
            const marker = L.circleMarker([lat, lon], {
                radius: 9,
                color: '#ffffff',
                weight: 2,
                fillColor: '#ec3b73',
                fillOpacity: 0.95
            }).addTo(favoriteLayer);
            marker.bindPopup(favoritePopupContent(favorite));
            map.setView([lat, lon], 16);
            marker.openPopup();
        }

        document.getElementById('gymMap').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function favoritePopupContent(favorite) {
        const wrap = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = favorite.name;
        wrap.appendChild(title);
        if (favorite.address) {
            const meta = document.createElement('div');
            meta.textContent = favorite.address;
            wrap.appendChild(meta);
        }
        const link = document.createElement('a');
        link.href = directionsUrl({ lat: favorite.lat, lon: favorite.lon });
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Directions';
        wrap.appendChild(link);
        return wrap;
    }

    function chipList(labels, className) {
        const list = document.createElement('ul');
        list.className = `gym-chips ${className}`;
        labels.forEach((label) => {
            const chip = document.createElement('li');
            chip.textContent = label;
            list.appendChild(chip);
        });
        return list;
    }

    function buildFeaturesMenu(gym) {
        const { training, has, hasNot } = gym.features;
        const total = training.length + has.length;

        const menu = document.createElement('details');
        menu.className = 'gym-extras';

        const summary = document.createElement('summary');
        summary.textContent = total ? `What's here (${total})` : "What's here";
        menu.appendChild(summary);

        const body = document.createElement('div');
        body.className = 'gym-extras-body';

        const section = (title, labels, className) => {
            if (!labels.length) return;
            const heading = document.createElement('p');
            heading.className = 'gym-extras-title';
            heading.textContent = title;
            body.append(heading, chipList(labels, className));
        };

        section('Training', training, '');
        section('Services & facilities', has, 'is-yes');
        section('Not available', hasNot, 'is-no');

        if (!total && !hasNot.length) {
            const empty = document.createElement('p');
            empty.className = 'gym-extras-empty';
            empty.textContent = 'No extra services recorded for this gym yet.';
            body.appendChild(empty);
        }

        const note = document.createElement('p');
        note.className = 'gym-extras-note';
        note.append('Info comes from OpenStreetMap and may be incomplete. Know this gym? ');
        const edit = document.createElement('a');
        edit.href = gym.osmUrl;
        edit.target = '_blank';
        edit.rel = 'noopener noreferrer';
        edit.textContent = 'Add details on OpenStreetMap';
        note.appendChild(edit);
        body.appendChild(note);

        menu.appendChild(body);
        return menu;
    }

    function starSvg() {
        return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.9 6.4.6-4.8 4.3 1.4 6.3L12 17.6 6.4 20.6l1.4-6.3-4.8-4.3 6.4-.6L12 3.5Z"/></svg>';
    }

    const FILTER_LABELS = {
        open24: 'Open 24/7',
        sauna: 'Sauna',
        pool: 'Swimming pool',
        women: 'Women only',
        wheelchair: 'Wheelchair accessible',
        showers: 'Showers'
    };

    function gymMatchesFilters(gym) {
        if (!activeFilters.size) return true;
        return [...activeFilters].every((key) => gym.features.has.includes(FILTER_LABELS[key]));
    }

    function sortGyms(gyms) {
        const statusOrder = { open: 0, unknown: 1, closed: 2 };
        return gyms.slice().sort((a, b) => {
            if (sortMode === 'distance') return a.distance - b.distance;
            return (statusOrder[a.today.status] - statusOrder[b.today.status]) || (a.distance - b.distance);
        });
    }

    // Re-filters and re-sorts the last fetched results without hitting the network again.
    function applyFiltersAndSort() {
        const filtered = sortGyms(lastGyms.filter(gymMatchesFilters));
        renderResults(filtered, lastSearch);
        return filtered;
    }

    function highlightListItem(id) {
        listEl.querySelectorAll('.gym-item').forEach((el) => el.classList.remove('is-highlighted'));
        const el = listEl.querySelector(`[data-gym-id="${id}"]`);
        if (el) el.classList.add('is-highlighted');
    }

    function appendRetryButton(afterEl) {
        const radiusValues = ['2', '5', '10', '20'];
        const idx = radiusValues.indexOf(radiusEl.value);
        if (idx === -1 || idx >= radiusValues.length - 1) return;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'gym-retry-btn';
        retry.textContent = `Search within ${radiusValues[idx + 1]} km`;
        retry.addEventListener('click', () => {
            radiusEl.value = radiusValues[idx + 1];
            if (lastSearch) searchAround(lastSearch);
        });
        afterEl.appendChild(document.createElement('br'));
        afterEl.appendChild(retry);
    }

    function renderSkeleton() {
        listEl.innerHTML = '';
        for (let i = 0; i < 4; i++) {
            const skeleton = document.createElement('li');
            skeleton.className = 'gym-skeleton';
            listEl.appendChild(skeleton);
        }
        countEl.textContent = '';
        if (mapSkeletonEl) mapSkeletonEl.hidden = false;
    }

    // ---- Favorite gyms (signed-in accounts only) ----
    async function initFavorites() {
        if (!db) return;
        const userId = await ensureCurrentUserId();
        if (!userId) return;

        const { data, error } = await db.from('favorite_gyms').select('*').eq('user_id', userId);
        if (error) {
            console.error('Could not load favorite gyms:', error.message);
            return;
        }
        favoriteIds = new Set((data || []).map((row) => row.gym_osm_id));
        renderFavoritesSection(data || []);
    }

    function renderFavoritesSection(rows) {
        if (!favoritesSection || !favoritesListEl) return;
        if (!rows.length) {
            favoritesSection.hidden = true;
            return;
        }
        favoritesSection.hidden = false;
        favoritesListEl.innerHTML = '';

        rows.forEach((row) => {
            const item = document.createElement('li');
            item.className = 'gym-item is-clickable';
            item.title = `Show ${row.name} on the map`;
            // The whole card opens the gym; the star is handled on its own below.
            item.addEventListener('click', function () {
                showFavoriteOnMap(row);
            });

            const head = document.createElement('div');
            head.className = 'gym-item-head';

            const name = document.createElement('button');
            name.type = 'button';
            name.className = 'gym-name';
            name.textContent = row.name;
            // Same action from the keyboard, without the card handler firing twice.
            name.addEventListener('click', function (event) {
                event.stopPropagation();
                showFavoriteOnMap(row);
            });

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'gym-favorite-btn is-favorite';
            remove.innerHTML = starSvg();
            remove.title = 'Remove from favorites';
            remove.addEventListener('click', async function (event) {
                event.stopPropagation();
                await toggleFavorite({ id: row.gym_osm_id, name: row.name, lat: Number(row.lat), lon: Number(row.lon), address: row.address }, true);
            });

            head.append(name, remove);
            item.appendChild(head);

            if (row.address) {
                const addr = document.createElement('p');
                addr.className = 'gym-meta';
                addr.textContent = row.address;
                item.appendChild(addr);
            }

            favoritesListEl.appendChild(item);
        });
    }

    async function refreshFavoritesList() {
        if (!currentUserId) return;
        const { data, error } = await db.from('favorite_gyms').select('*').eq('user_id', currentUserId);
        if (error) {
            console.error('Could not refresh favorite gyms:', error.message);
            return;
        }
        renderFavoritesSection(data || []);
    }

    async function toggleFavorite(gym, isCurrentlyFavorite) {
        if (!currentUserId) {
            setStatus('Log in to save favorite gyms.', 'error');
            return;
        }

        if (isCurrentlyFavorite) {
            favoriteIds.delete(gym.id);
            const { error } = await db.from('favorite_gyms').delete().eq('user_id', currentUserId).eq('gym_osm_id', gym.id);
            if (error) console.error('Could not remove favorite gym:', error.message);
        } else {
            favoriteIds.add(gym.id);
            const { error } = await db.from('favorite_gyms').upsert({
                user_id: currentUserId,
                gym_osm_id: gym.id,
                name: gym.name,
                lat: gym.lat,
                lon: gym.lon,
                address: gym.address || null
            }, { onConflict: 'user_id,gym_osm_id' });
            if (error) console.error('Could not save favorite gym:', error.message);
        }

        await refreshFavoritesList();
    }

    // ---- Ratings support ----
    async function ensureCurrentUserId() {
        if (!db || currentUserId) return currentUserId;
        const { data: { session } } = await db.auth.getSession();
        currentUserId = session?.user?.id || null;
        return currentUserId;
    }

    async function fetchRatingsForGymIds(gymIds = []) {
        if (!db || !gymIds.length) return {};
        const userId = await ensureCurrentUserId();
        const { data, error } = await db
            .from('gym_ratings')
            .select('gym_osm_id, rating, user_id')
            .in('gym_osm_id', gymIds);
        if (error) {
            console.error('Could not load ratings:', error.message);
            return {};
        }
        const agg = {};
        (data || []).forEach((r) => {
            const id = r.gym_osm_id;
            if (!agg[id]) agg[id] = { sum: 0, count: 0, avg: 0, byUser: null };
            agg[id].sum += Number(r.rating);
            agg[id].count += 1;
            if (userId && r.user_id === userId) agg[id].byUser = Number(r.rating);
        });
        Object.keys(agg).forEach((id) => agg[id].avg = agg[id].sum / agg[id].count);
        return agg;
    }

    async function submitRating(gymId, rating) {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) { alert('Log in to rate gyms'); return; }
        const uid = session.user.id;

        // disable buttons immediately to avoid double-clicks
        const btns = document.querySelectorAll(`[data-gym="${gymId}"]`);
        btns.forEach(b => { b.disabled = true; b.classList.add('disabled'); });

        try {
            const payload = { gym_osm_id: gymId, user_id: uid, rating: Number(rating) };
            // server side uniqueness must exist (gym_osm_id,user_id unique)
            const { error } = await db.from('gym_ratings').upsert(payload, { onConflict: 'gym_osm_id,user_id' });
            if (error) throw error;

            // re-fetch rating for this gym and update UI
            const refresh = await fetchRatingsForGymIds([gymId]);
            const info = refresh[gymId] || { avg: null, count: 0, user_rating: Number(rating) };
            applyRatingUiState(gymId, info);
        } catch (err) {
            console.error('Could not save rating', err);
            alert('Could not save rating. Try again.');
            // re-enable on failure
            btns.forEach(b => { b.disabled = false; b.classList.remove('disabled'); });
        }
    }

    // Helpers for rating UI (paste into top-level of gym-finder.js)
function starSvg(size = 18) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="M12 .587l3.668 7.431 8.2 1.192-5.934 5.788 1.402 8.168L12 18.896l-7.336 3.27 1.402-8.168L.132 9.21l8.2-1.192L12 .587z" fill="currentColor"/></svg>`;
}

async function fetchRatingsForGymIds(gymIds = []) {
  if (!window.broteinSupabase || !gymIds?.length) return {};
  try {
    const { data: sessionData } = await window.broteinSupabase.auth.getSession();
    const userId = sessionData?.session?.user?.id ?? null;
    const { data, error } = await window.broteinSupabase
      .from('gym_ratings')
      .select('gym_osm_id,rating,user_id')
      .in('gym_osm_id', gymIds);
    if (error) { console.error('fetchRatingsForGymIds', error); return {}; }
    const map = {};
    for (const row of data) {
      const id = row.gym_osm_id;
            if (!map[id]) map[id] = { sum: 0, count: 0, byUser: null, user_rating: null };
      map[id].sum += row.rating;
      map[id].count += 1;
            if (userId && row.user_id === userId) {
                map[id].byUser = row.rating;
                map[id].user_rating = row.rating;
            }
    }
    Object.keys(map).forEach(id => {
      map[id].avg = +(map[id].sum / map[id].count).toFixed(1);
    });
    return map;
  } catch (err) {
    console.error(err);
    return {};
  }
}

async function submitRating(gymId, rating, container) {
  if (!window.broteinSupabase) return;
  const { data: sessionData } = await window.broteinSupabase.auth.getSession();
  const userId = sessionData?.session?.user?.id;
  if (!userId) { window.location.href = '/html/login.html'; return; }
  try {
    const payload = { gym_osm_id: gymId, user_id: userId, rating: rating };
    const { error } = await window.broteinSupabase
      .from('gym_ratings')
      .upsert(payload, { onConflict: 'gym_osm_id,user_id' });
    if (error) throw error;
    const ratings = await fetchRatingsForGymIds([gymId]);
    applyRatingUiStateForFinder(gymId, ratings[gymId], container);
    await window.BroteinXP?.claim();
  } catch (err) {
    console.error('submitRating', err);
    alert('Failed to save rating. Try again.');
  }
}

function applyRatingUiStateForFinder(gymId, info = {}, containerOverride) {
  const container = containerOverride || document.querySelector(`.gym-item[data-gym-id="${gymId}"]`);
  if (!container) return;
  const stars = container.querySelectorAll('.gym-rating .star');
  const avgEl = container.querySelector('.gym-rating .avg');
  const saveBtn = container.querySelector('.save-rating-btn');
  const userRated = info?.user_rating != null;

  avgEl.textContent = `${info?.avg ?? '0'} / 5 (${info?.count ?? 0})`;

  // Clear all
  stars.forEach(s => s.classList.remove('filled', 'disabled'));
  if (userRated) {
    // Show user's rating as filled and disable further changes
    stars.forEach(s => {
      const v = Number(s.dataset.value);
      if (v <= info.user_rating) s.classList.add('filled');
      s.classList.add('disabled');
    });
    if (saveBtn) saveBtn.hidden = true;
  } else {
    // If user hasn't rated, show selection state (if any) else default
    const selected = Number(container.dataset.selectedRating) || 0;
    stars.forEach(s => {
      const v = Number(s.dataset.value);
      s.classList.toggle('filled', v <= selected);
    });
    if (saveBtn) saveBtn.hidden = selected === 0;
  }
}

function wireRatingInteractionsInFinder(container) {
  // container: .gym-item element
  if (!container) return;
  const gymId = container.dataset.gymId || container.getAttribute('data-gym-id');
  const stars = container.querySelectorAll('.gym-rating .star');
  const saveBtn = container.querySelector('.save-rating-btn');

  // Star click (select, but don't save)
  stars.forEach(s => {
    s.onclick = (e) => {
      if (s.classList.contains('disabled')) return;
      const val = Number(s.dataset.value);
      container.dataset.selectedRating = container.dataset.selectedRating == String(val) ? '0' : String(val);
      applyRatingUiStateForFinder(gymId, {}, container);
    };
  });

  if (saveBtn) {
    saveBtn.onclick = (e) => {
      e.preventDefault();
      const val = Number(container.dataset.selectedRating || 0);
      if (!val) return;
      submitRating(gymId, val, container);
    };
  }
}

// Usage: inside your renderResults (where each .gym-item is created) include the rating markup
// Example snippet to insert into each gym item's HTML when rendering:
const ratingMarkup = (gym) => `
  <div class="gym-rating" data-gym-id="${gym.osm_id}">
    <div class="stars" role="radiogroup" aria-label="Rate this gym">
      <button type="button" class="star" data-value="1" aria-label="1 star">${starSvg(16)}</button>
      <button type="button" class="star" data-value="2" aria-label="2 stars">${starSvg(16)}</button>
      <button type="button" class="star" data-value="3" aria-label="3 stars">${starSvg(16)}</button>
      <button type="button" class="star" data-value="4" aria-label="4 stars">${starSvg(16)}</button>
      <button type="button" class="star" data-value="5" aria-label="5 stars">${starSvg(16)}</button>
    </div>
    <span class="avg">No ratings yet</span>
    <button type="button" class="save-rating-btn" hidden>Save</button>
  </div>
`;

// After you render the list, run this to fetch & apply ratings and wire interactions:
async function refreshAndWireRatingsForRenderedList() {
  const gymEls = Array.from(document.querySelectorAll('.gym-item[data-gym-id]'));
  const ids = gymEls.map(el => el.getAttribute('data-gym-id'));
  if (!ids.length) return;
  const ratings = await fetchRatingsForGymIds(ids);
  gymEls.forEach(el => {
    const id = el.getAttribute('data-gym-id');
    applyRatingUiStateForFinder(id, ratings[id] || {}, el);
    wireRatingInteractionsInFinder(el);
  });
}

    // update rating UI for a single gym element group (for profile/favorites)
    function applyRatingUiState(gymId, ratingInfo = { avg: null, count: 0, user_rating: null }) {
        // update avg text if present
        const avgEl = document.querySelector(`[data-gym-avg="${gymId}"]`);
        if (avgEl) avgEl.textContent = ratingInfo.avg ? `${ratingInfo.avg} / 5 (${ratingInfo.count})` : 'No ratings yet';

        // update any star buttons (gym-finder results & profile favorites use data attributes)
        const starButtons = document.querySelectorAll(`[data-gym="${gymId}"]`);
        starButtons.forEach(btn => {
            const val = Number(btn.dataset.value);
            if (ratingInfo.user_rating) {
                btn.disabled = true;
                btn.classList.add('disabled');
                btn.classList.toggle('filled', val <= ratingInfo.user_rating);
                btn.title = `You rated ${ratingInfo.user_rating} / 5`;
            } else {
                btn.disabled = false;
                btn.classList.remove('disabled');
                btn.classList.toggle('filled', ratingInfo.avg ? val <= Math.round(ratingInfo.avg) : false);
                btn.title = `Rate ${val}`;
            }
        });

        // optional small "you rated" note element
        const note = document.querySelector(`[data-gym-note="${gymId}"]`);
        if (note) {
            note.textContent = ratingInfo.user_rating ? `You rated ${ratingInfo.user_rating}/5` : '';
        }
    }

    // ---- Render results (now async to batch-fetch ratings) ----
    async function renderResults(gyms, origin) {
        if (mapSkeletonEl) mapSkeletonEl.hidden = true;
        listEl.innerHTML = '';
        resultsLayer.clearLayers();
        markersByGymId.clear();

        L.circleMarker([origin.lat, origin.lon], {
            radius: 8, color: themeColor('--surface', '#fafafa'), weight: 3, fillColor: themeColor('--ink', '#15161a'), fillOpacity: 1
        }).bindPopup(origin.isUser ? 'You are here' : origin.label).addTo(resultsLayer);

        if (activeFilters.size && lastGyms.length) {
            countEl.textContent = `${gyms.length} of ${lastGyms.length} gym${lastGyms.length === 1 ? '' : 's'} match your filters`;
        } else {
            countEl.textContent = gyms.length ? `${gyms.length} gym${gyms.length === 1 ? '' : 's'} found` : '';
        }

        if (!gyms.length) {
            map.setView([origin.lat, origin.lon], 13);
            const empty = document.createElement('li');
            empty.className = 'gym-empty';
            if (lastGyms.length && activeFilters.size) {
                empty.textContent = 'No gyms match your filters. Try clearing some.';
            } else {
                empty.textContent = 'No gyms found in this area. Try a bigger radius.';
                appendRetryButton(empty);
            }
            listEl.appendChild(empty);
            return;
        }

        // Batch fetch ratings for all visible gyms
        const gymIds = gyms.map(g => g.id);
        const ratingsMap = await fetchRatingsForGymIds(gymIds);

        const bounds = [[origin.lat, origin.lon]];

        gyms.forEach((gym) => {
            const isClosed = gym.today.status === 'closed';
            const marker = L.circleMarker([gym.lat, gym.lon], {
                radius: 8,
                color: isClosed ? themeColor('--ink-3', '#777a83') : themeColor('--accent-strong', '#a3c52c'),
                weight: 2,
                fillColor: isClosed ? themeColor('--line-2', '#cfcfc8') : themeColor('--accent', '#b7d83a'),
                fillOpacity: isClosed ? 0.7 : 0.95
            }).bindPopup(popupContent(gym, ratingsMap[gym.id])).addTo(resultsLayer);
            marker.on('click', () => highlightListItem(gym.id));
            markersByGymId.set(gym.id, marker);
            bounds.push([gym.lat, gym.lon]);

            const item = document.createElement('li');
            item.className = 'gym-item';
            item.dataset.gymId = gym.id;
            item._ratingInfo = ratingsMap[gym.id];

            const head = document.createElement('div');
            head.className = 'gym-item-head';

            const nameRow = document.createElement('div');
            nameRow.className = 'gym-name-row';
            const name = document.createElement('button');
            name.type = 'button';
            name.className = 'gym-name';
            name.textContent = gym.name;
            name.addEventListener('click', function () {
                map.setView([gym.lat, gym.lon], 16);
                marker.openPopup();
                document.getElementById('gymMap').scrollIntoView({ behavior: 'smooth', block: 'center' });
            });

            const isFav = favoriteIds.has(gym.id);
            const favBtn = document.createElement('button');
            favBtn.type = 'button';
            favBtn.className = 'gym-favorite-btn' + (isFav ? ' is-favorite' : '');
            favBtn.innerHTML = starSvg();
            favBtn.title = isFav ? 'Remove from favorites' : 'Save to favorites';
            favBtn.addEventListener('click', async function () {
                const currentlyFav = favoriteIds.has(gym.id);
                await toggleFavorite(gym, currentlyFav);
                favBtn.classList.toggle('is-favorite', !currentlyFav);
                favBtn.title = !currentlyFav ? 'Remove from favorites' : 'Save to favorites';
            });

            nameRow.append(name, favBtn);

            const side = document.createElement('div');
            side.className = 'gym-side';
            const distance = document.createElement('span');
            distance.className = 'gym-distance';
            distance.textContent = formatDistance(gym.distance);
            side.appendChild(distance);
            if (gym.today.status !== 'unknown') {
                const state = document.createElement('span');
                state.className = `gym-state is-${gym.today.status}`;
                state.textContent = gym.today.status === 'open' ? 'Open now' : 'Closed now';
                side.appendChild(state);
            }
            const today = document.createElement('span');
            today.className = 'gym-today';
            today.textContent = gym.today.text;
            side.appendChild(today);
            head.append(nameRow, side);
            item.appendChild(head);

            [gym.address, gym.hours && `Hours: ${gym.hours}`, gym.phone && `Phone: ${gym.phone}`]
                .filter(Boolean)
                .forEach((text) => {
                    const line = document.createElement('p');
                    line.className = 'gym-meta';
                    line.textContent = text;
                    item.appendChild(line);
                });

            item.appendChild(buildFeaturesMenu(gym));

            const links = document.createElement('div');
            links.className = 'gym-links';
            const directions = document.createElement('a');
            directions.href = directionsUrl(gym);
            directions.target = '_blank';
            directions.rel = 'noopener noreferrer';
            directions.textContent = 'Directions';
            links.appendChild(directions);
            if (gym.website) {
                const site = document.createElement('a');
                site.href = gym.website;
                site.target = '_blank';
                site.rel = 'noopener noreferrer';
                site.textContent = 'Website';
                links.appendChild(site);
            }
            item.appendChild(links);

            // Rating UI (SVG stars, styled via CSS)
            const ratingWrap = document.createElement('div');
            ratingWrap.className = 'gym-rating';
            ratingWrap.dataset.gymId = gym.id;
            ratingWrap.innerHTML = `
                <div class="stars" role="radiogroup" aria-label="Rate this gym">
                  <button type="button" class="star" data-value="1" aria-label="1 star">${starSvg(16)}</button>
                  <button type="button" class="star" data-value="2" aria-label="2 stars">${starSvg(16)}</button>
                  <button type="button" class="star" data-value="3" aria-label="3 stars">${starSvg(16)}</button>
                  <button type="button" class="star" data-value="4" aria-label="4 stars">${starSvg(16)}</button>
                  <button type="button" class="star" data-value="5" aria-label="5 stars">${starSvg(16)}</button>
                </div>
                <span class="avg">No ratings yet</span>
                <button type="button" class="gym-review-btn"><i class="ph ph-pencil-simple" aria-hidden="true"></i> Write a review</button>
                <button type="button" class="save-rating-btn" hidden>Save rating</button>
            `;
            item.appendChild(ratingWrap);

            const avgEl = ratingWrap.querySelector('.avg');
            const starButtons = ratingWrap.querySelectorAll('.star');
            const saveBtn = ratingWrap.querySelector('.save-rating-btn');
            const reviewBtn = ratingWrap.querySelector('.gym-review-btn');
            // The box stays out of the way until someone wants to write.
            const reviewInput = document.createElement('textarea');
            reviewInput.className = 'inp gym-review-input';
            reviewInput.rows = 3;
            reviewInput.maxLength = 2000;
            reviewInput.placeholder = 'What is this gym like?';
            reviewInput.setAttribute('aria-label', `Write a review for ${gym.name}`);
            reviewInput.hidden = true;
            item.appendChild(reviewInput);

            reviewBtn.addEventListener('click', () => {
                if (!currentUserId) {
                    window.location.href = '/html/login.html';
                    return;
                }
                reviewBtn.hidden = true;
                reviewInput.hidden = false;
                reviewInput.focus();
                updateReviewSaveState();
            });

            const reviewStatus = document.createElement('p');
            reviewStatus.className = 'gym-review-status';
            reviewStatus.setAttribute('aria-live', 'polite');
            item.appendChild(reviewStatus);

            const reviewsPanel = document.createElement('details');
            reviewsPanel.className = 'gym-reviews';
            reviewsPanel.id = 'gym-reviews-' + encodeURIComponent(gym.id);
            reviewsPanel.innerHTML = '<summary>Reviews</summary><div class="gym-review-list"></div>';
            reviewsPanel.addEventListener('toggle', () => {
                if (reviewsPanel.open && reviewsPanel.dataset.loaded !== 'true' && reviewsPanel.dataset.loading !== 'true') loadGymReviews(gym.id, item);
            });
            item.appendChild(reviewsPanel);

            let ratingInfo = ratingsMap[gym.id];
            if (ratingInfo && ratingInfo.avg != null) {
                avgEl.textContent = `${Number(ratingInfo.avg).toFixed(1)} / 5 (${ratingInfo.count})`;
                if (ratingInfo.byUser != null) {
                    starButtons.forEach((b) => b.classList.toggle('filled', Number(b.dataset.value) <= Number(ratingInfo.byUser)));
                    starButtons.forEach((b) => b.classList.add('disabled'));
                    saveBtn.hidden = true;
                }
            } else {
                avgEl.textContent = 'No ratings';
            }

            function updateReviewSaveState() {
                const hasSavedRating = ratingInfo && ratingInfo.byUser != null;
                const hasRating = hasSavedRating || Number(ratingWrap.dataset.selected || 0) > 0;
                saveBtn.hidden = reviewInput.disabled || !currentUserId || !hasRating || (hasSavedRating && !reviewInput.value.trim());
                saveBtn.textContent = hasSavedRating
                    ? 'Save review'
                    : (reviewInput.value.trim() ? 'Save rating & review' : 'Save rating');
                // Text without stars cannot be posted, so say what is missing.
                const needsStars = !reviewInput.hidden && reviewInput.value.trim() && !hasRating;
                if (needsStars) {
                    reviewStatus.textContent = STARS_HINT;
                    reviewStatus.className = 'gym-review-status is-info';
                } else if (reviewStatus.textContent === STARS_HINT) {
                    reviewStatus.textContent = '';
                    reviewStatus.className = 'gym-review-status';
                }
            }

            reviewInput.addEventListener('input', updateReviewSaveState);

            // Selection (client-side) — show save when user chooses and hasn't rated
            starButtons.forEach((btn) => {
                btn.addEventListener('click', () => {
                    if (btn.classList.contains('disabled')) return;
                    const val = Number(btn.dataset.value);
                    starButtons.forEach((b) => b.classList.toggle('filled', Number(b.dataset.value) <= val));
                    ratingWrap.dataset.selected = String(val);
                    updateReviewSaveState();
                });
            });

            saveBtn.addEventListener('click', async () => {
                const r = Number(ratingWrap.dataset.selected || ratingInfo?.byUser || 0);
                if (!r) return;
                if (!currentUserId) {
                    window.location.href = '/html/login.html';
                    return;
                }
                const body = reviewInput.value.trim();
                const hadRating = ratingInfo && ratingInfo.byUser != null;
                saveBtn.disabled = true;
                reviewStatus.textContent = '';
                reviewStatus.classList.remove('is-success');
                try {
                    if (body) {
                        const { error } = await db.rpc('save_gym_review', {
                            p_gym_osm_id: gym.id,
                            p_gym_name: gym.name,
                            p_lat: gym.lat,
                            p_lon: gym.lon,
                            p_address: gym.address || null,
                            p_rating: r,
                            p_body: body
                        });
                        if (error) throw error;
                    } else {
                        const { error } = await db.from('gym_ratings').upsert({
                            gym_osm_id: gym.id,
                            user_id: currentUserId,
                            rating: r
                        }, { onConflict: 'gym_osm_id,user_id' });
                        if (error) throw error;
                    }

                    const refreshed = await fetchRatingsForGymIds([gym.id]);
                    ratingInfo = refreshed[gym.id] || { avg: r, count: 1, byUser: r };
                    avgEl.textContent = `${Number(ratingInfo.avg).toFixed(1)} / 5 (${ratingInfo.count})`;
                    ratingWrap.dataset.selected = '';
                    starButtons.forEach((star) => {
                        const value = Number(star.dataset.value);
                        star.classList.toggle('filled', value <= Number(ratingInfo.byUser || 0));
                        star.classList.toggle('disabled', ratingInfo.byUser != null);
                    });
                    reviewStatus.textContent = body ? 'Review posted.' : 'Rating saved.';
                    reviewStatus.classList.toggle('is-success', Boolean(body));
                    if (!hadRating) await window.BroteinXP?.claim();
                    if (body) reviewsPanel.open = true;
                    const reviewRows = body ? await loadGymReviews(gym.id, item) : (item._gymReviewRows || []);
                    const marker = markersByGymId.get(gym.id);
                    if (marker) marker.setPopupContent(popupContent(gym, ratingInfo, reviewRows || []));
                } catch (error) {
                    console.error('Could not save gym rating or review:', error);
                    const alreadyReviewed = body &&
                        String(error.message || '').includes('You have already reviewed this gym');
                    const missingReviewRpc = error.code === 'PGRST202' &&
                        String(error.message || '').includes('save_gym_review');
                    if (alreadyReviewed) {
                        reviewStatus.textContent = 'You have already reviewed this gym.';
                        reviewStatus.classList.remove('is-success');
                        reviewStatus.classList.add('is-info');
                        reviewInput.disabled = true;
                        reviewBtn.hidden = true;
                        saveBtn.hidden = true;
                        reviewsPanel.open = true;
                        if (reviewsPanel.dataset.loaded !== 'true' && reviewsPanel.dataset.loading !== 'true') {
                            loadGymReviews(gym.id, item).catch((loadError) => {
                                console.error('Could not load the existing gym review:', loadError);
                            });
                        }
                    } else {
                        reviewStatus.textContent = missingReviewRpc
                            ? 'Review saving is not set up in Supabase yet. Run supabase/gym-reviews-migration.sql in the SQL Editor, then retry.'
                            : error.message || 'Could not save your review. Try again.';
                    }
                } finally {
                    saveBtn.disabled = false;
                    updateReviewSaveState();
                }
            });

            listEl.appendChild(item);
        });

        // The map now fills its panel, and the panel is as tall as the results
        // list beside it, so the container has just changed size.
        map.invalidateSize();
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
    }

    async function searchAround(origin) {
        lastSearch = origin;
        hideSuggestions();
        const radiusKm = Number(radiusEl.value);
        setBusy(true);
        setStatus(`Looking for gyms within ${radiusKm} km...`);
        document.getElementById('gymResults').hidden = false;
        if (map) map.invalidateSize();
        // The first time, Leaflet loads while the gyms are being fetched.
        const mapReady = initMap();
        renderSkeleton();

        try {
            const [results, mapLoaded] = await Promise.all([
                fetchGyms(origin.lat, origin.lon, radiusKm, (step, total) => {
                    setStatus(`Busy area. Searching part ${step} of ${total}`);
                }),
                mapReady
            ]);
            if (!mapLoaded) {
                if (mapSkeletonEl) mapSkeletonEl.hidden = true;
                listEl.innerHTML = '';
                countEl.textContent = '';
                setStatus(MAP_LOAD_ERROR, 'error');
                return;
            }
            const timeZone = origin.isUser ? Intl.DateTimeFormat().resolvedOptions().timeZone : timeZoneAt(origin.lat, origin.lon);
            const now = localNow(timeZone);
            const seen = new Set();
            const gyms = results
                .map((result) => toGym(result, origin.lat, origin.lon, now))
                .filter((gym) => {
                    if (!gym || gym.distance > radiusKm) return false;
                    // Same gym can come back from overlapping searches, or be mapped twice (building + point).
                    const key = `${gym.name.toLowerCase()}|${gym.lat.toFixed(3)}|${gym.lon.toFixed(3)}`;
                    if (seen.has(gym.id) || seen.has(key)) return false;
                    seen.add(gym.id);
                    seen.add(key);
                    return true;
                });

            lastGyms = gyms;
            applyFiltersAndSort();
            const openCount = gyms.filter((gym) => gym.today.status === 'open').length;
            const place = origin.isUser ? 'near you' : `near ${origin.label}`;
            setStatus(`Showing gyms ${place}. ${openCount} open now (local time ${formatClock(now)}), shown first.`, 'success');
        } catch (error) {
            console.error('Gym search failed:', error);
            if (mapSkeletonEl) mapSkeletonEl.hidden = true;
            listEl.innerHTML = '';
            countEl.textContent = '';
            setStatus('The gym search service is busy right now. Please try again in a moment.', 'error');
        } finally {
            setBusy(false);
        }
    }

    locateButton.addEventListener('click', function () {
        if (!navigator.geolocation) {
            setStatus('Your browser can\'t share your location. Search for a city instead.', 'error');
            return;
        }
        if (!window.isSecureContext) {
            setStatus('Location only works over HTTPS (or localhost). Open this page via a secure URL, or search for a city instead.', 'error');
            return;
        }
        hideSuggestions();
        setBusy(true);
        setStatus('Getting your location...');
        navigator.geolocation.getCurrentPosition(
            (position) => {
                searchAround({ lat: position.coords.latitude, lon: position.coords.longitude, label: 'your location', isUser: true });
            },
            (error) => {
                setBusy(false);
                setStatus(error.code === error.PERMISSION_DENIED
                    ? 'Location access was blocked. Allow location for this site in your browser settings, or search for a city instead.'
                    : 'Couldn\'t get your location. Search for a city or address instead.', 'error');
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    });

    searchForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        hideSuggestions();
        const place = searchInput.value.trim();
        if (!place) {
            setStatus('Type a city or address to search.', 'error');
            return;
        }
        setBusy(true);
        setStatus(`Finding ${place}...`);
        try {
            const origin = await geocode(place);
            if (!origin) {
                setBusy(false);
                setStatus(`Couldn't find "${place}". Try a different spelling or a nearby city.`, 'error');
                return;
            }
            localStorage.setItem(LAST_QUERY_KEY, place);
            searchAround(origin);
        } catch (error) {
            console.error('Place search failed:', error);
            setBusy(false);
            setStatus('The place search service is busy right now. Please try again in a moment.', 'error');
        }
    });

    radiusEl.addEventListener('change', function () {
        if (lastSearch) searchAround(lastSearch);
    });

    // ---- Autocomplete suggestions ----
    let suggestDebounce = null;

    function hideSuggestions() {
        suggestionsEl.hidden = true;
        suggestionsEl.innerHTML = '';
    }

    function renderSuggestions(results) {
        if (!results.length) {
            hideSuggestions();
            return;
        }
        suggestionsEl.innerHTML = '';
        results.forEach((result) => {
            const label = result.display_name.split(',').slice(0, 2).join(',');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = result.display_name;
            btn.addEventListener('click', () => {
                searchInput.value = label;
                localStorage.setItem(LAST_QUERY_KEY, label);
                hideSuggestions();
                searchAround({ lat: Number(result.lat), lon: Number(result.lon), label, isUser: false });
            });
            suggestionsEl.appendChild(btn);
        });
        suggestionsEl.hidden = false;
    }

    async function fetchSuggestions(query) {
        try {
            const results = await nominatimSearch({ q: query, limit: '5', addressdetails: '1' });
            // The query can change while we were waiting on the throttled request.
            if (searchInput.value.trim() === query) renderSuggestions(results);
        } catch (error) {
            console.error('Suggestion search failed:', error);
        }
    }

    searchInput.addEventListener('input', function () {
        clearTimeout(suggestDebounce);
        const query = searchInput.value.trim();
        if (query.length < 3) {
            hideSuggestions();
            return;
        }
        suggestDebounce = setTimeout(() => fetchSuggestions(query), 450);
    });

    document.addEventListener('click', function (event) {
        if (!event.target.closest('.gym-search-wrap')) hideSuggestions();
    });

    document.addEventListener('click', async (event) => {
        const gymLink = event.target.closest('[data-open-gym-reviews]');
        if (gymLink) {
            event.preventDefault();
            await openGymReviews(gymLink.dataset.openGymReviews);
            return;
        }

        const like = event.target.closest('[data-review-like]');
        if (like) {
            const wasLiked = like.getAttribute('aria-pressed') === 'true';
            like.disabled = true;
            const { data, error } = await db.rpc('toggle_gym_review_like', { p_review_id: Number(like.dataset.reviewLike) });
            if (error) {
                like.disabled = false;
                setStatus('Could not update the review like. Try again.', 'error');
                return;
            }
            const isLiked = Boolean(data);
            const count = like.querySelector('[data-review-like-count]');
            count.textContent = Math.max(0, (Number(count.textContent) || 0) + (isLiked === wasLiked ? 0 : isLiked ? 1 : -1));
            like.setAttribute('aria-pressed', String(isLiked));
            like.classList.toggle('is-liked', isLiked);
            like.disabled = false;
            return;
        }

        const replyButton = event.target.closest('[data-review-replies]');
        if (!replyButton) return;
        const card = replyButton.closest('[data-review-id]');
        const thread = card.querySelector('[data-review-thread]');
        thread.hidden = !thread.hidden;
        replyButton.setAttribute('aria-expanded', String(!thread.hidden));
        if (!thread.hidden && thread.dataset.loaded !== 'true') {
            replyButton.disabled = true;
            await loadGymReviewReplies(replyButton.dataset.reviewReplies, card);
            replyButton.disabled = false;
        }
    });

    document.addEventListener('submit', async (event) => {
        const form = event.target.closest('[data-review-reply-form]');
        if (!form) return;
        event.preventDefault();
        const input = form.querySelector('input');
        const body = input.value.trim();
        if (!body) return;

        const card = form.closest('[data-review-id]');
        const status = card.querySelector('[data-review-reply-status]');
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        status.textContent = '';
        const { error } = await db.rpc('add_gym_review_reply', {
            p_review_id: Number(form.dataset.reviewId),
            p_body: body
        });
        if (error) {
            button.disabled = false;
            status.textContent = error.message;
            return;
        }

        input.value = '';
        button.disabled = false;
        const count = card.querySelector('[data-review-reply-count]');
        count.textContent = (Number(count.textContent) || 0) + 1;
        await loadGymReviewReplies(form.dataset.reviewId, card);
    });

    // ---- Sort / unit / filter toolbar ----
    sortToggleEl.addEventListener('click', function (event) {
        const btn = event.target.closest('button[data-sort]');
        if (!btn) return;
        sortMode = btn.dataset.sort;
        sortToggleEl.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b === btn));
        if (lastGyms.length) applyFiltersAndSort();
    });

    unitToggleEl.addEventListener('click', function (event) {
        const btn = event.target.closest('button[data-unit]');
        if (!btn) return;
        unit = btn.dataset.unit;
        localStorage.setItem(UNIT_KEY, unit);
        unitToggleEl.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b === btn));
        if (lastGyms.length) applyFiltersAndSort();
    });

    filtersEl.addEventListener('click', function (event) {
        const btn = event.target.closest('button[data-filter]');
        if (!btn) return;
        const key = btn.dataset.filter;
        if (activeFilters.has(key)) activeFilters.delete(key); else activeFilters.add(key);
        btn.classList.toggle('is-active', activeFilters.has(key));
        if (lastGyms.length) applyFiltersAndSort();
    });

    if (unit === 'mi') {
        unitToggleEl.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.unit === 'mi'));
    }

    const savedQuery = localStorage.getItem(LAST_QUERY_KEY);
    if (savedQuery) searchInput.value = savedQuery;

    initFavorites();
})();
