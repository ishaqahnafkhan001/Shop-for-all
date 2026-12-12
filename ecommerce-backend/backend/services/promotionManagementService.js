const mongoose = require('mongoose');
const Category = require('../models/Category');
const Collection = require('../models/Collection');
const Product = require('../models/Product');
const Promotion = require('../models/Promotion');
const { normalizeCategoryKey } = require('./categories/categoryService');
const { createPromotionSchema, updatePromotionSchema } = require('../validations/promotionValidation');

class PromotionInputError extends Error {}

const assertSelectionOwned = async (shopId, selection) => {
    if (selection.scope === 'ALL') return;
    let valid = false;
    if (selection.scope === 'PRODUCTS') {
        const ids = selection.productIds;
        valid = ids.length > 0 && await Product.countDocuments({
            shop_id: shopId, _id: { $in: ids }, isDeleted: false
        }) === ids.length;
    } else if (selection.scope === 'COLLECTIONS') {
        const ids = selection.collectionIds;
        valid = ids.length > 0 && await Collection.countDocuments({
            shop_id: shopId, _id: { $in: ids }
        }) === ids.length;
    } else if (selection.scope === 'CATEGORIES') {
        // Category metadata is optional. Older catalogs store names only on products.
        const names = selection.categories;
        const keys = names.map(normalizeCategoryKey);
        const [registered, used] = await Promise.all([
            Category.distinct('normalizedName', { shop_id: shopId, normalizedName: { $in: keys } }),
            Product.distinct('category', {
                shop_id: shopId, isDeleted: false, category: { $in: names }
            }).collation({ locale: 'en', strength: 2 })
        ]);
        const available = new Set([...registered, ...used].map(normalizeCategoryKey));
        valid = keys.length > 0 && keys.every(key => key && available.has(key));
    }
    if (!valid) throw new PromotionInputError('Choose only existing items from this store.');
};

const savePromotion = async ({ shopId, promotionId, creating, body, bodyFieldsRemoved }) => {
    if (!mongoose.isObjectIdOrHexString(shopId)) throw new PromotionInputError('Shop context required.');
    const parsed = (creating ? createPromotionSchema : updatePromotionSchema).safeParse(body);
    if (bodyFieldsRemoved || !parsed.success) throw new PromotionInputError('Invalid or unsupported promotion fields.');
    const { buyXGetY, ...fields } = parsed.data;
    let promotion;
    if (creating) {
        promotion = new Promotion({ shop_id: shopId });
    } else {
        if (!mongoose.isObjectIdOrHexString(promotionId)) return null;
        promotion = await Promotion.findOne({ _id: promotionId, shop_id: shopId });
        if (!promotion) return null;
        // Per-customer usage is counted by shop and code in existing order snapshots.
        if (fields.code && fields.code !== promotion.code && promotion.usageCount > 0) {
            throw new PromotionInputError('A redeemed promotion cannot be renamed.');
        }
        // Order usage and plan reconciliation use query updates outside document versioning.
        // Include their snapshot in Mongoose's save filter alongside the owner and version.
        promotion.$where = { shop_id: shopId, usageCount: promotion.usageCount, updatedAt: promotion.updatedAt };
    }

    promotion.set(fields);
    if (buyXGetY) {
        for (const [key, value] of Object.entries(buyXGetY)) promotion.set(`buyXGetY.${key}`, value);
    }
    await assertSelectionOwned(shopId, promotion.appliesTo);
    return promotion.save();
};

module.exports = { savePromotion, PromotionInputError };
