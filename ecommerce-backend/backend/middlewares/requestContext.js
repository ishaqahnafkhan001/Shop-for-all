const crypto = require('crypto');
const logger = require('../services/logger');

exports.requestContext = (req, res, next) => {
    // An inbound ID is untrusted and could itself contain a credential.
    req.id = crypto.randomUUID();
    res.setHeader('x-request-id', req.id);

    const startedAt = Date.now();
    res.on('finish', () => {
        const durationMs = Date.now() - startedAt;
        const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
        logger[level]('http_request', {
            requestId: req.id,
            method: req.method,
            route: typeof req.route?.path === 'string' ? req.route.path : '[unmatched]',
            status: res.statusCode,
            durationMs
        });
    });

    next();
};
