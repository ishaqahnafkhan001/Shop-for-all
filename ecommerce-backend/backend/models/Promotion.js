const mongoose = require('mongoose');
const { Schema } = mongoose;
const { termsError } = require('../services/promotionRules');

/**
 * 🔹 Promotion / Coupon Schema
 */
const promotionSchema = new Schema({

    shop_id: {
        type: Schema.Types.ObjectId,
        ref: 'Shop',
        required: true,
        immutable: true,
        index: true
    },

    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120
    },

    code: {
        type: String,
        required: true,
        uppercase: true,
        trim: true,
        maxlength: 40
    },

    type: {
        type: String,
        enum: [
            'PERCENTAGE',
            'FIXED_AMOUNT',
            'BUY_X_GET_Y',
            'FREE_SHIPPING',
            'FIRST_ORDER'
        ],
        required: true
    },

    value: {
        type: Number,
        default: 0,
        min: 0
    },

    appliesTo: {
        scope: {
            type: String,
            enum: ['ALL', 'PRODUCTS', 'CATEGORIES', 'COLLECTIONS'],
            default: 'ALL'
        },

        productIds: [
            {
                type: Schema.Types.ObjectId,
                ref: 'Product'
            }
        ],

        categoryIds: [{ type: Schema.Types.ObjectId, ref: 'Category' }],

        categories: [
            {
                type: String,
                trim: true
            }
        ],

        collectionIds: [
            {
                type: Schema.Types.ObjectId,
                ref: 'Collection'
            }
        ]
    },

    buyXGetY: {
        buyQuantity: {
            type: Number,
            default: 0,
            min: 0
        },

        getQuantity: {
            type: Number,
            default: 0,
            min: 0
        },

        getDiscountPercent: {
            type: Number,
            default: 100,
            min: 0,
            max: 100
        }
    },

    minSubtotal: {
        type: Number,
        default: 0,
        min: 0
    },

    startsAt: {
        type: Date,
        default: Date.now
    },

    expiresAt: {
        type: Date,
        default: null
    },

    usageLimit: {
        type: Number,
        default: null,
        min: 0
    },

    usageCount: {
        type: Number,
        default: 0,
        min: 0
    },

    perCustomerLimit: {
        type: Number,
        default: 1,
        min: 1
    },

    isActive: {
        type: Boolean,
        default: true
    },
    archivedAt: { type: Date, default: null },
    // Present only after a new code passes the tenant history check.
    identityVersion: { type: Number, enum: [1], immutable: true },
    planInactiveAt: {
        type: Date,
        default: null
    },
    planInactiveFor: {
        type: String,
        trim: true,
        lowercase: true,
        default: ''
    },
    planPreviousActive: {
        type: Boolean,
        default: false
    }

}, {
    timestamps: true,
    optimisticConcurrency: true
});

/**
 * 🚀 Indexes
 */
promotionSchema.index({ shop_id: 1, code: 1 }, { unique: true });
promotionSchema.index({ shop_id: 1, isActive: 1, expiresAt: 1 });
promotionSchema.index({ shop_id: 1, type: 1 });

/**
 * 🔒 Normalize before validation
 * Important: Do not use next() here.
 */
promotionSchema.pre('validate', function () {
    if (this.code) {
        this.code = String(this.code).trim().toUpperCase();
    }

    if (this.name) {
        this.name = String(this.name).trim();
    }

    if (this.type === 'FREE_SHIPPING') {
        this.value = 0;
    }

    if (!this.appliesTo) {
        this.appliesTo = {
            scope: 'ALL',
            productIds: [],
            categories: [],
            collectionIds: []
        };
    }

    if (this.appliesTo.scope === 'ALL') {
        this.appliesTo.productIds = [];
        this.appliesTo.categories = [];
        this.appliesTo.categoryIds = [];
        this.appliesTo.collectionIds = [];
    }
});

// Validate the merged terms, including values omitted from a partial edit.
promotionSchema.pre('validate', function () {
    const problem = termsError(this);
    if (problem) this.invalidate('value', problem);
});

module.exports = mongoose.model('Promotion', promotionSchema);
