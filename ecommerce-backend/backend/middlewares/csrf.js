const crypto = require('crypto');

const CSRF_COOKIE_NAME = 'csrfToken';
const CSRF_HEADER_NAME = 'x-csrf-token';
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const maxAge = 2 * 60 * 60 * 1000;
const getCsrfSecret = () => {
    const secret = process.env.CSRF_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32 || secret === process.env.JWT_SECRET ||
        secret === process.env.STOREFRONT_PROXY_SECRET) throw new Error('Dedicated CSRF_SECRET required');
    return secret;
};

const getCsrfCookieOptions = () => {
    const secure = process.env.NODE_ENV === 'production';
    return { httpOnly: true, secure, sameSite: secure ? 'none' : 'lax', partitioned: secure, maxAge, path: '/' };
};

const timingSafeStringEqual = (left, right) => {
    if (typeof left !== 'string' || typeof right !== 'string' || left.length > 200 || right.length > 200) return false;
    const a = Buffer.from(left);
    const b = Buffer.from(right);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const scopeOf = req => crypto.createHash('sha256').update(req?.cookies?.token || '').digest('hex').slice(0, 32);
const sign = message => crypto.createHmac('sha256', getCsrfSecret()).update('csrf-v2:' + message).digest('hex');
const createCsrfToken = req => {
    const message = [scopeOf(req), Date.now(), crypto.randomBytes(32).toString('hex')].join('.');
    return message + '.' + sign(message);
};
const isValidCsrfToken = (token, req) => {
    if (typeof token !== 'string' || !/^[a-f0-9]{32}\.\d{13}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) return false;
    const [scope, time, nonce, signature] = token.split('.');
    const age = Date.now() - Number(time);
    return age >= 0 && age < maxAge && scope === scopeOf(req) &&
        timingSafeStringEqual(signature, sign([scope, time, nonce].join('.')));
};

const getRequestPath = (req) => String(req.originalUrl || req.url || '').split('?')[0];

const isExcludedRoute = (req) => {
    const method = String(req.method || '').toUpperCase();
    const path = getRequestPath(req);

    if (!UNSAFE_METHODS.has(method)) return true;
    if (path === '/api/auth/csrf-token') return true;
    if (method === 'POST' && path === '/api/auth/login') return true;
    if (method === 'POST' && path === '/api/auth/forgot-password') return true;
    if (method === 'POST' && path === '/api/auth/verify-reset-otp') return true;
    if (method === 'POST' && path === '/api/auth/reset-password') return true;
    if (method === 'POST' && path === '/api/analytics/event') return true;
    // The signed one-click marketing token is verified by this endpoint.
    if (method === 'POST' && path === '/api/public/marketing/unsubscribe') return true;
    if (method === 'POST' && path === '/api/public/marketing/confirm') return true;
    if (method === 'POST' && path === '/api/webhooks/resend') return true;

    return false;
};

const issueCsrfToken = (req, res) => {
    // Reuse an unexpired, correctly bound token across tabs and concurrent editor requests.
    const existing = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfToken = isValidCsrfToken(existing, req) ? existing : createCsrfToken(req);
    if (existing !== csrfToken) res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());
    res.set('Cache-Control', 'private, no-store');

    return res.status(200).json({
        success: true,
        csrfToken
    });
};

const csrfProtection = (req, res, next) => {
    if (isExcludedRoute(req)) return next();

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.get(CSRF_HEADER_NAME);

    if (
        !cookieToken ||
        !headerToken ||
        !timingSafeStringEqual(cookieToken, headerToken) ||
        !isValidCsrfToken(headerToken, req)
    ) {
        return res.status(403).json({
            success: false,
            requestId: req.id,
            code: 'INVALID_CSRF',
            error: 'Invalid CSRF token'
        });
    }

    return next();
};

module.exports = {
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    createCsrfToken,
    csrfProtection,
    issueCsrfToken,
    isValidCsrfToken
};
