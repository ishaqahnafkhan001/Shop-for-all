const Shop = require('../models/Shop');
const crypto = require('crypto');
const cache = require('../services/cacheService');
const { ensureShopVerificationStatus } = require('../services/vendorVerificationService');
const {
    normalizeCustomDomain,
    getHostnameFromHostHeader,
    getPlatformSubdomainFromHostname,
    isPlatformRootHost,
    isValidCustomDomain,
    isPlatformDomain,
    buildKnownCustomDomainQuery,
    PLATFORM_ROOT_DOMAIN
} = require('../utils/domainUtils');

const unavailableResponse = (res, extra = {}) => res.status(423).json({
    success: false,
    requestId: res.req?.id,
    code: 'STORE_UNAVAILABLE',
    error: 'This store is temporarily unavailable.',
    ...extra
});

const normalizeSubdomain = (subdomain = '') => String(subdomain || '').trim().toLowerCase();

const safeEqual = (left, right) => {
    const a = Buffer.from(String(left || ''));
    const b = Buffer.from(String(right || ''));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const getTrustedStorefrontHost = (req) => {
    const forwardedHost = getHostnameFromHostHeader(req.get('x-storefront-host') || '');
    if (!forwardedHost) return '';

    const secret = process.env.STOREFRONT_PROXY_SECRET;
    if (!secret) {
        return process.env.NODE_ENV === 'production' ? '' : forwardedHost;
    }

    const timestamp = Number(req.get('x-storefront-timestamp') || 0);
    const signature = String(req.get('x-storefront-signature') || '');
    if (!timestamp || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000 || !signature) return '';

    const expected = crypto
        .createHmac('sha256', secret)
        .update(`${forwardedHost}.${timestamp}`)
        .digest('hex');

    return safeEqual(signature, expected) ? forwardedHost : '';
};

const getRequestedTenant = (req) => {
    const routeValue = normalizeSubdomain(req.params.subdomain);
    const forwardedHost = getTrustedStorefrontHost(req) || getHostnameFromHostHeader(req.get('host') || '');

    if (!routeValue) return null;

    if (forwardedHost && !isPlatformRootHost(forwardedHost)) {
        const subdomainFromHost = getPlatformSubdomainFromHostname(forwardedHost);
        if (subdomainFromHost) {
            if (routeValue !== subdomainFromHost) return { invalid: true, key: routeValue };
            return {
                key: subdomainFromHost,
                tenantType: 'subdomain',
                query: { subdomain: subdomainFromHost }
            };
        }

        const customDomainFromHost = normalizeCustomDomain(forwardedHost);
        if (
            customDomainFromHost &&
            !isPlatformDomain(customDomainFromHost) &&
            isValidCustomDomain(customDomainFromHost)
        ) {
            return {
                key: customDomainFromHost,
                tenantType: 'customDomain',
                query: buildKnownCustomDomainQuery(customDomainFromHost)
            };
        }
    }

    if (routeValue.includes('.')) {
        const customDomain = normalizeCustomDomain(routeValue);
        if (!customDomain || isPlatformDomain(customDomain) || !isValidCustomDomain(customDomain)) {
            return { invalid: true, key: routeValue };
        }
        return {
            key: customDomain,
            tenantType: 'customDomain',
            query: buildKnownCustomDomainQuery(customDomain)
        };
    }

    return {
        key: routeValue,
        tenantType: 'subdomain',
        query: { subdomain: routeValue }
    };
};

const readVerifiedTenant = async (query) => {
    // Domain ownership and availability must come from the database on each attempt.
    const shop = await Shop.findOne(query)
        .select('_id shopName subdomain customDomain isActive approvalStatus suspensionReason verification createdAt');
    if (!shop) return null;
    const checked = await ensureShopVerificationStatus(shop);
    return checked.shop;
};

const attachActiveTenant = async ({ req, res, shop, cacheKey, tenantType }) => {
    if (tenantType === 'customDomain') {
        const { hasFeature } = require('../services/shops/featureAccessService');
        if (
            shop.customDomain?.planInactive === true ||
            !(await hasFeature(shop._id, 'customDomain'))
        ) {
            await cache.del(cacheKey);
            return unavailableResponse(res, {
                code: 'CUSTOM_DOMAIN_PLAN_INACTIVE',
                platformHost: shop.subdomain
                    ? `${shop.subdomain}.${PLATFORM_ROOT_DOMAIN}`
                    : ''
            });
        }
    }

    if (shop.isActive === false || shop.approvalStatus === 'Suspended') {
        await cache.del(cacheKey);
        return unavailableResponse(res);
    }

    req.tenantId = shop._id;
    req.tenantName = shop.shopName;
    req.tenantType = tenantType;
    return null;
};

exports.resolveTenant = async (req, res, next) => {
    try {
        const requestedTenant = getRequestedTenant(req);

        if (!requestedTenant) {
            return res.status(400).json({ success: false, code: 'STORE_REQUIRED', requestId: req.id, error: "Subdomain is required to fetch store data." });
        }

        if (requestedTenant.invalid) {
            return res.status(404).json({ success: false, code: 'STORE_NOT_FOUND', requestId: req.id, error: "Store not found." });
        }

        const { key: tenantKey, query, tenantType } = requestedTenant;
        const cacheKey = `tenant:${tenantKey}`;
        let shop;
        try {
            shop = await readVerifiedTenant(query);
        } catch (error) {
            if (error.name !== 'VersionError') throw error;
            shop = await readVerifiedTenant(query);
        }

        if (!shop) {
            return res.status(404).json({ success: false, code: 'STORE_NOT_FOUND', requestId: req.id, error: "Store not found." });
        }

        const blocked = await attachActiveTenant({ req, res, shop, cacheKey, tenantType });
        if (blocked) return blocked;

        next();
    } catch (err) {
        res.status(500).json({ success: false, code: 'STORE_RESOLUTION_FAILED', requestId: req.id, error: "Server error resolving store data." });
    }
};

exports.invalidateTenantCache = async (subdomain) => {
    const normalized = normalizeCustomDomain(subdomain) || normalizeSubdomain(subdomain);
    if (!normalized) return;
    await cache.del(`tenant:${normalized}`);
};

exports.resetTenantCacheForTests = () => {
    if (process.env.NODE_ENV !== 'test') {
        throw new Error('Tenant cache reset is only available in tests.');
    }
    // Kept for existing test harnesses; tenant authorization is no longer cached.
};
