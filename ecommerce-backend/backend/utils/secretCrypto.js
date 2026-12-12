'use strict';

const crypto = require('node:crypto');
const { material, unavailable } = require('../services/identity/keys');

function binding({ shopId, field, isLive = false } = {}) {
    if (!/^[a-f0-9]{24}$/i.test(String(shopId)) || !['pathao.client_id', 'pathao.client_secret',
        'pathao.username', 'pathao.password', 'redx.token'].includes(field) || typeof isLive !== 'boolean') unavailable();
    return [String(shopId).toLowerCase(), field, isLive];
}

const keys = () => material('SFA_COURIER_KEYS', 'courier-aead');
const associated = (id, context) => Buffer.from(JSON.stringify(['courier-v2', id, ...binding(context)]));
const encryptSecret = (value, context) => {
    if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > 8192) unavailable();
    const [{ id, key }] = keys();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(associated(id, context));
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return ['v2', id, ...[iv, cipher.getAuthTag(), ciphertext].map(buffer => buffer.toString('base64url'))].join(':');
};

function decode(value, length) {
    const bytes = Buffer.from(value, 'base64url');
    if (!bytes.length || (length && bytes.length !== length) || bytes.toString('base64url') !== value) unavailable();
    return bytes;
}

const decryptSecret = (value, context) => {
    try {
        if (typeof value !== 'string' || value.length > 12000) unavailable();
        const [version, id, nonce, tag, ciphertext, extra] = value.split(':');
        if (version !== 'v2' || extra !== undefined) unavailable();
        const key = keys().find(entry => entry.id === id)?.key;
        if (!key) unavailable();
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, decode(nonce, 12));
        decipher.setAAD(associated(id, context));
        decipher.setAuthTag(decode(tag, 16));
        return Buffer.concat([decipher.update(decode(ciphertext)), decipher.final()]).toString('utf8');
    } catch {
        // Never pass a plaintext or an unversioned historical value to a provider.
        unavailable();
    }
};

const pathaoFields = ['client_id', 'client_secret', 'username', 'password'];
function pathaoCredentials(shopId, fields, operation) {
    const isLive = fields.isLive;
    if (typeof isLive !== 'boolean') unavailable();
    const credentials = { isLive };
    for (const field of pathaoFields) {
        credentials[field] = operation(fields[field], { shopId, field: 'pathao.' + field, isLive });
    }
    return credentials;
}

const maskSecret = (value = '') => {
    const text = String(value || '').trim();
    if (!text) return '';
    const visible = text.slice(-4);
    return `${'•'.repeat(12)}${visible}`;
};

module.exports = {
    sealPathao: (shopId, fields) => pathaoCredentials(shopId, fields, encryptSecret),
    openPathao: (shopId, fields) => pathaoCredentials(shopId, fields, decryptSecret),
    decryptSecret,
    encryptSecret,
    maskSecret
};
