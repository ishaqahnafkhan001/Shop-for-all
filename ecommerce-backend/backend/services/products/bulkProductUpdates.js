const Joi = require('joi');

const updatesSchema = Joi.object({
    category: Joi.string().trim().max(100),
    status: Joi.string().valid('Draft', 'Published', 'Archived'),
    isActive: Joi.boolean().strict(),
    tags: Joi.array().items(Joi.string().trim().lowercase().min(1).max(60)).max(30),
    tagsMode: Joi.string().valid('add', 'remove', 'replace', 'clear'),
    thresholdScope: Joi.string().valid('all', 'product'),
    lowStockThreshold: Joi.number().integer().min(0),
    seo: Joi.object({
        title: Joi.string().trim().max(70).allow(''),
        description: Joi.string().trim().max(170).allow('')
    }).min(1),
    pricing: Joi.object({
        buyingPrice: Joi.number().min(0),
        sellingPrice: Joi.number().min(0),
        discount: Joi.number().min(0).max(100)
    }).min(1),
    sellingPricePercent: Joi.number().min(-90).max(500),
    buyingPricePercent: Joi.number().min(-90).max(500)
}).with('thresholdScope', 'lowStockThreshold').min(1).unknown(false);

const validateBulkUpdates = (updates) => {
    const { error, value } = updatesSchema.validate(updates, { abortEarly: true });
    if (error) throw new Error(error.details[0].message);
    if (value.tagsMode && value.tags === undefined) throw new Error('Choose tags before selecting a tag action.');
    if (value.tags !== undefined && value.tagsMode !== 'clear' && value.tags.length === 0) {
        throw new Error('Enter at least one tag or select Clear all tags.');
    }
    if (value.sellingPricePercent !== undefined && value.pricing?.sellingPrice !== undefined) {
        throw new Error('Choose either a fixed selling price or a selling price adjustment.');
    }
    if (value.buyingPricePercent !== undefined && value.pricing?.buyingPrice !== undefined) {
        throw new Error('Choose either a fixed buying price or a buying price adjustment.');
    }
    return value;
};

const { adjustPrice, parseTaka, discountedPrice } = require('../finance/money');
const { updateProductPricing } = require('./productVariantService');

const applyBulkProductUpdates = (product, updates) => {
    if (updates.category !== undefined) product.category = updates.category;
    if (updates.status !== undefined) product.status = updates.status;
    if (updates.isActive !== undefined) product.isActive = updates.isActive;

    if (updates.tags !== undefined) {
        const current = (product.tags || []).map(tag => String(tag).toLowerCase());
        const incoming = [...new Set(updates.tags.map(tag => String(tag).toLowerCase()))];
        if (updates.tagsMode === 'clear') product.tags = [];
        else if (updates.tagsMode === 'remove') product.tags = current.filter(tag => !incoming.includes(tag));
        else if (updates.tagsMode === 'add') product.tags = [...new Set([...current, ...incoming])];
        else product.tags = incoming;
    }

    if (updates.lowStockThreshold !== undefined) {
        product.lowStockThreshold = updates.lowStockThreshold;
        for (const variant of updates.thresholdScope === 'product' ? [] : product.variants || []) {
            if (!variant.inventory) variant.inventory = {};
            variant.inventory.lowStockThreshold = updates.lowStockThreshold;
        }
    }

    if (updates.seo) {
        product.seo = { ...(product.seo?.toObject?.() || product.seo || {}), ...updates.seo };
    }

    if (!updates.pricing && updates.sellingPricePercent === undefined && updates.buyingPricePercent === undefined) return;
    // Validate the final pair together. A combined cost and price change can
    // otherwise appear below cost in an intermediate state.
    const pricing = { ...updates.pricing };
    if (updates.sellingPricePercent !== undefined) pricing.sellingPrice = adjustPrice(product.pricing.sellingPrice, updates.sellingPricePercent);
    if (updates.buyingPricePercent !== undefined) pricing.buyingPrice = adjustPrice(product.pricing.buyingPrice, updates.buyingPricePercent);
    const before = (product.variants || []).map(variant => ({
        priceOverride: variant.priceOverride, price: variant.pricing?.price, cost: variant.pricing?.costPrice
    }));
    updateProductPricing(product, pricing);
    discountedPrice(product.pricing.sellingPrice, product.pricing.discount ?? 0);
    if (product.pricing.buyingPrice != null) parseTaka(product.pricing.buyingPrice);

    if (updates.sellingPricePercent !== undefined) {
        for (const [i, variant] of (product.variants || []).entries()) {
            if (before[i].priceOverride != null) {
                variant.priceOverride = adjustPrice(before[i].priceOverride, updates.sellingPricePercent);
            }
            if (before[i].price != null) {
                variant.pricing.price = adjustPrice(before[i].price, updates.sellingPricePercent);
            }
            if (variant.pricing?.compareAtPrice != null) {
                variant.pricing.compareAtPrice = adjustPrice(variant.pricing.compareAtPrice, updates.sellingPricePercent);
            }
        }
    }

    if (updates.buyingPricePercent !== undefined) {
        for (const [i, variant] of (product.variants || []).entries()) {
            if (variant.pricing?.costPrice != null) {
                variant.pricing.costPrice = adjustPrice(before[i].cost, updates.buyingPricePercent);
            }
        }
    }
};

module.exports = { validateBulkUpdates, applyBulkProductUpdates };
