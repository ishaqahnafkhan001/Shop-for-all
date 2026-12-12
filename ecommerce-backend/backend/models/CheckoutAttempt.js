'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// A durable commit fence. Absence of an order is never proof of a failed commit.
// No TTL: dropping a key could authorize an independent second purchase.
const schema = new Schema({
    _id: String,
    shop_id: { type: Schema.Types.ObjectId, required: true, immutable: true },
    orderId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    receipt: { type: Schema.Types.Mixed, required: true, immutable: true },
    actor: { type: String, required: true, immutable: true },
    sessionDigest: { type: String, required: true, immutable: true },
    fingerprint: { type: String, required: true, immutable: true },
    proofUntil: { type: Date, required: true, immutable: true },
    version: { type: Number, required: true, immutable: true },
    // A precommit owner must win the prepared -> committing CAS. Once that
    // happens no lease timeout can authorize a second purchase.
    operationId: String,
    phase: { type: String, enum: ['prepared', 'committing', 'committed', 'aborted', 'abandoned'] },
    state: { type: String, enum: ['pending', 'confirmed', 'failed', 'abandoned'], default: 'pending' },
    activeSession: String,
    customerId: Schema.Types.ObjectId,
    contact: String,
    receiptDigest: String,
    reconcileAfter: Date,
    reconcileOwner: String,
    reconcileUntil: Date,
    reconcileFence: { type: Number, default: 0 },
    reviewReason: String,
    decisionAt: Date,
    previousOperation: String
}, { timestamps: true });
schema.index({ shop_id: 1, orderId: 1 }, { unique: true });
schema.index({ state: 1, reconcileAfter: 1, _id: 1 });
schema.index({ shop_id: 1, actor: 1, createdAt: -1 });
schema.index({ shop_id: 1, contact: 1, createdAt: -1 });
schema.index({ shop_id: 1, activeSession: 1 },
    { unique: true, partialFilterExpression: { activeSession: { $type: 'string' } } });
module.exports = mongoose.model('CheckoutAttempt', schema);
