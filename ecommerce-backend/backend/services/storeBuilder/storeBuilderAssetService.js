const StoreBuilderAsset = require('../../models/StoreBuilderAsset');
const StoreBuilderDraft = require('../../models/StoreBuilderDraft');
const StoreBuilderRevision = require('../../models/StoreBuilderRevision');
const Shop = require('../../models/Shop');
const mongoose = require('mongoose');
const { cloudinary } = require('../../config/cloudinary');
const { extractThemeAssetUrls } = require('@scaleup/storefront-theme');

const TEMPORARY_ASSET_TTL_MS = 24 * 60 * 60 * 1000;
const RETIRED_ASSET_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
const CLEANUP_RETRY_MS = 60 * 60 * 1000;
const USABLE_STATUSES = ['temporary', 'active', 'retired'];

// Browsing must not extend the life of an abandoned upload. A draft save
// rechecks the selected URL and reserves the asset against background cleanup.
const listBuilderImages = async ({ shopId, before, search }) => {
    const limit = 24;
    const items = await StoreBuilderAsset.find({
        shop_id: shopId, resourceType: 'image', status: { $in: USABLE_STATUSES },
        ...(before ? { _id: { $lt: before } } : {}),
        ...(search ? { originalName: { $regex: search, $options: 'i' } } : {})
    }).select('url originalName target status width height')
        .sort({ _id: -1 }).limit(limit + 1).lean();
    return {
        images: items.slice(0, limit),
        next: items.length > limit ? String(items[limit - 1]._id) : null
    };
};

const ownedBuilderImages = (shopId, urls) => StoreBuilderAsset.find({
    shop_id: shopId, resourceType: 'image', status: { $in: USABLE_STATUSES }, url: { $in: urls }
}).select('url').lean();

const unavailableAsset = () => Object.assign(new Error('A storefront image is no longer available. Replace it before saving.'), {
    statusCode: 400, code: 'ASSET_UNAVAILABLE'
});

const buildAssetDocument = ({ req, file, target = 'theme' }) => ({
    shop_id: req.tenantId,
    uploadedBy: req.user?._id || req.user?.id || null,
    target: String(target || 'theme').slice(0, 80),
    url: file.secure_url || file.path,
    publicId: file.public_id || file.filename,
    resourceType: file.resource_type || 'image',
    format: file.format || '',
    mimeType: file.mimetype || '',
    originalName: file.originalname || '',
    size: Number(file.size || 0),
    width: Number(file.width || 0),
    height: Number(file.height || 0),
    status: 'temporary',
    expiresAt: new Date(Date.now() + TEMPORARY_ASSET_TTL_MS)
});

const registerTemporaryAsset = async ({ req, file, target }) => {
    if (!file?.path || !(file.public_id || file.filename)) {
        const error = new Error('Invalid uploaded Store Builder asset.');
        error.statusCode = 400;
        error.code = 'INVALID_ASSET';
        throw error;
    }
    try {
        return await StoreBuilderAsset.create(buildAssetDocument({ req, file, target }));
    } catch (error) {
        await cloudinary.uploader.destroy(file.public_id || file.filename, {
            resource_type: file.resource_type || 'image',
            invalidate: true
        }).catch(() => {});
        throw error;
    }
};

const assertThemeAssetOwnership = async ({ shopId, theme }) => {
    const urls = extractThemeAssetUrls(theme);
    const socialAssetId = theme?.seo?.socialImageAssetId;
    if (socialAssetId) {
        if (!mongoose.Types.ObjectId.isValid(socialAssetId)) {
            const error = new Error('The social image asset reference is invalid.');
            error.statusCode = 400;
            error.code = 'INVALID_SOCIAL_IMAGE';
            throw error;
        }
        const socialAsset = await StoreBuilderAsset.findOne({
            _id: socialAssetId,
            shop_id: shopId,
            status: { $in: USABLE_STATUSES }
        }).lean();
        if (!socialAsset) {
            const error = new Error('The social image does not belong to this shop or is no longer available.');
            error.statusCode = 403;
            error.code = 'SOCIAL_IMAGE_NOT_OWNED';
            throw error;
        }
        if (String(socialAsset.url) !== String(theme?.seo?.socialImage || '')) {
            const error = new Error('The social image URL does not match the uploaded asset.');
            error.statusCode = 400;
            error.code = 'INVALID_SOCIAL_IMAGE';
            throw error;
        }
    }

    if (!urls.length) return [];

    const records = await StoreBuilderAsset.find({ url: { $in: urls } }).lean();
    const foreign = records.find(asset => String(asset.shop_id) !== String(shopId));
    if (foreign) {
        const error = new Error('One or more uploaded assets do not belong to this shop.');
        error.statusCode = 403;
        error.code = 'ASSET_NOT_OWNED';
        throw error;
    }

    if (records.some(asset => !USABLE_STATUSES.includes(asset.status))) throw unavailableAsset();

    // Reserve expiring media before a write. The cleanup claim compares the same
    // status and deadline, so a background sweep cannot delete a newly used URL.
    const now = Date.now();
    for (const [status, field] of [['temporary', 'expiresAt'], ['retired', 'cleanupAfter']]) {
        const ids = records.filter(asset => asset.status === status && Number(asset[field]) <= now + CLEANUP_RETRY_MS)
            .map(asset => asset._id);
        if (!ids.length) continue;
        const reserved = await StoreBuilderAsset.updateMany(
            { shop_id: shopId, _id: { $in: ids }, status },
            { $max: { [field]: new Date(now + TEMPORARY_ASSET_TTL_MS) } }
        );
        if (reserved.matchedCount !== ids.length) throw unavailableAsset();
    }
    return records.filter(asset => asset.status === 'temporary');
};

const restoreAssetStates = async ({ shopId, previousStates = [] }) => {
    if (!previousStates.length) return;
    await StoreBuilderAsset.bulkWrite(previousStates.map(asset => ({
        updateOne: {
            filter: { _id: asset._id, shop_id: shopId },
            update: {
                $set: {
                    status: asset.status,
                    expiresAt: asset.expiresAt || null,
                    promotedAt: asset.promotedAt || null,
                    retiredAt: asset.retiredAt || null,
                    cleanupAfter: asset.cleanupAfter || null
                }
            }
        }
    })), { ordered: false });
};

const promotePublishedAssets = async ({ shopId, beforeTheme, afterTheme, session = null }) => {
    const now = new Date();
    const beforeUrls = new Set(extractThemeAssetUrls(beforeTheme));
    const afterUrls = new Set(extractThemeAssetUrls(afterTheme));
    const promotedUrls = [...afterUrls];
    const retiredUrls = [...beforeUrls].filter(url => !afterUrls.has(url));
    const affectedUrls = [...new Set([...promotedUrls, ...retiredUrls])];
    let snapshotQuery = StoreBuilderAsset.find({ shop_id: shopId, url: { $in: affectedUrls } })
        .select('_id url status expiresAt promotedAt retiredAt cleanupAfter')
        .lean();
    if (session) snapshotQuery = snapshotQuery.session(session);
    const previousStates = affectedUrls.length ? await snapshotQuery : [];
    if (previousStates.some(asset => afterUrls.has(asset.url) && !USABLE_STATUSES.includes(asset.status))) throw unavailableAsset();

    try {
        const promotionQuery = promotedUrls.length
            ? StoreBuilderAsset.updateMany(
                { shop_id: shopId, url: { $in: promotedUrls }, status: { $in: ['temporary', 'retired'] } },
                { $set: { status: 'active', promotedAt: now, expiresAt: null, retiredAt: null, cleanupAfter: null } }
            )
            : null;
        const retirementQuery = retiredUrls.length
            ? StoreBuilderAsset.updateMany(
                { shop_id: shopId, url: { $in: retiredUrls }, status: 'active' },
                { $set: { status: 'retired', retiredAt: now, cleanupAfter: new Date(now.getTime() + RETIRED_ASSET_GRACE_MS) } }
            )
            : null;
        if (session) {
            promotionQuery?.session(session);
            retirementQuery?.session(session);
        }
        // Operations sharing a MongoDB transaction must be sequential.
        if (promotionQuery) await promotionQuery;
        if (retirementQuery) await retirementQuery;
        return { previousStates };
    } catch (error) {
        if (!session) {
            await restoreAssetStates({ shopId, previousStates }).catch(() => {});
        }
        throw error;
    }
};

// The guarded draft write stores assetIds together with its version. A second
// draft update here would invalidate the receipt and could race another editor.
const attachAssetsToDraft = async ({ shopId, draftId, assetIds }) => {
    if (!assetIds.length) return;
    await StoreBuilderAsset.updateMany(
        { _id: { $in: assetIds }, shop_id: shopId, status: 'temporary' },
        { $set: { draftId } }
    );
};

const destroyAsset = async (asset) => {
    await cloudinary.uploader.destroy(asset.publicId, {
        resource_type: asset.resourceType || 'image',
        invalidate: true
    });
    await StoreBuilderAsset.updateOne({ _id: asset._id, shop_id: asset.shop_id, status: 'deleting' }, {
        $set: { status: 'deleted', expiresAt: null, cleanupAfter: null }
    });
};

const deleteTemporaryAsset = async ({ shopId, assetId }) => {
    const asset = await StoreBuilderAsset.findOne({ _id: assetId, shop_id: shopId });
    if (!asset) {
        const error = new Error('Store Builder asset not found.');
        error.statusCode = 404;
        throw error;
    }
    if (asset.status !== 'temporary') {
        const error = new Error('Published assets cannot be deleted from the draft media endpoint.');
        error.statusCode = 409;
        error.code = 'INVALID_ASSET';
        throw error;
    }
    // Older clients issue DELETE before saving the replacement. Only the
    // version-checked draft save may change its URLs, IDs or updatedAt.
    await StoreBuilderAsset.updateOne(
        { _id: asset._id, shop_id: shopId, status: 'temporary' },
        { $max: { expiresAt: new Date(Date.now() + TEMPORARY_ASSET_TTL_MS) } }
    );
};

// Use the same URL extraction as draft and publish, including nested images
// and historical themes that predate explicit media IDs.
const getMediaReferences = async shopId => {
    const [shop, draft, revisions] = await Promise.all([
        Shop.findById(shopId).select('theme branding').lean(),
        StoreBuilderDraft.findOne({ shop_id: shopId }).select('theme assetIds updatedAt').lean(),
        StoreBuilderRevision.find({ shop_id: shopId }).select('theme').lean()
    ]);
    const branding = shop?.branding || {};
    return {
        liveIds: new Set([branding.logoAssetId, branding.faviconAssetId, branding.heroImageAssetId].filter(Boolean).map(String)),
        liveUrls: new Set(extractThemeAssetUrls(shop?.theme)),
        draftIds: new Set((draft?.assetIds || []).map(String)),
        retainedUrls: new Set([
            ...extractThemeAssetUrls(draft?.theme),
            ...revisions.flatMap(revision => extractThemeAssetUrls(revision.theme))
        ]),
        draftId: draft?._id,
        draftUpdatedAt: draft?.updatedAt
    };
};

const cleanupExpiredStoreBuilderAssets = async ({ limit = 100 } = {}) => {
    const now = new Date();
    const candidates = await StoreBuilderAsset.find({
        $or: [
            { status: 'temporary', expiresAt: { $lte: now } },
            { status: { $in: ['retired', 'deleting'] }, cleanupAfter: { $lte: now } }
        ]
    }).sort({ createdAt: 1 }).limit(Math.min(Math.max(Number(limit) || 100, 1), 500)).lean();

    let deleted = 0;
    let skipped = 0;
    let failed = 0;
    const references = new Map();
    for (const asset of candidates) {
        const shopKey = String(asset.shop_id);
        if (!references.has(shopKey)) references.set(shopKey, await getMediaReferences(asset.shop_id));
        const refs = references.get(shopKey);
        const deadline = asset.status === 'temporary' ? 'expiresAt' : 'cleanupAfter';
        const candidate = { _id: asset._id, shop_id: asset.shop_id, status: asset.status, [deadline]: asset[deadline] };
        if (refs.liveIds.has(String(asset._id)) || refs.liveUrls.has(asset.url)) {
            skipped += 1;
            await StoreBuilderAsset.updateOne(candidate, {
                $set: { status: 'active', expiresAt: null, retiredAt: null, cleanupAfter: null }
            });
            continue;
        }
        if (refs.draftIds.has(String(asset._id)) || refs.retainedUrls.has(asset.url)) {
            skipped += 1;
            await StoreBuilderAsset.updateOne(candidate, {
                $set: { [deadline]: new Date(now.getTime() + TEMPORARY_ASSET_TTL_MS) }
            });
            continue;
        }
        // An image detached from a long-lived draft may already be near expiry.
        // Give Undo a full recovery window from the replacement save.
        if (asset.status === 'temporary' && asset.draftId && String(asset.draftId) === String(refs.draftId)
            && Number(refs.draftUpdatedAt) + TEMPORARY_ASSET_TTL_MS > now.getTime()) {
            skipped += 1;
            await StoreBuilderAsset.updateOne(candidate, {
                $set: { draftId: null, expiresAt: new Date(Number(refs.draftUpdatedAt) + TEMPORARY_ASSET_TTL_MS) }
            });
            continue;
        }

        // A save, promotion or another worker can win this race. Only the
        // winner may contact the provider. Retry interrupted deletes in an hour.
        const claimed = await StoreBuilderAsset.updateOne(candidate, {
            $set: { status: 'deleting', expiresAt: null, cleanupAfter: new Date(now.getTime() + CLEANUP_RETRY_MS) }
        });
        if (!claimed.matchedCount) {
            skipped += 1;
            continue;
        }
        try {
            await destroyAsset(asset);
            deleted += 1;
        } catch {
            failed += 1;
        }
    }
    return { scanned: candidates.length, deleted, skipped, failed };
};

module.exports = {
    TEMPORARY_ASSET_TTL_MS,
    RETIRED_ASSET_GRACE_MS,
    listBuilderImages,
    ownedBuilderImages,
    registerTemporaryAsset,
    assertThemeAssetOwnership,
    promotePublishedAssets,
    restoreAssetStates,
    attachAssetsToDraft,
    deleteTemporaryAsset,
    cleanupExpiredStoreBuilderAssets
};
