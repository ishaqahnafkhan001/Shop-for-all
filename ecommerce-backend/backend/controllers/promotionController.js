const Promotion = require('../models/Promotion');
const { evaluatePromotion } = require('../services/promotionService');
const { savePromotion, PromotionInputError } = require('../services/promotionManagementService');
const mongoose = require('mongoose');
const Category = require('../models/Category');
const { authorizeSale } = require('../services/billing/orderAccess');
const { isObjectIdOrHexString } = require('mongoose');

exports.getPromotions = async (req, res) => {
    try {
        const promotions = await Promotion.find({
            shop_id: req.tenantId, archivedAt: null
        }).sort({ createdAt: -1 }).lean();
        const scoped = promotions.filter(p => p.appliesTo?.scope === 'CATEGORIES');
        if (scoped.length) {
            const ids = scoped.flatMap(p => p.appliesTo.categoryIds || []);
            const rows = await Category.find({ shop_id: req.tenantId, _id: { $in: ids } }).select('_id name').lean();
            const names = new Map(rows.map(row => [String(row._id), row.name]));
            for (const row of scoped) {
                const current = (row.appliesTo.categoryIds || []).map(id => names.get(String(id)));
                if (!current.length || current.some(name => !name)) row.selectionRequired = true;
                else row.appliesTo.categories = current;
            }
        }

        res.status(200).json({ success: true, data: promotions });
    } catch (err) {
        console.error('Get promotions error:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch promotions' });
    }
};

const writePromotion = (creating) => async (req, res) => {
    try {
        const promotion = await savePromotion({
            creating,
            shopId: req.tenantId,
            promotionId: req.params.id,
            body: req.body,
            bodyFieldsRemoved: req.bodyFieldsRemoved
        });
        if (!promotion) return res.status(404).json({ success: false, error: 'Promotion not found' });
        return res.status(creating ? 201 : 200).json({ success: true, data: promotion });
    } catch (err) {
        if (err instanceof PromotionInputError) return res.status(400).json({ success: false, error: err.message });
        if (err.name === 'ValidationError') {
            const reason = Object.values(err.errors).find(field => field.kind === 'user defined');
            return res.status(400).json({ success: false, error: reason?.message || 'Invalid promotion details.' });
        }
        if (err.code === 11000) return res.status(409).json({ success: false, error: 'This code is already used or reserved by earlier orders.' });
        if (['VersionError', 'DocumentNotFoundError'].includes(err.name)) {
            return res.status(409).json({ success: false, error: 'Promotion changed. Refresh and retry.' });
        }
        return res.status(500).json({ success: false, error: 'Failed to save promotion' });
    }
};

exports.createPromotion = writePromotion(true);
exports.updatePromotion = writePromotion(false);

exports.deletePromotion = async (req, res) => {
    try {
        if (!isObjectIdOrHexString(req.tenantId) || !isObjectIdOrHexString(req.params.id)) {
            return res.status(404).json({ success: false, error: 'Promotion not found' });
        }
        const promotion = await Promotion.findOneAndUpdate({
            _id: req.params.id, shop_id: req.tenantId, archivedAt: null
        }, {
            $set: { archivedAt: new Date(), isActive: false, planPreviousActive: false }, $inc: { __v: 1 }
        }, { returnDocument: 'after', writeConcern: { w: 'majority' } });

        if (!promotion) return res.status(404).json({ success: false, error: 'Promotion not found' });

        res.status(200).json({ success: true, message: 'Promotion archived', data: { id: promotion._id, archived: true } });
    } catch (err) {
        console.error('Delete promotion error:', err);
        res.status(500).json({ success: false, error: 'Failed to delete promotion' });
    }
};



exports.validatePromotion = async (req, res) => {
    const { code, items } = req.body || {};
    const shopId = req.tenantId;
    if (!shopId || typeof code !== 'string' || !code.trim() || code.length > 40 ||
        !Array.isArray(items) || !items.length || items.length > 50) {
        return res.status(400).json({ success: false, error: 'Choose a coupon and your product options first.' });
    }

    try {
        const result = await mongoose.connection.transaction(async session => {
            const admission = await authorizeSale(shopId, session, code);
            const { priceLines } = require('../services/checkout/agreement');
            // Do not trust client prices, totals, categories, collections or email.
            const priced = await priceLines({ shopId, items, session, admission });
            return evaluatePromotion({ shopId, code, subtotal: priced.subtotal,
                items: priced.promotionItems, session, admission });
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
        if (!result.valid) return res.status(400).json({
            success: false, code: result.code, error: result.error
        });
        return res.status(200).json({
            success: true,
            message: 'Preview only. Verify the checkout contact to confirm eligibility.',
            data: {
                code: result.promotion.code, type: result.promotion.type, identityPending: true,
                discountAmount: result.discountAmount, freeShipping: result.freeShipping
            }
        });
    } catch (err) {
        const expected = ['COLLECTION_HOLD', 'INVALID_CHECKOUT', 'INVENTORY_REVIEW_REQUIRED',
            'OUT_OF_STOCK', 'PRODUCT_UNAVAILABLE', 'SUBSCRIPTION_INACTIVE', 'CHECKOUT_LIMIT',
            'DESIGN_REQUIRED', 'DESIGN_EXPIRED', 'SELECTION_UNAVAILABLE', 'SELECTION_RESTRICTED', 'BOX_LIMIT', 'BOX_CAPACITY', 'FIT_INCOMPATIBLE'].includes(err.code);
        return res.status(expected ? 400 : 503).json({ success: false,
            error: expected ? 'Check product availability, quantities and selected options.' : 'Coupon preview unavailable. Try again.' });
    }
};
