'use strict';

const { Schema, model } = require('mongoose');

// Strongly bounded active set. Exposure is cumulative and never reset by a
// process restart, a merchant plan change, or the AI result retention timer.
const aiSpendBudgetSchema = new Schema({
    _id: { type: String, required: true },
    exposureMicros: { type: Number, min: 0, required: true },
    attempts: { type: Number, min: 0, required: true },
    active: [{ type: String }],
    unknown: { type: Number, min: 0, required: true }
}, { timestamps: true });
aiSpendBudgetSchema.index({ updatedAt: 1 });
module.exports = model('AiSpendBudget', aiSpendBudgetSchema);
