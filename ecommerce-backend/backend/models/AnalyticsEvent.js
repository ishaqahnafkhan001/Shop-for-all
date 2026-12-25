const mongoose = require('mongoose');
const { Schema } = mongoose;

const ANALYTICS_EVENT_TYPES = [
    'product_view',
    'add_to_cart',
    'begin_checkout',
    'order_placed',
    'section_activity',
    'section_order',
    'search'
];

const RAW_ANALYTICS_RETENTION_DAYS = 180;

const getDefaultExpiry = () => {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + RAW_ANALYTICS_RETENTION_DAYS);
    return expiresAt;
};

const analyticsEventSchema = new Schema({
    // Pre-policy observations have no origin and are excluded from trusted reports.
    origin: { type: String, enum: ['storefront-v1', 'sections-v1'], immutable: true },
    shop_id: {
        immutable: true,
        type: Schema.Types.ObjectId,
        ref: 'Shop',
        required: true,
        index: true
    },
    sessionId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
        index: true
    },
    customer_id: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        default: null,
        index: true
    },
    eventType: {
        type: String,
        enum: ANALYTICS_EVENT_TYPES,
        required: true,
        index: true
    },
    product_id: {
        type: Schema.Types.ObjectId,
        ref: 'Product',
        default: null,
        index: true
    },
    variant_id: {
        type: Schema.Types.ObjectId,
        default: null
    },
    order_id: {
        type: Schema.Types.ObjectId,
        ref: 'Order',
        default: null,
        index: true
    },
    value: {
        type: Number,
        default: 0,
        min: 0
    },
    currency: {
        type: String,
        default: 'BDT',
        uppercase: true,
        trim: true,
        maxlength: 8
    },
    source: {
        type: String,
        trim: true,
        maxlength: 120,
        default: 'direct'
    },
    utm: {
        source: { type: String, trim: true, maxlength: 120, default: '' },
        medium: { type: String, trim: true, maxlength: 120, default: '' },
        campaign: { type: String, trim: true, maxlength: 160, default: '' },
        content: { type: String, trim: true, maxlength: 160, default: '' },
        term: { type: String, trim: true, maxlength: 160, default: '' }
    },
    device: {
        type: { type: String, trim: true, maxlength: 40, default: '' },
        browser: { type: String, trim: true, maxlength: 80, default: '' },
        os: { type: String, trim: true, maxlength: 80, default: '' }
    },
    pageUrl: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ''
    },
    referrer: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ''
    },
    metadata: {
        type: Schema.Types.Mixed,
        default: {}
    },
    expiresAt: {
        type: Date,
        default: getDefaultExpiry
    }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

analyticsEventSchema.index({ shop_id: 1, createdAt: -1 });
analyticsEventSchema.index({ shop_id: 1, eventType: 1, createdAt: -1 });
analyticsEventSchema.index({ shop_id: 1, product_id: 1, createdAt: -1 });
analyticsEventSchema.index({ sessionId: 1, createdAt: -1 });
analyticsEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const AnalyticsEvent = mongoose.model('AnalyticsEvent', analyticsEventSchema);
AnalyticsEvent.EVENT_TYPES = ANALYTICS_EVENT_TYPES;
AnalyticsEvent.RAW_RETENTION_DAYS = RAW_ANALYTICS_RETENTION_DAYS;

module.exports = AnalyticsEvent;
