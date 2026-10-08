// Brotein's service worker. It makes the home-screen app open fast and say
// something useful without a connection, and nothing more:
//   pages        always from the network, so a deploy shows up at once;
//                the offline page when there is no network
//   ?v= files    kept after the first load (a new version has a new address)
//   fonts        the same, from Google Fonts and the icon CDN
// Supabase, other APIs and everything unversioned go straight to the network.
const CACHE = 'brotein-v4';
const OFFLINE = 'offline.html';
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com'];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll([OFFLINE, 'icons/broteinico-192.png']))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;

    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
        return;
    }

    const url = new URL(request.url);
    const versioned = url.origin === self.location.origin && url.searchParams.has('v');
    const fromCdn = CDN_HOSTS.includes(url.hostname);
    if (!versioned && !fromCdn) return;

    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        // Only readable answers are kept; opaque ones are not worth their space.
        // The worker stays awake until the copy is stored.
        if (response.ok && response.type !== 'opaque') event.waitUntil(keep(cache, request, response.clone(), url, versioned));
        return response;
    })());
});

// Reminders pushed by the send-reminders function, shown with the site closed.
self.addEventListener('push', (event) => {
    let message = {};
    try { message = event.data ? event.data.json() : {}; } catch (error) { /* fall back to the defaults */ }
    event.waitUntil(self.registration.showNotification(message.title || 'Brotein', {
        body: message.body || '',
        icon: 'icons/broteinico-192.png',
        badge: 'icons/broteinico-192.png',
        tag: message.tag || 'brotein',
        data: { url: message.url || 'home.html' }
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = new URL((event.notification.data && event.notification.data.url) || 'home.html', self.location.origin).href;
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
        for (const client of windows) {
            if ('focus' in client) return client.navigate(target).then((c) => (c || client).focus()).catch(() => client.focus());
        }
        return self.clients.openWindow(target);
    }));
});

async function keep(cache, request, response, url, versioned) {
    await cache.put(request, response);
    if (!versioned) return;
    // Drop the older versions of the same file.
    const keys = await cache.keys();
    await Promise.all(keys.map((key) => {
        const old = new URL(key.url);
        return old.pathname === url.pathname && old.search !== url.search ? cache.delete(key) : null;
    }));
}
