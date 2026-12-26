'use strict';

const Joi = require('joi');
const AnalyticsEvent = require('../models/AnalyticsEvent');
const Product = require('../models/Product');
const { resolveTenant } = require('../middlewares/tenant');
const { sectionObservation, observeSections } = require('../services/storeBuilder/sectionAnalyticsService');

// Observations only. A browser cannot attest to a sale, a customer or a monetary value.
const observation = Joi.object({
    subdomain: Joi.string().trim().lowercase().max(253).pattern(/^[a-z0-9.-]+$/).required(),
    eventType: Joi.string().valid('product_view', 'add_to_cart', 'begin_checkout', 'search').required(),
    sessionId: Joi.string().pattern(/^[A-Za-z0-9_-]{8,120}$/).required(),
    product_id: Joi.when('eventType', { is: 'search', then: Joi.forbidden(), otherwise: Joi.string().hex().length(24).required() }),
    variant_id: Joi.when('eventType', { is: 'search', then: Joi.forbidden(), otherwise: Joi.string().hex().length(24) }),
    metadata: Joi.when('eventType', {
        is: 'search', then: Joi.object({
            query: Joi.string().trim().max(120).required(),
            resultCount: Joi.number().integer().strict().min(0).max(1000000)
        }).unknown(false).required(),
        otherwise: Joi.forbidden()
    })
}).unknown(false).required();

exports.selectAnalyticsTenant = (req, res, next) => {
    const schema = req.body?.eventType === 'section_activity' ? sectionObservation : observation;
    const { error, value } = schema.validate(req.body);
    if (error || !AnalyticsEvent.EVENT_TYPES.includes(value.eventType)) {
        return res.status(400).json({ success: false, error: 'Invalid storefront observation.' });
    }
    req.params.subdomain = value.subdomain;
    req.observation = value;
    return resolveTenant(req, res, next);
};

exports.trackAnalyticsEvent = async (req, res) => {
    const shop_id = req.tenantId;
    if (!shop_id || !req.observation) return res.status(400).json({ error: 'Store required.' });
    const { eventType, sessionId, product_id, variant_id, metadata } = req.observation;
    if (eventType === 'section_activity') {
        const accepted = await observeSections(shop_id, req.observation);
        return res.status(accepted ? 201 : 204).end();
    }
    if (product_id && !await Product.exists({
        _id: product_id, shop_id, isActive: true, isDeleted: false, status: 'Published',
        ...(variant_id && { 'variants._id': variant_id })
    })) return res.status(404).json({ error: 'Product not found.' });

    await AnalyticsEvent.create({ shop_id, eventType, sessionId, product_id, variant_id, metadata, origin: 'storefront-v1' });
    return res.status(201).json({ success: true });
};
