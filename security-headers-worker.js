function createNonce() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...bytes));
}

function addSecurityHeaders(headers) {
    headers.set('Strict-Transport-Security', 'max-age=31536000');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    return headers;
}

// Files that belong to the repository, not the website: the database schema,
// build tools, deploy config, this worker's source and anything hidden.
const PRIVATE_PATH = /^\/(supabase|tools|\.(?!well-known)[^/]*)(\/|$)|^\/(wrangler\.toml|security-headers-worker\.js|README\.md)$|\.(msi|exe|py|sh|sql|toml)$/i;

// The pages link to home.html, and Pages answers that with a redirect to
// /home. Following that redirect here, at the edge, saves the phone a whole
// round trip on every tap; the browser just gets the page at home.html.
async function fetchPage(request) {
    const response = await fetch(request, { redirect: 'manual' });
    const url = new URL(request.url);
    if (![301, 302, 307, 308].includes(response.status) || !url.pathname.endsWith('.html')) return response;
    let target;
    try {
        target = new URL(response.headers.get('location') || '', url);
    } catch (error) {
        return response;
    }
    const clean = url.pathname.endsWith('/index.html')
        ? url.pathname.slice(0, -'index.html'.length)
        : url.pathname.slice(0, -'.html'.length);
    if (target.origin !== url.origin || target.pathname !== clean) return response;
    const followed = await fetch(new Request(target, request), { redirect: 'manual' });
    return followed.status === 200 ? followed : response;
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (PRIVATE_PATH.test(url.pathname)) {
            return new Response('Not found', { status: 404, headers: addSecurityHeaders(new Headers({ 'content-type': 'text/plain; charset=utf-8' })) });
        }
        let originResponse;
        if (url.pathname.startsWith('/models/')) {
            url.pathname = url.pathname.slice('/models'.length);
            originResponse = await env.MODEL_ASSETS.fetch(new Request(url, request));
        } else {
            originResponse = await fetchPage(request);
        }
        const headers = addSecurityHeaders(new Headers(originResponse.headers));
        const contentType = headers.get('content-type') || '';

        if (!contentType.includes('text/html') || !originResponse.body) {
            // A file with ?v= changes address when it changes, so browsers may
            // keep it for a year.
            if (originResponse.status === 200 && new URL(request.url).searchParams.has('v')) {
                headers.set('Cache-Control', 'public, max-age=31536000, immutable');
            }
            return new Response(originResponse.body, {
                status: originResponse.status,
                statusText: originResponse.statusText,
                headers
            });
        }

        const nonce = createNonce();
        headers.delete('content-length');
        headers.delete('content-encoding');
        headers.set('Cache-Control', 'no-store');
        headers.set('CDN-Cache-Control', 'no-store');
        headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
        headers.set('Content-Security-Policy', [
            "default-src 'self'",
            "base-uri 'self'",
            "object-src 'none'",
            "frame-ancestors 'none'",
            "form-action 'self' mailto:",
            `script-src 'nonce-${nonce}' 'strict-dynamic' 'self' https:`,
            "script-src-attr 'none'",
            "style-src 'self' 'unsafe-inline' https:",
            "img-src 'self' data: blob: https:",
            "font-src 'self' data: https:",
            "connect-src 'self' https: wss:",
            "frame-src https://challenges.cloudflare.com",
            "worker-src 'self' blob:",
            'upgrade-insecure-requests'
        ].join('; '));

        const response = new Response(originResponse.body, {
            status: originResponse.status,
            statusText: originResponse.statusText,
            headers
        });

        return new HTMLRewriter()
            .on('script', {
                element(element) {
                    element.setAttribute('nonce', nonce);
                }
            })
            .transform(response);
    }
};