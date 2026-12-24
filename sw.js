// HAVOC's service worker. It makes the home-screen app fast and gives it an
// answer without a connection:
//   pages        answered from the phone at once and refreshed in the
//                background, so a tap never waits for the network. A deploy
//                shows from the next visit to each page. The page is only the
//                shell: everything personal is fetched by its scripts.
//   ?v= files    kept after the first load (a new version has a new address)
//   CDN files    the same: fonts, icons and the libraries, at pinned addresses
// Supabase and anything else live go straight to the network.
//
// Page names: the live site answers home.html with a redirect to /home, so
// both are stored under one key, and responses are re-wrapped so a stored
// redirect can never answer a navigation.
//
// After a deploy: a stored page is only used while every ?v= script and
// stylesheet it asks for is stored too. If one is missing (new versions, or a
// page never opened since the worker was installed) the page comes from the
// network instead, so a page never runs with scripts it was not built for.
const ASSETS = 'brotein-assets-v28';
const PAGES = 'brotein-pages-v25';
const OFFLINE = '/html/offline';
const OFFLINE_ICON = '/photos/havoc-icon-192.png?v=1';
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com'];
// The intro a new person starts on, then the tab pages and the Tools pages,
// ready before their first tap.
const SHELLS = ['/index.html', '/html/home.html', '/html/workout.html', '/html/social.html', '/html/dashboard.html', '/html/calendar.html',
    '/html/plan.html', '/html/food-plan.html', '/html/gym-finder.html', '/html/calculators.html', '/html/exercises.html', '/html/duels.html',
    '/html/ranked.html', '/html/toolbox.html'];
// Never treated as pages.
const SKIP = /^\/(models|supabase|tools)\//;

// '/home.html', '/home' -> '/home'; '/', '/index.html' -> '/'. The query and
// hash are dropped: profile.html?u=x and social.html#people share one shell.
function pageKey(url) {
    const u = new URL(url, self.location.href);
    let path = u.pathname;
    if (path.endsWith('/index.html')) path = path.slice(0, -'index.html'.length);
    else if (path.endsWith('.html')) path = path.slice(0, -'.html'.length);
    return u.origin + (path || '/');
}

// A copy of a page response that has no 'redirected' mark, so it can answer
// any later navigation, with the same status, headers (and CSP nonce) and body.
async function plain(response) {
    const body = await response.arrayBuffer();
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

function storable(response) {
    return response && response.ok && response.status === 200 &&
        (response.headers.get('content-type') || '').includes('text/html');
}

// Fetches a page (following the .html redirect here, not in the browser),
// stores it, and returns the stored copy. A page that is gone is forgotten.
async function refresh(url) {
    const response = await fetch(url, { credentials: 'same-origin', redirect: 'follow', cache: 'no-store' });
    if (response.status === 404 || response.status === 410) {
        await (await caches.open(PAGES)).delete(pageKey(url));
        return response;
    }
    if (!storable(response)) return response;
    const copy = await plain(response);
    const cache = await caches.open(PAGES);
    await cache.put(pageKey(url), copy.clone());
    return copy;
}

// The same-origin ?v= scripts and stylesheets a page asks for.
function pageAssets(html, pageUrl) {
    const found = new Set();
    const tags = /<(script|link)\b[^>]*>/gi;
    let tag;
    while ((tag = tags.exec(html))) {
        const text = tag[0];
        if (tag[1].toLowerCase() === 'link' && !/\brel=["']?(stylesheet|preload)/i.test(text)) continue;
        const ref = (text.match(/\b(?:src|href)=["']([^"']+)["']/i) || [])[1];
        if (!ref || !/[?&]v=/.test(ref)) continue;
        const url = new URL(ref.replace(/&amp;/g, '&'), pageUrl);
        if (url.origin === self.location.origin) found.add(url.href);
    }
    return [...found];
}

async function hasAssets(page, pageUrl) {
    const cache = await caches.open(ASSETS);
    const assets = pageAssets(await page.clone().text(), pageUrl);
    const stored = await Promise.all(assets.map((asset) => cache.match(asset)));
    return stored.every(Boolean);
}

// Stores a file in the assets cache if it is not there yet.
async function storeAsset(href) {
    const cache = await caches.open(ASSETS);
    if (await cache.match(href)) return;
    const response = await fetch(href);
    if (response.ok) await keep(cache, new Request(href), response, new URL(href), true);
}

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        // The shells, then the scripts and stylesheets they ask for, so the
        // first tap on each is instant too.
        const pages = await Promise.all([OFFLINE + '.html', ...SHELLS].map((page) => refresh(page).catch(() => null)));
        const assets = new Set([new URL(OFFLINE_ICON, self.location.href).href]);
        for (let i = 0; i < pages.length; i++) {
            if (!storable(pages[i])) continue;
            const pageUrl = new URL(i === 0 ? OFFLINE + '.html' : SHELLS[i - 1], self.location.href).href;
            pageAssets(await pages[i].clone().text(), pageUrl).forEach((asset) => assets.add(asset));
        }
        await Promise.all([...assets].map((asset) => storeAsset(asset).catch(() => null)));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keep = [ASSETS, PAGES];
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => !keep.includes(key)).map((key) => caches.delete(key)));
        // Stored pages answer most taps, so a preload request would only
        // fetch every page a second time.
        if (self.registration.navigationPreload) await self.registration.navigationPreload.disable();
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);

    if (request.mode === 'navigate') {
        if (url.origin !== self.location.origin || SKIP.test(url.pathname)) return;
        event.respondWith((async () => {
            const cache = await caches.open(PAGES);
            const hit = await cache.match(pageKey(url));
            if (hit && await hasAssets(hit, url.href)) {
                // Answer now; the fresh copy is for the next visit.
                event.waitUntil(refresh(url.href).catch(() => null));
                return hit;
            }
            try {
                return await refresh(url.href);
            } catch (error) {
                // Offline: an older copy of the page beats the offline page.
                return hit || (await cache.match(pageKey(OFFLINE))) || Response.error();
            }
        })());
        return;
    }

    const versioned = url.origin === self.location.origin && url.searchParams.has('v');
    const fromCdn = CDN_HOSTS.includes(url.hostname);
    if (!versioned && !fromCdn) return;

    event.respondWith((async () => {
        const cache = await caches.open(ASSETS);
        const hit = await cache.match(request);
        if (hit) return hit;
        let response;
        try {
            response = await fetch(request);
        } catch (error) {
            // Offline or the CDN did not answer: the same network error the page would get, without an uncaught rejection.
            return Response.error();
        }
        // Only readable answers are kept; opaque ones cannot be checked.
        if (response.ok && response.type !== 'opaque') event.waitUntil(keep(cache, request, response.clone(), url, versioned));
        return response;
    })());
});

// Reminders pushed by the send-reminders function, shown with the site closed.
self.addEventListener('push', (event) => {
    let message = {};
    try { message = event.data ? event.data.json() : {}; } catch (error) { /* fall back to the defaults */ }
    event.waitUntil(self.registration.showNotification(message.title || 'HAVOC', {
        body: message.body || '',
        icon: '/photos/havoc-icon-192.png?v=1',
        badge: '/photos/havoc-icon-192.png?v=1',
        tag: message.tag || 'brotein',
        data: { url: pagePath(message.url) }
    }));
});

// Notifications name a page as 'calendar.html'; the pages live in /html/.
function pagePath(url) {
    if (!url) return '/html/home.html';
    return /^[a-z0-9-]+\.html([?#]|$)/i.test(url) && !/^index\.html/i.test(url) ? '/html/' + url : url;
}

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = new URL(pagePath(event.notification.data && event.notification.data.url), self.location.origin).href;
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
        for (const client of windows) {
            if ('focus' in client) return client.navigate(target).then((c) => (c || client).focus()).catch(() => client.focus());
        }
        return self.clients.openWindow(target);
    }));
});

// Stores a file. For a ?v= file it also drops older versions of the same
// file, never newer ones, so two pages asking for different versions cannot
// keep evicting each other.
async function keep(cache, request, response, url, versioned) {
    await cache.put(request, response);
    if (!versioned) return;
    const version = Number(url.searchParams.get('v'));
    if (!Number.isFinite(version)) return;
    const keys = await cache.keys();
    await Promise.all(keys.map((key) => {
        const old = new URL(key.url);
        if (old.pathname !== url.pathname || !old.searchParams.has('v')) return null;
        const oldVersion = Number(old.searchParams.get('v'));
        return Number.isFinite(oldVersion) && oldVersion < version ? cache.delete(key) : null;
    }));
}
