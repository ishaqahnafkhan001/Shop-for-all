'use strict';

const { createHmac, timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');
const { PLATFORM_ROOT_DOMAIN, isPlatformRootHost, getPlatformSubdomainFromHostname } = require('../utils/domainUtils');
const { resolveTenant } = require('./tenant');

const list = text => String(text || '').split(',').map(value => value.trim()).filter(Boolean);
const fqdn = host => host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(host)
    && !/(^|\.)(local|localhost|internal|lan)$/.test(host);
const validOrigin = (value, production) => {
    try {
        const url = new URL(value);
        if (url.origin !== value || !['https:', 'http:'].includes(url.protocol)) return false;
        return !production || (url.protocol === 'https:' && fqdn(url.hostname));
    } catch { return false; }
};

function httpPolicy(env = process.env) {
    const production = env.NODE_ENV === 'production';
    const hosts = new Set(list(env.API_HOSTS || 'api.' + PLATFORM_ROOT_DOMAIN));
    const origins = new Set([...list(env.CORS_ORIGINS), ...list(env.ADMIN_APP_URL)]);
    const trusted = list(env.TRUSTED_PROXY_IPS);
    if (trusted.some(ip => !isIP(ip) || ip === '0.0.0.0' || ip === '::')) throw Error('Invalid TRUSTED_PROXY_IPS');
    if (production && (!hosts.size || [...hosts].some(host => !fqdn(host)))) throw Error('Invalid API_HOSTS');
    if ([...origins].some(value => !validOrigin(value, production))) throw Error('Invalid browser origin configuration');

    function allowOrigin(origin) {
        if (origin === undefined) return true;
        if (origins.has(origin)) return true;
        return !production && /^https?:\/\/(?:[a-z0-9-]+\.)?localhost:(?:3000|5173)$/.test(origin);
    }
    function allowRequest(req) {
        const raw = String(req.get('host') || '').toLowerCase();
        const authority = /^([a-z0-9.-]+)(?::([1-9]\d{0,4}))?$/.exec(raw);
        if (!authority || Number(authority[2]) > 65535) return false;
        const [, host, port] = authority;
        if (production && (!hosts.has(host) || (port && port !== '443') || !req.secure)) return false;
        if (!production && !fqdn(host) && !isIP(host) && !/^(?:[a-z0-9-]+\.)?localhost$/.test(host)) return false;
        if (req.get('forwarded') !== undefined) return false;
        const fromProxy = trusted.length > 0 && req.app.get('trust proxy fn')(req.socket.remoteAddress, 0);
        for (const key of ['x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'x-forwarded-for']) {
            const value = req.get(key);
            if (value === undefined) continue;
            if (!fromProxy || value.includes(',')) return false;
            if (key === 'x-forwarded-host' && value.toLowerCase() !== raw) return false;
            if (key === 'x-forwarded-port' && value !== (port || (req.secure ? '443' : '80'))) return false;
            if (key === 'x-forwarded-proto' && value !== (req.secure ? 'https' : 'http')) return false;
            if (key === 'x-forwarded-for' && !isIP(value)) return false;
        }
        return allowOrigin(req.get('origin'));
    }

    return {
        trusted: trusted.length ? trusted : false,
        headers(req, res, next) {
            if (!allowRequest(req)) return deny(req, res);
            if (req.get('x-shop-subdomain') !== undefined || req.get('x-storefront-host') !== undefined ||
                req.get('x-storefront-signature') !== undefined || req.get('x-storefront-timestamp') !== undefined) {
                const host = verifyForwarding(req, env.STOREFRONT_PROXY_SECRET, production);
                if (!host) return deny(req, res);
                req.storefrontHost = host;
            }
            next();
        },
        cors: {
            origin: (origin, callback) => callback(null, allowOrigin(origin)),
            credentials: true,
            allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', 'X-AI-Request-ID', 'X-Request-ID', 'X-Order-Access-Token']
        }
    };
}

function deny(req, res) {
    return res.status(403).json({ success: false, code: 'HTTP_BOUNDARY_DENIED', requestId: req.id, error: 'Request denied.' });
}

function verifyForwarding(req, secret, production) {
    const host = req.get('x-storefront-host') || '';
    if (req.get('x-shop-subdomain') !== undefined || (!fqdn(host) &&
        (production || !/^(?:[a-z0-9-]+\.)?localhost$/.test(host)))) return '';
    const timestamp = req.get('x-storefront-timestamp');
    const signature = req.get('x-storefront-signature') || '';
    if (!secret || Buffer.byteLength(secret) < 32 || !/^\d{13}$/.test(timestamp) ||
        Math.abs(Date.now() - Number(timestamp)) > 60_000 || !/^[a-f0-9]{64}$/.test(signature)) return '';
    const expected = createHmac('sha256', secret)
        .update(JSON.stringify(['storefront-v2', host, timestamp, req.method, req.originalUrl])).digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? host : '';
}

// Host-bound API routes without a :subdomain parameter must use the same ownership
// and plan checks as /storefront/:subdomain. Never infer tenant from an unsigned hint.
function bindStorefront(req, res, next) {
    const host = req.storefrontHost;
    if (!host) return next();
    const route = req.path;
    if (route === '/api/auth/csrf-token' || route === '/api/analytics/event') return next();
    if (isPlatformRootHost(host)) {
        if (!['/api/auth/check-subdomain', '/api/auth/send-otp', '/api/auth/register', '/api/public/plans',
            '/api/public/stores/search', '/api/auth/me'].includes(route)) return deny(req, res);
        return next();
    }
    if (route.startsWith('/api/storefront/') || route.startsWith('/api/promotions/storefront/')) return next();
    if (!route.startsWith('/api/auth/') && route !== '/api/public/orders') {
        return deny(req, res);
    }
    const tenant = getPlatformSubdomainFromHostname(host) || host;
    for (const candidate of [req.body?.subdomain, req.query?.subdomain]) {
        if (candidate !== undefined && candidate !== tenant) return deny(req, res);
    }
    if (['/api/auth/login', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/auth/verify-reset-otp'].includes(route)) {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
            (req.body.audience && req.body.audience !== 'customer')) return deny(req, res);
        req.body.subdomain = tenant;
        req.body.audience = 'customer';
    }
    req.params.subdomain = tenant;
    return resolveTenant(req, res, next);
}

module.exports = { httpPolicy, bindStorefront };
