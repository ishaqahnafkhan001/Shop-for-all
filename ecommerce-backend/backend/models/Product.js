const { PRODUCT_FIELD_LIMITS: limits, productSlug } = require('@scaleup/storefront-theme/product-fields');
const { displayPrice, parseTaka, discountedPrice } = require('../services/finance/money');
const { consistentBalance, reviewRequired } = require('../services/inventoryQuantity');
const mongoose = require('mongoose');
const { Schema } = mongoose;

const keyValueSchema = new Schema({
    title: { type: String, trim: true, default: '' },
    value: { type: String, trim: true, default: '' },
    point: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, default: '' }
}, { _id: false });

const sellerFactsSchema = new Schema({
    brand: { type: String, trim: true, maxlength: 100, default: '' },
    model: { type: String, trim: true, maxlength: 100, default: '' },
    material: { type: String, trim: true, maxlength: 160, default: '' },
    dimensions: { type: String, trim: true, maxlength: 120, default: '' },
    packageContents: { type: String, trim: true, maxlength: 300, default: '' }
}, { _id: false });

const normalizeContentRows = (rows = [], { sellingPoints = false } = {}) => (
    Array.isArray(rows)
        ? rows
            .map(row => {
                const title = String(row?.title || row?.point || row?.label || row?.name || '').trim();
                const value = String(row?.value || row?.reason || row?.description || row?.text || '').trim();
                if (!title && !value) return null;

                return sellingPoints
                    ? { title, value, point: String(row?.point || title).trim(), reason: String(row?.reason || value).trim() }
                    : { title, value };
            })
            .filter(Boolean)
        : []
);

const productOptionSchema = new Schema({
    name: { type: String, required: true, trim: true, lowercase: true },
    values: [{
        value: { type: String, required: true, trim: true },
        label: { type: String, trim: true, default: '' },
        swatch: { type: String, trim: true, default: '' },
        sortOrder: { type: Number, default: 0 }
    }],
    sortOrder: { type: Number, default: 0 }
}, { _id: true });

const variantSchema = new Schema({
    sku: { type: String, trim: true },
    barcode: { type: String, trim: true, default: '' },
    attributes: [
        {
            name: { type: String, required: true },
            value: { type: String, required: true }
        }
    ],
    optionKey: { type: String, trim: true, index: true },
    stock: { type: Number, required: true, min: 0 },
    priceOverride: { type: Number },
    pricing: {
        price: { type: Number, min: 0 },
        compareAtPrice: { type: Number, min: 0 },
        costPrice: { type: Number, min: 0 }
    },
    inventory: {
        stock: { type: Number, min: 0, default: 0 },
        reservedStock: { type: Number, min: 0, default: 0 },
        lowStockThreshold: { type: Number, min: 0, default: 5 },
        lowStockAlertActive: { type: Boolean, default: false },
        lowStockAlertStatus: {
            type: String,
            enum: ['not_triggered', 'queued', 'sent', 'failed'],
            default: 'not_triggered'
        },
        lowStockAlertSentAt: { type: Date, default: null },
        trackQuantity: { type: Boolean, default: true },
        allowOversell: { type: Boolean, default: false }
    },
    image: String,
    weight: { type: Number, min: 0 },
    dimensions: {
        length: { type: Number, min: 0 },
        width: { type: Number, min: 0 },
        height: { type: Number, min: 0 },
        unit: { type: String, enum: ['cm', 'in'], default: 'cm' }
    },
    status: {
        type: String,
        enum: ['active', 'draft', 'archived'],
        default: 'active',
        index: true
    },
    tax: {
        taxable: { type: Boolean, default: true },
        taxCode: { type: String, trim: true, default: '' },
        rate: { type: Number, min: 0, max: 100 }
    },
    isActive: { type: Boolean, default: true }
}, { _id: true });

const productSchema = new Schema({
    // Tenant Reference
    shop_id: { immutable: true, type: Schema.Types.ObjectId, ref: 'Shop', required: true, index: true },

    title: { type: String, required: true, trim: true, index: true },
    slug: { type: String, trim: true, lowercase: true },
    description: { type: String, required: true },
    category: { type: String, index: true },
    tags: [{ type: String, trim: true, lowercase: true, index: true }],
    collections: [{ type: Schema.Types.ObjectId, ref: 'Collection', index: true }],
    images: [String],
    coverMediaId: { type: String, trim: true, default: '' },
    imageAltText: { type: String, trim: true, maxlength: limits.imageAlt, default: '' },
    videos: [String],
    options: [productOptionSchema],
    status: {
        type: String,
        enum: ['Draft', 'Published', 'Archived'],
        default: 'Published',
        index: true
    },
    publicationStatus: {
        type: String,
        enum: ['draft', 'scheduled', 'published'],
        default: 'published',
        index: true
    },
    publishAt: {
        type: Date,
        default: null,
        index: true
    },
    schedulePlanBlockedAt: { type: Date, default: null, index: true },
    schedulePlanBlockedReason: { type: String, trim: true, maxlength: 240, default: '' },
    planPausedPublication: {
        active: { type: Boolean, default: false },
        publishAt: { type: Date, default: null },
        pausedAt: { type: Date, default: null },
        planKey: { type: String, trim: true, lowercase: true, default: '' }
    },
    publishedAt: {
        type: Date,
        default: null
    },
    seo: {
        title: { type: String, trim: true, maxlength: limits.seoTitle, default: '' },
        description: { type: String, trim: true, maxlength: limits.seoDescription, default: '' }
    },

    pricing: {
        buyingPrice: { type: Number, required: true },
        sellingPrice: { type: Number, required: true },
        discount: { type: Number, default: 0, min: 0, max: 100 }
    },

    variants: {
        type: [variantSchema],
        validate: [v => v.length > 0, 'A product must have at least one variant']
    },

    features: [keyValueSchema],
    specifications: [keyValueSchema],
    comments: [keyValueSchema], // Customer-facing extra notes
    sellerFacts: { type: sellerFactsSchema, default: () => ({}) },

    // 🌟 FAST REVIEW METADATA
    averageRating: { type: Number, default: 0 },
    numReviews: { type: Number, default: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },

    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    planArchive: {
        active: { type: Boolean, default: false, index: true },
        planKey: { type: String, trim: true, lowercase: true, default: '' },
        archivedAt: { type: Date, default: null },
        previousStatus: {
            type: String,
            enum: ['', 'Draft', 'Published', 'Archived'],
            default: ''
        },
        previousIsActive: { type: Boolean, default: true },
        reconciliationId: { type: String, trim: true, default: '' }
    },
    entitlementMedia: {
        restricted: { type: Boolean, default: false },
        visibleSources: [{ type: String, trim: true }],
        restrictedAt: { type: Date, default: null },
        planKey: { type: String, trim: true, lowercase: true, default: '' }
    },

}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Reject new malformed prices. A stock or metadata update must not reprice a legacy item.
productSchema.pre('validate', function () {
    // CSV preview, bulk edits and normal saves must all reject a missing or
    // invalid historical reservation before a document save can default it.
    if (this.variants) {
        const ids = new Set();
        let total = 0;
        for (const variant of this.variants) {
            const id = String(variant._id);
            total += variant.stock;
            if (!variant._id || ids.has(id) || !consistentBalance(variant) || !Number.isSafeInteger(total)) throw reviewRequired();
            ids.add(id);
        }
    }
    if (this.isNew || this.isModified('variants')) {
        for (const [index, variant] of (this.variants || []).entries()) {
            if (this.isNew || variant.isNew || this.isModified('variants.' + index + '.tax') ||
                this.isModified('variants.' + index + '.inventory.allowOversell') ||
                this.isModified('variants.' + index + '.inventory.trackQuantity')) {
                if (variant.inventory?.trackQuantity === false || variant.inventory?.allowOversell ||
                    (variant.tax?.rate ?? 0) !== 0 || variant.tax?.taxCode) {
                    throw new Error('Only tracked stock without overselling or additional tax is supported.');
                }
            }
        }
    }
    if (!this.isNew && !this.isModified('pricing') &&
        !this.modifiedPaths().some(key => /^variants\.\d+\.(pricing|priceOverride)(\.|$)/.test(key))) return;
    if (this.pricing?.sellingPrice == null) return;
    if (this.pricing.buyingPrice != null && this.pricing.sellingPrice < this.pricing.buyingPrice) {
        throw new Error('Selling price must be ≥ buying price');
    }
    const discount = this.pricing.discount ?? 0;
    discountedPrice(this.pricing.sellingPrice, discount);
    if (this.pricing.buyingPrice != null) parseTaka(this.pricing.buyingPrice);
    for (const variant of this.variants || []) {
        for (const value of [variant.priceOverride, variant.pricing?.price]) {
            if (value != null) discountedPrice(value, discount);
        }
        for (const value of [variant.pricing?.costPrice, variant.pricing?.compareAtPrice]) {
            if (value != null) parseTaka(value);
        }
    }
});

productSchema.virtual('finalPrice').get(function () {
    if (!this.pricing) return undefined;
    const discount = this.pricing.discount || 0;
    const price = this.pricing.sellingPrice;
    return displayPrice(price, discount);
});

productSchema.virtual('totalStock').get(function () {
    if (!this.variants) return undefined;
    return this.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
});

productSchema.index({ shop_id: 1, category: 1 });
productSchema.index({ shop_id: 1, status: 1, isActive: 1 });
productSchema.index({ shop_id: 1, isDeleted: 1, status: 1, isActive: 1, createdAt: -1 });
productSchema.index({ shop_id: 1, isDeleted: 1, category: 1, createdAt: -1 });
productSchema.index({ shop_id: 1, isDeleted: 1, 'pricing.sellingPrice': 1 });
productSchema.index({ shop_id: 1, isDeleted: 1, isActive: 1, status: 1, category: 1, createdAt: -1 });
productSchema.index({ shop_id: 1, isDeleted: 1, isActive: 1, status: 1, averageRating: -1, numReviews: -1 });
productSchema.index({ shop_id: 1, isDeleted: 1, isActive: 1, status: 1, title: 1 });
productSchema.index({ shop_id: 1, isDeleted: 1, 'variants.sku': 1 });
productSchema.index({ shop_id: 1, isDeleted: 1, 'variants.optionKey': 1 });
productSchema.index({ shop_id: 1, publicationStatus: 1, publishAt: 1 });
productSchema.index({ shop_id: 1, slug: 1 }, {
    unique: true,
    partialFilterExpression: { slug: { $type: 'string' }, isDeleted: false }
});
productSchema.index({ title: "text", description: "text" });

productSchema.pre('save', async function () {
    if (!this.slug && this.title) {
        this.slug = productSlug(this.title);
    }

    const now = new Date();
    if (this.publicationStatus === 'scheduled') {
        this.status = 'Draft';
        this.isActive = false;
    } else if (this.status === 'Published') {
        this.publicationStatus = 'published';
        this.publishAt = null;
        if (!this.publishedAt) this.publishedAt = now;
        // Hidden published products stay hidden during unrelated metadata saves.
        if (this.isNew || this.isModified('status') || this.isModified('publicationStatus')) this.isActive = true;
        this.schedulePlanBlockedAt = null;
        this.schedulePlanBlockedReason = '';
    } else {
        this.publicationStatus = 'draft';
        this.isActive = false;
    }

    if (this.variants) {
        for (const variant of this.variants) {
            const attributes = Array.isArray(variant.attributes) ? variant.attributes : [];
            variant.optionKey = [...attributes]
                .sort((a, b) => String(a.name).localeCompare(String(b.name)))
                .map(a => `${String(a.name).toLowerCase()}:${String(a.value).trim()}`)
                .join('|');

            if (!variant.status) variant.status = variant.isActive === false ? 'draft' : 'active';
            variant.isActive = variant.status === 'active' && variant.isActive !== false;

            const inventoryStock = variant.inventory?.stock;
            if (variant.stock === undefined || variant.stock === null) {
                variant.stock = inventoryStock || 0;
            }
            variant.inventory = {
                ...(variant.inventory?.toObject ? variant.inventory.toObject() : variant.inventory || {}),
                stock: variant.stock || 0
            };

            if (variant.priceOverride !== undefined && variant.priceOverride !== null) {
                variant.pricing = {
                    ...(variant.pricing?.toObject ? variant.pricing.toObject() : variant.pricing || {}),
                    price: variant.priceOverride
                };
            } else if (variant.pricing?.price !== undefined) {
                variant.priceOverride = variant.pricing.price;
            }
        }

        if (this.variants.some(v => !consistentBalance(v))) throw reviewRequired();
    }

    this.features = normalizeContentRows(this.features, { sellingPoints: true });
    this.specifications = normalizeContentRows(this.specifications);
    this.comments = normalizeContentRows(this.comments);
});

module.exports = mongoose.model('Product', productSchema);
