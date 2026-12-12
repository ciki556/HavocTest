/* Gym finder data: the search and the reading of OpenStreetMap, no page markup.
   window.HavocGymData, used by js/gym-finder.js (the page). Loaded right before it.

   Finds gyms around the user's location (or a searched place) with OpenStreetMap's free
   Nominatim search. No API keys; the location is only used in the browser to search and is
   never saved. Nominatim's usage policy allows at most one request per second. */
(function () {
    'use strict';

    const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
    const NOMINATIM_MAX_RESULTS = 40;
    const MIN_REQUEST_GAP_MS = 1100;
    const SUGGEST_LIMIT = 5;
    const KM_PER_DEG_LAT = 110.57;
    const KM_PER_DEG_LON = 111.32;
    const MI_PER_KM = 0.621371;
    const MINUTES_PER_DAY = 1440;
    let lastRequestAt = 0;

    function distanceKm(lat1, lon1, lat2, lon2) {
        const toRad = (deg) => deg * Math.PI / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // East and south offsets in km from the origin: where a gym's pin goes on the drawn map.
    function offsetKm(origin, lat, lon) {
        return {
            dx: (lon - origin.lon) * KM_PER_DEG_LON * Math.cos(origin.lat * Math.PI / 180),
            dy: -(lat - origin.lat) * KM_PER_DEG_LAT
        };
    }

    function formatDistance(km, unit) {
        if (unit === 'mi') {
            const miles = km * MI_PER_KM;
            return miles < 0.1 ? `${Math.round(miles * 5280)} ft` : `${miles.toFixed(1)} mi`;
        }
        return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
    }

    function radiusText(km, unit) {
        return unit === 'mi' ? (km * MI_PER_KM).toFixed(1).replace(/\.0$/, '') + ' mi' : km + ' km';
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

    // A phone number as a tel: link, or null when it has no digits.
    function telUrl(phone) {
        const first = String(phone || '').split(';')[0];
        const digits = first.replace(/[^\d+]/g, '');
        return digits.replace(/\D/g, '').length >= 3 ? 'tel:' + digits : null;
    }

    async function nominatimSearch(params) {
        const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
        // Book the slot before waiting, so two calls made at once still go a second apart.
        lastRequestAt = Date.now() + Math.max(0, wait);
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));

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

    async function geocode(place) {
        const results = await nominatimSearch({ limit: '1', q: place });
        if (!results.length) return null;
        return { lat: Number(results[0].lat), lon: Number(results[0].lon), label: results[0].name || results[0].display_name.split(',')[0] };
    }

    function suggest(query) {
        return nominatimSearch({ q: query, limit: String(SUGGEST_LIMIT), addressdetails: '1' });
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

    // Turns the OpenStreetMap tags into a short list of what the gym offers.
    // Only what is actually recorded; most gyms have little beyond their sport.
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

    const FILTER_LABELS = {
        open24: 'Open 24/7',
        sauna: 'Sauna',
        pool: 'Swimming pool',
        women: 'Women only',
        wheelchair: 'Wheelchair accessible',
        showers: 'Showers'
    };

    /* ---------- opening hours ---------- */

    // Current wall-clock time at the searched place, as a Date whose local fields
    // (getDay/getHours) match that place.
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

    function pad2(n) { return String(n).padStart(2, '0'); }
    function formatClock(date) { return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`; }
    function clockOf(minutes) {
        const m = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
        return minutes >= MINUTES_PER_DAY && m === 0 ? '24:00' : `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
    }

    // OSM day codes, Sunday first like Date.getDay().
    const DAY_CODES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    const DAY_NAMES = { Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun', PH: 'Holidays' };
    // The page's translator (HavocUI.t), read when a line is built; English if it is missing.
    const tr = (text) => (window.HavocUI && typeof window.HavocUI.t === 'function' ? window.HavocUI.t(text) : text);

    function parseDays(text) {
        const days = new Set();
        const ok = text.split(',').every((part) => {
            const range = part.trim().split('-');
            const from = DAY_CODES.indexOf(range[0]);
            const to = range.length === 2 ? DAY_CODES.indexOf(range[1]) : from;
            if (from < 0 || to < 0 || range.length > 2) return false;
            for (let d = from; ; d = (d + 1) % 7) {
                days.add(d);
                if (d === to) break;
            }
            return true;
        });
        return ok ? days : null;
    }

    function parseTimes(text) {
        const spans = [];
        const ok = text.split(',').every((part) => {
            const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(part.trim());
            if (!m) return false;
            const start = +m[1] * 60 + +m[2];
            let end = +m[3] * 60 + +m[4];
            if (end <= start) end += MINUTES_PER_DAY; // past midnight
            spans.push([start, end]);
            return true;
        });
        return ok ? spans : null;
    }

    // A small reader for the common opening_hours forms ("Mo-Fr 06:00-23:00; Sa,Su 08:00-20:00",
    // "24/7", "off"). Returns the open minutes of each weekday, or null for anything it does not
    // understand (months, sunrise, week numbers...), which then shows as "hours not readable".
    function parseHours(value) {
        const text = String(value || '').trim();
        if (!text) return null;
        if (text === '24/7') return DAY_CODES.map(() => [[0, MINUTES_PER_DAY]]);
        const week = DAY_CODES.map(() => null);
        const rules = text.split(';').map((r) => r.trim()).filter(Boolean);
        for (const rule of rules) {
            if (/^PH\b/.test(rule)) continue; // holidays: not known here
            const m = /^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))*)?(?:\s*,\s*PH)?\s*(.*)$/.exec(rule);
            if (!m) return null;
            const days = m[1] ? parseDays(m[1].replace(/\s+/g, '')) : new Set([0, 1, 2, 3, 4, 5, 6]);
            const rest = m[2].trim();
            if (!days) return null;
            let spans;
            if (/^(off|closed)$/i.test(rest)) spans = [];
            else if (rest === '24/7' || rest === '00:00-24:00') spans = [[0, MINUTES_PER_DAY]];
            else spans = parseTimes(rest);
            if (!spans) return null;
            days.forEach((d) => { week[d] = spans; });
        }
        return week.map((spans) => spans || []);
    }

    function fallbackHoursToday(value, now) {
        const week = parseHours(value);
        if (!week) return { status: 'unknown', text: 'Hours: see details' };
        const minute = now.getHours() * 60 + now.getMinutes();
        const day = now.getDay();
        const today = week[day];
        const yesterday = week[(day + 6) % 7];
        const openNow = today.some(([s, e]) => minute >= s && minute < e) ||
            yesterday.some(([, e]) => e > MINUTES_PER_DAY && minute + MINUTES_PER_DAY < e);
        let text;
        if (!today.length) text = 'Closed today';
        else if (today.length === 1 && today[0][0] === 0 && today[0][1] >= MINUTES_PER_DAY) text = 'Open 24 hours today';
        else text = 'Today ' + today.map(([s, e]) => `${clockOf(s)}–${clockOf(e)}`).join(', ');
        return { status: openNow ? 'open' : 'closed', text };
    }

    // Today's hours and whether the gym is open right now. status: 'open' | 'closed' | 'unknown'.
    // Uses the opening_hours library when a page has it, otherwise the small reader above.
    function hoursToday(value, now, place) {
        const unknown = { status: 'unknown', text: 'Hours not listed' };
        if (!value) return unknown;
        if (typeof window.opening_hours !== 'function') return fallbackHoursToday(value, now);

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

    // The hours split into lines for reading: day codes spelled out, today's line marked.
    function hoursLines(value, now) {
        const text = String(value || '').trim();
        if (!text) return [];
        if (text === '24/7') return [{ text: tr('Open 24/7'), today: true }];
        const todayCode = DAY_CODES[now.getDay()];
        const lines = text.split(';').map((r) => r.trim()).filter(Boolean);
        // The last rule naming today wins in opening_hours, so that one is today's line.
        let todayIndex = -1;
        lines.forEach((rule, i) => {
            const m = /^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su))*)/.exec(rule.replace(/\s*([-,])\s*/g, '$1'));
            const days = m ? parseDays(m[1]) : null;
            if (days && days.has(DAY_CODES.indexOf(todayCode))) todayIndex = i;
        });
        return lines.map((rule, i) => ({
            text: rule
                .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b(?:\s*-\s*\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)?/g,
                    (all, from, to) => tr(DAY_NAMES[from]) + (to ? ' ' + tr('to') + ' ' + tr(DAY_NAMES[to]) : ''))
                .replace(/,(?=\S)/g, ', ')
                .replace(/(\d)\s*-\s*(\d)/g, '$1–$2')
                .replace(/\b(off|closed)\b/g, () => tr('closed')),
            today: i === todayIndex
        }));
    }

    function toGym(result, origin, now) {
        const lat = Number(result.lat);
        const lon = Number(result.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        const extra = result.extratags || {};
        const offset = offsetKm(origin, lat, lon);
        return {
            id: `${result.osm_type}/${result.osm_id}`,
            name: result.name || extra.brand || 'Gym (no name listed)',
            lat,
            lon,
            dx: offset.dx,
            dy: offset.dy,
            distance: distanceKm(origin.lat, origin.lon, lat, lon),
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

    function directionsUrl(gym) {
        return `https://www.google.com/maps/dir/?api=1&destination=${gym.lat},${gym.lon}`;
    }

    window.HavocGymData = {
        RADII: [2, 5, 10, 20],
        FILTER_LABELS,
        distanceKm, offsetKm, formatDistance, radiusText, safeUrl, telUrl,
        fetchGyms, geocode, suggest, toGym, describeFeatures,
        localNow, timeZoneAt, formatClock, hoursToday, hoursLines, parseHours,
        directionsUrl
    };
})();
