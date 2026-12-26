'use strict';

const mongoose = require('mongoose');
const Category = require('../models/Category');
const Collection = require('../models/Collection');
const Product = require('../models/Product');
const Promotion = require('../models/Promotion');
const Order = require('../models/Order');
const { normalizeCategoryKey, cleanCategoryName } = require('./categories/categoryService');
const { createPromotionSchema, updatePromotionSchema } = require('../validations/promotionValidation');
const { validScope } = require('./promotionRules');

class PromotionInputError extends Error {}

const invalidSelection = () => { throw new PromotionInputError('Choose only existing items from this store.'); };

// Category metadata is optional in older catalogs. Only an explicit merchant
// selection may register a name-only category or replace a legacy binding.
async function bindCategories(shopId, selection, session) {
    const names = selection.categories.map(cleanCategoryName);
    const keys = names.map(normalizeCategoryKey);
    if (keys.some(key => !key) || new Set(keys).size !== keys.length) invalidSelection();
    const registered = await Category.find({ shop_id: shopId, normalizedName: { $in: keys } })
        .select('_id name normalizedName').session(session).lean();
    const bindings = new Map(registered.map(row => [row.normalizedName, row]));
    const missing = names.filter(name => !bindings.has(normalizeCategoryKey(name)));
    if (missing.length) {
        const used = await Product.distinct('category', {
            shop_id: shopId, isDeleted: false, category: { $in: missing }
        }).collation({ locale: 'en', strength: 2 }).session(session);
        const available = new Map(used.map(name => [normalizeCategoryKey(name), name]));
        if (missing.some(name => !available.has(normalizeCategoryKey(name)))) invalidSelection();
        const rows = await Category.insertMany(missing.map(name => {
            const key = normalizeCategoryKey(name);
            return { shop_id: shopId, normalizedName: key, name: available.get(key) };
        }), { session, ordered: true });
        for (const row of rows) bindings.set(row.normalizedName, row);
    }
    selection.categoryIds = keys.map(key => bindings.get(key)._id);
    selection.categories = keys.map(key => bindings.get(key).name);
}

async function assertSelectionOwned(shopId, selection, session) {
    if (!validScope(selection)) invalidSelection();
    if (selection.scope === 'ALL') return;
    const [Model, ids, extra] = {
        PRODUCTS: [Product, selection.productIds, { isDeleted: false }],
        COLLECTIONS: [Collection, selection.collectionIds, { isActive: true }],
        CATEGORIES: [Category, selection.categoryIds, {}]
    }[selection.scope];
    const valid = await Model.countDocuments({ shop_id: shopId, _id: { $in: ids }, ...extra }).session(session);
    if (valid !== ids.length) invalidSelection();
}

const savePromotion = async ({ shopId, promotionId, creating, body, bodyFieldsRemoved }) => {
    if (!mongoose.isObjectIdOrHexString(shopId)) throw new PromotionInputError('Shop context required.');
    const parsed = (creating ? createPromotionSchema : updatePromotionSchema).safeParse(body);
    if (bodyFieldsRemoved || !parsed.success) throw new PromotionInputError('Invalid or unsupported promotion fields.');
    const { buyXGetY, expectedUpdatedAt, ...fields } = parsed.data;
    return mongoose.connection.transaction(async session => {
        let promotion;
        if (creating) {
            promotion = new Promotion({ shop_id: shopId, identityVersion: 1 });
        } else {
            if (!mongoose.isObjectIdOrHexString(promotionId)) return null;
            promotion = await Promotion.findOne({ _id: promotionId, shop_id: shopId, archivedAt: null }, null, { session });
            if (!promotion) return null;
            if (expectedUpdatedAt && expectedUpdatedAt !== promotion.updatedAt?.toISOString()) {
                throw Object.assign(new Error('Promotion changed'), { name: 'VersionError' });
            }
            if (fields.usageLimit != null && fields.usageLimit < promotion.usageCount) {
                throw new PromotionInputError('The limit cannot be lower than the number of redemptions.');
            }
            if (fields.code && fields.code !== promotion.code && promotion.usageCount > 0) {
                throw new PromotionInputError('A redeemed promotion cannot be renamed.');
            }
            // A stale rename must conflict even if a legacy row lost its aggregate counter.
            if (fields.code && fields.code !== promotion.code &&
                await Order.exists({ shop_id: shopId, 'promotion.code': promotion.code }).session(session)) {
                throw Object.assign(new Error('Promotion history conflict'), { name: 'VersionError' });
            }
            promotion.$where = { shop_id: shopId, usageCount: promotion.usageCount, updatedAt: promotion.updatedAt, archivedAt: null };
        }
        if ((creating || (fields.code && fields.code !== promotion.code)) &&
            await Order.exists({ shop_id: shopId, 'promotion.code': fields.code }).session(session)) {
            throw Object.assign(new Error('Reserved historical promotion code'), { code: 11000 });
        }

        promotion.set(fields);
        if (buyXGetY) {
            for (const [key, value] of Object.entries(buyXGetY)) promotion.set('buyXGetY.' + key, value);
        }
        if (fields.appliesTo?.scope === 'CATEGORIES') await bindCategories(shopId, promotion.appliesTo, session);
        await assertSelectionOwned(shopId, promotion.appliesTo, session);
        return promotion.save({ session });
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
};

module.exports = { savePromotion, PromotionInputError };
