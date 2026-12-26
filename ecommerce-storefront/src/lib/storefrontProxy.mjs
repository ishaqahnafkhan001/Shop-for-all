import { platformDomain } from './deployment.mjs';
import crypto from 'node:crypto';
import { isIP } from 'node:net';

const storeReads = [
    'boxly/windows',
    'library/pitstop', 'library/chapter', 'chapter-pages/:id',
    'privacy/data-requests',
    'shipping/quote', 'shipping/rates', 'bootstrap', 'theme-revision', 'info', 'seo/sitemap',
    'seo/redirect/:type/:slug', 'collections', 'collections/:slug', 'products', 'products/batch',
    'recommendations/cart', 'products/:id', 'products/:id/reviews', 'my-orders', 'my-orders/:id', 'track-order/:id'
];
const storeWrites = [
    'selections/check', 'forma/proof', 'library/pitstop', 'library/chapter',
    'products/:id/reviews', 'checkout/send-otp', 'checkout/verify-otp', 'checkout/recovery/send-otp',
    'checkout/recovery/verify-otp', 'checkout/recovery', 'checkout/status', 'checkout/quote', 'checkout/quote/account', 'orders',
    'orders/:id/access/send-otp', 'orders/:id/access/verify-otp', 'orders/:id/cancel',
    'orders/:id/returns', 'privacy/data-requests'
];
const storePaths = paths => paths.map(path => 'storefront/:tenant/' + path);
const operations = {
    GET: ['auth/csrf-token', 'auth/me', 'public/plans', 'public/stores/search', ...storePaths(storeReads)],
    POST: [
        'auth/send-otp', 'auth/register-customer', 'auth/login', 'auth/logout',
        'auth/forgot-password', 'auth/verify-reset-otp', 'auth/reset-password',
        'analytics/event', 'public/orders', 'promotions/storefront/:tenant/validate', ...storePaths(storeWrites)
    ],
    PUT: ['auth/update-password']
};
const rootOperations = { GET: ['auth/check-subdomain'], POST: ['auth/register'] };
const credential = /^(?:token|csrfToken|checkout(?:Recovery|Closure)_[a-f0-9]{24})=/;
const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function allowedPath(method, segments, root = false) {
    if (!Array.isArray(segments) || segments.length > 7 || !segments.every(value =>
        typeof value === 'string' && /^[\p{L}\p{M}\p{N}._~-]{1,255}$/u.test(value) && !/^\.{1,2}$/.test(value))) return false;
    const routes = [...(operations[method] || []), ...(root && rootOperations[method] || [])];
    return routes.some(route => {
        const pattern = route.split('/');
        return pattern.length === segments.length && pattern.every((part, index) =>
            part.startsWith(':') || part === segments[index]);
    });
}

export function parseStorefrontHost(raw) {
    const match = /^([a-z0-9.-]{1,253})(?::([1-9]\d{0,4}))?$/.exec(String(raw || '').toLowerCase());
    if (!match || !hostPattern.test(match[1]) || Number(match[2]) > 65535) return '';
    return match[1];
}

export function signedHost(hostname, target, method, secret, clientIp) {
    if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Storefront forwarding is unavailable');
    const timestamp = String(Date.now());
    const fields = [hostname, timestamp, method, target.pathname + target.search];
    const payload = clientIp === undefined ? ['storefront-v2', ...fields] : ['storefront-v3', ...fields, clientIp];
    const signature = crypto.createHmac('sha256', secret)
        .update(JSON.stringify(payload)).digest('hex');
    return { 'x-storefront-timestamp': timestamp, 'x-storefront-signature': signature,
        ...(clientIp !== undefined && { 'x-storefront-client-ip': clientIp }) };
}

// The external ingress authenticates the original browser request. The API
// receives a separate signature over the actual outbound path and client IP.
// Never derive the address from a browser or platform forwarding header.
export function proxySignature(request, { hostname, target }, env = process.env) {
    const { headers, method } = request;
    const secret = env.SFA_STOREFRONT_EDGE_SECRET;
    const ip = headers.get('x-sfa-edge-ip');
    const timestamp = headers.get('x-sfa-edge-timestamp');
    const signature = headers.get('x-sfa-edge-signature');
    if (headers.has('x-storefront-client-ip')) return null;
    if (secret === undefined) {
        if (ip !== null || timestamp !== null || signature !== null) return null;
        return signedHost(hostname, target, method, env.STOREFRONT_PROXY_SECRET);
    }
    if (!/^[a-f0-9]{64}$/.test(secret) || secret === env.STOREFRONT_PROXY_SECRET ||
        target.protocol !== 'https:') throw new Error('Invalid storefront ingress configuration');
    if (!ip || ip.includes('%') || !isIP(ip) || !/^\d{13}$/.test(timestamp) ||
        Math.abs(Date.now() - Number(timestamp)) > 60_000 || !/^[a-f0-9]{64}$/.test(signature)) return null;
    const url = new URL(request.url);
    const payload = ['sfa-edge-v1', headers.get('host').toLowerCase(), timestamp, method, url.pathname + url.search, ip];
    const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest();
    if (!crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return null;
    return signedHost(hostname, target, method, env.STOREFRONT_PROXY_SECRET, ip);
}

export function proxyTarget(request, path, base) {
    const rawHost = request.headers.get('host')?.toLowerCase();
    const hostname = parseStorefrontHost(rawHost);
    const forwarded = request.headers.get('x-forwarded-host');
    const rootDomain = platformDomain();
    const root = [rootDomain, 'www.' + rootDomain, 'shop.' + rootDomain, 'localhost'].includes(hostname);
    if (!hostname || (forwarded !== null && forwarded.toLowerCase() !== rawHost) ||
        !allowedPath(request.method, path, root)) return null;
    const target = new URL(base);
    const loopback = ['127.0.0.1', 'localhost'].includes(target.hostname);
    if (target.username || target.password || target.search || target.hash ||
        !/^\/api\/?$/.test(target.pathname) || (target.protocol !== 'https:' && !(loopback && target.protocol === 'http:'))) return null;
    const origin = request.headers.get('origin');
    const scheme = loopback ? 'http:' : 'https:';
    if ((origin || request.method !== 'GET') && origin !== scheme + '//' + rawHost) return null;
    if (request.headers.get('sec-fetch-site') === 'cross-site') return null;
    target.pathname = '/api/' + path.map(encodeURIComponent).join('/');
    target.search = new URL(request.url).search;
    return { target, hostname };
}

export function projectHeaders(source) {
    const headers = new Headers();
    for (const key of ['accept', 'content-type', 'x-csrf-token', 'x-order-access-token', 'idempotency-key', 'x-section-click']) {
        if (source.has(key)) headers.set(key, source.get(key));
    }
    const cookies = (source.get('cookie') || '').split(/;\s*/).filter(value => credential.test(value));
    if (cookies.length) headers.set('cookie', cookies.join('; '));
    return headers;
}

export function projectResponse(source) {
    const headers = new Headers({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
    for (const name of ['content-type', 'retry-after', 'x-request-id']) {
        if (source.has(name)) headers.set(name, source.get(name));
    }
    for (const value of source.getSetCookie()) {
        if (credential.test(value) && !/;\s*domain=/i.test(value)) headers.append('set-cookie', value);
    }
    return headers;
}
