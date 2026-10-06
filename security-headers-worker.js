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

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        let originResponse;
        if (url.pathname.startsWith('/models/')) {
            url.pathname = url.pathname.slice('/models'.length);
            originResponse = await env.MODEL_ASSETS.fetch(new Request(url, request));
        } else {
            originResponse = await fetch(request);
        }
        const headers = addSecurityHeaders(new Headers(originResponse.headers));
        const contentType = headers.get('content-type') || '';

        if (!contentType.includes('text/html') || !originResponse.body) {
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