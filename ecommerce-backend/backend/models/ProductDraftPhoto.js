const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    shop_id: { immutable: true, type: mongoose.Schema.Types.ObjectId, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, required: true },
    draftId: { type: String, required: true },
    photoKey: { type: String, required: true },
    state: { type: String, enum: ['uploading', 'ready', 'cleaning'], default: 'uploading' },
    publicId: String,
    url: String,
    expiresAt: { type: Date, required: true }
});
schema.index({ shop_id: 1, actor: 1, draftId: 1, state: 1 });
schema.index({ expiresAt: 1 });

module.exports = mongoose.model('ProductDraftPhoto', schema);
