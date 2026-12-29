const { visibleMedia } = require('./assets/publicMedia');
const { sellableStock } = require('./inventoryQuantity');
const activeVariants = { $filter: {
    input: { $ifNull: ['$variants', []] },
    as: 'variant',
    cond: { $and: [
        { $ne: [{ $ifNull: ['$$variant.isActive', true] }, false] },
        { $eq: [{ $ifNull: ['$$variant.status', 'active'] }, 'active'] }
    ] }
} };
const stockByVariant = { $map: {
    // Match inventoryQuantity.sellableStock. Unknown legacy balances are held.
    input: activeVariants, as: 'variant', in: { $let: {
        vars: { stock: '$$variant.stock', reserved: '$$variant.inventory.reservedStock' },
        in: { $cond: [
            { $and: [{ $isNumber: '$$stock' }, { $isNumber: '$$reserved' }] },
            { $cond: [{ $and: [
                { $lte: ['$$stock', Number.MAX_SAFE_INTEGER] }, { $gte: ['$$reserved', 0] },
                { $gte: ['$$stock', '$$reserved'] }, { $eq: ['$$stock', { $trunc: '$$stock' }] },
                { $eq: ['$$reserved', { $trunc: '$$reserved' }] }
            ] }, { $subtract: ['$$stock', '$$reserved'] }, 0] },
            0
        ] }
    } }
} };

const PUBLIC_PRODUCT_CARD_PROJECT = {
    title: 1,
    slug: 1,
    category: 1,
    collections: 1,
    imageAltText: 1,
    coverMediaId: 1,
    // Filter by entitlement before choosing the thumbnail.
    images: { $slice: [{ $filter: {
        input: { $ifNull: ['$images', []] }, as: 'source',
        cond: { $or: [
            { $ne: ['$entitlementMedia.restricted', true] },
            { $in: ['$$source', { $ifNull: ['$entitlementMedia.visibleSources', []] }] }
        ] }
    } }, 1] },
    entitlementMedia: 1,
    createdAt: 1,
    updatedAt: 1,
    pricing: {
        sellingPrice: '$pricing.sellingPrice',
        discount: '$pricing.discount',
        salePrice: '$pricing.salePrice',
        compareAtPrice: '$pricing.compareAtPrice'
    },
    finalPrice: 1,
    salePrice: 1,
    compareAtPrice: 1,
    scheduledSale: 1,
    averageRating: 1,
    numReviews: 1,
    // Internal projection used to price the first available option on cards.
    // Never expose balances, supplier costs, or a partial selectable variant list.
    _cardVariants: { $map: {
        input: activeVariants, as: 'variant', in: {
            pricing: { price: '$$variant.pricing.price' }, priceOverride: '$$variant.priceOverride',
            available: { $gt: [stockByVariant.$map.in, 0] }
        }
    } },
    totalStock: { $sum: stockByVariant },
    variantCount: { $size: activeVariants },
    uniformVariantStock: { $let: {
        vars: { quantities: { $setUnion: [stockByVariant, []] } },
        in: { $cond: [{ $eq: [{ $size: '$$quantities' }, 1] }, { $arrayElemAt: ['$$quantities', 0] }, null] }
    } }
};

const toPlainObject = (value) => {
    if (!value) return value;
    if (typeof value.toObject === 'function') return value.toObject({ virtuals: true });
    return { ...value };
};

const sanitizePublicPricing = (pricing = {}) => ({
    sellingPrice: pricing.sellingPrice,
    discount: pricing.discount,
    salePrice: pricing.salePrice,
    compareAtPrice: pricing.compareAtPrice
});

const sanitizePublicVariantPricing = (pricing = {}) => {
    const clean = {};
    if (pricing.price !== undefined) clean.price = pricing.price;
    if (pricing.compareAtPrice !== undefined) clean.compareAtPrice = pricing.compareAtPrice;
    return clean;
};

const sanitizePublicVariant = (variant = {}) => {
    const clean = toPlainObject(variant) || {};
    clean.stock = sellableStock(variant);
    delete clean.inventory;
    delete clean.tax;

    clean.pricing = sanitizePublicVariantPricing(clean.pricing || {});

    return clean;
};

const sanitizePublicKeyValueItems = (items = []) => (
    Array.isArray(items)
        ? items
            .map(item => ({
                title: String(item?.title || item?.point || item?.label || item?.name || '').trim(),
                value: String(item?.value || item?.reason || item?.description || item?.text || '').trim()
            }))
            .filter(item => item.title && item.value)
        : []
);

const sanitizePublicSellingPoints = (items = []) => (
    Array.isArray(items)
        ? items
            .map(item => {
                if (typeof item === 'string') {
                    const reason = String(item || '').trim();
                    return reason ? {
                        title: 'Product benefit',
                        value: reason,
                        point: 'Product benefit',
                        reason
                    } : null;
                }

                const point = String(item?.point || item?.title || item?.label || item?.name || '').trim();
                const reason = String(item?.reason || item?.value || item?.description || item?.text || '').trim();
                return point && reason ? {
                    title: point,
                    value: reason,
                    point,
                    reason
                } : null;
            })
            .filter(Boolean)
        : []
);

const sanitizePublicProduct = (product) => {
    const clean = toPlainObject(product);
    if (!clean) return clean;

    clean.pricing = sanitizePublicPricing(clean.pricing || {});
    const { images, videos, coverMediaId, visible } = visibleMedia(clean);
    clean.images = images;
    clean.coverMediaId = coverMediaId;
    if (clean.videos !== undefined) clean.videos = videos;
    if (Array.isArray(clean.variants)) {
        clean.variants = clean.variants.map(variant => {
            const sanitized = sanitizePublicVariant(variant);
            if (!visible(sanitized.image)) delete sanitized.image;
            return sanitized;
        });
        clean.totalStock = clean.variants.reduce((sum, variant) => sum + variant.stock, 0);
    }

    clean.features = sanitizePublicSellingPoints(clean.features);
    clean.specifications = sanitizePublicKeyValueItems(clean.specifications);
    clean.comments = sanitizePublicKeyValueItems(clean.comments);
    // Only the seller-confirmed public brand belongs in product metadata.
    const brand = clean.sellerFacts?.brand ?? clean.brand;
    if (typeof brand === 'string' && brand.trim()) clean.brand = brand.trim().slice(0, 100);
    else delete clean.brand;
    delete clean.sellerFacts;
    delete clean._cardVariants;
    delete clean.entitlementMedia;
    delete clean.planArchive;
    delete clean.__v;

    return clean;
};

const sanitizePublicProducts = (products = []) => products.map(sanitizePublicProduct);

module.exports = {
    PUBLIC_PRODUCT_CARD_PROJECT,
    sanitizePublicProduct,
    sanitizePublicProducts
};
