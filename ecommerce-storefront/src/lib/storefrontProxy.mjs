import { platformDomain } from './deployment.mjs';
import crypto from 'node:crypto';

const storeReads = [
    'shipping/quote', 'shipping/rates', 'bootstrap', 'theme-revision', 'info', 'seo/sitemap',
    'seo/redirect/:type/:slug', 'collections', 'collections/:slug', 'products', 'products/batch',
    'recommendations/cart', 'products/:id', 'products/:id/reviews', 'my-orders', 'my-orders/:id', 'track-order/:id'
];
const storeWrites = [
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

export function signedHost(hostname, target, method, secret) {
    if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Storefront forwarding is unavailable');
    const timestamp = String(Date.now());
    const signature = crypto.createHmac('sha256', secret)
        .update(JSON.stringify(['storefront-v2', hostname, timestamp, method, target.pathname + target.search])).digest('hex');
    return { 'x-storefront-timestamp': timestamp, 'x-storefront-signature': signature };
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
    for (const key of ['accept', 'content-type', 'x-csrf-token', 'x-order-access-token', 'idempotency-key']) {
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
