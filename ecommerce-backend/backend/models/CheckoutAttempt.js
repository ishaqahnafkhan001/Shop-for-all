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
    state: { type: String, enum: ['pending', 'confirmed'], default: 'pending' }
}, { timestamps: true });
schema.index({ shop_id: 1, orderId: 1 }, { unique: true });
module.exports = mongoose.model('CheckoutAttempt', schema);
