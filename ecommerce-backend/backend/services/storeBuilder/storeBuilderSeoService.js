const {
    evaluateHomepageSeo,
    homepageEnvironmentAllowsIndexing,
    resolveHomepageSeo
} = require('@scaleup/storefront-theme');

const Shop = require('../../models/Shop');
const StoreBuilderAsset = require('../../models/StoreBuilderAsset');
const StoreBuilderDraft = require('../../models/StoreBuilderDraft');
const { draftConflict, draftWriteFilter } = require('./draftConcurrency');
const {
    getStoreBuilderBootstrap,
    normalizeShopAliases,
    normalizeThemeForShop,
    publishStoreBuilder
} = require('./storeBuilderService');
const {
    assertThemeAssetOwnership,
    attachAssetsToDraft
} = require('./storeBuilderAssetService');

const getActorId = (req) => req?.user?._id || req?.user?.id || null;

const buildSeoContext = ({ shop, seo, searchAliases, seoStats = {}, categories = [] }) => {
    const heroSlide = shop.theme?.hero?.bannerSlides?.[0] || {};
    const customDomain = shop.customDomain || {};
    const shopPublished = shop.isActive !== false && shop.approvalStatus === 'Approved';
    const navigationItems = Array.isArray(shop.theme?.navigation) ? shop.theme.navigation : [];
    const previewContext = {
        seo: seo || {},
        shopIdentity: {
            shopName: shop.shopName,
            displayName: shop.shopName,
            subdomain: shop.subdomain,
            searchAliases: searchAliases || [],
            primaryCategory: seo?.primaryCategory || categories[0] || '',
            language: seo?.language || 'en-BD'
        },
        storefrontContent: {
            heroTitle: heroSlide.title || shop.theme?.hero?.title,
            heroDescription: heroSlide.subtitle || shop.theme?.hero?.subtitle,
            logoUrl: shop.theme?.logoUrl,
            fallbackSocialImage: shop.theme?.logoUrl || heroSlide.desktopImage || shop.theme?.hero?.imageUrl,
            internalLinkCount: navigationItems.filter(item => item?.url && item.url !== '#').length
        },
        catalogSummary: {
            productCount: Number(seoStats.products?.total || 0),
            collectionCount: Number(seoStats.collections?.total || 0),
            categories: categories.map(name => ({ name }))
        },
        domain: { customDomain },
        indexing: {
            vendorVisible: seo?.searchEngineVisibility !== false,
            shopPublished,
            platformAllowed: shopPublished,
            environmentAllowsIndexing: homepageEnvironmentAllowsIndexing(process.env.NODE_ENV, process.env.VERCEL_ENV)
        },
        socialProfiles: {
            facebook: seo?.facebookUrl || shop.theme?.footer?.facebookUrl,
            instagram: shop.theme?.footer?.instagramUrl,
            twitter: shop.theme?.footer?.twitterUrl
        },
        commerce: { currency: shop.theme?.commerce?.currency || 'BDT' },
        publicContact: {
            email: shop.theme?.footer?.contactEmail,
            phone: shop.theme?.footer?.contactPhone
        }
    };
    const resolvedSeo = resolveHomepageSeo(previewContext);
    const health = evaluateHomepageSeo(resolvedSeo, {
        productCount: Number(seoStats.products?.total || 0),
        collectionCount: Number(seoStats.collections?.total || 0),
        imageAltCoverage: Number(seoStats.imageAltCoverage || 0),
        googleSiteVerification: seo?.googleSiteVerification,
        customDomainConnected: Boolean(resolvedSeo.canonical && customDomain?.status === 'Verified'),
        h1: heroSlide.title || shop.theme?.hero?.title,
        internalLinkCount: navigationItems.filter(item => item?.url && item.url !== '#').length
    });
    return { resolvedSeo, health, previewContext };
};

const getSocialAsset = async ({ shopId, seo }) => {
    if (!seo?.socialImageAssetId) return null;
    return StoreBuilderAsset.findOne({
        _id: seo.socialImageAssetId,
        shop_id: shopId,
        status: { $in: ['temporary', 'active', 'retired'] }
    }).select('_id url width height mimeType originalName status').lean();
};

const getStoreBuilderSeoBootstrap = async ({ shopId }) => {
    const bootstrap = await getStoreBuilderBootstrap({ shopId });
    if (!bootstrap) return null;
    const { shop, draft, seoStats, categories, planAccess } = bootstrap;
    const publishedSeo = shop.theme?.seo || {};
    const publishedAliases = shop.searchAliases || [];
    const draftSeo = draft?.theme?.seo || null;
    const draftAliases = draft ? (draft.searchAliases || []) : null;
    const effectiveSeo = draftSeo || publishedSeo;
    const effectiveAliases = draftAliases || publishedAliases;
    const diagnostics = buildSeoContext({
        shop,
        seo: effectiveSeo,
        searchAliases: effectiveAliases,
        seoStats,
        categories
    });
    const socialAsset = await getSocialAsset({ shopId, seo: effectiveSeo });

    return {
        published: { seo: publishedSeo, searchAliases: publishedAliases },
        draft: draft ? {
            seo: draftSeo || publishedSeo,
            searchAliases: draftAliases || publishedAliases,
            basedOnRevision: Number(draft.basedOnRevision || 0),
            updatedAt: draft.updatedAt || null,
            stale: Boolean(draft.stale)
        } : null,
        themeRevision: Number(shop.themeRevision || 0),
        lastPublishedAt: shop.lastPublishedAt || null,
        lastPublishedBy: shop.lastPublishedBy || null,
        resolvedSeo: diagnostics.resolvedSeo,
        previewContext: diagnostics.previewContext,
        health: diagnostics.health,
        capabilities: planAccess?.capabilityMetadata || {},
        domain: {
            subdomain: shop.subdomain,
            customDomain: shop.customDomain || {},
            canonical: diagnostics.resolvedSeo.canonical,
            sitemap: `${String(diagnostics.resolvedSeo.canonical || '').replace(/\/$/, '')}/sitemap.xml`,
            robots: `${String(diagnostics.resolvedSeo.canonical || '').replace(/\/$/, '')}/robots.txt`
        },
        shop: { _id: shop._id, shopName: shop.shopName, subdomain: shop.subdomain },
        seoStats,
        socialAsset
    };
};

const assertDraftVersion = (draft, expected) => {
    if (expected === undefined) return;
    const current = draft?.updatedAt ? new Date(draft.updatedAt).toISOString() : null;
    if (expected !== current) throw draftConflict();
};

const saveStoreBuilderSeoDraft = async ({ shopId, req, seo, searchAliases, basedOnRevision }) => {
    const [shop, existingDraft] = await Promise.all([
        Shop.findById(shopId).select('shopName theme searchAliases customDomain storewideDiscount themeRevision').lean(),
        StoreBuilderDraft.findOne({ shop_id: shopId }).lean()
    ]);
    if (!shop) return null;
    assertDraftVersion(existingDraft, req?.body?.expectedDraftUpdatedAt);
    if ((basedOnRevision !== undefined && Number(basedOnRevision) !== Number(shop.themeRevision || 0)) ||
        (existingDraft && Number(existingDraft.basedOnRevision) !== Number(shop.themeRevision || 0))) throw draftConflict();
    const baseTheme = existingDraft?.theme || shop.theme || {};
    const normalizedTheme = await normalizeThemeForShop({
        ...baseTheme,
        seo: seo === undefined ? (baseTheme.seo || {}) : seo
    }, shop);
    const aliasResult = await normalizeShopAliases({
        aliases: searchAliases === undefined
            ? (existingDraft?.searchAliases || shop.searchAliases || [])
            : searchAliases,
        shop
    });
    const temporaryAssets = await assertThemeAssetOwnership({ shopId, theme: normalizedTheme });
    const assetIds = (temporaryAssets || []).map(asset => asset._id);
    const revision = basedOnRevision === undefined
        ? Number(existingDraft?.basedOnRevision ?? shop.themeRevision ?? 0)
        : Math.max(0, Number(basedOnRevision) || 0);
    const previousUpdatedAt = existingDraft?.updatedAt ? new Date(existingDraft.updatedAt).toISOString() : null;
    const updatedAt = new Date(Math.max(Date.now(), new Date(previousUpdatedAt || 0).getTime() + 1));
    let draft;
    try { draft = await StoreBuilderDraft.findOneAndUpdate(
        draftWriteFilter(shopId, previousUpdatedAt),
        {
            $set: {
                theme: normalizedTheme,
                assetIds,
                searchAliases: aliasResult.aliases,
                basedOnRevision: revision,
                updatedBy: getActorId(req),
                updatedAt
            },
            $setOnInsert: {
                createdAt: updatedAt,
                customDomain: shop.customDomain || {},
                storewideDiscount: Number(shop.storewideDiscount || 0)
            }
        },
        { returnDocument: 'after', upsert: !existingDraft, runValidators: true, setDefaultsOnInsert: true, timestamps: false }
    ); } catch (error) {
        if (error.code === 11000) throw draftConflict();
        throw error;
    }
    if (!draft) throw draftConflict();
    await attachAssetsToDraft({ shopId, draftId: draft._id, assetIds });
    return {
        seo: draft.theme?.seo || {},
        searchAliases: draft.searchAliases || [],
        basedOnRevision: Number(draft.basedOnRevision || 0),
        updatedAt: draft.updatedAt,
        stale: Number(draft.basedOnRevision || 0) !== Number(shop.themeRevision || 0)
    };
};

const withoutSeo = (theme = {}) => {
    const clone = { ...(theme || {}) };
    delete clone.seo;
    return clone;
};

const deleteStoreBuilderSeoDraft = async ({ shopId, req }) => {
    const [shop, draft] = await Promise.all([
        Shop.findById(shopId).select('theme searchAliases customDomain storewideDiscount themeRevision').lean(),
        StoreBuilderDraft.findOne({ shop_id: shopId })
    ]);
    if (!shop) return null;
    assertDraftVersion(draft, req?.body?.expectedDraftUpdatedAt);
    if (!draft) return { deleted: false, rebased: false };

    const hasUnrelatedDraft = JSON.stringify(withoutSeo(draft.theme || {})) !== JSON.stringify(withoutSeo(shop.theme || {}))
        || JSON.stringify(draft.customDomain || {}) !== JSON.stringify(shop.customDomain || {})
        || Number(draft.storewideDiscount || 0) !== Number(shop.storewideDiscount || 0);
    if (!hasUnrelatedDraft) {
        const deleted = await StoreBuilderDraft.deleteOne({ _id: draft._id, ...draftWriteFilter(shopId, draft.updatedAt ? new Date(draft.updatedAt).toISOString() : null) });
        if (!deleted.deletedCount) throw draftConflict();
        return { deleted: true, rebased: false };
    }

    draft.theme = await normalizeThemeForShop({ ...(draft.theme || {}), seo: shop.theme?.seo || {} }, shop);
    draft.searchAliases = shop.searchAliases || [];
    // Discarding SEO does not approve rebasing unrelated edits over a newer policy.
    draft.updatedBy = getActorId(req);
    const result = await StoreBuilderDraft.updateOne(
        { _id: draft._id, ...draftWriteFilter(shopId, draft.updatedAt ? new Date(draft.updatedAt).toISOString() : null) },
        { $set: { theme: draft.theme, searchAliases: draft.searchAliases, basedOnRevision: draft.basedOnRevision,
            updatedBy: draft.updatedBy, updatedAt: new Date(Math.max(Date.now(), new Date(draft.updatedAt || 0).getTime() + 1)) } },
        { runValidators: true, timestamps: false }
    );
    if (!result.matchedCount) throw draftConflict();
    return { deleted: false, rebased: true };
};

const publishStoreBuilderSeo = async ({ shopId, req, seo, searchAliases, expectedRevision }) => {
    const shop = await Shop.findById(shopId)
        .select('theme searchAliases storewideDiscount themeRevision')
        .lean();
    if (!shop) return null;
    const saved = await publishStoreBuilder({
        shopId,
        req,
        theme: { ...(shop.theme || {}), seo: seo || {} },
        searchAliases,
        storewideDiscount: shop.storewideDiscount,
        expectedRevision: expectedRevision ?? Number(shop.themeRevision || 0),
        expectedDraftUpdatedAt: req?.body?.expectedDraftUpdatedAt,
        changeScope: 'homepage-seo',
        draftCleanupScope: 'seo',
        audit: {
            action: 'store_builder.seo_published',
            entityType: 'ShopTheme',
            before: { revision: Number(shop.themeRevision || 0) }
        }
    });
    if (!saved) return null;
    return {
        seo: saved.theme?.seo || {},
        searchAliases: saved.searchAliases || [],
        themeRevision: Number(saved.themeRevision || 0),
        lastPublishedAt: saved.lastPublishedAt || null,
        lastPublishedBy: saved.lastPublishedBy || null,
        changeSummary: saved.changeSummary || [],
        warnings: saved.warnings || []
    };
};

module.exports = {
    buildSeoContext,
    getStoreBuilderSeoBootstrap,
    saveStoreBuilderSeoDraft,
    deleteStoreBuilderSeoDraft,
    publishStoreBuilderSeo
};
