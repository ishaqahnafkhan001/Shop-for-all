import {
    buildSeoPreviewModel,
    evaluateHomepageSeo,
    resolveHomepageSeo
} from '@scaleup/storefront-theme';
import productFields from '@scaleup/storefront-theme/product-fields';
import {
    getProductSeoDescription, getProductSeoTitle, getVerifiedCustomDomainHost,
    resolveStorefrontPageTitle, truncateMetaTitle
} from '@scaleup/storefront-renderer/product-seo';

export const { PRODUCT_FIELD_LIMITS, productSlug: slugifyForSeo } = productFields;

export const SEO_TITLE_MIN = 50;
export const SEO_TITLE_MAX = PRODUCT_FIELD_LIMITS.seoTitle;
export const SEO_DESCRIPTION_MIN = 120;
export const SEO_DESCRIPTION_MAX = 160;

export const cleanSeoText = (value = '') => String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const truncateSeoText = (value = '', max = 160) => {
    const clean = cleanSeoText(value);
    if (clean.length <= max) return clean;
    return `${clean.slice(0, max - 1).trim()}…`;
};

export const getLengthStatus = (value = '', min = 0, max = 999) => {
    const length = String(value || '').trim().length;
    if (length === 0) return { length, tone: 'empty', message: 'Empty' };
    if (length < min) return { length, tone: 'short', message: 'A little short' };
    if (length > max) return { length, tone: 'long', message: 'Too long' };
    return { length, tone: 'good', message: 'Good length' };
};

export const productSeoErrors = (product, { originalSlug } = {}) => {
    const errors = {};
    for (const [field, value, label, max] of [
        ['seoTitle', product.seo?.title, 'SEO title', PRODUCT_FIELD_LIMITS.seoTitle],
        ['seoDescription', product.seo?.description, 'SEO description', PRODUCT_FIELD_LIMITS.seoDescription],
        ['imageAltText', product.imageAltText, 'Image alt text', PRODUCT_FIELD_LIMITS.imageAlt]
    ]) {
        if (String(value || '').trim().length > max) errors[field] = `${label} must be ${max} characters or fewer.`;
    }
    if (product.slug && product.slug !== originalSlug &&
        (product.slug.length > PRODUCT_FIELD_LIMITS.slug || !/^(?=.*[a-z0-9])[a-z0-9-]+$/i.test(product.slug))) {
        errors.slug = `Use up to ${PRODUCT_FIELD_LIMITS.slug} Latin letters, digits or hyphens. Include a letter or digit.`;
    }
    return errors;
};

export const fillMissingProductSeo = (product, titleRoom = SEO_TITLE_MAX) => {
    const name = cleanSeoText(product.title);
    const bangla = /[\u0980-\u09ff]/.test(name);
    const title = product.category && (!bangla || /[\u0980-\u09ff]/.test(product.category))
        ? name + ' | ' + cleanSeoText(product.category) : name;
    const room = titleRoom >= 12 ? Math.min(SEO_TITLE_MAX, titleRoom) : SEO_TITLE_MAX;
    return {
        title: product.seo?.title?.trim() ? product.seo.title : title.length <= room ? title : truncateSeoText(name, room),
        description: product.seo?.description?.trim() ? product.seo.description : truncateSeoText(
            product.description?.trim() || (bangla ? name + ' অনলাইনে কিনুন।' : 'Buy ' + name + ' online from this store.'), SEO_DESCRIPTION_MAX
        )
    };
};

export const buildProductSeoPreview = ({ product = {}, shop = {}, imageUrl, originalSlug } = {}) => {
    const host = getVerifiedCustomDomainHost(shop) ||
        (shop.subdomain && shop.platformDomain ? `${shop.subdomain}.${shop.platformDomain}` : '');
    const editing = originalSlug !== undefined;
    const savedSlug = editing && (!product.slug || product.slug === originalSlug);
    const slug = savedSlug ? originalSlug : editing ? product.slug.toLowerCase() : slugifyForSeo(product.slug || product.title);
    const path = slug && !productSeoErrors(product, { originalSlug }).slug ? `/products/${encodeURIComponent(slug)}` : '';
    const url = path && host ? `https://${host}${path}` : path;
    const listing = { ...product, seo: { title: product.seo?.title?.trim(), description: product.seo?.description?.trim() } };
    const branding = resolveStorefrontPageTitle({ shop, pageTitle: getProductSeoTitle(listing), host, subdomain: shop.subdomain });
    const title = truncateMetaTitle(branding.fullTitle);
    const titleRoom = Math.max(0, SEO_TITLE_MAX - branding.shopName.length - 3 -
        (branding.fullTitle.endsWith(' | Scaleup') ? ' | Scaleup'.length : 0));
    const indexing = product.publicationStatus === 'scheduled' ? 'Hidden until scheduled publication'
        : product.status !== 'Published' ? 'Hidden while unpublished'
        : product.isActive === false ? 'Published but hidden from shoppers'
        : shop.theme?.seo?.searchEngineVisibility === false ? 'Search visibility disabled for this store'
        : shop.theme?.seo?.searchEngineVisibility === true ? 'Eligible on the live store after publishing'
        : 'Check store visibility after publication';
    return {
        title, titleRoom, shortened: title.endsWith('…') && title !== branding.fullTitle,
        description: getProductSeoDescription(listing, shop),
        url: url || 'URL assigned on save',
        canonical: host && url && savedSlug ? url : 'Confirmed on save',
        indexing,
        source: {
            title: listing.seo.title ? 'SEO title' : 'Product title',
            description: listing.seo.description ? 'SEO description' : product.description?.trim() ? 'Product description' : 'Fallback'
        },
        socialImage: imageUrl ? { url: imageUrl, alt: product.imageAltText || product.title } : undefined,
        openGraph: { siteName: branding.shopName }
    };
};

export const buildStoreSeoPreview = ({ theme = {}, shopName = 'Your Store', searchAliases = [], subdomain = 'your-store', domain = '', catalogSummary = {} } = {}) => {
    const resolved = resolveHomepageSeo({
        seo: theme.seo || {},
        shopIdentity: {
            shopName,
            searchAliases,
            subdomain,
            primaryCategory: theme.seo?.primaryCategory,
            language: theme.seo?.language || 'en-BD'
        },
        storefrontContent: {
            heroTitle: theme.hero?.bannerSlides?.[0]?.title || theme.hero?.title,
            heroDescription: theme.hero?.bannerSlides?.[0]?.subtitle || theme.hero?.subtitle,
            logoUrl: theme.logoUrl,
            fallbackSocialImage: theme.logoUrl || theme.hero?.bannerSlides?.[0]?.desktopImage || theme.hero?.imageUrl
        },
        catalogSummary,
        domain: {
            canonicalUrl: domain
                ? `https://${String(domain).replace(/^https?:\/\//, '').replace(/\/$/, '')}/`
                : `https://${subdomain || 'your-store'}.scaleup.codes/`
        },
        indexing: { vendorVisible: theme.seo?.searchEngineVisibility !== false }
    });
    return buildSeoPreviewModel(resolved);
};

const scoreFromTasks = (tasks = []) => {
    const totalWeight = tasks.reduce((sum, item) => sum + item.weight, 0) || 1;
    const completeWeight = tasks.filter(item => item.done).reduce((sum, item) => sum + item.weight, 0);
    return Math.round((completeWeight / totalWeight) * 100);
};

export const scoreProductSeo = ({ product = {}, hasImage = false, originalSlug } = {}) => {
    const errors = productSeoErrors(product, { originalSlug });
    const sellingPrice = Number(product.pricing?.sellingPrice || product.price || product.sellingPrice || 0);
    const validStock = value => value != null && String(value).trim() !== '' &&
        Number.isSafeInteger(Number(value)) && Number(value) >= 0;
    const stockKnown = [product.stock, product.simpleStock, product.defaultStock].some(validStock) ||
        (Array.isArray(product.variants) && product.variants.length > 0 &&
            product.variants.every(variant => validStock(variant?.stock)));
    const slug = slugifyForSeo(product.slug || product.title);
    const seoTitle = cleanSeoText(product.seo?.title?.trim() || product.title);
    const seoDescription = cleanSeoText(product.seo?.description?.trim() || product.shortDescription || product.description);
    const images = Array.isArray(product.images) ? product.images : [];
    const imagePresent = hasImage || Boolean(product.imageUrl || product.thumbnail || images.length > 0);
    const imageAltText = cleanSeoText(product.imageAltText || images.find(image => typeof image === 'object' && image?.alt)?.alt);
    const hasCategoryOrCollection = Boolean(cleanSeoText(product.category)) || (Array.isArray(product.collections) && product.collections.length > 0);
    const tasks = [
        { id: 'title', label: 'Product title added', done: cleanSeoText(product.title).length >= 3 && product.title.trim().length <= PRODUCT_FIELD_LIMITS.productTitle, weight: 12, action: 'Add a clear product title.' },
        { id: 'description', aiSection: 'description', label: 'Description written', done: cleanSeoText(product.description).length >= 20 && product.description.trim().length <= PRODUCT_FIELD_LIMITS.description, weight: 12, action: 'Write a helpful product description.' },
        { id: 'image', label: 'Product image added', done: imagePresent, weight: 12, action: 'Upload at least one clear product image.' },
        { id: 'imageAlt', aiSection: 'imageAlt', label: 'Image alt text added', done: Boolean(imageAltText && !errors.imageAltText), weight: 8, action: errors.imageAltText || 'Describe the product image for search and accessibility.' },
        { id: 'slug', label: 'Clean URL slug', done: Boolean(slug && !errors.slug), weight: 10, action: errors.slug || 'Add a short product URL slug.' },
        { id: 'seoTitle', aiSection: 'seoTitle', label: 'SEO title ready', done: Boolean(seoTitle && !errors.seoTitle), weight: 10, action: errors.seoTitle || 'Add an SEO title or use the product title fallback.' },
        { id: 'seoDescription', aiSection: 'seoDescription', label: 'SEO description ready', done: Boolean(seoDescription && !errors.seoDescription), weight: 10, action: errors.seoDescription || 'Add an SEO description or use the product description fallback.' },
        { id: 'category', label: 'Category or collection assigned', done: hasCategoryOrCollection, weight: 10, action: 'Choose a category or collection.' },
        { id: 'price', label: 'Price exists', done: Number.isFinite(sellingPrice) && sellingPrice > 0, weight: 12, action: 'Set a selling price.' },
        { id: 'stock', label: 'Stock status known', done: stockKnown, weight: 12, action: 'Set stock or variants.' }
    ];

    return {
        errors,
        score: scoreFromTasks(tasks),
        tasks,
        missing: tasks.filter(item => !item.done)
    };
};

export const scoreStoreSeo = ({ theme = {}, shopName = '', searchAliases = [], productCount = 0, customDomain = {}, collectionCount = 0, imageAltCoverage = 0 } = {}) => {
    const seo = theme.seo || {};
    const customDomainConnected = customDomain?.status === 'Verified' &&
        Boolean(customDomain?.domain) &&
        customDomain?.ownershipVerified === true &&
        (customDomain?.routingVerified === true || customDomain?.manuallyVerifiedRouting === true);
    const canonicalUrl = customDomainConnected
        ? `https://${String(customDomain.domain).replace(/^https?:\/\//, '').replace(/\/$/, '')}/`
        : 'https://your-store.scaleup.codes/';
    const resolved = resolveHomepageSeo({
        seo,
        shopIdentity: {
            shopName,
            searchAliases,
            subdomain: 'your-store',
            primaryCategory: seo.primaryCategory,
            language: seo.language || 'en-BD'
        },
        storefrontContent: {
            heroTitle: theme.hero?.bannerSlides?.[0]?.title || theme.hero?.title,
            heroDescription: theme.hero?.bannerSlides?.[0]?.subtitle || theme.hero?.subtitle,
            logoUrl: theme.logoUrl,
            fallbackSocialImage: theme.logoUrl || theme.hero?.bannerSlides?.[0]?.desktopImage || theme.hero?.imageUrl
        },
        domain: { canonicalUrl },
        indexing: { vendorVisible: seo.searchEngineVisibility !== false },
        socialProfiles: {
            facebook: seo.facebookUrl || theme.footer?.facebookUrl,
            instagram: theme.footer?.instagramUrl
        },
        publicContact: {
            email: theme.footer?.contactEmail,
            phone: theme.footer?.contactPhone
        }
    });
    const health = evaluateHomepageSeo(resolved, {
        productCount,
        collectionCount,
        imageAltCoverage,
        googleSiteVerification: seo.googleSiteVerification,
        customDomainConnected,
        h1: theme.hero?.bannerSlides?.[0]?.title || theme.hero?.title,
        internalLinkCount: (theme.navigation || []).filter(item => item?.url && item.url !== '#').length
    });
    return health;
};

// A projection of the existing health/readiness results; it introduces no second score.
export const productContentIssues = ({ health, readiness = [], product = {} }) => {
    const issues = (health?.missing || []).map(item => ({ ...item, label: item.action || item.label }));
    for (const item of readiness.filter(item => !item.done)) {
        if (item.id && !issues.some(issue => issue.id === item.id)) issues.push({ ...item, aiSection: undefined });
    }
    if (!(product.features || []).some(row => row.point && row.reason)) issues.push({ id: 'benefits', label: 'Optional: explain supported buyer benefits', aiSection: 'sellingPoints', optional: true });
    if (!product.seo?.title?.trim() || !product.seo?.description?.trim()) issues.push({ id: 'dedicatedSeo', label: 'Generate a dedicated SEO title and description', aiSection: 'seo', optional: true });
    if ((product.specifications || []).some(row => Boolean(row.title) !== Boolean(row.value))) issues.push({ id: 'specifications', label: 'Complete supported specification rows', aiSection: 'specifications' });
    else if (!(product.specifications || []).some(row => row.title && row.value)) issues.push({ id: 'specifications', label: 'Optional: add verified specifications', aiSection: 'specifications', optional: true });
    if (!(product.comments || []).some(row => row.title && row.value)) issues.push({ id: 'extraNotes', label: 'Optional: add supported shopper notes', aiSection: 'extraNotes', optional: true });
    return issues;
};
