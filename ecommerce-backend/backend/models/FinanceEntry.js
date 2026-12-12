'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;
const id = { type: Schema.Types.ObjectId, required: true };
const text = { type: String, required: true };
const integer = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };
const schema = new Schema({
    order_id: id, shop_id: id, operationId: text, revision: integer, actorId: id, userId: id,
    role: text, sessionVersion: integer, accountRevision: { type: Number, min: 0, validate: Number.isSafeInteger }, recordedAt: { type: Date, required: true },
    event: { ...text, enum: ['proposal', 'approval', 'hold'] },
    kind: { ...text, enum: ['collection', 'refund', 'remittance', 'reversal', 'correction'] },
    currency: { ...text, enum: ['BDT'] }, source: { ...text, enum: ['manual'] },
    expectedPaisa: integer, amountPaisa: integer, shippingPaisa: integer, taxPaisa: integer,
    returnId: Schema.Types.ObjectId, reverses: String, refundRevision: integer,
    keyId: String, dedupId: String, referenceHash: String, evidenceHash: String, proposalId: Schema.Types.ObjectId,
    snapshotHash: text, sealed: { ...text, select: false }
}, { versionKey: false, strict: 'throw' });

schema.index({ operationId: 1, event: 1 }, { unique: true });
schema.index({ shop_id: 1, order_id: 1, revision: 1 }, { unique: true });
schema.index({ referenceHash: 1 }, { unique: true, sparse: true });
schema.index({ evidenceHash: 1 }, { unique: true, sparse: true });

schema.index({ shop_id: 1, event: 1, recordedAt: 1 });

const immutable = () => { throw Error('Finance records are append-only'); };
schema.pre('save', function () { if (!this.isNew) immutable(); });
for (const method of ['replaceOne', 'updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne',
    'deleteMany', 'findOneAndReplace', 'findOneAndDelete', 'bulkWrite', 'insertMany']) schema.pre(method, immutable);
schema.pre('deleteOne', { query: false, document: true }, immutable);
module.exports = mongoose.model('FinanceEntry', schema);
