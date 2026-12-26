'use strict';

const mongoose = require('mongoose');

// Only the server's static, metadata-free WebP is stored. The merchant's PDF
// never leaves their browser. Publication is the only way to enable public reads.
const schema = new mongoose.Schema({
    shop_id: { type: mongoose.Schema.Types.ObjectId, required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, required: true },
    recordId: { type: String, required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
    image: { type: Buffer, required: true, select: false },
    publishedAt: Date,
    withdrawnAt: Date,
    expiresAt: Date
}, { timestamps: true });
schema.index({ shop_id: 1, productId: 1, recordId: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('ChapterPage', schema);
