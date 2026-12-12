'use strict';

const { createHmac, randomBytes, createCipheriv, createDecipheriv, createHash } = require('node:crypto');
const { fault } = require('./authority');

const { material, ring } = require('../identity/keys');
const unavailable = () => { throw fault('FINANCE_UNAVAILABLE', 503); };
const dedup = () => {
    const raw = process.env.COD_EVIDENCE_DEDUP_KEY;
    if (!/^[a-f0-9]{64}$/.test(raw || '') || (process.env.COD_EVIDENCE_KEY !== undefined &&
        process.env.COD_EVIDENCE_KEY !== raw)) unavailable();
    return Buffer.from(raw, 'hex');
};
const fingerprint = (scope, value) => createHmac('sha256', dedup()).update(JSON.stringify([scope, value])).digest('hex');
const namespace = () => fingerprint('namespace', 'cod-v1');
function encryption() {
    if (ring('COD_EVIDENCE_KEYS').some(entry => entry.key.equals(dedup()))) unavailable();
    return material('COD_EVIDENCE_KEYS', 'private-cod');
}
async function provenance(session) {
    const Entry = require('../../models/FinanceEntry');
    const id = namespace();
    // Existing rows fix the equality namespace. Never rehash the ledger or
    // accept an alternative namespace just because its ciphertext decrypts.
    if (await Entry.exists({ dedupId: { $exists:true, $ne:id } }).session(session)) unavailable();
    const historical = await Entry.findOne({ dedupId: { $exists:false } }).select('+sealed').session(session).lean();
    if (historical) {
        if (process.env.COD_EVIDENCE_KEY !== process.env.COD_EVIDENCE_DEDUP_KEY) unavailable();
        // Prove that the declared historical root actually opens an old fact.
        // A changed pair of environment values must not start a fresh namespace.
        try { authenticate(historical); } catch { unavailable(); }
    }
    return { dedupId:id, keyId:encryption()[0].id };
}
const snapshotHash = snapshot => createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
function binding(row) {
    return Buffer.from(JSON.stringify(['cod-v1', row._id, row.shop_id, row.order_id, row.operationId,
        row.revision, row.actorId, row.userId, row.role, row.sessionVersion, row.recordedAt, row.kind,
        row.event, row.source, row.currency, row.amountPaisa, row.expectedPaisa, row.snapshotHash,
        row.referenceHash, row.evidenceHash, row.returnId, row.shippingPaisa, row.taxPaisa,
        row.refundRevision, row.reverses, row.proposalId, ...(row.accountRevision === undefined ? [] : [row.accountRevision]),
        ...(row.keyId === undefined ? [] : [row.keyId, row.dedupId])]));
}
function seal(row, data) {
    const nonce = randomBytes(12);
    const active = encryption()[0];
    if (active.id !== row.keyId || row.dedupId !== namespace()) unavailable();
    const cipher = createCipheriv('aes-256-gcm', active.key, nonce);
    cipher.setAAD(binding(row));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64');
}
function authenticate(row) {
    const bytes = Buffer.from(row.sealed, 'base64');
    const legacy = row.keyId === undefined && row.dedupId === undefined;
    const entry = legacy ? null : encryption().find(candidate => candidate.id === row.keyId);
    if (legacy ? !process.env.COD_EVIDENCE_KEY : !entry || row.dedupId !== namespace()) unavailable();
    const cipher = createDecipheriv('aes-256-gcm', legacy ? dedup() : entry.key, bytes.subarray(0, 12));
    cipher.setAAD(binding(row));
    cipher.setAuthTag(bytes.subarray(12, 28));
    cipher.update(bytes.subarray(28));
    cipher.final();
}
module.exports = { provenance, fingerprint, snapshotHash, seal, authenticate };
