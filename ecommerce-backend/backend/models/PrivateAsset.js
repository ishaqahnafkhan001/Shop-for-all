'use strict';

const { Schema, model } = require('mongoose');
const ref = { type: Schema.Types.ObjectId, immutable: true, required: true };
const fixed = { type: String, immutable: true, required: true };
const schema = new Schema({
    shop_id: ref, resourceId: ref, ownerId: ref, purpose: fixed, mime: fixed,
    provider: { ...fixed, default: 'mongo-encrypted' },
    classification: { ...fixed, default: 'private' },
    operations: { ...fixed, default: 'authorized-read' },
    retention: { ...fixed, default: 'hold-until-approved-disposition' },
    state: { type: String, enum: ['staged', 'committed', 'revoked', 'abandoned'], required: true },
    keyId: fixed, sealed: { type: Buffer, select: false },
    stagedUntil: { type: Date, immutable: true }, revision: { type: Number, default: 0 },
    // A proof is staged before checkout. Bind it to the order at commit time.
    fulfillmentOrder: { type: Schema.Types.ObjectId }
}, { timestamps: true, strict: 'throw' });
schema.index({ shop_id: 1, resourceId: 1, purpose: 1 });
schema.index({ state: 1, stagedUntil: 1 });
module.exports = model('PrivateAsset', schema);
