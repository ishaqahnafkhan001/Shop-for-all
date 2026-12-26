const Product = require('../../models/Product');
const ScheduledSale = require('../../models/ScheduledSale');
const { applyScheduledSalesToProducts } = require('../sales/scheduledSaleService');
const { filterCollectionProducts } = require('../collections/collectionProductFilters');
const { buildProductListQuery, getProductSort, addComputedProductFields } = require('./productQueryService');
const { PUBLIC_PRODUCT_CARD_PROJECT } = require('../publicProductSerializer');

// Both initial/forced storefront loads and subsequent catalog requests must
// filter and order by the same variant and sale price the customer sees.
async function getStorefrontCatalogPage({ shopId, filters, page, limit, now = new Date() }) {
    const query = buildProductListQuery({ shopId, filters, isStorefrontRequest: true });
    const skip = (page - 1) * limit;
    const sale = String(filters.sale).toLowerCase() === 'true';
    const priceSort = ['priceAsc', 'priceDesc', 'price_asc', 'price_desc'].includes(filters.sort);
    const priceDependent = sale || priceSort || Boolean(filters.minPrice || filters.maxPrice);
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
