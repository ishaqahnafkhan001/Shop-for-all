'use strict';

const { ring } = require('./keys');
const { createCsrfToken } = require('../../middlewares/csrf');
const { httpPolicy } = require('../../middlewares/httpSecurity');
const recovery = require('../checkout/recoveryKeys');

// Exercise the same parsers used at request time. Never return key material,
// raw exception messages, or a connection string in startup diagnostics.
function validateCheckoutConfiguration() {
    ring('SFA_PROOF_KEYS');
    recovery.validateConfiguration();
}

function apiConfigurationIssues() {
    const invalid = [];
    const check = (name, validate) => {
        try { validate(); } catch { invalid.push(name); }
    };
    const env = process.env;
    check('API_HOSTS, ADMIN_APP_URL, CORS_ORIGINS or TRUSTED_PROXY_IPS', () => {
        const policy = httpPolicy({ ...env, NODE_ENV: 'production' });
        // app.listen serves HTTP. Without a trusted immediate TLS proxy,
        // req.secure is always false, including for the readiness probe.
        if (!policy.trusted) invalid.push('TRUSTED_PROXY_IPS');
        if (!env.API_HOSTS) invalid.push('API_HOSTS');
    });
    check('ADMIN_APP_URL', () => {
        const origin = env.ADMIN_APP_URL;
        if (!origin || origin.includes(',') || new URL(origin).origin !== origin) throw Error();
    });
    check('PLATFORM_ROOT_DOMAIN', () => {
        const domain = env.PLATFORM_ROOT_DOMAIN;
        if (!domain || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) throw Error();
        httpPolicy({ NODE_ENV: 'production', API_HOSTS: domain });
    });
    check('PUBLIC_API_URL (HTTPS on a hostname in API_HOSTS)', () => {
        const api = new URL(env.PUBLIC_API_URL);
        if (api.protocol !== 'https:' || api.username || api.password || api.port || api.search || api.hash ||
            !['/', '/api', '/api/'].includes(api.pathname) ||
            !env.API_HOSTS?.split(',').some(host => host.trim() === api.hostname)) throw Error();
    });
    check('CSRF_SECRET', () => createCsrfToken({ cookies: {} }));
    check('STOREFRONT_PROXY_SECRET', () => {
        const key = process.env.STOREFRONT_PROXY_SECRET;
        if (!key || Buffer.byteLength(key) < 32 || key === process.env.JWT_SECRET) throw Error();
    });
    for (const name of ['SFA_PROOF_KEYS', 'SFA_SESSION_KEYS']) check(name, () => ring(name));
    check('SFA_CHECKOUT_KEYS or historical read key', recovery.validateConfiguration);
    return invalid;
}

function validateApiConfiguration() {
    const invalid = apiConfigurationIssues();
    if (invalid.length) throw Error('Invalid or missing API configuration (' + invalid.join(', ') + ')');
}

module.exports = { apiConfigurationIssues, validateApiConfiguration, validateCheckoutConfiguration };
