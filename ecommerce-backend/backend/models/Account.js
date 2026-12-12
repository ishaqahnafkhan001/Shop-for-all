const mongoose = require('mongoose');
const { Schema } = mongoose;
const { PLATFORM_ROLES } = require('../config/platformPermissions');

const accountSchema = new Schema({
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        match: [/^\S+@\S+\.\S+$/, 'Please use a valid email address']
    },
    passwordHash: {
        type: String,
        required: true,
        select: false
    },
    fullName: {
        type: String,
        required: true,
        trim: true,
        minlength: 3,
        maxlength: 50
    },
    phone: {
        type: String,
        trim: true,
        default: ''
    },
    phoneVerified: {
        type: Boolean,
        default: false
    },
    phoneVerifiedAt: Date,
    emailVerified: {
        type: Boolean,
        default: false
    },
    emailVerifiedAt: Date,
    status: {
        type: String,
        enum: ['Active', 'Suspended'],
        default: 'Active'
    },
    platformRole: {
        type: String,
        enum: ['None', ...PLATFORM_ROLES],
        default: 'None'
    }
}, { timestamps: true });

// Pending challenges never reserve a number. Enrollment and subsequent
// verification both store the canonical Bangladesh number before claiming it.
accountSchema.index({ phone: 1 }, {
    name: 'unique_verified_phone',
    unique: true,
    partialFilterExpression: { phoneVerified: true }
});

require('../services/identity/revisions')(accountSchema, ["passwordHash","status","platformRole","email"]);

module.exports = mongoose.model('Account', accountSchema);
