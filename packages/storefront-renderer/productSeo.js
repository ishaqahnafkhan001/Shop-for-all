import { cleanTextForMeta } from './media.js';

export const DEFAULT_TITLE = "Scaleup | Launch Your Online Store Without Coding";
export const DEFAULT_DESCRIPTION = "Create a professional online store with Scaleup.";
const PLATFORM_NAME = "Scaleup";

const normalizeTitleText = (text = "", max = 80) => truncateAtWord(
    cleanTextForMeta(text)
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s*\|\s*/g, " | ")
        .replace(/\s+/g, " ")
        .trim(),
    max
);

const stripKnownSuffixes = (value = "") => normalizeTitleText(value)
    .replace(/\s*\|\s*Scaleup\s*$/i, "")
    .replace(/\s*-\s*Scaleup\s*$/i, "")
    .trim();

const truncateAtWord = (text = "", max = 160) => {
    const clean = cleanTextForMeta(text);
    if (clean.length <= max) return clean;
    const clipped = clean.slice(0, max - 1).trim();
    const lastSpace = clipped.lastIndexOf(" ");
    return `${(lastSpace > 40 ? clipped.slice(0, lastSpace) : clipped).trim()}…`;
};

export const truncateMetaTitle = (title, max = 70) => truncateAtWord(title, max) || DEFAULT_TITLE;
export const truncateMetaDescription = (description, max = 170) => truncateAtWord(description, max) || DEFAULT_DESCRIPTION;

export const normalizeHost = (host = "") => String(host || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .split(/[/?#]/)[0]
    .replace(/\/$/, "")
    .toLowerCase();

const getHostLabel = (host = "") => normalizeHost(host).split(":")[0];

export const isCustomDomainFullyVerified = (customDomain = {}) => (
    customDomain?.status === "Verified" &&
    customDomain?.planInactive !== true &&
    Boolean(customDomain?.domain) &&
    customDomain?.ownershipVerified === true &&
    (
        customDomain?.routingVerified === true ||
        customDomain?.manuallyVerifiedRouting === true
    )
);

export const getVerifiedCustomDomainHost = (shop = {}, explicitCustomDomain = "") => {
    const domain = normalizeHost(explicitCustomDomain || shop?.customDomain?.domain || "");
    if (!domain) return "";

    const customDomain = explicitCustomDomain
        ? {
            status: "Verified",
            domain,
            ownershipVerified: true,
            routingVerified: true
        }
        : shop?.customDomain;

    return isCustomDomainFullyVerified(customDomain) ? domain : "";
};

export const getPreferredSiteName = (shop = {}, { host = "", subdomain = "" } = {}) => {
    const candidates = [
        shop?.theme?.seo?.siteName,
        shop?.theme?.brand?.storeName,
        shop?.theme?.header?.storeName,
        shop?.displayName,
        shop?.shopName,
        shop?.name
    ];
    const found = candidates.map(cleanTextForMeta).find(Boolean);
    if (found) return normalizeTitleText(found, 60);

    const verifiedHost = getVerifiedCustomDomainHost(shop);
    const fallbackHost = getHostLabel(verifiedHost || host) || (subdomain ? `${subdomain}.scaleup.codes` : "");
    return fallbackHost || "Store";
};

export const normalizeStorefrontPlan = (plan = null) => {
    if (plan === true) return "starter";
    if (plan === false) return "growth";

    const candidates = [];
    if (typeof plan === "string") candidates.push(plan);
    if (plan && typeof plan === "object") {
        candidates.push(
            plan.slug,
            plan.planSlug,
            plan.activePlanSlug,
            plan.intendedPlanSlug,
            plan.name,
            plan.planName,
            plan.activePlanName,
            plan.intendedPlanName,
            plan.key,
            plan.id
        );
        if (plan.plan && plan.plan !== plan) candidates.push(plan.plan);
        if (plan.planId && plan.planId !== plan) candidates.push(plan.planId);
    }

    const normalized = candidates
        .flat()
        .filter(Boolean)
        .map(value => String(value).trim().toLowerCase().replace(/[_\s]+/g, "-"));

    if (normalized.some(value => value === "pro" || value.includes("pro-plan"))) return "pro";
    if (normalized.some(value => value === "growth" || value.includes("growth-plan"))) return "growth";
    if (normalized.some(value => value === "beginner" || value.includes("beginner-plan"))) return "beginner";
    if (normalized.some(value => value === "trial" || value === "trialing")) return "beginner";
    if (normalized.some(value => value === "starter" || value.includes("starter-plan"))) return "starter";
    return "unknown";
};

export const buildStorefrontTitle = ({ shopName = "", pageTitle = "", planKey = "unknown" } = {}) => {
    const cleanShopName = stripKnownSuffixes(shopName) || "Online Store";
    let cleanPageTitle = stripKnownSuffixes(pageTitle);

    const shopLower = cleanShopName.toLowerCase();
    const pageLower = cleanPageTitle.toLowerCase();
    if (pageLower === shopLower) cleanPageTitle = "";
    if (pageLower.startsWith(`${shopLower} | `)) {
        cleanPageTitle = cleanPageTitle.slice(cleanShopName.length + 3).trim();
    }
    if (pageLower.endsWith(` | ${shopLower}`)) {
        cleanPageTitle = cleanPageTitle.slice(0, -(cleanShopName.length + 3)).trim();
    }

    const parts = [cleanShopName, cleanPageTitle].filter(Boolean);
    if (planKey === "beginner" || planKey === "starter" || planKey === "unknown") parts.push(PLATFORM_NAME);
    return truncateAtWord(parts.join(" | "), 120);
};

export const getProductSeoTitle = (product = {}, shop = {}) => {
    return truncateMetaTitle(product?.seo?.title || product?.title || "Product");
};

export const getProductSeoDescription = (product = {}, shop = {}) => {
    const storeName = shop?.shopName || shop?.name || "this store";
    return truncateMetaDescription(
        product?.seo?.description ||
        product?.shortDescription ||
        product?.description ||
        `Buy ${product?.title || "this product"} from ${storeName}.`
    );
};

export const resolveStorefrontPageTitle = ({
    shop = {},
    theme = shop?.theme || {},
    plan = null,
    pageTitle = "",
    product = null,
    category = "",
    collection = null,
    host = "",
    subdomain = ""
} = {}) => {
    const shopName = getPreferredSiteName({ ...shop, theme }, { host, subdomain }) || "Online Store";
    const entityTitle = pageTitle ||
        product?.seo?.title ||
        product?.title ||
        collection?.seo?.title ||
        collection?.title ||
        category ||
        "Home";
    const inferredPlanKey = normalizeStorefrontPlan(
        plan ||
        shop?.plan ||
        shop?.subscription ||
        shop?.subscription?.plan ||
        shop?.activePlanSlug ||
        shop?.activePlanName
    );
    const hasPublicBrandingDecision = typeof shop?.showPlatformBranding === "boolean";
    const showScaleupBranding = hasPublicBrandingDecision
        ? shop.showPlatformBranding
        : inferredPlanKey === "starter" || inferredPlanKey === "unknown";
    const planKey = showScaleupBranding && inferredPlanKey === "unknown"
        ? "unknown"
        : (!showScaleupBranding && inferredPlanKey === "unknown" ? "growth" : inferredPlanKey);

    return {
        shopName,
        pageTitle: normalizeTitleText(entityTitle, 80) || "Home",
        fullTitle: buildStorefrontTitle({ shopName, pageTitle: entityTitle, planKey }),
        openGraphSiteName: shopName,
        showScaleupBranding,
        planKey
    };
};
