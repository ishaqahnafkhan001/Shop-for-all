const { reportInterval } = require('../services/orders/reportingMetrics');
const { getSalesReport } = require('../services/orders/salesReportService');
const { sendAiOperationError } = require('../services/ai/aiHttpErrors');
const mongoose = require('mongoose');
const AnalyticsEvent = require('../models/AnalyticsEvent');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Shop = require('../models/Shop');
const { generateAdInsight, normalizeRequestedFields } = require('../services/adInsightAIService');
const { buildLimitError, getShopPlanAccess } = require('../services/billing/planAccessService');
const { getWeeklyAiUsage } = require('../services/billing/planUsageService');
const {
    beginAiGeneration,
    completeAiGeneration,
    failAiGeneration,
    getReplayResponse
} = require('../services/ai/aiGenerationPolicyService');

const { getGrowthInterval, productTopics, REGION_ALIASES, TOPIC_ALIASES } = require('../services/ai/growthAiContext');
const { getAiConfig } = require('../config/ai');
const eventTypes = {
    views: 'product_view',
    carts: 'add_to_cart',
    checkouts: 'begin_checkout'
};
const MIN_AI_AGGREGATE_COHORT = getAiConfig().aggregatePrivacyThreshold;

const asObjectId = (value) => new mongoose.Types.ObjectId(String(value));

const getRangeStart = query => ({ range: query.from || query.to || ['custom', 'this-month', 'last-month'].includes(query.range) ? 'custom' : ['7', '30', '90'].includes(String(query.range)) ? Number(query.range) : 30, ...reportInterval(query) });

const roundRate = (value) => Math.round((Number(value || 0)) * 100) / 100;
const rate = (part, total) => total > 0 ? roundRate((part / total) * 100) : 0;
const uniqueList = (items, limit = 8) => [
    ...new Set((items || []).map(item => String(item || '').trim()).filter(Boolean))
].slice(0, limit);

const getTopBuyerLocations = async ({ shopId, productId, from, to }) => {
    const rows = await Order.aggregate([
        { $match: { shop_id: asObjectId(shopId), isDeleted: false, createdAt: { $gte: from, $lt: to }, 'items.productId': asObjectId(productId) } },
        { $project: { customer: 1, region: { $toLower: { $trim: { input: { $ifNull: ['$shipping.address.city', ''] } } } } } },
        { $match: { region: { $in: Object.keys(REGION_ALIASES) }, customer: { $ne: null } } },
        { $group: { _id: { region: '$region', buyer: '$customer' } } },
        { $group: { _id: '$_id.region', orders: { $sum: 1 } } },
        { $match: { orders: { $gte: MIN_AI_AGGREGATE_COHORT } } },
        { $sort: { orders: -1, _id: 1 } }, { $limit: 5 }
    ]);
    return uniqueList(rows.map(row => REGION_ALIASES[row._id]).filter(Boolean), 5);
};

const getRelevantSearchTermsForProduct = async ({ shopId, product, from, to }) => {
    const topics = productTopics(product);
    const aliases = Object.keys(TOPIC_ALIASES).filter(alias => topics.has(TOPIC_ALIASES[alias]));
    if (!aliases.length) return [];
    const rows = await AnalyticsEvent.aggregate([
        { $match: { shop_id: asObjectId(shopId), origin: 'storefront-v1', eventType: 'search', createdAt: { $gte: from, $lt: to } } },
        { $project: { sessionId: 1, topic: { $toLower: { $trim: { input: { $ifNull: ['$metadata.query', ''] } } } } } },
        { $match: { topic: { $in: aliases }, sessionId: { $nin: ['', null] } } },
        { $group: { _id: { topic: '$topic', session: '$sessionId' } } },
        { $group: { _id: '$_id.topic', sessions: { $sum: 1 } } },
        { $match: { sessions: { $gte: MIN_AI_AGGREGATE_COHORT } } },
        { $sort: { sessions: -1, _id: 1 } }, { $limit: 10 }
    ]);
    // Only predefined topics leave the application; no customer-entered query text.
    return uniqueList(rows.map(row => TOPIC_ALIASES[row._id]).filter(Boolean), 10);
};

const classifyProduct = (metrics) => {
    const addToCartRate = metrics.addToCartRate || 0;
    const conversionRate = metrics.conversionRate || 0;
    const cartToOrderRate = metrics.cartToOrderRate || 0;

    if (metrics.views < 10 && metrics.addToCarts < 3 && metrics.orders < 2) {
        return {
            label: 'not_enough_data',
            message: 'This product needs more traffic before making a decision.',
            suggestedActions: [
                'Share this product with existing customers',
                'Add it to a featured section',
                'Wait for more visits before running ads'
            ]
        };
    }

    if (metrics.views >= 20 && addToCartRate >= 8 && conversionRate >= 2) {
        return {
            label: 'winner',
            message: 'Visitors are engaging with this product and buying it.',
            suggestedActions: [
                'Consider running ads for this product',
                'Keep stock available',
                'Feature it on the homepage'
            ]
        };
    }

    if (metrics.views < 25 && metrics.orders >= 1 && conversionRate >= 4) {
        return {
            label: 'hidden_gem',
            message: 'This product converts well but does not get enough traffic.',
            suggestedActions: [
                'Promote it in banners or featured products',
                'Test a small ad budget',
                'Use it in social posts'
            ]
        };
    }

    if (metrics.views >= 20 && addToCartRate < 3) {
        return {
            label: 'fix_before_ads',
            message: 'Many visitors view this product but do not add it to cart.',
            suggestedActions: [
                'Improve product image',
                'Add a clearer description',
                'Check price and discount',
                'Show delivery and return information clearly'
            ]
        };
    }

    if (addToCartRate >= 8 && cartToOrderRate < 15) {
        return {
            label: 'checkout_problem',
            message: 'Customers add this product to cart but do not complete orders.',
            suggestedActions: [
                'Check delivery charge',
                'Make checkout fields easier',
                'Add trust and return details',
                'Review coupon or stock issues'
            ]
        };
    }

    if (metrics.views < 25 && metrics.addToCarts === 0) {
        return {
            label: 'low_interest',
            message: 'This product is not getting strong interest yet.',
            suggestedActions: [
                'Improve title and thumbnail',
                'Move it lower in ads priority',
                'Test a different offer'
            ]
        };
    }

    return {
        label: 'not_enough_data',
        message: 'Performance is mixed. Keep monitoring this product.',
        suggestedActions: [
            'Improve product content',
            'Watch conversion trends',
            'Compare it with similar products'
        ]
    };
};

const getProductMetrics = async ({ shopId, from, to, productId = null }) => {
    const shopObjectId = asObjectId(shopId);
    const [events, report, catalog, placed] = await Promise.all([
        AnalyticsEvent.aggregate([
            { $match: { shop_id: shopObjectId, origin: 'storefront-v1', createdAt: { $gte: from, $lt: to }, product_id: productId ? asObjectId(productId) : { $ne: null } } },
            { $group: { _id: '$product_id',
                views: { $sum: { $cond: [{ $eq: ['$eventType', 'product_view'] }, 1, 0] } },
                addToCarts: { $sum: { $cond: [{ $eq: ['$eventType', 'add_to_cart'] }, 1, 0] } },
                checkouts: { $sum: { $cond: [{ $eq: ['$eventType', 'begin_checkout'] }, 1, 0] } }
            } }
        ]),
        getSalesReport({ tenantId: shopId, from, to }),
        Product.find({ shop_id: shopObjectId, isDeleted: false, ...(productId ? { _id: productId } : {}) })
            .select('title slug category images pricing averageRating numReviews variants.stock isActive status').lean(),
        // Count each accepted order once per product even when it contains multiple variants.
        Order.aggregate([
            { $match: { shop_id: shopObjectId, isDeleted: false, createdAt: { $gte: from, $lt: to },
                ...(productId && { 'items.productId': asObjectId(productId) }) } },
            { $unwind: '$items' },
            ...(productId ? [{ $match: { 'items.productId': asObjectId(productId) } }] : []),
            { $group: { _id: { product: '$items.productId', order: '$_id' } } },
            { $group: { _id: '$_id.product', orders: { $sum: 1 } } }
        ])
    ]);
    const placements = new Map(placed.map(row => [String(row._id), row.orders]));
    const eventMap = new Map(events.map(row => [String(row._id), row]));
    const salesMap = new Map(report.products.filter(row => !productId || row._id === String(productId)).map(row => [row._id, row]));
    const catalogMap = new Map(catalog.map(row => [String(row._id), row]));
    const ids = new Set([...catalogMap.keys(), ...salesMap.keys()]);
    return [...ids].map(id => {
        const sales = salesMap.get(id), event = eventMap.get(id) || {};
        const current = catalogMap.get(id);
        const product = current || { _id: id, title: sales?.title || 'Archived product', archived: true };
        const metrics = {
            _id: id, product, views: event.views || 0, addToCarts: event.addToCarts || 0,
            checkouts: event.checkouts || 0, orders: placements.get(id) || 0,
            revenue: sales?.revenue || 0, deliveredRevenue: sales?.revenue || 0,
            grossDeliveredRevenue: sales?.gross || 0, returnedRevenue: sales?.refunds || 0,
            deliveredOrders: sales?.orders || 0, revenueDefinition: report.meta.revenueDefinition,
            dataWarnings: report.meta.warnings,
            promotionReady: Boolean(current?.isActive && current.status === 'Published' && current.variants?.some(v => v.stock > 0))
        };
        metrics.addToCartRate = rate(metrics.addToCarts, metrics.views);
        metrics.conversionRate = rate(metrics.orders, metrics.views);
        metrics.cartToOrderRate = rate(metrics.orders, metrics.addToCarts);
        metrics.recommendation = classifyProduct(metrics);
        metrics.label = metrics.recommendation.label;
        return metrics;
    }).sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || b.views - a.views);
};

exports.getGrowthOverview = async (req, res) => {
    try {
        const { range, from, to } = getRangeStart(req.query);
        const shopId = req.tenantId;

        const [summary] = await AnalyticsEvent.aggregate([
            {
                $match: {
                    shop_id: asObjectId(shopId),
                    createdAt: { $gte: from, $lt: to },
                    origin: 'storefront-v1',
                    eventType: { $in: Object.values(eventTypes) }
                }
            },
            {
                $group: {
                    _id: null,
                    views: { $sum: { $cond: [{ $eq: ['$eventType', eventTypes.views] }, 1, 0] } },
                    addToCarts: { $sum: { $cond: [{ $eq: ['$eventType', eventTypes.carts] }, 1, 0] } },
                    checkouts: { $sum: { $cond: [{ $eq: ['$eventType', eventTypes.checkouts] }, 1, 0] } }
                }
            }
        ]);

        const products = await getProductMetrics({ shopId, from, to });
        const bestProduct = products.find(item => !item.product.archived && item.deliveredOrders > 0 && item.revenue > 0) || null;
        const needsAttention = products.find(item => ['fix_before_ads', 'checkout_problem'].includes(item.label)) || null;
        const totalDeliveredRevenue = products.reduce((sum, item) => sum + (Number(item.revenue) || 0), 0);
        const totals = {
            ...(summary || { views: 0, addToCarts: 0, checkouts: 0, orders: 0 }),
            orders: await Order.countDocuments({ shop_id: shopId, isDeleted: false, createdAt: { $gte: from, $lt: to } }),
            revenue: totalDeliveredRevenue
        };

        res.status(200).json({
            success: true,
            data: {
                range,
                interval: { from, to },
                summary: {
                    ...totals,
                    addToCartRate: rate(totals.addToCarts, totals.views),
                    conversionRate: rate(totals.orders, totals.views),
                    cartToOrderRate: rate(totals.orders, totals.addToCarts)
                },
                bestProduct,
                needsAttention
            }
        });
    } catch (err) {
        console.error('Growth overview error:', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : 'Failed to load growth overview' });
    }
};

exports.getGrowthProducts = async (req, res) => {
    try {
        const { range, from, to } = getRangeStart(req.query);
        const products = await getProductMetrics({ shopId: req.tenantId, from, to });

        res.status(200).json({ success: true, data: { range, products } });
    } catch (err) {
        console.error('Growth products error:', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : 'Failed to load product growth analytics' });
    }
};

exports.getGrowthProductDetail = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.productId)) {
            return res.status(400).json({ success: false, error: 'Invalid product ID' });
        }

        const { range, from, to } = getRangeStart(req.query);
        const product = await Product.findOne({
            _id: req.params.productId,
            shop_id: req.tenantId,
            isDeleted: false
        }).select('title slug category images pricing averageRating numReviews updatedAt').lean();

        if (!product) {
            return res.status(404).json({ success: false, error: 'Product not found' });
        }

        const [metrics] = await getProductMetrics({
            shopId: req.tenantId,
            from, to,
            productId: req.params.productId
        });

        const daily = await AnalyticsEvent.aggregate([
            {
                $match: {
                    shop_id: asObjectId(req.tenantId),
                    product_id: asObjectId(req.params.productId),
                    createdAt: { $gte: from, $lt: to },
                    origin: 'storefront-v1',
                    eventType: { $in: Object.values(eventTypes) }
                }
            },
            {
                $group: {
                    _id: {
                        year: { $year: { date: '$createdAt', timezone: 'Asia/Dhaka' } },
                        month: { $month: { date: '$createdAt', timezone: 'Asia/Dhaka' } },
                        day: { $dayOfMonth: { date: '$createdAt', timezone: 'Asia/Dhaka' } },
                        eventType: '$eventType'
                    },
                    count: { $sum: 1 }
                }
            },
            { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
        ]);
        const productReport = await getSalesReport({ tenantId: req.tenantId, from, to, productId: req.params.productId });
        const dailyOrders = await Order.aggregate([
            { $match: { shop_id: asObjectId(req.tenantId), isDeleted: false,
                'items.productId': asObjectId(req.params.productId), createdAt: { $gte: from, $lt: to } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Dhaka' } },
                count: { $sum: 1 } } }
        ]);
        const dailyRows = [
            ...dailyOrders.map(item => ({ date: item._id, eventType: 'order_placed', count: item.count, revenue: 0 })),
            ...daily.map(item => ({
                date: `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')}`,
                eventType: item._id.eventType,
                count: item.count,
                revenue: 0
            })),
            ...productReport.salesByDay.map(item => ({
                date: item.date,
                eventType: 'delivered_revenue',
                count: item.orders,
                revenue: item.revenue
            }))
        ].sort((a, b) => a.date.localeCompare(b.date) || a.eventType.localeCompare(b.eventType));

        res.status(200).json({
            success: true,
            data: {
                range,
                interval: { from, to },
                product,
                metrics: metrics || {
                    _id: String(product._id),
                    product,
                    views: 0,
                    addToCarts: 0,
                    checkouts: 0,
                    orders: 0,
                    revenue: 0,
                    addToCartRate: 0,
                    conversionRate: 0,
                    cartToOrderRate: 0,
                    recommendation: classifyProduct({ views: 0, addToCarts: 0, orders: 0 })
                },
                daily: dailyRows,
                meta: productReport.meta
            }
        });
    } catch (err) {
        console.error('Growth product detail error:', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : 'Failed to load product insight' });
    }
};

exports.getGrowthSearch = async (req, res) => {
    try {
        const { range, from, to } = getRangeStart(req.query);
        const searchTerms = await AnalyticsEvent.aggregate([
            {
                $match: {
                    shop_id: asObjectId(req.tenantId),
                    origin: 'storefront-v1',
                    eventType: 'search',
                    createdAt: { $gte: from, $lt: to }
                }
            },
            {
                $project: {
                    query: { $toLower: { $ifNull: ['$metadata.query', ''] } },
                    resultCount: { $ifNull: ['$metadata.resultCount', null] },
                    createdAt: 1
                }
            },
            { $match: { query: { $ne: '' } } },
            {
                $group: {
                    _id: '$query',
                    searchCount: { $sum: 1 },
                    lastSearchedAt: { $max: '$createdAt' },
                    zeroResultCount: { $sum: { $cond: [{ $eq: ['$resultCount', 0] }, 1, 0] } },
                    averageResults: { $avg: '$resultCount' }
                }
            },
            { $sort: { searchCount: -1, lastSearchedAt: -1 } },
            { $limit: 25 }
        ]);

        res.status(200).json({
            success: true,
            data: {
                range,
                interval: { from, to },
                terms: searchTerms.map(item => ({
                    query: item._id,
                    searchCount: item.searchCount,
                    lastSearchedAt: item.lastSearchedAt,
                    zeroResultCount: item.zeroResultCount,
                    averageResults: Number.isFinite(item.averageResults) ? roundRate(item.averageResults) : null
                }))
            }
        });
    } catch (err) {
        console.error('Growth search error:', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : 'Failed to load search analytics' });
    }
};

exports.getGrowthRecommendations = async (req, res) => {
    try {
        const { range, from, to } = getRangeStart(req.query);
        const products = await getProductMetrics({ shopId: req.tenantId, from, to });
        const recommendations = products
            .filter(item => !item.product.archived && ['winner', 'hidden_gem', 'fix_before_ads', 'checkout_problem'].includes(item.label))
            .slice(0, 12)
            .map(item => ({
                product: item.product,
                label: item.label,
                reason: item.recommendation.message,
                adRecommendation: ['winner', 'hidden_gem'].includes(item.label) && item.promotionReady
                    ? 'Preliminary signal — review stock and margins'
                    : 'Fix before running ads',
                suggestedAdAngle: item.label === 'hidden_gem'
                    ? 'Show this product to more people because current buyers respond well.'
                    : item.label === 'winner'
                        ? 'Lead with the strongest application-calculated engagement signal and published product details.'
                        : 'Improve product page trust, images, price, or checkout before spending on ads.',
                suggestedActions: item.recommendation.suggestedActions
            }));

        res.status(200).json({ success: true, data: { range, recommendations } });
    } catch (err) {
        console.error('Growth recommendations error:', err);
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : 'Failed to load recommendations' });
    }
};

exports.generateAdCopy = async (req, res) => {
    let generationState = null;
    try {
        const { productId, language = 'auto', campaignType = 'general' } = req.body;
        const requestedFields = normalizeRequestedFields(req.body.requestedFields);
        const { range, from, to } = getGrowthInterval(req.body.range, req.body.interval);

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ success: false, error: 'Valid productId is required' });
        }

        const product = await Product.findOne({
            _id: productId,
            shop_id: req.tenantId,
            isDeleted: false
        }).select('title category brand tags description pricing features specifications options variants averageRating numReviews').lean();

        if (!product) {
            return res.status(404).json({ success: false, error: 'Product not found' });
        }

        generationState = await beginAiGeneration({ req, feature: 'growth.ad_planning' });
        const [[metrics], locations, searchTerms, shop] = await Promise.all([
            getProductMetrics({ shopId: req.tenantId, from, to, productId }),
            getTopBuyerLocations({ shopId: req.tenantId, productId, from, to }),
            getRelevantSearchTermsForProduct({ shopId: req.tenantId, product, from, to }),
            Shop.findById(req.tenantId).select('shopName subdomain businessType theme.commerce.currency').lean()
        ]);

        const insight = await generateAdInsight({
            operation: generationState, requestedFields: requestedFields || undefined,
            product,
            shop,
            metrics: metrics || {
                label: 'not_enough_data',
                recommendation: classifyProduct({ views: 0, addToCarts: 0, orders: 0 })
            },
            campaignType,
            language,
            cityHistory: locations,
            searchTerms,
            evidenceWindow: { range, from, to }
        });
        const payload = {
            success: true,
            data: insight
        };
        const usage = await completeAiGeneration({
            req,
            state: generationState,
            result: payload,
            meta: insight.meta
        });
        generationState = null;
        res.status(200).json({ ...payload, usage });
    } catch (err) {
        const replay = getReplayResponse(err);
        if (replay) return res.status(200).json({ ...replay, replayed: true });
        await failAiGeneration({ req, state: generationState, error: err });
        if (sendAiOperationError(res, err)) return;
        if (err.code === 'AI_INVALID_INTERVAL') return res.status(400).json({ success: false, code: err.code, error: err.message });
        if (err?.code === 'AI_REQUEST_IN_PROGRESS') {
            return res.status(409).json({ success: false, code: err.code, error: err.message });
        }
        if (err?.code === 'PLAN_LIMIT_REACHED') {
            const planContext = req.planAccess || await getShopPlanAccess(req.tenantId);
            const usage = err.usage || await getWeeklyAiUsage({
                shopId: req.tenantId,
                limit: planContext.limits.aiProductCreationsPerWeek
            });
            return res.status(403).json(await buildLimitError(
                planContext,
                'aiProductCreationsPerWeek',
                usage,
                planContext.limits.aiProductCreationsPerWeek
            ));
        }
        console.warn('Growth ad AI failure', { requestId: req.id, code: err.code || 'AI_PROVIDER_FAILED' });
        res.status(502).json({ success: false, code: err.code || 'AI_PROVIDER_FAILED', error: 'Failed to generate ad planning suggestions' });
    }
};
