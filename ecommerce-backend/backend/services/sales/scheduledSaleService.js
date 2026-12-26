const { parseTaka, toTaka, discountedPrice, CollectionHold } = require('../finance/money');
const mongoose = require('mongoose');

const ScheduledSale = require('../../models/ScheduledSale');
const Shop = require('../../models/Shop');
const { validRate } = require('../promotionRules');
const { sellableStock } = require('../inventoryQuantity');
const Product = require('../../models/Product');
const Collection = require('../../models/Collection');
const cache = require('../cacheService');
const logger = require('../logger');
const { hasFeature } = require('../shops/featureAccessService');

const isObjectId = (value) => mongoose.Types.ObjectId.isValid(String(value || ''));

const stripText = (value = '', max = 240) => String(value || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const sanitizeUrl = (value = '') => {
    const url = String(value || '').trim();
    if (!url) return '';
    if (/^(javascript|data|vbscript):/i.test(url)) return '';
    if (url.startsWith('/') || url.startsWith('#')) return url.slice(0, 500);
    try {
        const parsed = new URL(url);
        return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString().slice(0, 500) : '';
    } catch {
        return '';
    }
};

const toSafeDate = (value) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
};

const getRuntimeStatus = (sale, now = new Date()) => {
    if (!sale || sale.status === 'cancelled') return 'cancelled';
    if (sale.status === 'ended') return 'ended';
    if (sale.status === 'plan_blocked') return 'plan_blocked';
    const start = new Date(sale.startsAt).getTime();
    const end = new Date(sale.endsAt).getTime();
    const ts = now.getTime();
    if (ts < start) return 'scheduled';
    if (ts >= end) return 'ended';
    return 'active';
};

const invalidateSaleCache = async (shopId) => {
    if (!shopId) return;
    await Promise.all([
        cache.delPattern(`storefront:bootstrap:${shopId}:*`),
        cache.delPattern(`storefront:product:${shopId}:*`),
        cache.delPattern(`storefront:collections:${shopId}:*`)
    ]);
};

const isoDate = require('zod').z.iso.datetime({ offset: true });
const saleDate = value => value instanceof Date ? value : isoDate.safeParse(value).success ? new Date(value) : null;
const normalizePayload = (payload = {}) => {
    if (typeof payload.name !== 'string' || !stripText(payload.name)) throw new Error('Enter a sale name');
    const startsAt = saleDate(payload.startsAt);
    const endsAt = saleDate(payload.endsAt);
    if (!startsAt || !Number.isFinite(+startsAt)) throw new Error('Sale start time is required');
    if (!endsAt || !Number.isFinite(+endsAt)) throw new Error('Sale end time is required');
    if (endsAt <= startsAt) throw new Error('Sale end time must be after start time');
    const { discountType, discountValue, scope, priority = 0 } = payload;
    if (typeof discountValue !== 'number' || !['percentage', 'fixed'].includes(discountType) ||
        (discountType === 'percentage' ? !validRate(discountValue) : !parseTaka(discountValue))) {
        throw new Error('Choose a positive fixed price reduction or a percentage up to 100');
    }
    if (!Number.isSafeInteger(priority) || priority < 0) throw new Error('Enter a nonnegative priority');
    if (!['all_products', 'selected_products', 'selected_collections'].includes(scope)) {
        throw new Error('Choose an explicit sale scope');
    }
    const ids = (values = [], required) => {
        if (!Array.isArray(values) || Boolean(values.length) !== required ||
            values.some(value => !mongoose.isObjectIdOrHexString(value))) throw new Error('Choose a valid sale selection');
        const clean = [...new Set(values.map(id => String(id).toLowerCase()))];
        if (clean.length !== values.length) throw new Error('Duplicate sale selection');
        return clean;
    };
    const productIds = ids(payload.productIds, scope === 'selected_products');
    const collectionIds = ids(payload.collectionIds, scope === 'selected_collections');

    return {
        name: stripText(payload.name, 120),
        description: stripText(payload.description, 500),
        scope,
        productIds,
        collectionIds,
        discountType,
        discountValue,
        priority,
        startsAt,
        endsAt,
        status: getRuntimeStatus({ status: 'scheduled', startsAt, endsAt }),
        popup: {
            enabled: Boolean(payload.popup?.enabled),
            title: stripText(payload.popup?.title, 120),
            message: stripText(payload.popup?.message, 240),
            ctaLabel: stripText(payload.popup?.ctaLabel, 60),
            ctaUrl: sanitizeUrl(payload.popup?.ctaUrl),
            frequency: ['once_per_session', 'once_per_day', 'every_visit'].includes(payload.popup?.frequency)
                ? payload.popup.frequency
                : 'once_per_session',
            timing: ['active', 'upcoming', 'both'].includes(payload.popup?.timing)
                ? payload.popup.timing
                : 'active',
            displayStartsAt: toSafeDate(payload.popup?.displayStartsAt),
            desktopImage: sanitizeUrl(payload.popup?.desktopImage),
            mobileImage: sanitizeUrl(payload.popup?.mobileImage)
        }
    };
};

const listScheduledSales = async ({ shopId, page = 1, limit = 25, status }) => {
    const currentPage = Math.max(parseInt(page, 10) || 1, 1);
    const pageLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
    const query = { shop_id: shopId };
    if (status && status !== 'all') query.status = status;

    const [sales, total] = await Promise.all([
        ScheduledSale.find(query).sort({ startsAt: -1 }).skip((currentPage - 1) * pageLimit).limit(pageLimit).lean(),
        ScheduledSale.countDocuments(query)
    ]);

    const collectionIds = [...new Set(sales
        .flatMap(sale => sale.collectionIds || [])
        .map(String)
        .filter(isObjectId))];
    const collections = collectionIds.length
        ? await Collection.find({ _id: { $in: collectionIds }, shop_id: shopId })
            .select('_id title slug isActive')
            .lean()
        : [];
    const collectionMap = new Map(collections.map(collection => [String(collection._id), collection]));
    const totalPages = Math.max(1, Math.ceil(total / pageLimit));
    return {
        sales: sales.map(sale => ({
            ...sale,
            selectedCollections: (sale.collectionIds || [])
                .map(id => collectionMap.get(String(id)))
                .filter(Boolean),
            runtimeStatus: getRuntimeStatus(sale),
            status: getRuntimeStatus(sale)
        })),
        pagination: {
            page: currentPage,
            limit: pageLimit,
            total,
            pages: totalPages,
            totalPages,
            hasNextPage: currentPage < totalPages,
            hasPrevPage: currentPage > 1
        }
    };
};

const listSaleCollections = async ({ shopId, search = '', limit = 50 } = {}) => {
    const query = {
        shop_id: shopId,
        isActive: true
    };
    const cleanSearch = stripText(search, 80);
    if (cleanSearch) {
        query.title = { $regex: cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }

    return Collection.find(query)
        .select('_id title slug image productIds isActive updatedAt')
        .sort({ title: 1, _id: 1 })
        .limit(Math.min(Math.max(Number(limit) || 50, 1), 100))
        .lean();
};

async function checkSaleSelection(shopId, clean, session) {
    const selected = { shop_id: shopId, isDeleted: false };
    if (clean.scope === 'selected_products') {
        selected._id = { $in: clean.productIds };
        if (await Product.countDocuments(selected).session(session) !== clean.productIds.length) {
            throw new Error('One or more selected products do not belong to this shop');
        }
    } else if (clean.scope === 'selected_collections') {
        const collections = await Collection.find({ shop_id: shopId, isActive: true, _id: { $in: clean.collectionIds } })
            .select({ _id: 1, productIds: { $slice: 50 } }).session(session).lean();
        if (collections.length !== clean.collectionIds.length) {
            throw new Error('One or more selected collections do not belong to this shop');
        }
        selected.$or = [
            { collections: { $in: clean.collectionIds } },
            { _id: { $in: collections.flatMap(row => row.productIds || []).slice(0, 50) } }
        ];
    }
    if (clean.discountType !== 'percentage') return;
    // Early feedback is bounded. A future price, membership or product can
    // still change, so the checkout always computes exact prices again.
    const sample = await Product.find({ ...selected, status: 'Published', isActive: true })
        .select('pricing.sellingPrice pricing.discount variants.pricing.price variants.priceOverride variants.isActive variants.status')
        .sort({ _id: 1 }).limit(50).session(session).lean();
    for (const product of sample) {
        for (const variant of product.variants || []) {
            if (variant.status !== 'active' || variant.isActive !== true) continue;
            try {
                calculateSalePrice({ basePrice: getBaseFinalPrice(product, variant), sale: clean });
            } catch (error) {
                if (error.code !== 'COLLECTION_HOLD') throw error;
                throw new Error('The discount requires fractional paisa for a current variant. Choose a different amount.');
            }
        }
    }
}

// The same shop write is also in the order transaction. Inserting a competing
// sale, including a brand new winner, cannot silently change an accepted quote.
async function mutateSale(shopId, mutate) {
    const sale = await mongoose.connection.transaction(async session => {
        const result = await mutate(session);
        if (!result) return null;
        const changed = await Shop.updateOne({ _id: shopId }, { $inc: { saleFence: 1 } }, { session, timestamps: false });
        if (!changed.matchedCount) throw new Error('Store unavailable');
        return result;
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    if (sale) await invalidateSaleCache(shopId);
    return sale;
}

const createScheduledSale = async ({ shopId, userId, payload }) => {
    const clean = normalizePayload(payload);
    return mutateSale(shopId, async session => {
        await checkSaleSelection(shopId, clean, session);
        const [sale] = await ScheduledSale.create([{
            ...clean, shop_id: shopId, createdBy: userId, updatedBy: userId
        }], { session });
        return sale;
    });
};

const updateScheduledSale = async ({ shopId, saleId, userId, payload }) => mutateSale(shopId, async session => {
    const sale = await ScheduledSale.findOne({ _id: saleId, shop_id: shopId }).session(session);
    if (!sale) return null;
    if (sale.status === 'cancelled') throw new Error('Cancelled sales cannot be edited');
    const prior = sale.toObject();
    const clean = normalizePayload({
        ...prior,
        ...(payload.scope && payload.scope !== prior.scope ? { productIds: [], collectionIds: [] } : {}),
        ...payload, status: 'scheduled',
        popup: { ...(prior.popup || {}), ...(payload.popup || {}) }
    });
    await checkSaleSelection(shopId, clean, session);
    Object.assign(sale, clean, { updatedBy: userId, processingState: 'idle', processingBy: '',
        processingStartedAt: null, processingCompletedAt: null, retryCount: 0, lastProcessingError: '' });
    return sale.save({ session });
});

const cancelScheduledSale = async ({ shopId, saleId, userId }) => mutateSale(shopId, async session =>
    ScheduledSale.findOneAndUpdate(
        { _id: saleId, shop_id: shopId, status: { $ne: 'cancelled' } },
        { $set: { status: 'cancelled', cancelledAt: new Date(), updatedBy: userId,
            processingBy: '', processingState: 'completed', processingCompletedAt: new Date() }, $inc: { __v: 1 } },
        { session, returnDocument: 'after' }
    ));

const getActiveScheduledSales = async (scope = {}) => {
    if (!(await hasFeature(scope.shopId, 'scheduledSales'))) return [];
    return readActiveScheduledSales(scope);
};

const readActiveScheduledSales = async ({ shopId, productIds = [], now = new Date(), session, checkDeadline }) => {
    const query = {
        shop_id: shopId,
        status: { $in: ['scheduled', 'active'] },
        startsAt: { $lte: now },
        endsAt: { $gt: now },
        $or: [
            { scope: 'all_products' }
        ]
    };
    if (productIds.length) query.$or.push({ scope: 'selected_products', productIds: { $in: productIds } });
    if (productIds.length) query.$or.push({ scope: 'selected_collections' });

    const request = ScheduledSale.find(query).sort({ priority: -1, createdAt: 1, _id: 1 });
    if (session) request.session(session);
    if (checkDeadline) request.setOptions({ timeoutMS: checkDeadline() });
    return request.lean();
};

// A sale that begins after the snapshot can change the winning offer even when
// no sale is active yet. A future collection may affect this cart, so cut the
// quote short conservatively without enumerating its current membership.
async function nextSaleStart({ shopId, productIds, now, session, checkDeadline }) {
    const query = ScheduledSale.findOne({
        shop_id: shopId, status: { $in: ['scheduled', 'active'] }, startsAt: { $gt: now },
        $or: [
            { scope: { $in: ['all_products', 'selected_collections'] } },
            { scope: 'selected_products', productIds: { $in: productIds } }
        ]
    }).sort({ startsAt: 1 }).select('startsAt').session(session);
    if (checkDeadline) query.setOptions({ timeoutMS: checkDeadline() });
    return (await query.lean())?.startsAt ?? null;
}

const getCollectionMembershipForProducts = async ({ shopId, productIds = [], sales, session, checkDeadline } = {}) => {
    const ids = productIds.map(String).filter(isObjectId);
    if (!ids.length) return new Map();

    const candidates = [...new Set(sales.flatMap(sale => sale.collectionIds || []).map(String).filter(isObjectId))];
    const request = Collection.find({
        shop_id: shopId, isActive: true, _id: { $in: candidates }
    }).select({ _id: 1, productIds: { $setIntersection: [
        { $ifNull: ['$productIds', []] }, ids.map(id => new mongoose.Types.ObjectId(id))
    ] } }).lean();
    if (session) request.session(session);
    if (checkDeadline) request.setOptions({ timeoutMS: checkDeadline() });

    const collections = await request;
    const membership = new Map();
    membership.active = new Set(collections.map(row => String(row._id)));
    collections.forEach(collection => {
        const collectionId = String(collection._id);
        (collection.productIds || []).forEach(productId => {
            const key = String(productId);
            if (!ids.includes(key)) return;
            if (!membership.has(key)) membership.set(key, new Set());
            membership.get(key).add(collectionId);
        });
    });

    return membership;
};

const getBaseFinalPrice = (product = {}, variant = null) => {
    const variantPrice = variant?.pricing?.price ?? variant?.priceOverride;
    const sellingPrice = variantPrice ?? product.pricing?.sellingPrice ?? product.sellingPrice;
    return discountedPrice(sellingPrice, product.pricing?.discount ?? product.discount ?? 0);
};

const calculateSalePrice = ({ basePrice, sale }) => {
    if (!sale) return basePrice;
    if (sale.discountType === 'fixed') {
        return toTaka(Math.max(0, parseTaka(basePrice) - parseTaka(sale.discountValue)));
    }
    if (sale.discountType !== 'percentage') throw new CollectionHold();
    return discountedPrice(basePrice, sale.discountValue);
};

const calculateSaleDiscount = ({ basePrice, sale }) =>
    toTaka(parseTaka(basePrice) - parseTaka(calculateSalePrice({ basePrice, sale })));

const saleAppliesToProduct = (sale = {}, product = {}, collectionMembership = new Map()) => {
    const productId = product?._id;
    if (sale.scope === 'all_products') return true;
    if (sale.scope === 'selected_products') {
        return (sale.productIds || []).some(id => String(id) === String(productId));
    }
    if (sale.scope === 'selected_collections') {
        const directCollections = Array.isArray(product.collections)
            ? product.collections.map(String).filter(id => !collectionMembership.active || collectionMembership.active.has(id))
            : [];
        if ((sale.collectionIds || []).some(id => directCollections.includes(String(id)))) {
            return true;
        }
        const productCollectionIds = collectionMembership.get(String(productId));
        if (!productCollectionIds?.size) return false;
        return (sale.collectionIds || []).some(id => productCollectionIds.has(String(id)));
    }
    return false;
};

const compareSaleCandidates = (candidate, best) => {
    if (!best) return -1;
    if (candidate.discountAmount !== best.discountAmount) {
        return best.discountAmount - candidate.discountAmount;
    }
    if (candidate.priority !== best.priority) {
        return best.priority - candidate.priority;
    }
    const candidateCreated = new Date(candidate.sale.createdAt || 0).getTime();
    const bestCreated = new Date(best.sale.createdAt || 0).getTime();
    if (candidateCreated !== bestCreated) return candidateCreated - bestCreated;
    return String(candidate.sale._id || '').localeCompare(String(best.sale._id || ''));
};

const getBestSaleForProduct = ({ product, sales = [], variant = null, collectionMembership = new Map() }) => {
    const basePrice = getBaseFinalPrice(product, variant);
    let best = null;
    for (const sale of sales) {
        if (!saleAppliesToProduct(sale, product, collectionMembership)) continue;
        const salePrice = calculateSalePrice({ basePrice, sale });
        if (salePrice >= basePrice) continue;
        const candidate = {
            sale,
            salePrice,
            basePrice,
            discountAmount: calculateSaleDiscount({ basePrice, sale }),
            priority: Number(sale.priority || 0)
        };
        if (!best || compareSaleCandidates(candidate, best) < 0) {
            best = candidate;
        }
    }
    return best;
};

const buildPricingResult = ({ product, variant = null, sales = [], quantity = 1, now = new Date(), collectionMembership = new Map() }) => {
    const basePrice = getBaseFinalPrice(product, variant);
    const best = getBestSaleForProduct({ product, variant, sales, collectionMembership });
    const effectivePrice = best ? best.salePrice : basePrice;
    const discountAmount = toTaka(parseTaka(basePrice) - parseTaka(effectivePrice));

    return {
        basePrice,
        effectivePrice,
        quantity: Math.max(1, Number(quantity) || 1),
        automaticDiscount: discountAmount,
        scheduledSaleId: best?.sale?._id || null,
        discountType: best?.sale?.discountType || null,
        discountValue: best?.sale?.discountValue ?? null,
        discountAmount,
        saleStartsAt: best?.sale?.startsAt || null,
        saleEndsAt: best?.sale?.endsAt || null,
        isOnSale: Boolean(best && discountAmount > 0),
        evaluatedAt: now
    };
};

const snapshotSale = best => best ? {
    saleId: best.sale._id,
    revision: best.sale.__v ?? 0,
    name: best.sale.name,
    discountType: best.sale.discountType,
    discountValue: best.sale.discountValue,
    discountAmount: best.discountAmount,
    priority: Number(best.sale.priority || 0),
    scope: best.sale.scope,
    startsAt: best.sale.startsAt,
    endsAt: best.sale.endsAt
} : null;

const displayTerms = (product, variant, sales, collectionMembership) => {
    try {
        const best = getBestSaleForProduct({ product, variant, sales, collectionMembership });
        return {
            finalPrice: best?.salePrice ?? getBaseFinalPrice(product, variant),
            scheduledSale: snapshotSale(best),
            ...(best ? { salePrice: best.salePrice, compareAtPrice: best.basePrice } : {})
        };
    } catch (error) {
        if (error.code !== 'COLLECTION_HOLD') throw error;
        return { pricingHold: true, finalPrice: null, scheduledSale: null };
    }
};

const applyScheduledSaleToProduct = (product = {}, sales = [], collectionMembership = new Map()) => {
    const { _cardVariants, ...clean } = product;
    const variants = _cardVariants || product.variants;
    const choices = variants?.filter(v => v.isActive !== false && (v.status ?? 'active') === 'active');
    const first = choices?.find(v => _cardVariants ? v.available : sellableStock(v) > 0) || choices?.[0];
    const terms = displayTerms(product, first, sales, collectionMembership);
    if (!variants && !terms.scheduledSale && !terms.pricingHold) return clean;
    const result = { ...clean, ...terms };
    if (terms.scheduledSale) {
        result.pricing = { ...(product.pricing || {}), salePrice: terms.salePrice, compareAtPrice: terms.compareAtPrice };
    } else if (first) {
        result.compareAtPrice = first.pricing?.price ?? first.priceOverride ?? product.pricing?.sellingPrice;
    }
    if (product.variants) {
        result.variants = product.variants.map(variant => {
            const raw = variant.toObject ? variant.toObject() : variant;
            if (raw.isActive === false || (raw.status ?? 'active') !== 'active') return raw;
            const price = variant === first ? terms : displayTerms(product, variant, sales, collectionMembership);
            return { ...raw, ...price };
        });
    }
    return result;
};

const applyScheduledSalesToProducts = async ({ shopId, products = [], now = new Date() }) => {
    const ids = products.map(product => product?._id).filter(Boolean);
    if (!ids.length) return products;
    const sales = await getActiveScheduledSales({ shopId, productIds: ids, now });
    const membership = sales.some(sale => sale.scope === 'selected_collections')
        ? await getCollectionMembershipForProducts({ shopId, productIds: ids, sales }) : new Map();
    return products.map(product => applyScheduledSaleToProduct(product, sales, membership));
};

const getActiveSalePopups = async ({ shopId, now = new Date(), limit = 3 } = {}) => {
    if (!(await hasFeature(shopId, 'scheduledSales'))) return [];
    const sales = await ScheduledSale.find({
        shop_id: shopId,
        status: { $in: ['scheduled', 'active'] },
        $or: [
            {
                startsAt: { $lte: now },
                endsAt: { $gt: now },
                $or: [
                    { 'popup.timing': { $in: ['active', 'both'] } },
                    { 'popup.timing': { $exists: false } }
                ]
            },
            {
                startsAt: { $gt: now },
                $or: [
                    { 'popup.displayStartsAt': null },
                    { 'popup.displayStartsAt': { $lte: now } }
                ],
                'popup.timing': { $in: ['upcoming', 'both'] }
            }
        ],
        'popup.enabled': true
    })
        .sort({ priority: -1, startsAt: 1, createdAt: 1 })
        .limit(Math.min(Math.max(Number(limit) || 3, 1), 6))
        .select('name scope discountType discountValue priority startsAt endsAt popup updatedAt')
        .lean();

    return sales.filter(sale => ['selected_products', 'selected_collections', 'all_products'].includes(sale.scope) &&
        (sale.discountType === 'percentage' ? validRate(sale.discountValue) : sale.discountType === 'fixed' && sale.discountValue > 0))
        .map(sale => ({
        saleId: sale._id,
        scope: sale.scope,
        version: sale.updatedAt ? new Date(sale.updatedAt).getTime() : new Date(sale.startsAt).getTime(),
        name: sale.name,
        discountType: sale.discountType,
        discountValue: sale.discountValue,
        priority: sale.priority || 0,
        startsAt: sale.startsAt,
        endsAt: sale.endsAt,
        title: sale.popup?.title || sale.name,
        message: sale.popup?.message || '',
        ctaLabel: sale.popup?.ctaLabel || 'Shop sale',
        ctaUrl: sanitizeUrl(sale.popup?.ctaUrl) || '#products',
        frequency: sale.popup?.frequency || 'once_per_session',
        desktopImage: sanitizeUrl(sale.popup?.desktopImage),
        mobileImage: sanitizeUrl(sale.popup?.mobileImage)
    }));
};

const getScheduledSaleLinePrice = async ({ shopId, product, variant, session, admission, saleContext = {} }) => {
    // This context lives for just one checkout transaction attempt.
    if (!saleContext.sales) {
        const scope = { shopId, productIds: saleContext.productIds || [product._id], session, now: new Date(),
            checkDeadline: saleContext.checkDeadline };
        // Checkout already resolved this feature from its own transactional snapshot.
        saleContext.sales = admission?.permitsScheduledSales?.(shopId, session)
            ? await readActiveScheduledSales(scope) : await getActiveScheduledSales(scope);
        saleContext.collectionMembership = saleContext.sales.some(sale => sale.scope === 'selected_collections')
            ? await getCollectionMembershipForProducts({ ...scope, sales: saleContext.sales }) : new Map();
        if (session) saleContext.nextStartAt = await nextSaleStart(scope);
    }
    const { sales, collectionMembership } = saleContext;
    const best = getBestSaleForProduct({ product, sales, variant, collectionMembership });
    return best ? {
        unitPrice: best.salePrice,
        compareAtPrice: best.basePrice,
        pricing: buildPricingResult({ product, variant, sales, collectionMembership }),
        scheduledSale: snapshotSale(best)
    } : null;
};

const processScheduledSaleStates = async ({ limit = 50 } = {}) => {
    const now = new Date();
    const workerId = 'sale-worker:' + require('node:crypto').randomUUID();
    const staleLockDate = new Date(Date.now() - 5 * 60 * 1000);
    const touched = [];
    const max = Math.min(Math.max(Number(limit) || 50, 1), 200);

    for (let index = 0; index < max; index += 1) {
        const sale = await ScheduledSale.findOneAndUpdate(
            {
                $and: [
                    { status: { $in: ['scheduled', 'active'] } },
                    { $or: [{ processingState: { $ne: 'failed' } }, { processingStartedAt: { $lte: staleLockDate } }] },
                    {
                        $or: [
                            { status: 'scheduled', startsAt: { $lte: now } },
                            { endsAt: { $lte: now } }
                        ]
                    },
                    {
                        $or: [
                            { processingState: { $ne: 'processing' } },
                            { processingStartedAt: { $lte: staleLockDate } }
                        ]
                    }
                ]
            },
            {
                $set: {
                    processingState: 'processing',
                    processingStartedAt: now,
                    processingBy: workerId
                },
                $inc: { retryCount: 1 }
            },
            {
                returnDocument: 'after',
                sort: { endsAt: 1, startsAt: 1, createdAt: 1 }
            }
        );

        if (!sale) break;

        try {
            const ended = sale.endsAt <= now;
            const planAllowsActivation = ended ? false : await hasFeature(sale.shop_id, 'scheduledSales');
            const nextStatus = ended ? 'ended' : (planAllowsActivation ? 'active' : 'plan_blocked');
            await ScheduledSale.updateOne(
                { _id: sale._id, processingBy: workerId },
                {
                    $set: {
                        status: nextStatus,
                        processingState: 'completed',
                        processingCompletedAt: new Date(),
                        lastProcessingError: ''
                    }
                }
            );
            touched.push(String(sale.shop_id));
        } catch (error) {
            await ScheduledSale.updateOne(
                { _id: sale._id, processingBy: workerId },
                {
                    $set: {
                        processingState: 'failed',
                        lastProcessingError: String(error?.message || error || 'Sale transition failed').slice(0, 500)
                    }
                }
            );
            logger.warn('scheduled_sale_state_transition_failed', {
                saleId: sale._id,
                shopId: sale.shop_id,
                error
            });
        }
    }

    const affectedShopIds = [...new Set(touched)];
    for (const shopId of affectedShopIds) {
        await invalidateSaleCache(shopId);
    }

    if (affectedShopIds.length) {
        logger.info('scheduled_sale_states_processed', { shopCount: affectedShopIds.length });
    }

    return { touched: affectedShopIds };
};

module.exports = {
    getRuntimeStatus,
    listScheduledSales,
    listSaleCollections,
    createScheduledSale,
    updateScheduledSale,
    cancelScheduledSale,
    getActiveScheduledSales,
    buildPricingResult,
    getScheduledSaleLinePrice,
    getActiveSalePopups,
    applyScheduledSaleToProduct,
    applyScheduledSalesToProducts,
    processScheduledSaleStates
};
