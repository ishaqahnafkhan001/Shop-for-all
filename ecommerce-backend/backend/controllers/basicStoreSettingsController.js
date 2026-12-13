const Shop = require('../models/Shop');
const cache = require('../services/cacheService');
const { logAudit } = require('../services/auditLogService');
const { normalizeThemeForShop, buildRevisionFilter } = require('../services/storeBuilder/storeBuilderService');
const { PLATFORM_ROOT_DOMAIN } = require('../utils/domainUtils');
const { cloudinary } = require('../config/cloudinary');

const cleanText = (value, maxLength = 500) => String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/\0/g, '')
    .trim()
    .slice(0, maxLength);

const cleanUrl = (value) => {
    const input = String(value || '').trim();
    if (!input) return '';
    try {
        const url = new URL(input);
        return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
    } catch {
        return '';
    }
};

const booleanValue = value => value === true || value === 'true';
const isValidEmail = value => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const cleanupUploadedAsset = async (file) => {
    const publicId = file?.public_id || file?.filename;
    if (!publicId) return;
    await cloudinary.uploader.destroy(publicId, {
        resource_type: file.resource_type || 'image'
    }).catch(() => null);
};

const serializeBasicSettings = (shop) => ({
    expectedShopId: String(shop._id),
    themeRevision: Number(shop.themeRevision || 0),
    shopName: shop.shopName,
    subdomain: shop.subdomain,
    platformStoreUrl: shop.subdomain
        ? `https://${shop.subdomain}.${PLATFORM_ROOT_DOMAIN}`
        : '',
    logoUrl: shop.theme?.logoUrl || '',
    faviconUrl: shop.theme?.faviconUrl || '',
    contact: {
        label: shop.theme?.footer?.contactLabel || 'Contact store',
        email: shop.theme?.footer?.contactEmail || ''
    },
    socialLinks: {
        facebookUrl: shop.theme?.footer?.facebookUrl || '',
        instagramUrl: shop.theme?.footer?.instagramUrl || '',
        twitterUrl: shop.theme?.footer?.twitterUrl || '',
        youtubeUrl: shop.theme?.footer?.youtubeUrl || '',
        tiktokUrl: shop.theme?.footer?.tiktokUrl || ''
    },
    policies: {
        refund: shop.theme?.policies?.refund || '',
        shipping: shop.theme?.policies?.shipping || '',
        privacy: shop.theme?.policies?.privacy || '',
        terms: shop.theme?.policies?.terms || ''
    },
    checkoutMethods: ['COD']
});

const invalidateBasicSettingsCache = shopId => Promise.all([
    cache.del(`storefront:settings:${shopId}`),
    cache.delPattern(`storefront:bootstrap:${shopId}:*`),
    cache.delPattern(`storefront:*:${shopId}:*`)
]);

exports.getBasicStoreSettings = async (req, res) => {
    try {
        const shop = await Shop.findById(req.tenantId)
            .select('shopName subdomain themeRevision theme.logoUrl theme.faviconUrl theme.footer theme.policies theme.paymentSettings')
            .lean();
        if (!shop) return res.status(404).json({ success: false, error: 'Shop not found.' });
        return res.status(200).json({ success: true, data: serializeBasicSettings(shop) });
    } catch {
        return res.status(500).json({ success: false, error: 'Unable to load store settings.' });
    }
};

// Keep settings and the public version in one conditional write. Reusing
// the complete theme from an older read must never undo a concurrent publish.
const commitSettings = async (shop, updates, body = {}) => {
    const revision = Number(shop.themeRevision || 0);
    if ((body.expectedShopId !== undefined && String(body.expectedShopId) !== String(shop._id)) ||
        (body.themeRevision !== undefined && Number(body.themeRevision) !== revision)) {
        throw Object.assign(new Error('Store settings changed. Reload before saving.'), { statusCode: 409, code: 'THEME_CONFLICT' });
    }
    const result = await Shop.findOneAndUpdate(buildRevisionFilter(shop._id, revision),
        { $set: updates, $inc: { themeRevision: 1 } },
        { returnDocument: 'after', runValidators: true }).select('shopName subdomain theme themeRevision').lean();
    if (!result) throw Object.assign(new Error('Store settings changed. Reload before saving.'), {
        statusCode: 409, code: 'THEME_CONFLICT'
    });
    return result;
};

exports.updateBasicStoreSettings = async (req, res) => {
    try {
        const shop = await Shop.findById(req.tenantId)
            .select('shopName subdomain theme themeRevision searchAliases').lean();
        if (!shop) return res.status(404).json({ success: false, error: 'Shop not found.' });

        const before = serializeBasicSettings(shop);
        const payload = req.body || {};
        const social = payload.socialLinks || {};
        const policies = payload.policies || {};
        if (payload.paymentSettings !== undefined && (payload.paymentSettings?.additionalMethodsEnabled ||
            Object.values(payload.paymentSettings?.providers || {}).some(Boolean))) {
            return res.status(400).json({ success: false, error: 'Customer checkout supports cash on delivery only.' });
        }
        const incomingName = cleanText(payload.shopName ?? shop.shopName, 50);
        if (incomingName.length < 3) {
            return res.status(400).json({
                success: false,
                error: 'Store name must be at least 3 characters.'
            });
        }
        const contactEmail = cleanText(
            payload.contact?.email ?? shop.theme?.footer?.contactEmail,
            160
        );
        if (!isValidEmail(contactEmail)) {
            return res.status(400).json({
                success: false,
                error: 'Enter a valid store contact email.'
            });
        }

        const mergedTheme = {
            ...(shop.theme?.toObject ? shop.theme.toObject() : shop.theme || {}),
            logoUrl: payload.logoUrl === undefined ? shop.theme?.logoUrl : cleanUrl(payload.logoUrl),
            faviconUrl: payload.faviconUrl === undefined ? shop.theme?.faviconUrl : cleanUrl(payload.faviconUrl),
            footer: {
                ...(shop.theme?.footer?.toObject ? shop.theme.footer.toObject() : shop.theme?.footer || {}),
                contactLabel: cleanText(payload.contact?.label ?? shop.theme?.footer?.contactLabel, 80),
                contactEmail,
                facebookUrl: social.facebookUrl === undefined ? shop.theme?.footer?.facebookUrl : cleanUrl(social.facebookUrl),
                instagramUrl: social.instagramUrl === undefined ? shop.theme?.footer?.instagramUrl : cleanUrl(social.instagramUrl),
                twitterUrl: social.twitterUrl === undefined ? shop.theme?.footer?.twitterUrl : cleanUrl(social.twitterUrl),
                youtubeUrl: social.youtubeUrl === undefined ? shop.theme?.footer?.youtubeUrl : cleanUrl(social.youtubeUrl),
                tiktokUrl: social.tiktokUrl === undefined ? shop.theme?.footer?.tiktokUrl : cleanUrl(social.tiktokUrl)
            },
            policies: {
                ...(shop.theme?.policies?.toObject ? shop.theme.policies.toObject() : shop.theme?.policies || {}),
                refund: policies.refund === undefined ? shop.theme?.policies?.refund : cleanText(policies.refund, 20000),
                shipping: policies.shipping === undefined ? shop.theme?.policies?.shipping : cleanText(policies.shipping, 20000),
                privacy: policies.privacy === undefined ? shop.theme?.policies?.privacy : cleanText(policies.privacy, 20000),
                terms: policies.terms === undefined ? shop.theme?.policies?.terms : cleanText(policies.terms, 20000)
            },
            // Preserve the historical theme. Payment eligibility is server-controlled.
            paymentSettings: shop.theme?.paymentSettings?.toObject?.() ?? shop.theme?.paymentSettings
        };

        const updated = await commitSettings(shop, {
            shopName: incomingName,
            searchAliases: shop.searchAliases || [],
            theme: await normalizeThemeForShop(mergedTheme, { ...shop, shopName: incomingName })
        }, payload);
        await invalidateBasicSettingsCache(shop._id);
        const after = serializeBasicSettings(updated);
        await logAudit({
            req,
            shop_id: shop._id,
            action: 'shop.basic_settings_updated',
            entityType: 'Shop',
            entityId: shop._id,
            entityLabel: updated.shopName,
            before,
            after
        });
        return res.status(200).json({
            success: true,
            message: 'Store settings saved.',
            data: after
        });
    } catch (error) {
        return res.status(error.statusCode || 400).json({
            success: false,
            code: error.code || 'BASIC_SETTINGS_UPDATE_FAILED',
            error: error.message || 'Unable to save store settings.'
        });
    }
};

exports.uploadBasicStoreBrandAsset = async (req, res) => {
    let writeStarted = false;
    try {
        if (!req.file?.path) {
            return res.status(400).json({ success: false, error: 'A logo or icon file is required.' });
        }
        const target = req.body?.target === 'favicon' ? 'faviconUrl' : 'logoUrl';
        const shop = await Shop.findById(req.tenantId).select('shopName subdomain theme themeRevision searchAliases').lean();
        if (!shop) {
            await cleanupUploadedAsset(req.file);
            return res.status(404).json({ success: false, error: 'Shop not found.' });
        }

        const mergedTheme = {
            ...(shop.theme?.toObject ? shop.theme.toObject() : shop.theme || {}),
            [target]: req.file.path
        };
        const theme = await normalizeThemeForShop(mergedTheme, shop);
        writeStarted = true;
        const updated = await commitSettings(shop, { theme }, req.body);
        await invalidateBasicSettingsCache(shop._id);
        await logAudit({
            req,
            shop_id: shop._id,
            action: target === 'faviconUrl' ? 'shop.browser_icon_updated' : 'shop.logo_updated',
            entityType: 'Shop',
            entityId: shop._id,
            entityLabel: shop.shopName,
            metadata: { target }
        });
        return res.status(200).json({
            success: true,
            message: target === 'faviconUrl' ? 'Browser icon updated.' : 'Store logo updated.',
            data: serializeBasicSettings(updated)
        });
    } catch (error) {
        // A lost acknowledgement may already have made this asset public.
        if (!writeStarted || error.code === 'THEME_CONFLICT') await cleanupUploadedAsset(req.file);
        return res.status(error.statusCode || 400).json({
            success: false,
            error: error.message || 'Unable to upload this brand asset.'
        });
    }
};

module.exports.cleanText = cleanText;
module.exports.cleanUrl = cleanUrl;
module.exports.isValidEmail = isValidEmail;
module.exports.serializeBasicSettings = serializeBasicSettings;
