const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    shop_id: { immutable: true, type: mongoose.Schema.Types.ObjectId, required: true },
    operationId: { type: String, required: true },
    fingerprint: { type: String, required: true },
    count: Number,
    mode: String
}, { timestamps: true });
schema.index({ shop_id: 1, operationId: 1 }, { unique: true });
module.exports = mongoose.model('CatalogImport', schema);
