const mongoose = require('mongoose');
const { AUTOMATIC_PRODUCT_SOURCES } = require('@scaleup/storefront-theme');
const Product = require('../../models/Product');
const Order = require('../../models/Order');
const Collection = require('../../models/Collection');
const ScheduledSale = require('../../models/ScheduledSale');
const { buildPublicProductQuery } = require('./publicProductQueryService');
const { getProductSort } = require('./productQueryService');
const { PUBLIC_PRODUCT_CARD_PROJECT, sanitizePublicProducts } = require('../publicProductSerializer');
const { applyScheduledSalesToProducts } = require('../sales/scheduledSaleService');
const { filterCollectionProducts } = require('../collections/collectionProductFilters');
const { hasFeature } = require('../shops/featureAccessService');

const newest = getProductSort('newest');
const MAX_ITEMS = 12;

async function bestSellerIds(query, limit) {
    // Check public eligibility before applying the limit. Removed products must
    // never crowd out another seller. Only product IDs leave the order pipeline.
    const rows = await Order.aggregate([
        { $match: { shop_id: query.shop_id, status: 'Delivered', isDeleted: false } },
        { $unwind: '$items' },
        { $group: { _id: '$items.productId', units: { $sum: '$items.quantity' } } },
        { $match: { units: { $gt: 0 } } },
        { $sort: { units: -1, _id: 1 } },
        { $lookup: {
            from: Product.collection.name, localField: '_id', foreignField: '_id',
            pipeline: [{ $match: query }, { $project: { _id: 1 } }], as: 'visible'
        } },
        { $match: { 'visible.0': { $exists: true } } },
        { $limit: limit },
        { $project: { _id: 1 } }
    ]);
    return rows.map(row => row._id);
}

async function collectionIdsBySource(query, limits) {
    const ids = [...limits.keys()].filter(key => key.startsWith('collection:')).map(key => key.slice(11));
    if (!ids.length) return {};
    const active = await Collection.find({ shop_id: query.shop_id, isActive: true, _id: { $in: ids } }).select('_id').lean();
    if (!active.length) return {};
    // One scan for all requested collections. Bound each result before fetching images or prices.
    const facets = Object.fromEntries(active.map(({ _id }) => [String(_id), [
        { $match: { collections: _id } }, { $limit: limits.get('collection:' + _id) }, { $project: { _id: 1 } }
    ]]));
    const [rows] = await Product.aggregate([
        { $match: { ...query, collections: { $in: active.map(item => item._id) } } },
        { $project: { _id: 1, createdAt: 1, collections: 1 } },
        { $sort: newest },
        { $facet: facets }
    ]);
    return Object.fromEntries(Object.entries(rows || {}).map(([id, products]) => [
        'collection:' + id, products.map(item => item._id)
    ]));
}

// Narrow the scan to possible discounts. Membership and final prices still go
// through the same sale engine and comparison as the public filtered catalog.
async function discountCandidates(shopId, now) {
    const conditions = [{ 'pricing.discount': { $gt: 0 } }, { 'pricing.compareAtPrice': { $gt: 0 } }];
    if (await hasFeature(shopId, 'scheduledSales')) {
        const campaigns = await ScheduledSale.find({
            shop_id: shopId, status: { $in: ['active', 'scheduled'] }, startsAt: { $lte: now }, endsAt: { $gt: now }
        }).select('scope productIds collectionIds').lean();
        if (campaigns.some(sale => sale.scope === 'all_products')) return {};
        const collectionIds = campaigns.flatMap(sale => sale.collectionIds || []);
        const productIds = campaigns.flatMap(sale => sale.productIds || []);
        if (collectionIds.length) {
            const collections = await Collection.find({ shop_id: shopId, isActive: true, _id: { $in: collectionIds } })
                .select('productIds').lean();
            conditions.push({ collections: { $in: collections.map(item => item._id) } });
            for (const item of collections) productIds.push(...(item.productIds || []));
        }
        if (productIds.length) conditions.push({ _id: { $in: productIds } });
    }
    return { $or: conditions };
}

async function discountedCards(shopId, now, query, limit) {
    const candidates = await discountCandidates(shopId, now);
    const rows = Product.aggregate([
        { $match: { ...query, ...candidates } },
        { $sort: newest },
        { $project: PUBLIC_PRODUCT_CARD_PROJECT }
    ]).cursor({ batchSize: 48 });
    const result = [];
    let batch = [];
    const append = async () => {
        const priced = await applyScheduledSalesToProducts({ shopId, now, products: batch });
        result.push(...filterCollectionProducts(priced.filter(item => !item.pricingHold), { sale: true }));
        batch = [];
    };
    try {
        for await (const item of rows) {
            batch.push(item);
            if (batch.length === 48) await append();
            if (result.length >= limit) break;
        }
        if (batch.length) await append();
    } finally {
        await rows.close();
    }
    return sanitizePublicProducts(result.slice(0, limit));
}

async function getAutomaticSectionProducts({ shopId, sections = [], now = new Date() }) {
    const targets = [], limits = new Map();
    for (const section of sections.slice(0, 30)) {
        if (section?.type !== 'FeaturedProducts' || section.isEnabled === false) continue;
        const source = section.settings?.source || section.source || {};
        if (!AUTOMATIC_PRODUCT_SOURCES.includes(source.type)) continue;
        const limit = Number.isInteger(source.limit) ? Math.min(MAX_ITEMS, Math.max(1, source.limit)) : 8;
        const collection = source.type === 'collection';
        const valid = !collection || mongoose.isObjectIdOrHexString(source.collectionId);
        const key = collection ? 'collection:' + (valid ? String(source.collectionId).toLowerCase() : '') : source.type;
        targets.push([section.id || String(section._id), key, limit]);
        if (valid) limits.set(key, Math.max(limit, limits.get(key) || 0));
    }
    if (!targets.length) return {};

    const query = buildPublicProductQuery(shopId);
    const [latest, sellers, collections, discounted] = await Promise.all([
        limits.has('newest') ? Product.find(query).sort(newest).limit(limits.get('newest')).select('_id').lean() : [],
        limits.has('bestSellers') ? bestSellerIds(query, limits.get('bestSellers')) : [],
        collectionIdsBySource(query, limits),
        limits.has('discounted') ? discountedCards(shopId, now, query, limits.get('discounted')) : []
    ]);

    const idsBySource = { newest: latest.map(item => item._id), bestSellers: sellers, ...collections };
    const ids = [...new Set(Object.values(idsBySource).flat().map(String))].map(id => new mongoose.Types.ObjectId(id));
    const rows = ids.length ? await Product.aggregate([
        { $match: { ...query, _id: { $in: ids } } }, { $project: PUBLIC_PRODUCT_CARD_PROJECT }
    ]) : [];
    const cards = sanitizePublicProducts(await applyScheduledSalesToProducts({ shopId, now, products: rows }));
    const byId = new Map(cards.map(card => [String(card._id), card]));
    return Object.fromEntries(targets.map(([id, key, limit]) => {
        const products = key === 'discounted' ? discounted : (idsBySource[key] || []).map(item => byId.get(String(item))).filter(Boolean);
        return [id, products.slice(0, limit)];
    }));
}

module.exports = { getAutomaticSectionProducts };
