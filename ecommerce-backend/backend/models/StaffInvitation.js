'use strict';
const mongoose = require('mongoose');
const { Schema } = mongoose;

const schema = new Schema({
    shop_id: { type: Schema.Types.ObjectId, ref: 'Shop', required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    inviterAccount: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    inviterMembership: { type: Schema.Types.ObjectId, ref: 'ShopMembership', required: true },
    inviterVersion: { type: Number, required: true },
    accountRevision: { type: Number, required: true },
    membershipRevision: { type: Number, required: true },
    recipientAccount: { type: Schema.Types.ObjectId, ref: 'Account', default: null },
    email: { type: String, required: true, trim: true, lowercase: true },
    fullName: { type: String, required: true, maxlength: 50 },
    phone: { type: String, default: '', maxlength: 40 },
    staffTitle: { type: String, default: '', maxlength: 80 },
    staffNote: { type: String, default: '', maxlength: 500 },
    permissions: { type: Map, of: Boolean, required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    status: { type: String, enum: ['pending', 'accepted', 'revoked'], default: 'pending' },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null }
}, { timestamps: true });

schema.index({ shop_id: 1, email: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });
module.exports = mongoose.model('StaffInvitation', schema);
