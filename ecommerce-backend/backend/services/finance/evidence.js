'use strict';

const { createHmac, randomBytes, createCipheriv, createDecipheriv, createHash } = require('node:crypto');
const { fault } = require('./authority');

const key = () => {
    if (!/^[a-f0-9]{64}$/.test(process.env.COD_EVIDENCE_KEY || '')) throw fault('FINANCE_UNAVAILABLE', 503);
    return Buffer.from(process.env.COD_EVIDENCE_KEY, 'hex');
};

const fingerprint = (scope, value) => createHmac('sha256', key()).update(JSON.stringify([scope, value])).digest('hex');
const snapshotHash = snapshot => createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
function binding(row) {
    return Buffer.from(JSON.stringify(['cod-v1', row._id, row.shop_id, row.order_id, row.operationId,
        row.revision, row.actorId, row.userId, row.role, row.sessionVersion, row.recordedAt, row.kind,
        row.event, row.source, row.currency, row.amountPaisa, row.expectedPaisa, row.snapshotHash,
        row.referenceHash, row.evidenceHash, row.returnId, row.shippingPaisa, row.taxPaisa,
        row.refundRevision, row.reverses, row.proposalId, ...(row.accountRevision === undefined ? [] : [row.accountRevision])]));
}
function seal(row, data) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), nonce);
    cipher.setAAD(binding(row));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64');
}
function authenticate(row) {
    const bytes = Buffer.from(row.sealed, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
    cipher.setAAD(binding(row));
    cipher.setAuthTag(bytes.subarray(12, 28));
    cipher.update(bytes.subarray(28));
    cipher.final();
}
module.exports = { fingerprint, snapshotHash, seal, authenticate };
