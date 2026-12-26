'use strict';

const { createHmac } = require('node:crypto');
const { material } = require('../identity/keys');

function entries(purpose) {
    const entries = material('SFA_CHECKOUT_KEYS', purpose);
    const legacy = process.env.SFA_CHECKOUT_LEGACY_READ_KEY;
    if (legacy !== undefined) {
        if (Buffer.byteLength(legacy) < 32 || legacy === process.env.JWT_SECRET) throw Error('Invalid historical read key');
        entries.push({ id: '', key: Buffer.from(legacy) });
    }
    return entries;
}

function candidates(purpose, data, encoding = 'hex') {
    return entries(purpose).map(({ id, key }) => {
        const prefix = id ? id + '.' : '';
        return prefix + createHmac('sha256', key).update(prefix).update(JSON.stringify(data)).digest(encoding);
    });
}

function currentGrant(token) {
    if (typeof token !== 'string' || token.length > 68) return false;
    return entries('guest-recovery').some(({ id }) => {
        const prefix = id ? id + '.' : '';
        return token.startsWith(prefix) && /^[a-zA-Z0-9_-]{43}$/.test(token.slice(prefix.length));
    });
}

function validateConfiguration() {
    entries('guest-recovery');
}

module.exports = { candidates, currentGrant, validateConfiguration };
