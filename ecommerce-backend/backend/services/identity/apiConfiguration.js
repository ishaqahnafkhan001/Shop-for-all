'use strict';

const { ring } = require('./keys');
const { createCsrfToken } = require('../../middlewares/csrf');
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
