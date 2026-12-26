const mongoose = require('mongoose');
const { initializeCod } = require('../services/orders/codPolicy');
const { Schema } = mongoose;
const { createSnapshot, accepted } = require('../services/finance/accepted');

/**
 * 🔹 Order Item Snapshot
 * Stores product/variant info at purchase time.
 */
const orderItemSchema = new Schema({
    // Only populated by the transaction's server-side selection resolver.
    selection: { type: Schema.Types.Mixed, immutable: true },
    productId: {
        type: Schema.Types.ObjectId,
        ref: 'Product',
        required: true
    },

    variantId: {
        type: Schema.Types.ObjectId,
        required: true
    },

    title: {
        type: String,
        required: true,
        trim: true
    },

    sku: {
        type: String,
        trim: true,
        default: ''
    },

    attributes: [
        {
            name: {
                type: String,
                trim: true
            },
            value: {
                type: String,
                trim: true
            }
        }
    ],

    quantity: {
        type: Number,
        required: true,
        min: 1
    },

    price: {
        type: Number,
        required: true,
        min: 0
    },

    couponDiscount: { type: Number, min: 0 },

    buyingPrice: {
        type: Number,
        required: true,
        min: 0
    },

    total: {
        type: Number,
        required: true,
        min: 0
    },

    scheduledSale: {
        saleId: { type: Schema.Types.ObjectId, ref: 'ScheduledSale', default: null },
        revision: { type: Number, min: 0 },
        name: { type: String, trim: true, default: '' },
        discountType: { type: String, enum: ['percentage', 'fixed', null], default: null },
        discountValue: { type: Number, default: 0, min: 0 },
        discountAmount: { type: Number, default: 0, min: 0 },
        priority: { type: Number, default: 0, min: 0 },
        startsAt: { type: Date, default: null },
        endsAt: { type: Date, default: null }
    }

}, { _id: false });

/**
 * 🔹 Promotion Snapshot
 * Stores applied coupon state at order time.
 */
const orderPromotionSchema = new Schema({
    promotionId: { type: Schema.Types.ObjectId, immutable: true },
    revision: { type: Number, immutable: true },
    code: {
        type: String,
        uppercase: true,
        trim: true,
        default: null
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
        default: null
    },

    discountAmount: {
        type: Number,
        default: 0,
        min: 0
    },

    freeShipping: {
        type: Boolean,
        default: false
    }

}, { _id: false });

/**
 * 🔹 Payment Schema
 */
const paymentSchema = new Schema({
    // Legacy methods remain readable. New orders are checked by initializeCod.
    method: {
        type: String,
        enum: ['COD', 'BKASH', 'NAGAD', 'CARD'],
        required: true,
        default: 'COD'
    },

    status: {
        type: String,
        enum: ['Pending', 'Paid', 'Failed', 'Refunded'],
        default: 'Pending'
    },

    codLiabilityPaisa: { type: Number, immutable: true, min: 0, validate: Number.isSafeInteger },

    // Reserved for verified reconciliation. No customer or merchant endpoint
    // writes this evidence. Never serialize references from a policy query.
    verifiedCollection: {
        type: new Schema({
            amountPaisa: { type: Number, min: 1, validate: Number.isSafeInteger, required: true },
            verifiedAt: { type: Date, required: true },
            reference: { type: String, trim: true, required: true }
        }, { _id: false }),
        select: false,
        immutable: true,
        transform: () => undefined
    },

    transactionId: {
        type: String,
        trim: true,
        default: ''
    },

    paidAt: {
        type: Date,
        default: null
    }

}, { _id: false });

const cancellationSchema = new Schema({
    cancelledBy: {
        type: String,
        enum: ['customer', 'vendor', 'system', ''],
        default: ''
    },
    reason: {
        type: String,
        trim: true,
        maxlength: 160,
        default: ''
    },
    note: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ''
    },
    cancelledAt: {
        type: Date,
        default: null
    }
}, { _id: false });

const timelineEventSchema = new Schema({
    type: {
        type: String,
        trim: true,
        required: true
    },
    actorType: {
        type: String,
        enum: ['customer', 'vendor', 'system'],
        default: 'system'
    },
    message: {
        type: String,
        trim: true,
        default: ''
    },
    reason: {
        type: String,
        trim: true,
        default: ''
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

/**
 * 🔹 Shipping Schema
 */
const shippingSchema = new Schema({
    rateSnapshot: {
        ruleId: String, configurationVersion: Number, originalCharge: Number,
        discount: Number, finalCharge: Number, currency: String, district: String, legacy: Boolean
    },
    zone: {
        type: String,
        maxlength: 120,
        required: true
    },

    cost: {
        type: Number,
        required: true,
        min: 0
    },

    address: {
        fullName: {
            type: String,
            required: true,
            trim: true
        },

        phone: {
            type: String,
            required: true,
            trim: true
        },

        addressLine: {
            type: String,
            required: true,
            trim: true
        },

        city: {
            type: String,
            required: true,
            trim: true
        }
    },

    courier: {
        type: String,
        trim: true,
        default: ''
    },

    trackingId: {
        type: String,
        trim: true,
        default: ''
    },

    shippedAt: {
        type: Date,
        default: null
    },

    deliveredAt: {
        type: Date,
        default: null
    }

}, { _id: false });

const courierShipmentSchema = new Schema({
    provider: {
        type: String,
        enum: ['pathao', 'redx', ''],
        default: ''
    },
    trackingId: {
        type: String,
        trim: true,
        default: ''
    },
    status: {
        type: String,
        enum: ['not_queued', 'queued', 'syncing', 'synced', 'failed'],
        default: 'not_queued',
        index: true
    },
    charge: {
        type: Number,
        default: 0,
        min: 0
    },
    createdAt: {
        type: Date,
        default: null
    },
    lastSyncedAt: {
        type: Date,
        default: null
    },
    lastError: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ''
    },
    rawResponse: {
        type: Schema.Types.Mixed,
        default: null
    }
}, { _id: false });

/**
 * 🔹 Main Order Schema
 */
const orderSchema = new Schema({
    deliveryFactId: { type: Schema.Types.ObjectId, ref: 'FinancialFact' },
    refundRevision: { type: Number, default: 0, min: 0 },

    shop_id: {
        immutable: true,
        type: Schema.Types.ObjectId,
        ref: 'Shop',
        required: true,
        index: true
    },

    customer: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },

    // Legacy records have no checkout identity and confer no mailbox authority.
    checkoutIdentity: {
        type: new Schema({
            mode: { type: String, enum: ['guest', 'account'], required: true },
            accountId: { type: Schema.Types.ObjectId, ref: 'Account' },
            membershipId: { type: Schema.Types.ObjectId, ref: 'ShopMembership' },
            mailboxDigest: String,
            guestContactDigest: String
        }, { _id: false }),
        select: false,
        immutable: true,
        transform: () => undefined
    },

    items: {
        type: [orderItemSchema],
        required: true,
        validate: {
            validator: function (items) {
                return Array.isArray(items) && items.length > 0;
            },
            message: 'Order must contain at least one item'
        }
    },

    shipmentVersion: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    shipmentState: { type: String, default: 'not_dispatched' },
    financeCorrectionHold: { type: Boolean, default: false },
    financeRevision: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    acceptedAgreement: { type: Schema.Types.Mixed, immutable: true, select: false, transform: () => undefined },
    acceptedPricing: { type: Schema.Types.Mixed, immutable: true },

    pricing: {
        subtotal: {
            type: Number,
            required: true,
            min: 0
        },

        discount: {
            type: Number,
            default: 0,
            min: 0
        },

        shipping: {
            type: Number,
            required: true,
            min: 0
        },

        tax: {
            type: Number,
            default: 0,
            min: 0
        },

        total: {
            type: Number,
            required: true,
            min: 0
        }
    },

    /**
     * Must be null when no coupon is applied.
     */
    promotion: {
        type: orderPromotionSchema,
        default: null
    },

    payment: {
        type: paymentSchema,
        required: true
    },

    shipping: {
        type: shippingSchema,
        required: true
    },

    shippingProvider: {
        type: String,
        enum: ['pathao', 'redx', null],
        default: null,
        index: true
    },

    courierShipment: {
        type: courierShipmentSchema,
        default: () => ({})
    },

    status: {
        type: String,
        enum: [
            'Pending',
            'Confirmed',
            'Processing',
            'Shipped',
            'Delivered',
            'Cancelled',
            'Returned'
        ],
        default: 'Pending',
        index: true
    },

    notes: {
        type: String,
        trim: true,
        default: ''
    },

    cancellation: {
        type: cancellationSchema,
        default: () => ({})
    },

    timeline: {
        type: [timelineEventSchema],
        default: []
    },

    source: {
        type: String,
        trim: true,
        default: 'direct',
        index: true
    },

    checkoutIdempotencyKey: {
        type: String,
        trim: true,
        maxlength: 120,
        default: '',
        index: true
    },

    isPathaoSynced: {
        type: Boolean,
        default: false,
        index: true
    },

    pathaoConsignmentId: {
        type: String,
        trim: true,
        default: ''
    },

    pathaoSyncStatus: {
        type: String,
        enum: ['not_queued', 'queued', 'syncing', 'synced', 'failed'],
        default: 'not_queued',
        index: true
    },

    pathaoLastError: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ''
    },

    isDeleted: {
        type: Boolean,
        default: false
    }

}, {
    timestamps: true
});

/**
 * 🚀 Indexes
 */
orderSchema.index({ shop_id: 1, createdAt: -1 });
orderSchema.index({ shop_id: 1, 'items.selection.deliveryDate': 1 },
    { partialFilterExpression: { 'items.selection.deliveryDate': { $exists: true } } });
orderSchema.index({ shop_id: 1, 'checkoutIdentity.guestContactDigest': 1, 'promotion.code': 1 });
orderSchema.index({ shop_id: 1, 'promotion.code': 1, customer: 1 });
orderSchema.index({ shop_id: 1, 'checkoutIdentity.accountId': 1, 'promotion.code': 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ shop_id: 1, status: 1 });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ shop_id: 1, isDeleted: 1 });
orderSchema.index({ 'payment.status': 1, updatedAt: -1 });
orderSchema.index({ shop_id: 1, isDeleted: 1, createdAt: -1 });
orderSchema.index({ shop_id: 1, isDeleted: 1, status: 1, createdAt: -1 });
orderSchema.index(
    { shop_id: 1, customer: 1, checkoutIdempotencyKey: 1 },
    { unique: true, partialFilterExpression: { checkoutIdempotencyKey: { $type: 'string', $gt: '' } } }
);

/**
 * 🔒 Safety check before validation
 * No next() used here.
 */
orderSchema.pre('validate', function () {
    if (!this.items || this.items.length === 0) {
        throw new Error('Order must contain at least one item');
    }

    if (!this.pricing) {
        throw new Error('Order pricing is required');
    }
    if (this.isNew) {
        initializeCod(this);
        this.acceptedPricing = createSnapshot(this);
    } else if (this.isModified('items') && this.items.some(item => item.selection !== undefined)) {
        throw new Error('Order personalization cannot be replaced.');
    } else if (this.isModified('acceptedPricing') || this.isModified('acceptedAgreement')) {
        throw new Error('Accepted pricing cannot be replaced.');
    } else if (this.acceptedPricing && ['items', 'pricing', 'promotion', 'shipping.cost', 'payment.codLiabilityPaisa']
        .some(key => this.isModified(key))) {
        accepted(this);
    }

    if (!this.isNew && this.isModified('items')) {
        // A full array replacement could otherwise erase every selection before validation.
        this.$where = { ...this.$where, 'items.selection': { $exists: false } };
    }

    const subtotal = Number(this.pricing.subtotal || 0);
    const discount = Number(this.pricing.discount || 0);
    const shipping = Number(this.pricing.shipping || 0);
    const tax = Number(this.pricing.tax || 0);
    const total = Number(this.pricing.total || 0);

    const expectedTotal = Math.max(0, subtotal - discount + tax) + shipping;

    if (!Number.isFinite(expectedTotal)) {
        throw new Error('Invalid order pricing');
    }

    if (!Number.isFinite(total) || total < 0) {
        throw new Error('Order total cannot be negative');
    }
});

// Mixed snapshots must not be edited through a dotted update or a pipeline.
orderSchema.pre(['updateOne', 'findOneAndUpdate', 'updateMany'], function () {
    const update = this.getUpdate() || {};
    let touchesItems = false;
    const protectedKey = key => {
        if (key === 'items' || key.startsWith('items.')) touchesItems = true;
        return /^items(?:\.[^.]+)?\.selection(?:\.|$)/.test(key) ||
            ['acceptedPricing', 'acceptedAgreement'].some(name => key === name || key.startsWith(name + '.'));
    };
    const unsafe = Array.isArray(update) ? update.some(stage =>
        Object.entries(stage).some(([operator, fields]) =>
            !['$set', '$addFields'].includes(operator) || Object.keys(fields).some(protectedKey)))
        : Object.entries(update).some(([key, fields]) =>
        protectedKey(key) || (key.startsWith('$') && Object.keys(fields || {}).some(protectedKey)) ||
        (key === '$rename' && Object.values(fields || {}).some(value => protectedKey(String(value)))));
    if (unsafe) {
        throw new Error('Accepted pricing cannot be updated.');
    }
    // Match only ordinary orders for legacy line operations. A write cannot
    // detach a component, rewrite its SKU or erase personalization.
    if (touchesItems) this.where({ 'items.selection': { $exists: false } });
});

orderSchema.index({ shop_id: 1, 'shipping.deliveredAt': 1 });
module.exports = mongoose.model('Order', orderSchema);
