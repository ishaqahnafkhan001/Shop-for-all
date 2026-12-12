const Promotion = require('../models/Promotion');
const { evaluatePromotion } = require('../services/promotionService');
const { savePromotion, PromotionInputError } = require('../services/promotionManagementService');
const Shop = require('../models/Shop');
const { isObjectIdOrHexString } = require('mongoose');

exports.getPromotions = async (req, res) => {
    try {
        const promotions = await Promotion.find({
            shop_id: req.tenantId
        }).sort({ createdAt: -1 });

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
        if (err.code === 11000) return res.status(409).json({ success: false, error: 'Promotion code already exists.' });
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
        const promotion = await Promotion.findOneAndDelete({
            _id: req.params.id,
            shop_id: req.tenantId
        });

        if (!promotion) return res.status(404).json({ success: false, error: 'Promotion not found' });

        res.status(200).json({ success: true, message: 'Promotion deleted' });
    } catch (err) {
        console.error('Delete promotion error:', err);
        res.status(500).json({ success: false, error: 'Failed to delete promotion' });
    }
};



exports.validatePromotion = async (req, res) => {
    try {
        const { subdomain } = req.params;

        const {
            code,
            subtotal,
            items = [],
            customerEmail
        } = req.body;

        if (!code || !String(code).trim()) {
            return res.status(400).json({
                success: false,
                error: 'Coupon code is required'
            });
        }

        const numericSubtotal = Number(subtotal || 0);

        if (!Number.isFinite(numericSubtotal) || numericSubtotal < 0) {
            return res.status(400).json({
                success: false,
                error: 'Invalid subtotal'
            });
        }

        let shopId = req.tenantId;

        /**
         * Storefront route:
         * /promotions/storefront/:subdomain/validate
         */
        if (!shopId && subdomain) {
            const shop = await Shop.findOne({
                subdomain
            }).select('_id subdomain');

            if (!shop) {
                return res.status(404).json({
                    success: false,
                    error: 'Shop not found'
                });
            }

            shopId = shop._id;
        }

        if (!shopId) {
            return res.status(400).json({
                success: false,
                error: 'Shop ID is missing'
            });
        }

        const result = await evaluatePromotion({
            shopId,
            code,
            subtotal: numericSubtotal,
            items,
            customerEmail
        });

        if (!result.valid) {
            return res.status(400).json({
                success: false,
                error: result.error || 'Coupon is not valid'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Coupon applied successfully',
            data: {
                code: result.promotion.code,
                type: result.promotion.type,
                discountAmount: result.discountAmount,
                freeShipping: result.freeShipping
            }
        });

    } catch (err) {
        if (err.code === 'COLLECTION_HOLD') {
            return res.status(400).json({ success: false, error: 'Coupon cannot be applied to these amounts.' });
        }
        console.error('Validate promotion error:', err);

        return res.status(500).json({
            success: false,
            error: err.message || 'Failed to validate coupon'
        });
    }
};
