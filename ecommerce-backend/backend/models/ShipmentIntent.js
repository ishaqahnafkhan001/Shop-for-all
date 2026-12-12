'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;
const scope = { type: Schema.Types.ObjectId, immutable: true, required: true };
const number = { type: Number, min: 0, validate: Number.isSafeInteger, immutable: true, required: true };
const schema = new Schema({
    shop_id: scope, orderId: scope, jobId: scope,
    operationId: { type: String, required: true, immutable: true },
    provider: { type: String, enum: ['pathao', 'redx'], required: true, immutable: true },
    generation: number, expectedVersion: number, liabilityPaisa: number,
    fingerprint: { type: String, required: true, immutable: true },
    state: { type: String, required: true, enum: ['queued', 'claimed', 'submitting', 'accepted',
        'in_transit', 'delivered', 'confirmed_failed', 'cancelled', 'unknown', 'reconciliation_required'] },
    active: { type: Boolean, required: true, default: true },
    fence: { type: Number, min: 0, default: 0 },
    owner: String, leaseUntil: Date, submittedAt: Date, acceptedAt: Date,
    lateObservation: { reference: String, observedAt: Date, fence: Number },
    providerReference: String, failureEvidence: String, reviewReason: String, intervention: Boolean
}, { timestamps: true });
schema.index({ shop_id: 1, orderId: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ shop_id: 1, orderId: 1, generation: 1 }, { unique: true });
schema.index({ operationId: 1 }, { unique: true });
schema.index({ jobId: 1 }, { unique: true });
schema.index({ provider: 1, providerReference: 1 },
    { unique: true, partialFilterExpression: { providerReference: { $type: 'string' } } });
schema.index({ state: 1, leaseUntil: 1 });
module.exports = mongoose.model('ShipmentIntent', schema);
