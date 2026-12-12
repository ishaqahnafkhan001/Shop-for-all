const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    _id: { type: String, required: true }, // Normalized recipient email, one current invitation per person.
    tokenHash: { type: String, required: true, unique: true },
    inviterAccount: mongoose.Schema.Types.ObjectId, inviterVersion: Number, accountRevision: Number,
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
});

module.exports = mongoose.model('SuperAdminInvitation', schema);
