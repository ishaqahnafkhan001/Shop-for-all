const mongoose = require('mongoose');
const Banner = require('../models/Banner');
const { normalizeHomepageSections } = require('@scaleup/storefront-theme');
const safeStorefrontLink = require('../utils/safeStorefrontLink');

const FIXED_SECTION_TYPES = new Set(['Hero']);

const makeSectionId = (prefix, value) => `${prefix}-${String(value || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(-40)}`;

const normalizeProductSource = (section = {}) => {
    const settings = section.settings || {};
    const source = settings.source || section.source || {};
    const productIds = settings.productIds || source.productIds || [];

    if (section.type !== 'FeaturedProducts') return section;

    return {
        ...section,
        settings: {
            ...settings,
            productIds,
            source: {
                type: source.type || 'manual',
                productIds
            }
        },
        source: {
            type: source.type || 'manual',
            productIds
        }
    };
};

const isLegacyAllProductsSection = (section = {}) => {
    if (!['FeaturedProducts', 'Collection'].includes(section.type)) return false;
    const settings = section.settings || {};
    const source = settings.source || section.source || {};
    const productIds = settings.productIds || source.productIds || [];
    return !source.type && (!Array.isArray(productIds) || productIds.length === 0);
};

const normalizeDynamicSections = (sections = []) => normalizeHomepageSections(
    sections
        .filter(section => section && !FIXED_SECTION_TYPES.has(section.type) && !isLegacyAllProductsSection(section))
        .map((section, index) => normalizeProductSource({
            ...section,
            id: section.id || makeSectionId(section.type || 'section', section._id || index),
            settings: section.settings || {},
            desktopSettings: section.desktopSettings || {},
            mobileSettings: section.mobileSettings || {},
            source: section.source || {}
        }))
);

const getBannerImage = (banner, type = 'desktop') => {
    if (type === 'mobile') return banner.mobileImages?.[0] || banner.desktopImages?.[0] || banner.images?.[0] || banner.image || '';
    return banner.desktopImages?.[0] || banner.images?.[0] || banner.image || '';
};

const createBannerSection = (banner, sortOrder) => ({
    id: makeSectionId('legacy-banner', banner._id),
    type: 'Banner',
    title: banner.title || 'Promotional banner',
    isEnabled: banner.isActive !== false,
    sortOrder,
    settings: {
        desktopImage: getBannerImage(banner, 'desktop'),
        mobileImage: getBannerImage(banner, 'mobile'),
        desktopImages: (banner.desktopImages?.length ? banner.desktopImages : banner.images || [banner.image]).filter(Boolean).slice(0, 5),
        mobileImages: (banner.mobileImages?.length ? banner.mobileImages : banner.desktopImages || banner.images || [banner.image]).filter(Boolean).slice(0, 5),
        title: banner.title || '',
        subtitle: '',
        buttonText: safeStorefrontLink(banner.link) ? 'Shop now' : '',
        buttonLink: safeStorefrontLink(banner.link),
        sourceBannerId: String(banner._id)
    },
    mobileSettings: {
        image: getBannerImage(banner, 'mobile'),
        isVisible: true
    },
    source: {
        type: 'legacyBanner',
        bannerId: String(banner._id)
    }
});

const bannerSourceId = section => section.type === 'Banner'
    ? String(section.settings?.sourceBannerId || section.source?.bannerId || '')
    : '';

// Only pre-scheduling static banners belong in the theme. Earlier migrations
// also copied campaigns, permanently losing their timing and product rules.
// Reconcile those references on reads, saves and restores, including V1 shops.
const reconcileBannerSections = async (shopId, sections, hasMigrated) => {
    const sourceIds = sections.map(bannerSourceId).filter(Boolean);
    if (!shopId || (hasMigrated && !sourceIds.length)) return sections;
    const linked = { _id: { $in: sourceIds.filter(id => mongoose.isObjectIdOrHexString(id)) } };
    const banners = await Banner.find({
        shop_id: shopId,
        startsAt: null,
        endsAt: null,
        scheduledProduct: null,
        type: { $ne: 'scheduled_product' },
        ...(hasMigrated ? linked : { $or: [{ type: null }, linked] })
    }).sort({ createdAt: -1 }).lean();
    const byId = new Map(banners.map(banner => [String(banner._id), banner]));
    const result = [];
    for (const section of sections) {
        const id = bannerSourceId(section);
        if (!id) {
            result.push(section);
            continue;
        }
        const source = byId.get(id);
        if (!source) continue;
        byId.delete(id);
        result.push(source.isActive === false ? { ...section, isEnabled: false } : section);
    }
    if (!hasMigrated) {
        for (const banner of byId.values()) result.push(createBannerSection(banner, result.length));
    }
    return normalizeDynamicSections(result.map((section, sortOrder) => ({ ...section, sortOrder })));
};

const ensureThemeSectionArchitecture = async (shopDocOrLean, { persist = false } = {}) => {
    if (!shopDocOrLean) return shopDocOrLean;

    const shopId = shopDocOrLean._id || shopDocOrLean.id;
    const theme = shopDocOrLean.theme || {};
    const legacyAllProductsSection = (theme.homepageSections || []).find(isLegacyAllProductsSection);
    const sections = normalizeDynamicSections(theme.homepageSections || []);
    const hasMigrated = theme.migrations?.bannerSectionsV1 === true;

    const nextSections = await reconcileBannerSections(shopId, sections, hasMigrated);
    const nextTheme = {
        ...theme,
        homepageSections: nextSections,
        allProducts: {
            title: 'Shop products',
            isEnabled: true,
            desktopColumns: 3,
            tabletColumns: 2,
            mobileColumns: 2,
            spacing: 'Comfortable',
            ...(legacyAllProductsSection?.title ? { title: legacyAllProductsSection.title } : {}),
            ...(theme.allProducts || {})
        },
        migrations: {
            ...(theme.migrations || {}),
            bannerSectionsV1: hasMigrated || Boolean(shopId)
        }
    };

    if (persist && shopId && !hasMigrated) {
        await mongoose.model('Shop').updateOne(
            { _id: shopId, 'theme.migrations.bannerSectionsV1': { $ne: true } },
            {
                $set: {
                    'theme.homepageSections': nextSections,
                    'theme.allProducts': nextTheme.allProducts,
                    'theme.migrations.bannerSectionsV1': true
                }
            }
        );
    }

    shopDocOrLean.theme = nextTheme;
    return shopDocOrLean;
};

module.exports = {
    ensureThemeSectionArchitecture,
    normalizeDynamicSections
};
