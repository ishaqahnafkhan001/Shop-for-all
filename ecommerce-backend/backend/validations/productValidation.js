'use strict';
const { PRODUCT_FIELD_LIMITS: limits } = require('@scaleup/storefront-theme/product-fields');
const Joi = require('joi');

const keyValueSchema = Joi.object({
    title: Joi.string().trim().max(100).allow('').optional(),
    value: Joi.string().trim().max(500).allow('').optional(),
    point: Joi.string().trim().max(50).allow('').optional(),
    reason: Joi.string().trim().max(220).allow('').optional()
}).custom((row, helpers) => {
    // Older drafts can send both pairs. Never recover a cleared benefit
    // from its stale alias or persist two different versions of a claim.
    const title = row.point ?? row.title;
    const value = row.reason ?? row.value;
    if (!title || !value) return helpers.error('any.invalid');

    return {
        ...row,
        title,
        value,
        ...(row.point !== undefined || row.reason !== undefined
            ? { point: title, reason: value }
            : {})
    };
}).messages({
    'any.invalid': 'Content rows need both a label and a value.'
});

const attributeSchema = Joi.object({
    _id:   Joi.string().hex().length(24).optional(),
    name:  Joi.string().trim().lowercase().required(),
    value: Joi.string().trim().required()
});

const optionValueSchema = Joi.object({
    value: Joi.string().trim().min(1).max(80).required(),
    label: Joi.string().trim().max(80).allow('').optional(),
    swatch: Joi.string().trim().max(80).allow('').optional(),
    sortOrder: Joi.number().integer().min(0).optional()
});

const productOptionSchema = Joi.object({
    name: Joi.string().trim().lowercase().min(1).max(50).required(),
    values: Joi.array().items(optionValueSchema).min(1).max(50).required(),
    sortOrder: Joi.number().integer().min(0).optional()
});

const variantPricingSchema = Joi.object({
    price: Joi.number().min(0).allow(null).optional(),
    compareAtPrice: Joi.number().min(0).allow(null).optional(),
    costPrice: Joi.number().min(0).allow(null).optional()
}).optional();

const variantInventorySchema = Joi.object({
    stock: Joi.number().integer().min(0).optional(),
    reservedStock: Joi.forbidden(),
    lowStockThreshold: Joi.number().integer().min(0).optional(),
    trackQuantity: Joi.boolean().strict().valid(true).optional(),
    allowOversell: Joi.boolean().strict().valid(false).optional()
}).optional();

const variantDimensionsSchema = Joi.object({
    length: Joi.number().min(0).allow(null).optional(),
    width: Joi.number().min(0).allow(null).optional(),
    height: Joi.number().min(0).allow(null).optional(),
    unit: Joi.string().valid('cm', 'in').optional()
}).optional();

const variantTaxSchema = Joi.object({
    taxable: Joi.boolean().optional(),
    taxCode: Joi.string().valid('').optional(),
    rate: Joi.number().strict().valid(0, null).optional()
}).optional();

// ─── Duplicate variant guards ─────────────────────────────────────────────────
const noDuplicateVariants = (variants, helpers) => {
    const seen = new Set();
    const ids = new Set();
    for (const v of variants) {
        if (v._id) {
            if (ids.has(v._id)) return helpers.error('any.invalid');
            ids.add(v._id);
        }
        if (v._id && v.attributes === undefined) continue;
        const key = JSON.stringify(
            [...(v.attributes || [])].sort((a, b) => a.name.localeCompare(b.name))
        );
        if (seen.has(key)) return helpers.error('any.invalid');
        seen.add(key);
    }
    return variants;
};

const noDuplicateOptions = (options, helpers) => {
    const seen = new Set(options.map(o => o.toLowerCase()));
    if (seen.size !== options.length) return helpers.error('any.invalid');
    return options;
};

// ─── Flat variant schemas ─────────────────────────────────────────────────────
const variantSchema = Joi.object({
    sku:           Joi.string().trim().uppercase().max(100).allow('').optional(),
    barcode:       Joi.string().trim().max(100).allow('').optional(),
    attributes:    Joi.array().items(attributeSchema).min(1).required(),
    optionKey:     Joi.string().trim().max(500).optional(),
    stock:         Joi.number().integer().min(0).required(),
    priceOverride: Joi.number().min(0).allow(null).optional(),
    pricing:       variantPricingSchema,
    inventory:     variantInventorySchema,
    image:         Joi.string().uri({ scheme: ['https', 'http'] }).allow('').optional(),
    weight:        Joi.number().min(0).allow(null).optional(),
    dimensions:    variantDimensionsSchema,
    status:        Joi.string().valid('active', 'draft', 'archived').optional(),
    tax:           variantTaxSchema,
    isActive:      Joi.boolean().default(true)
});

const updateVariantSchema = Joi.object({
    _id:           Joi.string().hex().length(24).optional(),
    sku:           Joi.string().trim().uppercase().max(100).allow('').optional(),
    barcode:       Joi.string().trim().max(100).allow('').optional(),
    attributes:    Joi.array().items(attributeSchema).optional(),
    optionKey:     Joi.string().trim().max(500).optional(),
    stock:         Joi.when('_id', { is: Joi.exist(), then: Joi.forbidden(), otherwise: Joi.number().integer().min(0).required() }),
    priceOverride: Joi.number().min(0).allow(null).optional(),
    pricing:       variantPricingSchema,
    inventory:     Joi.when('_id', { is: Joi.exist(), then: variantInventorySchema.keys({ stock: Joi.forbidden() }), otherwise: variantInventorySchema }),
    image:         Joi.string().uri({ scheme: ['https', 'http'] }).allow('').optional(),
    weight:        Joi.number().min(0).allow(null).optional(),
    dimensions:    variantDimensionsSchema,
    status:        Joi.string().valid('active', 'draft', 'archived').optional(),
    tax:           variantTaxSchema,
    isActive:      Joi.boolean().optional()
});

// ─── Matrix schemas ───────────────────────────────────────────────────────────
const overrideEntrySchema = Joi.object({
    stock:         Joi.number().integer().min(0).optional(),
    priceOverride: Joi.number().min(0).allow(null).optional(),
    pricing:       variantPricingSchema,
    inventory:     variantInventorySchema,
    image:         Joi.string().uri({ scheme: ['https', 'http'] }).allow('').optional(),
    sku:           Joi.string().trim().uppercase().max(100).allow('').optional(),
    barcode:       Joi.string().trim().max(100).allow('').optional(),
    lowStockThreshold: Joi.number().integer().min(0).optional(),
    weight:        Joi.number().min(0).allow(null).optional(),
    dimensions:    variantDimensionsSchema,
    status:        Joi.string().valid('active', 'draft', 'archived').optional(),
    tax:           variantTaxSchema,
    isActive:      Joi.boolean().optional()
});

const attributeDefSchema = Joi.object({
    name: Joi.string().trim().lowercase().min(1).max(50).required(),
    options: Joi.array()
        .items(Joi.string().trim().min(1).max(80))
        .min(1).max(50).required()
        .custom(noDuplicateOptions)
        .messages({ 'any.invalid': 'Duplicate option values are not allowed within the same attribute' })
});

const variantMatrixSchema = Joi.object({
    attributes: Joi.array()
        .items(attributeDefSchema)
        .min(1).max(5).required()
        .custom((attrs, helpers) => {
            const names = attrs.map(a => a.name);
            if (new Set(names).size !== names.length) return helpers.error('any.invalid');

            const totalCombos = attrs.reduce((product, a) => product * a.options.length, 1);
            if (totalCombos > 500) {
                return helpers.message(`Variant matrix would generate ${totalCombos} combinations. Maximum allowed is 500.`);
            }
            return attrs;
        })
        .messages({ 'any.invalid': 'Duplicate attribute names in matrix are not allowed' }),
    defaultStock: Joi.number().integer().min(0).default(0),
    defaultPrice: Joi.number().min(0).optional(),
    overrides: Joi.object().pattern(Joi.string().min(1), overrideEntrySchema).optional()
});

// ─── Pricing schemas ──────────────────────────────────────────────────────────
const pricingCreateSchema = Joi.object({
    buyingPrice:  Joi.number().min(0).required(),
    sellingPrice: Joi.number().min(Joi.ref('buyingPrice')).required()
        .messages({ 'number.min': 'Selling price must be ≥ buying price' }),
    discount: Joi.number().min(0).max(100).default(0)
}).required();

const pricingUpdateSchema = Joi.object({
    buyingPrice:  Joi.number().min(0).optional(),
    sellingPrice: Joi.number().min(0).optional(),
    discount:     Joi.number().min(0).max(100).optional()
}).optional().custom((pricing, helpers) => {
    if (pricing.buyingPrice !== undefined && pricing.sellingPrice !== undefined && pricing.sellingPrice < pricing.buyingPrice) {
        return helpers.error('any.invalid');
    }
    return pricing;
}).messages({ 'any.invalid': 'Selling price must be ≥ buying price' });

const contentFields = {
    features:       Joi.array().items(keyValueSchema).max(20).optional(),
    specifications: Joi.array().items(keyValueSchema).max(20).optional(),
    comments:       Joi.array().items(keyValueSchema).max(20).optional()
};

const sellerFactsSchema = Joi.object({
    brand: Joi.string().trim().max(100).allow(''),
    model: Joi.string().trim().max(100).allow(''),
    material: Joi.string().trim().max(160).allow(''),
    dimensions: Joi.string().trim().max(120).allow(''),
    packageContents: Joi.string().trim().max(300).allow('')
}).optional();

const seoSchema = Joi.object({
    title: Joi.string().trim().max(limits.seoTitle).allow('').optional(),
    description: Joi.string().trim().max(limits.seoDescription).allow('').optional()
});
const publicationFields = {
    publicationStatus: Joi.string().valid('draft', 'scheduled', 'published').optional(),
    publishAt: Joi.alternatives().try(Joi.string().pattern(/(?:Z|[+-]\d{2}:\d{2})$/).custom((value, helpers) => Number.isFinite(Date.parse(value)) ? new Date(value) : helpers.error('date.format')), Joi.date().strict()).allow(null).optional(),
    publishedAt: Joi.forbidden()
};

// ═══════════════════════════════════════════════════════════════════════════════
// CREATE PRODUCT SCHEMA
// ═══════════════════════════════════════════════════════════════════════════════
const createProductSchema = Joi.object({
    title:       Joi.string().trim().min(3).max(limits.productTitle).required(),
    slug:        Joi.string().trim().lowercase().pattern(/^(?=.*[a-z0-9])[a-z0-9-]+$/).max(limits.slug).optional(),
    description: Joi.string().trim().min(10).max(limits.description).required(),
    category:    Joi.string().trim().max(100).allow('').optional(),
    tags:        Joi.array().items(Joi.string().trim().lowercase().max(50)).max(30).optional(),
    collections: Joi.array().items(Joi.string().hex().length(24)).max(20).optional(),
    status:      Joi.string().valid('Draft', 'Published', 'Archived').default('Published'),
    ...publicationFields,
    seo:         seoSchema.optional(),
    sellerFacts: sellerFactsSchema,
    lowStockThreshold: Joi.number().integer().min(0).default(5),
    images:      Joi.array().items(Joi.string().uri({ scheme: ['https', 'http'] })).min(1).max(15).required(),
    coverMediaId: Joi.string().trim().max(1000).allow('').optional(),
    imageAltText: Joi.string().trim().max(limits.imageAlt).allow('').optional(),
    videos:      Joi.array().items(Joi.string().uri({ scheme: ['https', 'http'] })).max(2).optional(),
    options:     Joi.array().items(productOptionSchema).max(10).optional(),
    pricing:     pricingCreateSchema,
    simpleStock: Joi.number().integer().min(0).default(0),

    variants: Joi.array().items(variantSchema).min(1).max(500)
        .custom(noDuplicateVariants).messages({ 'any.invalid': 'Duplicate variant combination detected' })
        .optional(),

    variantMatrix: variantMatrixSchema.optional(),
    ...contentFields
}).oxor('variants', 'variantMatrix').messages({
    'object.oxor': 'Provide either "variants" (flat list) or "variantMatrix" (auto-expand), not both'
});

// ═══════════════════════════════════════════════════════════════════════════════
// UPDATE PRODUCT SCHEMA
// ═══════════════════════════════════════════════════════════════════════════════
const updateProductSchema = Joi.object({
    title:       Joi.string().trim().min(3).max(limits.productTitle).optional(),
    slug:        Joi.string().trim().lowercase().pattern(/^(?=.*[a-z0-9])[a-z0-9-]+$/).max(limits.slug).optional(),
    description: Joi.string().trim().min(10).max(limits.description).optional(),
    category:    Joi.string().trim().max(100).allow('').optional(),
    tags:        Joi.array().items(Joi.string().trim().lowercase().max(50)).max(30).optional(),
    collections: Joi.array().items(Joi.string().hex().length(24)).max(20).optional(),
    status:      Joi.string().valid('Draft', 'Published', 'Archived').optional(),
    ...publicationFields,
    seo:         seoSchema.optional(),
    sellerFacts: sellerFactsSchema,
    lowStockThreshold: Joi.number().integer().min(0).optional(),
    images:      Joi.array().items(Joi.string().uri({ scheme: ['https', 'http'] })).max(15).optional(),
    coverMediaId: Joi.string().trim().max(1000).allow('').optional(),
    imageAltText: Joi.string().trim().max(limits.imageAlt).allow('').optional(),
    videos:      Joi.array().items(Joi.string().uri({ scheme: ['https', 'http'] })).max(2).optional(),
    options:     Joi.array().items(productOptionSchema).max(10).optional(),
    pricing:     pricingUpdateSchema,

    variants: Joi.array().items(updateVariantSchema).max(500)
        .custom(noDuplicateVariants).messages({ 'any.invalid': 'Duplicate variant combination detected' })
        .optional(),

    variantMatrix: variantMatrixSchema.optional(),

    addVariantAttribute: attributeDefSchema.keys({
        defaultStock: Joi.number().integer().min(0).default(0),
        expectedRows: Joi.number().integer().min(1).max(500).required()
    }).optional(),
    addAttributeOption: Joi.object({
        name:         Joi.string().trim().lowercase().min(1).max(50).required(),
        option:       Joi.string().trim().min(1).max(80).required(),
        defaultStock: Joi.number().integer().min(0).default(0),
        defaultPrice: Joi.number().min(0).optional()
    }).optional(),

    removeVariants: Joi.array().items(Joi.string().hex().length(24)).min(1).optional(),
    ...contentFields
}).oxor('variants', 'variantMatrix', 'addAttributeOption', 'addVariantAttribute', 'removeVariants').min(1).messages({ 'object.min': 'At least one field must be provided to update', 'object.oxor': 'Provide only one variant operation per request' });


// ═══════════════════════════════════════════════════════════════════════════════
// 🌟 CUSTOMER REVIEW SCHEMA
// ═══════════════════════════════════════════════════════════════════════════════
const addReviewSchema = Joi.object({
    rating: Joi.number().integer().min(1).max(5).required()
        .messages({
            'number.min': 'Rating must be at least 1',
            'number.max': 'Rating cannot be more than 5',
            'any.required': 'Rating is required'
        }),
    comment: Joi.string().trim().min(3).max(1000).required()
        .messages({
            'string.empty': 'Comment cannot be empty',
            'any.required': 'Comment is required'
        })
});

// Update your module.exports at the very bottom:
module.exports = {
    createProductSchema,
    updateProductSchema,
    addReviewSchema
};
