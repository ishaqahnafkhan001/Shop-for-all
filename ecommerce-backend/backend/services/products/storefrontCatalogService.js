const { Types } = require('mongoose');
const { pitstopCatalog } = require('./pitstopCatalog');
const Shop = require('../../models/Shop');
const { getShopPlanAccess } = require('../billing/planAccessService');
const Product = require('../../models/Product');
const ScheduledSale = require('../../models/ScheduledSale');
const { applyScheduledSalesToProducts } = require('../sales/scheduledSaleService');
const { filterCollectionProducts } = require('../collections/collectionProductFilters');
const { normalizeSearchText, buildProductListQuery, getProductSort, addComputedProductFields } = require('./productQueryService');
const { PUBLIC_PRODUCT_CARD_PROJECT } = require('../publicProductSerializer');

// Add merchant-supplied identifiers to the existing text search. Never replace
// the outer match: tenant, visibility, category and stock still apply to every
// branch, before counting, sorting, computing effective prices or paginating.
const searchFields = [
    'shopName plan featureFlags isActive approvalStatus suspensionReason restrictions verification',
    'theme.presentationVariant theme.studio.pitstop.records.productId theme.studio.pitstop.records.number',
    'theme.studio.pitstop.vehicles.id theme.studio.pitstop.records.assembly theme.studio.pitstop.records.universal',
    'theme.studio.pitstop.records.fits theme.studio.pitstop.records.excludes',
    'theme.studio.chapter.records.productId theme.studio.chapter.records.author theme.studio.chapter.records.isbn'
].join(' ');
const compact = value => normalizeSearchText(value).toLowerCase().replace(/[\s._-]+/g, '');

async function resolveCatalog(query, filters, context) {
    const search = query.$text?.$search;
    const term = compact(search);
    const parts = context?.shop?.theme?.presentationVariant === 'pitstop' ||
        filters.pitstop === '1' || filters.vehicleId || filters.fit || filters.assembly;
    if (!parts && !term) return { query };
    if (context?.shop && String(context.shop._id) !== String(query.shop_id)) return { query };
    const shop = context?.shop || await Shop.findById(query.shop_id).select(searchFields).lean();
    const kind = shop?.theme?.presentationVariant;
    if (!['pitstop', 'chapter'].includes(kind)) return { query };
    const access = context?.planAccess || await getShopPlanAccess(shop);
    if (access.storeBuilderAccess !== 'full' || !access.features.storeBuilder ||
        !access.features.storeBuilderFull || !access.features.advancedStoreDesign) return { query };
    const settings = shop.theme.studio?.[kind] || {};
    const pitstop = kind === 'pitstop' && parts ? pitstopCatalog(settings, filters) : null;
    if (!term) return { query, pitstop };
    const records = settings.records || [];
    const matches = records.filter(row => {
        const fields = kind === 'chapter' ? [row.author, row.isbn] : [row.number];
        return /^[a-f\d]{24}$/.test(row.productId) && fields.some(value => compact(value).includes(term));
    }).map(row => new Types.ObjectId(row.productId));
    const { $text, ...constraints } = query;
    const alternatives = [{ $text }];
    if (matches.length) alternatives.push({ _id: { $in: matches } });
    if (kind === 'pitstop') {
        // Restrict matching to an active option on the same document. User text
        // is already normalized to letters, numbers, spaces, dots, '_' and '-'.
        alternatives.push({ variants: { $elemMatch: {
            sku: { $regex: search.replace(/\./g, '\\.'), $options: 'i' },
            isActive: { $ne: false }, status: { $in: ['active', null] }
        } } });
    }
    return { query: alternatives.length > 1 ? { ...constraints, $or: alternatives } : query, pitstop };
}

// Both initial/forced storefront loads and subsequent catalog requests must
// filter and order by the same variant and sale price the customer sees.
async function getStorefrontCatalogPage({ shopId, filters, page, limit, now = new Date(), searchContext, previewSearch, draftMatches = [] }) {
    const base = buildProductListQuery({ shopId, filters, isStorefrontRequest: true });
    // The builder matches a literal phrase in the catalog, including numeric
    // title suffixes. Apply that match before counting and slicing the page.
    if (previewSearch) {
        base.$or = ['title', 'category', 'tags'].map(field => ({ [field]: previewSearch }));
        if (draftMatches.length) base.$or.push({ _id: { $in: draftMatches } });
    }
    const { query, pitstop } = await resolveCatalog(base, filters, searchContext);
    const skip = (page - 1) * limit;
    const sale = String(filters.sale).toLowerCase() === 'true';
    const priceSort = ['priceAsc', 'priceDesc', 'price_asc', 'price_desc'].includes(filters.sort);
    const priceDependent = sale || priceSort || Boolean(filters.minPrice || filters.maxPrice);
    if (pitstop && !priceDependent) {
        const [result] = await Product.aggregate(pitstop.pipeline(query, skip, limit));
        const priced = await applyScheduledSalesToProducts({ shopId, products: result.products, now });
        return { products: priced.map(addComputedProductFields),
            ...pitstop.summarize(result.totals[0]?.n || 0, result.configured) };
    }
    const [raw, total] = await Promise.all([
        Product.aggregate([
            { $match: query },
            ...(priceSort ? [] : [{ $sort: getProductSort(filters.sort) }]),
            ...(priceDependent ? [] : [{ $skip: skip }, { $limit: limit }]),
            { $project: PUBLIC_PRODUCT_CARD_PROJECT }
        ]),
        priceDependent ? null : Product.countDocuments(query)
    ]);
    const priced = (await applyScheduledSalesToProducts({ shopId, products: raw, now })).map(addComputedProductFields);
    if (!priceDependent) return { products: priced, total };

    const matching = filterCollectionProducts(priced, {
        minPrice: filters.minPrice, maxPrice: filters.maxPrice, sort: filters.sort, sale
    });
    if (pitstop) return pitstop.pricedPage(matching, skip, limit);
    return { products: matching.slice(skip, skip + limit), total: matching.length };
}

// The worker can run after the storefront clock crosses a sale boundary.
// Include every scheduled sale, even one currently outside the filtered page.
async function nextStorefrontSaleBoundary(shopId, now) {
    const [boundary] = await ScheduledSale.aggregate([
        { $match: { shop_id: shopId, status: { $in: ['scheduled', 'active'] }, endsAt: { $gt: now } } },
        { $project: { next: { $cond: [
            { $gt: ['$startsAt', now] },
            { $cond: [{ $and: [
                '$popup.enabled', { $in: ['$popup.timing', ['upcoming', 'both']] },
                { $gt: ['$popup.displayStartsAt', now] }, { $lt: ['$popup.displayStartsAt', '$startsAt'] }
            ] }, '$popup.displayStartsAt', '$startsAt'] },
            '$endsAt'
        ] } } },
        { $group: { _id: null, at: { $min: '$next' } } }
    ]);
    return boundary?.at || null;
}

module.exports = { getStorefrontCatalogPage, nextStorefrontSaleBoundary };
