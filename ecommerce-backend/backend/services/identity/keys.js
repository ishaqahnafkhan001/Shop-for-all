'use strict';

const { createHmac, hkdfSync } = require('node:crypto');

function unavailable() {
    throw Object.assign(new Error('Cryptographic key configuration unavailable'), { code: 'KEYS_UNAVAILABLE' });
}

// JSON key rings are supplied by the operator, never by a request. The
// active key writes. Each retained entry can still validate a bounded proof.
function ring(variable) {
    let value;
    try { value = JSON.parse(process.env[variable]); } catch { unavailable(); }
    const { active, keys } = value || {};
    if (!keys || typeof keys !== 'object' || Array.isArray(keys) || typeof active !== 'string' ||
        !Object.hasOwn(keys, active) || Object.keys(keys).length > 4) unavailable();
    const ids = [active, ...Object.keys(keys).filter(id => id !== active)];
    if (new Set(Object.values(keys)).size !== ids.length) unavailable();
    return ids.map(id => {
        if (!/^[a-zA-Z0-9_-]{1,24}$/.test(id) || typeof keys[id] !== 'string' ||
            !/^[a-f0-9]{64}$/.test(keys[id])) unavailable();
        return { id, key: Buffer.from(keys[id], 'hex') };
    });
}
function material(variable, purpose) {
    if (!/^[a-z0-9-]{2,64}$/.test(purpose)) unavailable();
    return ring(variable).map(({ id, key }) => ({ id,
        key: Buffer.from(hkdfSync('sha256', key, 'shop-for-all/v1', variable + '/' + purpose, 32)) }));
}
const candidates = (purpose, value) => material('SFA_PROOF_KEYS', purpose).map(({ key }) =>
    createHmac('sha256', key).update(String(value)).digest('hex'));
const mac = (purpose, value) => candidates(purpose, value)[0];

module.exports = { ring, material, mac, candidates, unavailable };
