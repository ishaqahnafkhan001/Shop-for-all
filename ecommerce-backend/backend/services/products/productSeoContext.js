'use strict';

const Shop = require('../../models/Shop');
const { hasFeature } = require('../shops/featureAccessService');
const { getShopPlanAccess } = require('../billing/planAccessService');
const { applyEffectiveStoreTheme } = require('../storeBuilder/effectiveThemeService');
const { PLATFORM_ROOT_DOMAIN } = require('../../utils/domainUtils');

const PREVIEW_FIELDS = 'shopName subdomain branding theme themeRevision customDomain.domain customDomain.status customDomain.ownershipVerified customDomain.routingVerified customDomain.manuallyVerifiedRouting customDomain.planInactive plan updatedAt';

// Product editors need the same published branding as product detail pages.
// Do not expose the builder draft or the rest of the shop document.
const getProductSeoShopContext = async shopId => {
    const shop = await Shop.findById(shopId).select(PREVIEW_FIELDS).lean();
    if (!shop) return null;
    await applyEffectiveStoreTheme(shop, await getShopPlanAccess(shop._id));
    const showPlatformBranding = !(await hasFeature(shop._id, 'platformBrandingRemoval'));
    const { shopName, subdomain, customDomain, theme } = shop;
    return {
        shopName, subdomain, customDomain, showPlatformBranding,
        platformDomain: PLATFORM_ROOT_DOMAIN,
        theme: {
            seo: { siteName: theme?.seo?.siteName, searchEngineVisibility: theme?.seo?.searchEngineVisibility !== false },
            brand: { storeName: theme?.brand?.storeName },
            header: { storeName: theme?.header?.storeName }
        }
    };
};

module.exports = { getProductSeoShopContext };
