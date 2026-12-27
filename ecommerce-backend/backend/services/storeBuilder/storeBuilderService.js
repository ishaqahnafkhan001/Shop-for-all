const mongoose = require('mongoose');
const {
    applyBrandingToPublicTheme,
    assertSupportedThemeVersion,
    getThemeCapabilityMetadata,
    normalizeSearchAliases,
    normalizeSearchText,
    normalizeTheme,
    summarizeThemeChanges,
    validateTheme
} = require('@scaleup/storefront-theme');

const Shop = require('../../models/Shop');
const { preserveThemeExtensions } = require('./themeCompatibilityService');
const { getThemeAvailability, assertThemeAvailability } = require('./themeAvailabilityService');
const { resolveStoreBranding } = require('../shops/storeBrandingService');
const Product = require('../../models/Product');
const Review = require('../../models/Review');
const Collection = require('../../models/Collection');
const Category = require('../../models/Category');
const StoreBuilderDraft = require('../../models/StoreBuilderDraft');
const StoreBuilderRevision = require('../../models/StoreBuilderRevision');
const { fillMissingPolicyDefaults } = require('../policies/defaultPolicyTemplates');
const { buildPublicProductQuery } = require('../products/publicProductQueryService');
const { ensureThemeSectionArchitecture } = require('../themeSectionService');
const { getShopPlanAccess } = require('../billing/planAccessService');
const { assertStoreBuilderUpdateAllowed } = require('../billing/storeBuilderPlanService');
const logger = require('../logger');
const { logAudit } = require('../auditLogService');
const {
    assertThemeAssetOwnership,
    ownedBuilderImages,
    attachAssetsToDraft,
    promotePublishedAssets
} = require('./storeBuilderAssetService');
const { mergeCategoryDetails, normalizeCategoryKey } = require('../categories/categoryService');
const { sanitizePublicProducts } = require('../publicProductSerializer');
const { getStorefrontPreviewCards } = require('../products/storefrontPreviewDataService');
const { applyScheduledSalesToProducts } = require('../sales/scheduledSaleService');
const { getPublicTrustedBadge } = require('../verification/publicTrustedBadgeService');
const { buildPublicShopVerification } = require('../verification/vendorVerificationStatusService');
const { buildPagination } = require('../../utils/pagination');

const REVISION_RETENTION = 20;
const BUILDER_SHOP_FIELDS = [
    'shopName', 'subdomain', 'branding', 'theme', 'themeRevision', 'lastPublishedAt', 'lastPublishedBy',
    'customDomain', 'plan', 'featureFlags', 'storewideDiscount', 'isActive', 'approvalStatus',
    'suspensionReason', 'searchAliases', 'searchAliasesNormalized', 'searchNameNormalized', 'updatedAt',
    'badgeStatus', 'badgeType', 'badgeApprovedAt', 'badgeExpiresAt', 'badgeRevokedAt',
    'verification.status', 'verification.phoneVerified', 'verification.phoneVerifiedAt', 'verification.isVendorVerified', 'verification.verifiedAt'
].join(' ');
const PREVIEW_PRODUCT_FIELDS = '_id title slug category collections tags images imageAltText coverMediaId entitlementMedia pricing.sellingPrice pricing.discount pricing.salePrice pricing.compareAtPrice averageRating numReviews variants._id variants.stock variants.inventory.reservedStock variants.priceOverride variants.pricing.price variants.attributes variants.image variants.isActive variants.status options features specifications comments description videos status isActive';

const getActorId = (req) => req?.user?._id || req?.user?.id || null;
const getActorName = (req) => String(req?.user?.fullName || req?.user?.email || req?.user?.role || 'Vendor').slice(0, 120);
const toJsonSafeTheme = (theme) => JSON.parse(JSON.stringify(theme || {}));

const normalizeShopAliases = async ({ aliases, shop }) => {
    const result = normalizeSearchAliases({ aliases, officialName: shop?.shopName });
    if (result.errors.length) {
        const error = new Error(result.errors[0].message);
        error.statusCode = 400;
        error.code = result.errors[0].code || 'INVALID_SEARCH_ALIAS';
        error.validation = result.errors;
        throw error;
    }

    if (result.normalized.length) {
        const competitor = await Shop.findOne({
            _id: { $ne: shop._id },
            isActive: true,
            approvalStatus: 'Approved',
            $or: [
                { searchNameNormalized: { $in: result.normalized } },
                { shopName: { $in: result.aliases.map(alias => new RegExp(`^${String(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) } }
            ]
        }).select('_id').lean();
        if (competitor) {
            const error = new Error('A search alias cannot use another active store\'s official name.');
            error.statusCode = 400;
            error.code = 'SEARCH_ALIAS_NOT_ALLOWED';
            throw error;
        }
    }
    return result;
};

const { studioProductIds,journeyReferences:references } = require('@scaleup/storefront-theme');

function studioMedia(theme) {
    // Compare stable keys so reordering a saved look or print surface never
    // forces a merchant to repair an unrelated archived product photograph.
    const images = new Map();
    for (const look of theme?.studio?.jora?.records || []) {
        if (look?.photo) images.set('jora/' + look.id, look.photo);
    }
    for (const template of theme?.studio?.forma?.records || []) {
        for (const surface of template?.surfaces || []) {
            if (surface?.image) images.set('forma/' + template.id + '/' + surface.id, surface.image);
        }
    }
    return images;
}

async function checkStudioMedia(shop, theme) {
    const previous = studioMedia(shop.theme);
    const changed = new Set();
    for (const [key, url] of studioMedia(theme)) {
        if (previous.get(key) !== url) changed.add(url);
    }
    if (!changed.size) return;

    const invalid = () => Object.assign(new Error('Choose an available product photograph or uploaded hero image from this store.'), {
        statusCode: 403, code: 'ASSET_NOT_OWNED'
    });
    const { classifyPublicMedia } = require('../assets/publicMedia');
    if ([...changed].some(url => !classifyPublicMedia(url)?.managed)) throw invalid();

    // A submitted slide URL alone cannot establish ownership. Resolve the
    // authenticated upload in the same asset registry used at publication.
    const heroUrls = new Set();
    for (const hero of [shop.theme?.hero, theme.hero]) {
        if (hero?.imageUrl) heroUrls.add(hero.imageUrl);
        for (const slide of hero?.bannerSlides || []) {
            heroUrls.add(slide?.desktopImage);
            heroUrls.add(slide?.mobileImage);
        }
    }
    const heroImages = [...changed].filter(url => heroUrls.has(url));
    if (heroImages.length) {
        const owned = await ownedBuilderImages(shop._id, heroImages);
        for (const image of owned) changed.delete(image.url);
    }
    if (!changed.size) return;

    const urls = [...changed];
    const products = await Product.find({
        ...buildPublicProductQuery(shop._id),
        $or: [{ images: { $in: urls } }, { 'variants.image': { $in: urls } }]
    }).select('images entitlementMedia variants.image variants.status variants.isActive').lean();
    // Use the public media projection so plan-hidden sources stay inaccessible.
    for (const product of sanitizePublicProducts(products)) {
        for (const image of product.images) changed.delete(image);
        for (const variant of product.variants || []) {
            if (variant.isActive !== false && (variant.status ?? 'active') === 'active') changed.delete(variant.image);
        }
    }
    if (changed.size) throw invalid();
}

const usesChapterPages = theme => theme?.studio?.chapter?.records?.some(row => row.pages?.length);

// FORMA's editor lives in the banner. Drafts may be incomplete, but every
// live change must preserve the purchase path for design-only variants.
function assertFormaEditorVisible(theme, branding) {
    if (theme?.presentationVariant !== 'forma' ||
        !theme.studio?.forma?.records?.some(record => record.customOnly === true)) return;
    const effective = applyBrandingToPublicTheme({ theme, branding, storeBuilderEnabled: true });
    if (effective.hero?.hidden) {
        throw Object.assign(new Error('Show the FORMA banner so shoppers can design their products, or turn off “Require a design for this product” on all print templates.'), {
            statusCode: 400, code: 'FORMA_EDITOR_REQUIRED'
        });
    }
}

async function checkStudioProducts(shop, theme) {
    await checkStudioMedia(shop, theme);
    if (usesChapterPages(theme)) await require('../assets/chapterPages').validatePages(shop._id, theme);
    const previous = new Set(studioProductIds(shop.theme, true));
    const ids = studioProductIds(theme, true).filter(id => !previous.has(id));
    const oldRefs = new Set(references(shop.theme,true).map(ref=>JSON.stringify(ref)));
    const edits = references(theme,true).filter(ref=>!oldRefs.has(JSON.stringify(ref)));
    const chosen = [...new Set(edits.flatMap(r=>r.products))];
    if(chosen.length){
        const rows=await Product.find({...buildPublicProductQuery(shop._id),shop_id:shop._id,_id:{$in:chosen}})
            .select('_id variants._id variants.isActive variants.status').lean();
        const available=new Map(rows.map(p=>[String(p._id),p.variants.filter(v=>v.isActive!==false&&v.status!=='archived').map(v=>String(v._id))]));
        if(rows.length!==chosen.length || edits.some(ref=>ref.variants.some(v=>!ref.products.some(id=>available.get(id)?.includes(v)))))
            throw Object.assign(new Error('Choose published products and their own available variants from this store.'),{statusCode:400,code:'INVALID_STUDIO_PRODUCT'});
    }
    if (!ids.length) return;
    const count = await Product.countDocuments({ ...buildPublicProductQuery(shop._id), shop_id: shop._id, _id: { $in: ids } });
    if (count !== ids.length) throw Object.assign(new Error('Select published products from this store.'), {
        statusCode: 400, code: 'INVALID_STUDIO_PRODUCT'
    });
}

const normalizeThemeForShop = async (theme, shop, { readOnly = false, changeScope } = {}) => {
    if (!readOnly) {
        assertSupportedThemeVersion(shop?.theme || {});
        assertSupportedThemeVersion(theme || {});
    }
    const sanitizedTheme = preserveThemeExtensions(toJsonSafeTheme(theme), shop?.theme || {});
    const validation = validateTheme({ ...sanitizedTheme,
        ...(Object.hasOwn(theme || {}, 'studio') ? { studio: theme.studio } : {}),
        ...(Object.hasOwn(theme || {}, 'presentationVariant') ? { presentationVariant: theme.presentationVariant } : {}) });
    if (!validation.valid && !readOnly) {
        const error = new Error(validation.errors[0]?.message || 'The Store Builder theme is invalid.');
        error.statusCode = 400;
        error.code = validation.errors[0]?.code === 'UNSUPPORTED_SECTION' ? 'UNSUPPORTED_SECTION' : 'INVALID_THEME';
        error.validation = validation.errors;
        throw error;
    }

    const cleanTheme = normalizeTheme(sanitizedTheme);
    if (!readOnly) await checkStudioProducts(shop, cleanTheme);
    if (!readOnly) await assertNewCollectionSources(shop, cleanTheme);
    if (!readOnly) await assertThemeAvailability({ shop, rawTheme: theme, targetTheme: cleanTheme, changeScope });
    const holder = { _id: shop?._id, theme: cleanTheme };
    await ensureThemeSectionArchitecture(holder, { persist: false });
    const policyDefaults = fillMissingPolicyDefaults(holder.theme?.policies || {}, { storeName: shop?.shopName });
    return normalizeTheme({
        ...holder.theme,
        policies: policyDefaults.policies,
        migrations: { ...(holder.theme?.migrations || {}), bannerSectionsV1: true }
    });
};

const safePlanAccess = (access = {}) => ({
    planKey: access.planKey,
    planName: access.planName,
    storeBuilderAccess: access.storeBuilderAccess,
    storeBuilderCapabilities: access.storeBuilderCapabilities || {},
    features: access.features || {},
    capabilityMetadata: getThemeCapabilityMetadata(access)
});

const builderSections = theme => [
    ...(theme.homepageSections || []),
    ...(theme.customPages || []).flatMap(page => page.sections || []),
    ...(theme.savedSections || []).map(copy => copy.section).filter(Boolean)
];

// Existing sections can outlive their collection. Those rows stay hidden
// without preventing an unrelated update, while new selections must be owned.
const collectionReferences = theme => builderSections(theme || {})
    .filter(section => section?.type === 'FeaturedProducts' && section.settings?.source?.type === 'collection')
    .map(section => String(section.settings.source.collectionId).toLowerCase());

async function assertNewCollectionSources(shop, cleanTheme) {
    const previous = new Set(collectionReferences(shop.theme));
    const ids = [...new Set(collectionReferences(cleanTheme))].filter(id => !previous.has(id));
    if (!ids.length) return;
    const count = await Collection.countDocuments({ shop_id: shop._id, isActive: true, _id: { $in: ids } });
    if (count !== ids.length) throw Object.assign(new Error('Choose an active collection from this store.'), {
        statusCode: 400, code: 'INVALID_PRODUCT_SOURCE'
    });
}

const getSelectedProductIds = (theme = {}) => [...new Set([...studioProductIds(theme, true), ...builderSections(theme)
    .filter(section => ['FeaturedProducts', 'Collection', 'CollectionShowcase'].includes(section?.type))
    .flatMap(section => section.settings?.productIds || section.settings?.source?.productIds || section.source?.productIds || [])
    .map(String)
    .filter(id => mongoose.Types.ObjectId.isValid(id))])];

const getSelectedReviewIds = (theme = {}) => [...new Set(builderSections(theme)
    .filter(section => section?.type === 'Reviews')
    .flatMap(section => section.settings?.reviewIds || [])
    .map(String)
    .filter(id => mongoose.Types.ObjectId.isValid(id)))];

// A saved button can point beyond the nine cards in the opening grid. Load
// only local product destinations and keep the same public eligibility checks.
const previewLinks = (theme = {}) => {
    const links = [
        theme.hero?.ctaUrl,
        ...(theme.hero?.bannerSlides || []).flatMap(slide => [slide.primaryCtaLink, slide.secondaryCtaLink]),
        ...(theme.navigation || []).flatMap(link => [link.url, ...(link.children || []).map(child => child.url)]),
        ...(theme.footer?.links || []).map(link => link.url),
        ...builderSections(theme).map(section => section.settings?.buttonLink)
    ];
    return links.flatMap(link => {
        const match = /^\/products\/([^/?#]+)/.exec(String(link || ''));
        if (!match) return [];
        try { return [decodeURIComponent(match[1])]; } catch { return []; }
    });
};

// Keep at least one representative item for uncovered categories and active
// collections when possible. Do not fetch an entire catalog or issue one query
// per link. The storefront uses Product.collections for membership as well.
const previewSamples = async ({ productBaseQuery, products, collections, categoryCounts }) => {
    const covered = new Set(products.flatMap(product => (product.collections || []).map(String)));
    const missing = collections.map(item => item._id).filter(id => !covered.has(String(id))).slice(0, 12);
    const samples = missing.length ? await Product.aggregate([
        { $match: { ...productBaseQuery, collections: { $in: missing } } },
        { $unwind: '$collections' },
        { $match: { collections: { $in: missing } } },
        { $group: { _id: '$collections', sampleId: { $first: '$_id' } } }
    ]) : [];
    const categories = new Set(products.map(item => item.category));
    const ids = [...samples, ...categoryCounts.filter(row => !categories.has(row._id)).slice(0, 12)]
        .map(row => row.sampleId).filter(Boolean);
    return ids.length ? Product.find({ ...productBaseQuery, _id: { $in: ids } }).select(PREVIEW_PRODUCT_FIELDS).lean() : [];
};

const getSeoStatistics = async (shopId) => {
    const shopObjectId = new mongoose.Types.ObjectId(shopId);
    const [productStats, collectionStats] = await Promise.all([
        Product.aggregate([
            { $match: buildPublicProductQuery(shopObjectId) },
            {
                $group: {
                    _id: null,
                    total: { $sum: 1 },
                    published: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'Published'] }, { $eq: ['$isActive', true] }] }, 1, 0] } },
                    withImageAlt: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$imageAltText', ''] } }, 0] }, 1, 0] } },
                    withSeoTitle: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$seo.title', ''] } }, 0] }, 1, 0] } },
                    withSeoDescription: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$seo.description', ''] } }, 0] }, 1, 0] } }
                }
            }
        ]),
        Collection.aggregate([
            { $match: { shop_id: shopObjectId, isActive: true } },
            {
                $group: {
                    _id: null,
                    total: { $sum: 1 },
                    active: { $sum: { $cond: ['$isActive', 1, 0] } },
                    withSeoTitle: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$seo.title', ''] } }, 0] }, 1, 0] } },
                    withSeoDescription: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$seo.description', ''] } }, 0] }, 1, 0] } }
                }
            }
        ])
    ]);
    const products = productStats[0] || { total: 0, published: 0, withImageAlt: 0, withSeoTitle: 0, withSeoDescription: 0 };
    const collections = collectionStats[0] || { total: 0, active: 0, withSeoTitle: 0, withSeoDescription: 0 };
    return {
        products,
        collections,
        imageAltCoverage: products.total ? Math.round((products.withImageAlt / products.total) * 100) : 0
    };
};

const getStoreBuilderBootstrap = async ({ shopId }) => {
    const shop = await Shop.findById(shopId).select(BUILDER_SHOP_FIELDS).lean();
    if (!shop) return null;

    const migratedHolder = { _id: shop._id, theme: shop.theme || {} };
    await ensureThemeSectionArchitecture(migratedHolder, { persist: false });
    const previewBranding = await resolveStoreBranding(shop);
    shop.theme = await normalizeThemeForShop(migratedHolder.theme, shop, { readOnly: true });
    shop.themeRevision = Number(shop.themeRevision || 0);

    const draft = await StoreBuilderDraft.findOne({ shop_id: shop._id }).select('-__v').lean();
    if (Array.isArray(draft?.theme?.homepageSections) && draft.theme.homepageSections.some(section => section?.type === 'Banner')) {
        // A saved draft can still contain copies from the old campaign migration.
        // Only reconcile the preview, leaving the stored draft and timestamp intact.
        const holder = { _id: shop._id, theme: draft.theme };
        await ensureThemeSectionArchitecture(holder, { persist: false });
        draft.theme.homepageSections = holder.theme.homepageSections;
    }
    const selectedProductIds = [...new Set([...getSelectedProductIds(shop.theme), ...getSelectedProductIds(draft?.theme)])];
    const productLinks = [...new Set([...previewLinks(shop.theme), ...previewLinks(draft?.theme)])].slice(0, 24);
    const selectedReviewIds = [...new Set([...getSelectedReviewIds(shop.theme), ...getSelectedReviewIds(draft?.theme)])];
    const selectedCollectionIds = [...new Set([...collectionReferences(shop.theme), ...collectionReferences(draft?.theme)])]
        .filter(id => mongoose.isObjectIdOrHexString(id));
    const productBaseQuery = buildPublicProductQuery(shop._id);
    const [initialProducts, selectedProducts, linkedProducts, categories, categoryMetadata, categoryCounts, publicCollections, initialReviews, selectedReviews, seoStats, revisions, access] = await Promise.all([
        Product.find(productBaseQuery)
            .select(PREVIEW_PRODUCT_FIELDS)
            .sort({ createdAt: -1, _id: 1 }).limit(9).lean(),
        selectedProductIds.length
            ? Product.find({ ...productBaseQuery, _id: { $in: selectedProductIds } })
                .select(PREVIEW_PRODUCT_FIELDS).lean()
            : [],
        productLinks.length ? Product.find({ ...productBaseQuery, $or: [
            { slug: { $in: productLinks } },
            { _id: { $in: productLinks.filter(id => mongoose.Types.ObjectId.isValid(id)) } }
        ] }).select(PREVIEW_PRODUCT_FIELDS).limit(24).lean() : [],
        Product.distinct('category', productBaseQuery),
        Category.find({ shop_id: shop._id }).select('name coverImage updatedAt').lean(),
        Product.aggregate([
            { $match: { ...productBaseQuery, category: { $type: 'string', $ne: '' } } },
            { $group: { _id: '$category', productCount: { $sum: 1 }, sampleId: { $first: '$_id' } } }
        ]),
        Collection.find({ shop_id: shop._id, isActive: true }).select('_id title slug').sort({ title: 1, _id: 1 }).limit(50).lean(),
        Review.find({ shop_id: shop._id, rating: 5, ...Review.getEligibilityQuery() }).select('_id product_id name rating comment createdAt').sort({ createdAt: -1 }).limit(10).lean(),
        selectedReviewIds.length
            ? Review.find({ shop_id: shop._id, rating: 5, _id: { $in: selectedReviewIds }, ...Review.getEligibilityQuery() }).select('_id product_id name rating comment createdAt').lean()
            : [],
        getSeoStatistics(shop._id),
        StoreBuilderRevision.find({ shop_id: shop._id }).select('revision publishedByName source changeScope restoredFromRevision changeSummary createdAt').sort({ revision: -1 }).limit(REVISION_RETENTION).lean(),
        getShopPlanAccess(shop)
    ]);

    // Keep the opening list bounded but include saved choices beyond its first page.
    const loadedIds = new Set(publicCollections.map(collection => String(collection._id)));
    const missingIds = selectedCollectionIds.filter(id => !loadedIds.has(id));
    if (missingIds.length) publicCollections.push(...await Collection.find({
        shop_id: shop._id, isActive: true, _id: { $in: missingIds }
    }).select('_id title slug').sort({ title: 1, _id: 1 }).lean());
    const loaded = [...initialProducts, ...selectedProducts, ...linkedProducts];
    const samples = await previewSamples({ productBaseQuery, products: loaded, collections: publicCollections, categoryCounts });
    const rawProducts = Array.from(new Map([...loaded, ...samples].map(product => [String(product._id), product])).values());
    // Product-detail previews retain variants. Home cards use exactly the public
    // projection and sale preparation, independent of selected-product lookup limits.
    const [pricedDetails, pricedCards, trustedBadge] = await Promise.all([
        applyScheduledSalesToProducts({ shopId: shop._id, products: rawProducts }),
        getStorefrontPreviewCards({ shopId: shop._id, productIds: rawProducts.map(product => product._id) }),
        getPublicTrustedBadge(shop),
    ]);
    const products = sanitizePublicProducts(pricedDetails);
    const cardsById = Object.fromEntries(pricedCards.map(product => [String(product._id), product]));
    const rawReviews = Array.from(new Map([...initialReviews, ...selectedReviews].map(review => [String(review._id), review])).values());
    const reviewProductIds = [...new Set(rawReviews.map(review => String(review.product_id)).filter(id => mongoose.Types.ObjectId.isValid(id)))];
    const reviewProducts = reviewProductIds.length ? await Product.find({ shop_id: shop._id, isDeleted: false, _id: { $in: reviewProductIds } }).select('title').lean() : [];
    const reviewProductMap = new Map(reviewProducts.map(product => [String(product._id), product]));
    const reviews = rawReviews.map(review => ({ ...review, product: reviewProductMap.get(String(review.product_id)) || null }));
    const planAccess = safePlanAccess(access);

    return {
        shop: { ...shop, planAccess, previewBranding, trustedBadge, shopVerification: buildPublicShopVerification(shop, { eligible: access.features?.publicVerifiedBadge }) },
        planAccess,
        themeAvailability: getThemeAvailability({ shop, planAccess: access }),
        products,
        previewCatalog: {
            products: initialProducts.map(product => cardsById[String(product._id)]).filter(Boolean),
            productsById: cardsById,
            pagination: buildPagination({ total: seoStats.products.total, page: 1, limit: 9 }),
        },
        selectedProductIds,
        categories: categories.filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
        categoryDetails: mergeCategoryDetails({
            names: categories,
            metadata: categoryMetadata,
            counts: new Map(categoryCounts.map(item => [normalizeCategoryKey(item._id), Number(item.productCount || 0)]))
        }),
        collections: publicCollections,
        reviews,
        selectedReviewIds,
        seoStats,
        draft: draft ? { ...draft, stale: Number(draft.basedOnRevision || 0) !== shop.themeRevision } : null,
        revisions,
        publication: {
            revision: shop.themeRevision,
            lastPublishedAt: shop.lastPublishedAt || null,
            lastPublishedBy: shop.lastPublishedBy || null
        }
    };
};

const { draftConflict, draftWriteFilter } = require('./draftConcurrency');

const saveStoreBuilderDraft = async ({ shopId, req, theme, searchAliases, customDomain, storewideDiscount, basedOnRevision, planAccess, expectedDraftUpdatedAt, recoverFromRevision }) => {
    const shop = await Shop.findById(shopId).select('_id shopName searchAliases theme themeRevision').lean();
    if (!shop) return null;
    if (expectedDraftUpdatedAt !== undefined && Number(basedOnRevision) !== Number(shop.themeRevision || 0)) throw draftConflict();
    const draftFilter = draftWriteFilter(shopId, expectedDraftUpdatedAt);
    // Loading a stale draft exposes its timestamp. A normal edit must never
    // replace it just because the new editor knows the latest live revision.
    const liveRevision = Number(shop.themeRevision || 0);
    if (recoverFromRevision !== undefined && (!expectedDraftUpdatedAt ||
        !Number.isSafeInteger(recoverFromRevision) || recoverFromRevision < 0 || recoverFromRevision >= liveRevision)) {
        throw draftConflict();
    }
    draftFilter.basedOnRevision = recoverFromRevision ?? liveRevision;
    const effectivePlanAccess = planAccess || await getShopPlanAccess(shopId);
    assertStoreBuilderUpdateAllowed({
        currentTheme: shop.theme || {},
        incomingTheme: theme || {},
        planAccess: effectivePlanAccess
    });
    const normalizedTheme = await normalizeThemeForShop(theme, shop);
    assertStoreBuilderUpdateAllowed({ currentTheme: shop.theme || {}, incomingTheme: normalizedTheme,
        planAccess: effectivePlanAccess, completeSnapshot: true });
    const aliasResult = await normalizeShopAliases({ aliases: searchAliases === undefined ? shop.searchAliases : searchAliases, shop });
    const temporaryAssets = await assertThemeAssetOwnership({ shopId, theme: normalizedTheme });
    const assetIds = (temporaryAssets || []).map(asset => asset._id);
    const nextUpdatedAt = new Date(Math.max(Date.now(), new Date(expectedDraftUpdatedAt || 0).getTime() + 1));
    const changes = {
        theme: normalizedTheme,
        assetIds,
        searchAliases: aliasResult.aliases,
        customDomain: customDomain || {},
        storewideDiscount: Math.max(0, Math.min(100, Number(storewideDiscount) || 0)),
        basedOnRevision: Math.max(0, Number(basedOnRevision) || 0),
        updatedBy: getActorId(req),
        updatedAt: nextUpdatedAt
    };
    // Capture the exact preimage atomically for a versioned replacement. If a
    // policy publication races the write, the old draft must still be recoverable.
    const replacing = expectedDraftUpdatedAt != null;
    let draft;
    try { draft = await StoreBuilderDraft.findOneAndUpdate(
        draftFilter,
        { $set: changes, $setOnInsert: { createdAt: nextUpdatedAt } },
        { returnDocument: replacing ? 'before' : 'after', upsert: !replacing, runValidators: true, setDefaultsOnInsert: true, timestamps: false }
    ); } catch (error) {
        if (error.code === 11000) throw draftConflict();
        throw error;
    }
    if (!draft) throw draftConflict();
    if (expectedDraftUpdatedAt !== undefined) {
        const latest = await Shop.findById(shopId).select('themeRevision').lean();
        if (Number(latest?.themeRevision || 0) !== Number(basedOnRevision)) {
            const written = { shop_id: shopId, _id: draft._id, updatedAt: nextUpdatedAt };
            if (replacing) {
                // Restore the database preimage without model defaults, timestamp
                // middleware or minimization dropping empty settings objects.
                await StoreBuilderDraft.collection.replaceOne(written, draft.toObject({ minimize: false }));
            } else {
                await StoreBuilderDraft.deleteOne(written);
            }
            throw draftConflict();
        }
    }
    await attachAssetsToDraft({ shopId, draftId: draft._id, assetIds });
    const saved = replacing ? { ...draft.toObject(), ...changes } : draft.toObject();
    return { ...saved, stale: Number(saved.basedOnRevision) !== liveRevision };
};

const buildRevisionFilter = (shopId, expectedRevision) => expectedRevision === 0
    ? { _id: shopId, $or: [{ themeRevision: 0 }, { themeRevision: { $exists: false } }] }
    : { _id: shopId, themeRevision: expectedRevision };

const createRevisionRecord = async ({ shop, revision, req, source, changeScope, restoredFromRevision, changeSummary, session }) => {
    const [record] = await StoreBuilderRevision.create([{
        shop_id: shop._id,
        revision,
        // Convert BSON IDs to strings before the theme sanitizer walks object fields.
        theme: normalizeTheme(toJsonSafeTheme(shop.theme)),
        searchAliases: shop.searchAliases || [],
        customDomain: shop.customDomain || {},
        storewideDiscount: Number(shop.storewideDiscount || 0),
        publishedBy: getActorId(req),
        publishedByName: getActorName(req),
        source,
        changeScope,
        restoredFromRevision,
        changeSummary
    }], session ? { session } : undefined);
    return record;
};

// Direct connections to a replica set report topology "Single" even when
// transactions are supported. Never fall back to partial writes on a live DB.
const supportsTransactions = () => Boolean(mongoose.connection?.client);

const publishStoreBuilder = async ({
    shopId,
    req,
    theme,
    searchAliases,
    domainChange = null,
    storewideDiscount,
    expectedRevision,
    expectedDraftUpdatedAt,
    source = 'publish',
    changeScope = 'storefront',
    restoredFromRevision = null,
    draftCleanupScope = 'all',
    scheduledJob = null,
    audit = null
}) => {
    const current = await Shop.findById(shopId).select(BUILDER_SHOP_FIELDS).lean();
    if (!current) return null;
    const currentRevision = Number(current.themeRevision || 0);
    const expected = expectedRevision === undefined || expectedRevision === null
        ? currentRevision
        : Math.max(0, Number(expectedRevision) || 0);
    if (expected !== currentRevision) {
        const error = new Error('The store theme was updated by another session.');
        error.statusCode = 409;
        error.code = 'THEME_CONFLICT';
        error.latestRevision = currentRevision;
        error.lastPublishedAt = current.lastPublishedAt || null;
        throw error;
    }

    const normalizedTheme = await normalizeThemeForShop(theme, current, { changeScope });
    assertFormaEditorVisible(normalizedTheme, current.branding);
    // Validate the actual snapshot at the persistence boundary, including restore
    // and direct service callers. Homepage SEO has its own independently gated flow.
    if (changeScope !== 'homepage-seo') {
        const planAccess = await getShopPlanAccess(shopId);
        assertStoreBuilderUpdateAllowed({ currentTheme: current.theme || {}, incomingTheme: normalizedTheme,
            planAccess, completeSnapshot: true });
    }
    const aliasResult = await normalizeShopAliases({ aliases: searchAliases === undefined ? current.searchAliases : searchAliases, shop: current });
    await assertThemeAssetOwnership({ shopId, theme: normalizedTheme });
    const revision = currentRevision + 1;
    const now = new Date();
    const changeSummary = summarizeThemeChanges(current.theme || {}, normalizedTheme);
    if (JSON.stringify(current.searchAliases || []) !== JSON.stringify(aliasResult.aliases || [])) {
        changeSummary.push({ area: 'SEO', message: 'Store search aliases changed.' });
    }
    const publishWarnings = [];
    // Rechecks do not advance the theme revision. A theme, SEO or restore operation
    // must leave the live challenge and its verification state untouched.
    const publishFilter = buildRevisionFilter(shopId, expected);
    if (scheduledJob) publishFilter.storeBuilderScheduleId = scheduledJob._id;
    if (domainChange) {
        publishFilter['customDomain.domain'] = domainChange.previousDomain;
        publishFilter['customDomain.verificationToken'] = domainChange.previousToken;
    }
    const publishedDomain = domainChange ? domainChange.assignment : current.customDomain;
    // Absent versions come from older clients. Never remove a different snapshot
    // on their behalf. A current client explicitly declares no draft or its token.
    const draftFilter = expectedDraftUpdatedAt === undefined ? {
        shop_id: shopId, basedOnRevision: expected,
        theme: normalizedTheme, searchAliases: aliasResult.aliases,
        storewideDiscount: Number(storewideDiscount ?? current.storewideDiscount ?? 0),
        'customDomain.domain': publishedDomain?.domain || null
    } : { ...draftWriteFilter(shopId, expectedDraftUpdatedAt), basedOnRevision: expected };
    if (scheduledJob) {
        draftFilter._id = scheduledJob.payload.draftId;
        draftFilter.scheduledPublicationId = scheduledJob._id;
    }
    let revisionRecord;
    const update = {
        theme: normalizedTheme,
        searchAliases: aliasResult.aliases,
        searchAliasesNormalized: aliasResult.normalized,
        searchNameNormalized: normalizeSearchText(current.shopName),
        themeRevision: revision,
        lastPublishedAt: now,
        lastPublishedBy: getActorId(req),
        ...(domainChange ? { customDomain: domainChange.assignment } : {}),
        storewideDiscount: storewideDiscount === undefined
            ? Math.max(0, Math.min(100, Number(current.storewideDiscount) || 0))
            : Math.max(0, Math.min(100, Number(storewideDiscount) || 0))
    };

    const execute = async (session = null) => {
        if (scheduledJob) {
            // Fence cancellations and lost worker leases in the same transaction
            // as the shop, audit, revision, media and exact draft deletion.
            if (!session || String(scheduledJob.shop_id) !== String(shopId)) throw draftConflict();
            const { completeJob } = require('../jobQueueService');
            const receipt = await completeJob(scheduledJob, session);
            if (receipt.modifiedCount !== 1) throw draftConflict();
        }
        let query = Shop.findOneAndUpdate(
            publishFilter,
            { $set: update },
            { returnDocument: 'after', runValidators: true }
        ).select(BUILDER_SHOP_FIELDS).lean();
        if (session) query = query.session(session);
        const savedShop = await query;
        if (!savedShop) {
            const latest = await Shop.findById(shopId).select('themeRevision lastPublishedAt').lean();
            const error = new Error('The store theme was updated by another session.');
            error.statusCode = 409;
            error.code = 'THEME_CONFLICT';
            error.latestRevision = Number(latest?.themeRevision || 0);
            error.lastPublishedAt = latest?.lastPublishedAt || null;
            throw error;
        }
        try {
            if (usesChapterPages(current.theme) || usesChapterPages(normalizedTheme)) {
                await require('../assets/chapterPages').publishPages(shopId, current.theme, normalizedTheme, session);
            }
            revisionRecord = await createRevisionRecord({
                shop: savedShop,
                revision,
                req,
                source,
                changeScope,
                restoredFromRevision,
                changeSummary,
                session
            });
            if (audit) {
                await logAudit({
                    req,
                    shop_id: shopId,
                    action: audit.action,
                    entityType: audit.entityType || 'ShopTheme',
                    entityId: shopId,
                    entityLabel: savedShop.shopName,
                    before: audit.before || { revision: currentRevision },
                    after: audit.after || { revision },
                    metadata: { ...(audit.metadata || {}), changeScope, changeSummary },
                    session,
                    strict: true
                });
            }
        } catch (error) {
            if (!session) {
                await Promise.all([
                    Shop.findOneAndUpdate(
                        { _id: shopId, themeRevision: revision },
                        {
                            $set: {
                                theme: current.theme || {},
                                searchAliases: current.searchAliases || [],
                                searchAliasesNormalized: current.searchAliasesNormalized || [],
                                searchNameNormalized: current.searchNameNormalized || normalizeSearchText(current.shopName),
                                themeRevision: currentRevision,
                                lastPublishedAt: current.lastPublishedAt || null,
                                lastPublishedBy: current.lastPublishedBy || null,
                                ...(domainChange ? { customDomain: current.customDomain || {} } : {}),
                                storewideDiscount: Number(current.storewideDiscount || 0)
                            }
                        },
                        { runValidators: true }
                    ),
                    StoreBuilderRevision.deleteOne({ shop_id: shopId, revision })
                ]);
            }
            throw error;
        }

        try {
            await promotePublishedAssets({
                shopId,
                beforeTheme: current.theme || {},
                afterTheme: normalizedTheme,
                session
            });
        } catch (error) {
            if (!session) {
                await Promise.all([
                    Shop.findOneAndUpdate(
                        { _id: shopId, themeRevision: revision },
                        {
                            $set: {
                                theme: current.theme || {},
                                searchAliases: current.searchAliases || [],
                                searchAliasesNormalized: current.searchAliasesNormalized || [],
                                searchNameNormalized: current.searchNameNormalized || normalizeSearchText(current.shopName),
                                themeRevision: currentRevision,
                                lastPublishedAt: current.lastPublishedAt || null,
                                lastPublishedBy: current.lastPublishedBy || null,
                                ...(domainChange ? { customDomain: current.customDomain || {} } : {}),
                                storewideDiscount: Number(current.storewideDiscount || 0)
                            }
                        },
                        { runValidators: true }
                    ),
                    StoreBuilderRevision.deleteOne({ shop_id: shopId, revision })
                ]);
            }
            throw error;
        }

        if (expectedDraftUpdatedAt === null) {
            // An insert racing this snapshot stays intact. A pre-existing draft
            // must be resolved before publishing an editor that never loaded it.
            if (session && await StoreBuilderDraft.findOne({ shop_id: shopId }).select('_id').session(session).lean()) {
                throw draftConflict();
            }
        } else {
            const nextStamp = new Date(Math.max(Date.now(), new Date(expectedDraftUpdatedAt || 0).getTime() + 1));
            const seoOnly = draftCleanupScope === 'seo';
            const draftCleanup = seoOnly
                ? StoreBuilderDraft.updateOne(draftFilter, { $set: {
                    'theme.seo': normalizedTheme.seo || {},
                    searchAliases: aliasResult.aliases,
                    basedOnRevision: revision,
                    updatedBy: getActorId(req),
                    updatedAt: nextStamp
                } }, { timestamps: false })
                : StoreBuilderDraft.deleteOne(draftFilter);
            if (session) {
                const result = await draftCleanup.session(session);
                const matched = seoOnly ? result.matchedCount : result.deletedCount;
                if (expectedDraftUpdatedAt !== undefined && matched !== 1) throw draftConflict();
                if (!matched && await StoreBuilderDraft.findOne({ shop_id: shopId }).select('_id').session(session).lean()) {
                    publishWarnings.push('DRAFT_PRESERVED');
                }
            } else {
                try {
                    await draftCleanup;
                } catch (error) {
                    publishWarnings.push('DRAFT_CLEANUP_PENDING');
                    logger.warn('store_builder_draft_cleanup_pending', { shopId, revision, requestId: req?.id, error });
                }
            }
        }
        savedShop.theme = normalizeTheme(toJsonSafeTheme(savedShop.theme));
        return savedShop;
    };

    let savedShop;
    if (supportsTransactions()) {
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                savedShop = await execute(session);
            });
        } finally {
            await session.endSession();
        }
    } else {
        savedShop = await execute();
    }

    try {
        const oldRevisions = await StoreBuilderRevision.find({ shop_id: shopId })
            .sort({ revision: -1 })
            .skip(REVISION_RETENTION)
            .select('_id')
            .lean();
        if (oldRevisions.length) {
            await StoreBuilderRevision.deleteMany({ shop_id: shopId, _id: { $in: oldRevisions.map(item => item._id) } });
        }
    } catch (error) {
        publishWarnings.push('REVISION_RETENTION_PENDING');
        logger.warn('store_builder_revision_retention_pending', {
            shopId,
            revision,
            requestId: req?.id,
            error
        });
    }

    const access = await getShopPlanAccess(savedShop);
    return {
        ...savedShop,
        revisionRecord: {
            _id: revisionRecord._id, revision, source, changeScope, restoredFromRevision,
            createdAt: revisionRecord.createdAt, publishedByName: revisionRecord.publishedByName, changeSummary
        },
        planAccess: safePlanAccess(access),
        changeSummary,
        warnings: publishWarnings
    };
};

const revisionTheme = snapshot => {
    const theme = toJsonSafeTheme(snapshot);
    // Older revisions stored the twelve bytes of an ObjectId as a keyed object.
    // Only decode that exact shape. Restore still checks the owner and image URL.
    const buffer = theme.seo?.socialImageAssetId?.buffer;
    if (buffer && typeof buffer === 'object' && Object.keys(buffer).length === 12) {
        const bytes = Array.from({ length: 12 }, (_, index) => buffer[index]);
        if (bytes.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
            theme.seo.socialImageAssetId = Buffer.from(bytes).toString('hex');
        }
    }
    return theme;
};

const resolveStoreBuilderRevision = async ({ shopId, revisionId }) => {
    const revision = await StoreBuilderRevision.findOne({ _id: revisionId, shop_id: shopId }).lean();
    if (!revision) return null;
    const current = await Shop.findById(shopId).select('theme themeRevision customDomain storewideDiscount shopName').lean();
    if (!current) return null;
    const seoOnly = revision.changeScope === 'homepage-seo';
    if (seoOnly && !(await getShopPlanAccess(shopId)).features?.homepageSeo) {
        throw Object.assign(new Error('Homepage SEO access is required for this revision.'), {
            code: 'HOMEPAGE_SEO_ACCESS_REQUIRED', statusCode: 403
        });
    }
    const snapshot = revisionTheme(revision.theme);
    // A historical snapshot cannot re-establish domain ownership or DNS verification.
    return {
        ...revision,
        theme: seoOnly ? normalizeTheme({ ...toJsonSafeTheme(current.theme), seo: snapshot.seo || {} }) : snapshot,
        customDomain: current.customDomain || {},
        storewideDiscount: seoOnly ? current.storewideDiscount : revision.storewideDiscount,
        basedOnRevision: Number(current.themeRevision || 0)
    };
};

const restoreStoreBuilderRevision = async ({ shopId, revisionId, expectedRevision, expectedDraftUpdatedAt, req }) => {
    const revision = await resolveStoreBuilderRevision({ shopId, revisionId });
    if (!revision) return null;
    return publishStoreBuilder({
        shopId,
        req,
        theme: revision.theme,
        searchAliases: revision.searchAliases,
        storewideDiscount: revision.storewideDiscount,
        expectedRevision: expectedRevision ?? revision.basedOnRevision,
        expectedDraftUpdatedAt,
        source: 'restore',
        changeScope: revision.changeScope || 'storefront',
        draftCleanupScope: revision.changeScope === 'homepage-seo' ? 'seo' : 'all',
        restoredFromRevision: revision.revision,
        audit: {
            action: 'store_builder.revision_restored',
            entityType: 'ShopTheme',
            metadata: {
                restoredRevisionId: revisionId,
                restoredFromRevision: revision.revision,
                changeScope: revision.changeScope || 'storefront'
            }
        }
    });
};

module.exports = {
    REVISION_RETENTION,
    PREVIEW_PRODUCT_FIELDS,
    BUILDER_SHOP_FIELDS,
    assertFormaEditorVisible,
    usesChapterPages,
    normalizeShopAliases,
    normalizeThemeForShop,
    safePlanAccess,
    getStoreBuilderBootstrap,
    saveStoreBuilderDraft,
    publishStoreBuilder,
    resolveStoreBuilderRevision,
    buildRevisionFilter,
    restoreStoreBuilderRevision
};
