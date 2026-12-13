'use strict';

const mongoose = require('mongoose');

// Fixed footprint per plan. Rows carry neither shop data nor entitlements.
// No TTL. Only enrollment can create them, never an ordinary update/upsert.
const { slots: SLOTS } = require('../config/planCheckoutFences');
const schema = new mongoose.Schema({
    planId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
    slot: { type: Number, min: 0, max: SLOTS - 1, required: true, immutable: true, validate: Number.isInteger },
    revision: { type: Number, min: 0, required: true, validate: Number.isSafeInteger },
    stamp: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { versionKey: false, collection: 'plancheckoutfences' });
schema.index({ planId: 1, slot: 1 }, { unique: true });
schema.statics.slots = Object.freeze(Array.from({ length: SLOTS }, (_, i) => i));
schema.statics.slotFor = shopId => {
    // ObjectId counter bits distribute consecutively created shops. Collisions
    // merely add write contention. The slot is never a tenant identifier.
    if (!mongoose.isObjectIdOrHexString(shopId)) throw Error('Invalid checkout shop');
    return parseInt(String(shopId).slice(-6), 16) % SLOTS;
};

module.exports = mongoose.model('PlanCheckoutFence', schema);
