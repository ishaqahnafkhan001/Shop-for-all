const { ipKeyGenerator } = require('express-rate-limit');
const { trafficLimit, quotaIp } = require('./trafficLimit');

const getIdentifier = (req) => (
    req.body?.phone ||
    req.body?.email ||
    req.body?.identifier ||
    quotaIp(req) ||
    ''
);

const otpRateLimiter = trafficLimit('otpRateLimiter', {
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 12 : 120,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(quotaIp(req))}:${String(getIdentifier(req)).trim().toLowerCase()}`,
    message: req => ({
        success: false,
        requestId: req.id,
        code: 'OTP_RATE_LIMITED',
        error: 'Too many verification attempts. Please try again later.'
    })
});

module.exports = {
    otpRateLimiter
};
