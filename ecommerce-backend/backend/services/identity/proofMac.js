'use strict';

const { createHmac, timingSafeEqual } = require('node:crypto');
const { material } = require('./keys');

// The version and key ID are authenticated. Unknown versions never fall back
// to a session key or to trial verification against an unbounded key set.
const keys = purpose => material('SFA_PROOF_KEYS', purpose);
function signature({ id, key }, value) {
    const prefix = 'v2~' + id + '~';
    return prefix + createHmac('sha256', key).update(prefix).update(value).digest('base64url');
}

const signProof = (purpose, value) => signature(keys(purpose)[0], value);
const proofCandidates = (purpose, value) => keys(purpose).map(entry => signature(entry, value));
function verifyProof(purpose, value, supplied) {
    if (typeof supplied !== 'string' || !/^v2~[a-zA-Z0-9_-]{1,24}~[a-zA-Z0-9_-]{43}$/.test(supplied)) return false;
    const entry = keys(purpose).find(candidate => candidate.id === supplied.split('~')[1]);
    return !!entry && timingSafeEqual(Buffer.from(supplied), Buffer.from(signature(entry, value)));
}
module.exports = { signProof, proofCandidates, verifyProof };
