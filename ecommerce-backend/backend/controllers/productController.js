const { prepareImportRow, applyImportRow, previewCatalogRow, previewCounts } = require('../services/products/catalogImport');
const { sendAiOperationError } = require('../services/ai/aiHttpErrors');
const Product = require('../models/Product');
const Order = require('../models/Order');
const PurchaseOrder = require('../models/PurchaseOrder');
const CatalogImport = require('../models/CatalogImport');
const CatalogOperation = require('../models/CatalogOperation');
const { completeProductSubmission } = require('../services/products/productSubmissionService');
const { takeDraftPhotos } = require('../services/products/productDraftPhotos');
const Collection = require('../models/Collection');
const Category = require('../models/Category');
const { permits } = require('../services/identity/access');
const { assertCatalogUndoBalance, openingMovements } = require('../services/inventoryQuantity');
const { createProductSchema, updateProductSchema } = require('../validations/productValidation');
const InventoryLog = require('../models/InventoryLog');
const mongoose = require('mongoose');
const cache = require('../services/cacheService');
const { logAudit } = require('../services/auditLogService');
const { buildPagination } = require('../utils/pagination');
const {
    parseProductPayload,
    resolveVariantImageReferences,
    getUniqueProductImageSources
} = require('../services/products/productMediaService');
const { sanitizePublicProducts } = require('../services/publicProductSerializer');
const { resolveCoverMediaId, assertProductMediaReferences } = require('../services/products/productMediaService');
const {
    generateProductContentSuggestion
} = require('../services/products/productContentAiService');
const {
    slugify,
    getUniqueSlug,
    getCachedCategories,
    invalidateCachedCategories,
    addComputedProductFields,
    buildProductListQuery,
    getProductSort,
    getSummaryProjection
} = require('../services/products/productQueryService');
const { validateBulkUpdates, applyBulkProductUpdates } = require('../services/products/bulkProductUpdates');
const {
    normalizeIncomingVariant,
    buildSimpleVariant,
    snapshotVariantStock,
    applyVariantOperations,
    buildStockAdjustmentLogs,
    expandMatrix,
    normalizeProductOptions
} = require('../services/products/productVariantService');
const { assertVariantSet, updateProductPricing } = require('../services/products/productVariantService');
const {
    normalizeProductPublicationFields,
    enqueueScheduledProductPublication
} = require('../services/products/scheduledProductService');
const {
    enqueueLowStockAlertsForLogs
} = require('../services/inventoryLowStockAlertService');
const { getStorefrontCatalogPage } = require('../services/products/storefrontCatalogService');
const { getStorefrontPreviewCards } = require('../services/products/storefrontPreviewDataService');
const {
    getShopPlanAccess,
    buildFeatureError,
    buildLimitError
} = require('../services/billing/planAccessService');
const {
    getWeeklyAiUsage
} = require('../services/billing/planUsageService');
const {
    beginAiGeneration,
    completeAiGeneration,
    failAiGeneration,
    getReplayResponse
} = require('../services/ai/aiGenerationPolicyService');
const { SUBSCRIPTION_EVENTS, emitSubscriptionEvent } = require('../services/billing/subscriptionEvents');
const {
    admitProducts
} = require('../services/billing/planQuotaReservationService');
const { mergeCategoryDetails, normalizeCategoryKey, publicCategoryMetadata } = require('../services/categories/categoryService');
const { assertHistoricalSlugAvailable, recordSlugRedirect } = require('../services/seo/slugRedirectService');

const ALLOWED_PAGE_SIZES = [10, 20, 25, 50, 100];

const invalidateProductReadCaches = async shopId => {
    invalidateCachedCategories(shopId);
    return Promise.all([
        cache.delPattern(`admin:dashboard-overview:${shopId}:*`),
        cache.delPattern(`storefront:*:${shopId}:*`)
    ]);
};

const normalizePageLimit = (value, fallback = 25) => {
    const requested = parseInt(value, 10);
    if (!Number.isFinite(requested) || requested <= 0) return fallback;
    if (ALLOWED_PAGE_SIZES.includes(requested)) return requested;
    return requested > Math.max(...ALLOWED_PAGE_SIZES)
        ? Math.max(...ALLOWED_PAGE_SIZES)
        : fallback;
};

const normalizeStorefrontPageLimit = (value, fallback = 9) => {
    const requested = parseInt(value, 10);
    if (!Number.isFinite(requested) || requested <= 0) return fallback;
    return Math.min(requested, 48);
};


// ... [KEEP ALL YOUR EXISTING FUNCTIONS HERE: getShopProducts, getSingleProduct, createProduct, updateProduct, deleteProduct] ...

const coverMediaBelongsToProduct = ({ images = [], videos = [], coverMediaId = '' }) => {
    const cover = String(coverMediaId || '').trim();
    if (!cover) return true;
    return [...(images || []), ...(videos || [])].map(item => String(item || '').trim()).includes(cover);
};

const isSchedulingProductPublication = (payload = {}) => (
    payload.publicationStatus === 'scheduled' || Boolean(payload.publishAt)
);

const vendorStaffHasPermission = (req, capability) => permits(req, {
    roles: ['VendorAdmin', 'VendorStaff'], capability, resourceShop: req.tenantId
});
const requireStockPermission = req => {
    if (!vendorStaffHasPermission(req, 'inventoryManage')) {
        throw Object.assign(new Error('Stock changes require inventoryManage permission.'), {
            statusCode: 403, code: 'INVENTORY_PERMISSION_REQUIRED'
        });
    }
};

const ensureProductSchedulePermission = async (req, payload = {}) => {
    if (!isSchedulingProductPublication(payload)) return true;
    return vendorStaffHasPermission(req, 'productsSchedule');
};

const transactionConflict = error => error.code === 112 || error.hasErrorLabel?.('TransientTransactionError');
const retryCatalog = res => res.status(409).json({
    success: false, code: 'CATALOG_RETRY_REQUIRED', error: 'Catalog or capacity changed. Refresh and retry the same operation.'
});

// Retry only the commit on this session. Once a reply is lost, a later
// error cannot prove the first commit failed or make deleting uploads safe.
async function commitProductChange(req, session) {
    for (let attempt = 1; ; attempt++) {
        try {
            await session.commitTransaction();
            req.productCommitted = true;
            req.productCommitUncertain = false;
            return;
        } catch (error) {
            if (!error.hasErrorLabel?.('UnknownTransactionCommitResult') &&
                !['MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoOperationTimeoutError',
                    'MongoServerSelectionError', 'MongoWriteConcernError'].includes(error.name)) throw error;
            req.productCommitUncertain = true;
            if (attempt >= 3) throw error;
        }
    }
}

async function afterProductCommit(label, run) {
    try { await run(); }
    catch (error) { console.error(`Product ${label} failed:`, error.message); }
}

const getPlanContext = async (req) => req.planAccess || getShopPlanAccess(req.tenantId);

const assertProductImageLimit = async (req, productOrCount, previousProduct = null) => {
    const context = await getPlanContext(req);
    const limit = context.limits.imagesPerProduct;
    const imageCount = typeof productOrCount === 'number'
        ? productOrCount
        : getUniqueProductImageSources(productOrCount).length;
    if (limit !== null && Number(imageCount || 0) > Number(limit)) {
        const previous = previousProduct && new Set(getUniqueProductImageSources(previousProduct));
        if (previous && typeof productOrCount !== 'number' && getUniqueProductImageSources(productOrCount).every(source => previous.has(source))) return context;
        const error = new Error('Product image limit reached');
        error.statusCode = 403;
        error.payload = await buildLimitError(context, 'imagesPerProduct', Number(imageCount || 0), limit);
        throw error;
    }
    return context;
};

const assertProductCollectionsOwned = async (shopId, collectionIds, session) => {
    if (!collectionIds) return;
    const unique = [...new Set(collectionIds.map(String))];
    const owned = await Collection.countDocuments({ _id: { $in: unique }, shop_id: shopId }).session(session);
    if (owned !== unique.length) throw Object.assign(new Error('One or more collections are not available in this store.'), { statusCode: 400 });
};

const assertScheduledPublishingPlan = async (req, payload) => {
    if (!isSchedulingProductPublication(payload)) return null;
    const context = await getPlanContext(req);
    return context.features.scheduledProductPublishing
        ? null
        : await buildFeatureError(context, 'scheduledProductPublishing');
};

const sendAiLimitError = async (req, res, error) => {
    const context = await getPlanContext(req);
    const usage = error.usage || await getWeeklyAiUsage({
        shopId: req.tenantId,
        limit: context.limits.aiProductCreationsPerWeek
    });
    const payload = await buildLimitError(
        context,
        'aiProductCreationsPerWeek',
        usage,
        context.limits.aiProductCreationsPerWeek
    );
    await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.QUOTA_REACHED, {
        req,
        shopId: req.tenantId,
        subscriptionId: context.subscription?._id,
        planKey: context.planKey,
        affectedResources: ['aiGeneration'],
        metadata: { resource: 'aiGeneration', usage: payload.usage, notifyVendor: false }
    });
    return res.status(403).json(payload);
};

/**
 * @desc    Generate Product Description via AI (OpenAI)
 * @route   POST /api/admin/products/generate-description
 * @access  Private (Admin)
 */
exports.generateDescription = async (req, res) => {
    let generationState = null;
    try {
        const { title, category } = req.body;

        if (!title) {
            return res.status(400).json({ success: false, error: "Product title is required." });
        }

        generationState = await beginAiGeneration({
            req,
            feature: 'legacy.product_description'
        });
        const suggestion = await generateProductContentSuggestion({
            operation: generationState,
            body: {
                title,
                category,
                requestedSections: JSON.stringify(['description'])
            }
        });
        const payload = {
            success: true,
            description: suggestion.data?.description || '',
            fallback: Boolean(suggestion.fallback),
            meta: suggestion.meta
        };
        const usage = await completeAiGeneration({
            req,
            state: generationState,
            result: payload,
            meta: suggestion.meta
        });
        generationState = null;
        res.set('Deprecation', 'true');
        res.set('Sunset', 'Wed, 31 Dec 2026 23:59:59 GMT');
        res.status(200).json({ ...payload, usage });

    } catch (err) {
        const replay = getReplayResponse(err);
        if (replay) return res.status(200).json({ ...replay, replayed: true });
        await failAiGeneration({ req, state: generationState, error: err });
        if (sendAiOperationError(res, err)) return;
        if (err?.code === 'PLAN_LIMIT_REACHED') return sendAiLimitError(req, res, err);
        if (err?.code === 'AI_REQUEST_IN_PROGRESS') {
            return res.status(409).json({ success: false, code: err.code, error: err.message });
        }
        if (err?.code === 'AI_NOT_CONFIGURED') {
            return res.status(503).json({
                success: false,
                configured: false,
                message: 'AI product suggestions are temporarily unavailable. Please contact support.'
            });
        }
        console.warn('Legacy product AI failure', { requestId: req.id, code: err.code || 'AI_PROVIDER_FAILED' });
        res.status(502).json({ success: false, code: err.code || 'AI_PROVIDER_FAILED', error: 'Failed to generate description. Please try again.' });
    }
};

/**
 * @desc    Generate image-aware product content suggestions via AI
 * @route   POST /api/admin/products/ai/content-suggest
 * @access  Private (VendorAdmin/VendorStaff with products permission)
 */
exports.generateProductContent = async (req, res) => {
    let generationState = null;
    try {
        if (!req.body?.title?.trim() && !req.files?.images?.length && !req.files?.image?.length) {
            return res.status(400).json({
                success: false,
                message: 'Add a product title or photo before generating AI suggestions.'
            });
        }

        generationState = await beginAiGeneration({
            req,
            feature: 'product.content'
        });
        const suggestion = await generateProductContentSuggestion({
            operation: generationState,
            // Use only published storefront branding. The client cannot set
            // its own title budget or send draft shop settings to the writer.
            getSeoShop: () => require('../services/products/productSeoContext').getProductSeoShopContext(req.tenantId),
            body: req.body,
            file: req.files?.image?.[0] || req.file || null,
            files: req.files?.images || []
        });
        const diagnostics = suggestion.imageDiagnostics || {};

        console.info('Product AI request', {
            requestId: req.id,
            shopId: req.tenantId,
            usedImage: Boolean(suggestion.usedImage),
            imageSource: suggestion.imageSource || 'text_only',
            imageCount: suggestion.imageCount || 0,
            mimeType: diagnostics.mimeType || undefined,
            imageSizeBytes: diagnostics.imageSizeBytes || undefined
        });

        const payload = {
            success: true,
            usedImage: suggestion.usedImage,
            imageSource: suggestion.imageSource || 'text_only',
            imageCount: suggestion.imageCount || 0,
            imageAnalysis: suggestion.data?.imageAnalysis || {},
            fallback: Boolean(suggestion.fallback),
            ...(suggestion.errorCode && { errorCode: suggestion.errorCode }),
            data: suggestion.data,
            meta: suggestion.meta
        };
        const usage = await completeAiGeneration({
            req,
            state: generationState,
            result: payload,
            meta: suggestion.meta
        });
        generationState = null;
        res.status(200).json({ ...payload, usage });
    } catch (err) {
        const replay = getReplayResponse(err);
        if (replay) return res.status(200).json({ ...replay, replayed: true });
        await failAiGeneration({ req, state: generationState, error: err });
        if (sendAiOperationError(res, err)) return;
        if (err?.code === 'PLAN_LIMIT_REACHED') return sendAiLimitError(req, res, err);
        if (err?.code === 'AI_REQUEST_IN_PROGRESS') {
            return res.status(409).json({ success: false, code: err.code, message: err.message });
        }
        if (err?.code === 'AI_NOT_CONFIGURED') {
            return res.status(503).json({
                success: false,
                configured: false,
                message: 'AI product suggestions are temporarily unavailable. Please contact support.'
            });
        }

        if (err?.code === 'AI_RESPONSE_PARSE_FAILED') {
            return res.status(200).json({
                success: false,
                configured: true,
                message: 'AI product suggestions could not be generated right now. Please try again.',
                errorCode: 'AI_RESPONSE_PARSE_FAILED'
            });
        }

        if (err?.code === 'AI_PROVIDER_FAILED') {
            const providerMessages = {
                AI_PROVIDER_TIMEOUT: 'AI analysis took longer than expected. Please try again.',
                AI_PROVIDER_RATE_LIMITED: 'AI product suggestions are temporarily busy. Please try again in a few minutes.',
                AI_PROVIDER_AUTH_FAILED: 'AI product suggestions need backend configuration attention. Please contact support.',
                AI_MODEL_NOT_FOUND: 'The configured AI model is unavailable. Please contact support.',
                AI_PROVIDER_UNAVAILABLE: 'AI product suggestions are temporarily unavailable. Please try again later.'
            };
            console.warn('Product content AI provider failure:', {
                requestId: req.id,
                causeCode: err.causeCode,
                providerStatus: err.providerStatus
            });

            return res.status(200).json({
                success: false,
                configured: true,
                message: providerMessages[err.causeCode] || 'AI product suggestions could not be generated right now. Please try again later.',
                errorCode: 'AI_PROVIDER_FAILED',
                providerCode: err.causeCode || 'AI_PROVIDER_ERROR'
            });
        }

        if (err?.code === 'AI_IMAGE_REQUIRED') {
            return res.status(400).json({
                success: false, code: err.code, errorCode: err.code,
                message: 'Select a readable cover photo before generating image alt text.'
            });
        }
        if (err?.code === 'INSUFFICIENT_PRODUCT_CONTEXT') {
            return res.status(200).json({
                success: false,
                configured: true,
                message: 'Add a clearer product image or more product information to generate useful customer benefits.',
                errorCode: 'INSUFFICIENT_PRODUCT_CONTEXT'
            });
        }

        console.error('Product content AI suggestion error:', err.message);
        res.status(200).json({
            success: false,
            configured: true,
            message: 'AI product suggestions could not be generated right now. Please try again later.',
            errorCode: 'AI_PROVIDER_FAILED'
        });
    }
};

// Keep the table and its filtered CSV export on identical status and inventory rules.
const catalogProductFilter = filters => {
    const query = {};
    const search = String(filters.search || '').trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (search) query.$or = ['title', 'category', 'tags', 'variants.sku'].map(field => ({ [field]: { $regex: search, $options: 'i' } }));
    if (filters.category) query.category = String(filters.category);
    if (filters.status === 'Scheduled') query.publicationStatus = 'scheduled';
    else if (filters.status === 'Hidden') Object.assign(query, { status: 'Published', isActive: false });
    else if (filters.status) {
        query.status = String(filters.status);
        if (filters.status === 'Draft') query.publicationStatus = { $ne: 'scheduled' };
    }
    if (['true', 'false'].includes(filters.visibility)) query.$and = [{ isActive: filters.visibility === 'true' }];
    const available = getSummaryProjection(true).totalStock;
    if (filters.stock === 'in') query.$expr = { $gt: [available, 0] };
    if (filters.stock === 'out') query.$expr = { $lte: [available, 0] };
    if (filters.stock === 'low') query.$expr = { $gt: [getSummaryProjection(false).lowStockVariantCount, 0] };
    return query;
};

exports.getCatalogProducts = async (req, res) => {
    try {
        const base = { shop_id: new mongoose.Types.ObjectId(req.tenantId), isDeleted: false };
        const query = { ...base, ...catalogProductFilter(req.query) };
        const summaryFields = getSummaryProjection(false);
        const projection = {
            ...summaryFields, skus: '$variants.sku', availableStock: getSummaryProjection(true).totalStock,
            lowStockVariants: { $map: {
                input: summaryFields.lowStockVariantCount.$size, as: 'variant',
                in: {
                    sku: '$$variant.sku', stock: { $ifNull: ['$$variant.stock', 0] },
                    threshold: { $ifNull: ['$$variant.inventory.lowStockThreshold', '$lowStockThreshold', 5] },
                    label: { $reduce: {
                        input: { $ifNull: ['$$variant.attributes', []] }, initialValue: '',
                        in: { $concat: ['$$value', { $cond: [{ $eq: ['$$value', ''] }, '', ' / '] }, '$$this.name', ': ', '$$this.value'] }
                    } }
                }
            } }
        };
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = 50;
        const sort = req.query.sort === 'price' ? { 'pricing.sellingPrice': 1, _id: 1 } : req.query.sort === 'stock' ? { availableStock: 1, _id: 1 } : { title: 1, _id: 1 };
        const [result, summary] = await Promise.all([
            Product.aggregate([{ $match: query }, { $project: projection }, { $facet: { data: [{ $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit }], count: [{ $count: 'total' }] } }]),
            Product.aggregate([{ $match: base }, { $project: summaryFields }, { $group: { _id: null, total: { $sum: 1 }, published: { $sum: { $cond: [{ $eq: ['$status', 'Published'] }, 1, 0] } }, lowStockVariants: { $sum: '$lowStockVariantCount' }, lowStockProducts: { $sum: { $cond: [{ $gt: ['$lowStockVariantCount', 0] }, 1, 0] } } } }])
        ]);
        res.json({ success: true, data: result[0]?.data || [], pagination: buildPagination({ total: result[0]?.count[0]?.total || 0, page, limit }), summary: summary[0] || { total: 0, published: 0, lowStockProducts: 0, lowStockVariants: 0 } });
    } catch (error) { res.status(500).json({ success: false, error: 'Could not load catalog products' }); }
};

async function getAdminProductPage({ shopId, filters, page, limit }) {
    const query = buildProductListQuery({ shopId, filters, isStorefrontRequest: false });
    const [products, total] = await Promise.all([
        Product.aggregate([
            { $match: query },
            { $sort: getProductSort(filters.sort) },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            { $project: getSummaryProjection(false) }
        ]),
        Product.countDocuments(query)
    ]);
    return { products: products.map(addComputedProductFields), total };
}

exports.getShopProducts = async (req, res) => {
    try {
        const shopId = req.tenantId;
        const shopObjectId = new mongoose.Types.ObjectId(shopId);
        const isStorefrontRequest = !req.user || req.user.role === 'Customer';
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = isStorefrontRequest
            ? normalizeStorefrontPageLimit(req.query.limit, 9)
            : normalizePageLimit(req.query.limit, 25);
        const categoryQuery = {
            shop_id: shopObjectId,
            isDeleted: false,
            ...(isStorefrontRequest ? { isActive: true, status: 'Published' } : {})
        };

        const [catalog, uniqueCategories, categoryMetadata, categoryCounts] = await Promise.all([
            isStorefrontRequest
                ? getStorefrontCatalogPage({ shopId, filters: req.query, page, limit })
                : getAdminProductPage({ shopId, filters: req.query, page, limit }),
            getCachedCategories(shopId, categoryQuery),
            Category.find({ shop_id: shopObjectId }).select('name coverImage.url coverImage.altText +coverImage.publicId updatedAt').lean(),
            Product.aggregate([
                { $match: { ...categoryQuery, category: { $type: 'string', $ne: '' } } },
                { $group: { _id: '$category', productCount: { $sum: 1 } } }
            ])
        ]);

        const { products: pagedProducts, total: effectiveTotal } = catalog;
        const previewProducts = !isStorefrontRequest && req.query.storefrontPreview === 'true'
            ? await getStorefrontPreviewCards({ shopId, productIds: pagedProducts.map(product => product._id) })
            : undefined;

        res.status(200).json({
            success: true,
            data: isStorefrontRequest ? sanitizePublicProducts(pagedProducts) : pagedProducts,
            ...(previewProducts ? { previewProducts } : {}),
            categories: uniqueCategories, // ✨ Send the categories back to the frontend
            categoryDetails: mergeCategoryDetails({
                names: uniqueCategories,
                metadata: isStorefrontRequest ? await publicCategoryMetadata(categoryMetadata, shopId) : categoryMetadata,
                counts: new Map(categoryCounts.map(item => [normalizeCategoryKey(item._id), Number(item.productCount || 0)]))
            }),
            pagination: {
                ...buildPagination({ total: effectiveTotal, page, limit }),
                ...(catalog.pitstop && { pitstop: catalog.pitstop })
            }
        });

    } catch (err) {
        console.error("Get products error:", err);
        res.status(500).json({ success: false, error: "Failed to fetch products" });
    }
};

/**
 * @desc    Get a single product by ID
 * @route   GET /api/admin/products/:id
 * @access  Private (Admin)
 */
exports.getSingleProduct = async (req, res) => {
    try {
        const product = await Product.findOne({
            _id: req.params.id,
            shop_id: req.tenantId,
            isDeleted: false
        });

        if (!product) {
            return res.status(404).json({ success: false, error: "Product not found" });
        }

        res.status(200).json({ success: true, data: product });

    } catch (err) {
        console.error("Get single product error:", err);
        res.status(500).json({ success: false, error: "Failed to fetch product" });
    }
};


/**
 * @desc    Create a new product
 * @route   POST /api/admin/products
 * @access  Private (Admin)
 */
exports.createProduct = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        // ── 1. Extract Cloudinary media URLs ─────────────────────────────────
        let imageUrls = [];
        let videoUrls = [];

        if (req.files?.images) imageUrls = req.files.images.map(f => f.path);
        if (req.files?.videos) videoUrls = req.files.videos.map(f => f.path);

        // ── 2. Parse JSON fields from FormData ────────────────────────────────
        //    When sent as multipart/form-data, JSON objects arrive as strings.
        let parsedBody;
        try {
            parsedBody = parseProductPayload(req.body);
        } catch (parseError) {
            await session.abortTransaction();
            return res.status(400).json({ success: false, error: parseError.message });
        }
        const coverImageIndexInput = parsedBody.coverImageIndex;
        delete parsedBody.coverImageIndex;
        if (parsedBody.draftPhotoIds !== undefined) {
            if (!req.productSubmission || imageUrls.length || parsedBody.images !== undefined) {
                throw Object.assign(new Error('Save staged product photos using the product creation form.'), { statusCode: 400 });
            }
            imageUrls = await takeDraftPhotos(req, parsedBody.draftPhotoIds, session);
            delete parsedBody.draftPhotoIds;
        }
        if (parsedBody.coverMediaId && !coverMediaBelongsToProduct({
            images: imageUrls.length ? imageUrls : (parsedBody.images || []),
            videos: videoUrls.length ? videoUrls : (parsedBody.videos || []),
            coverMediaId: parsedBody.coverMediaId
        })) {
            await session.abortTransaction();
            return res.status(400).json({ success: false, error: 'Cover media must belong to this product.' });
        }

        // ── 3. Merge media into payload ───────────────────────────────────────
        const payload = {
            ...parsedBody,
            ...(imageUrls.length > 0 && { images: imageUrls }),
            ...(videoUrls.length > 0 && { videos: videoUrls }),
            coverMediaId: resolveCoverMediaId({
                images: imageUrls.length ? imageUrls : (parsedBody.images || []),
                videos: videoUrls.length ? videoUrls : (parsedBody.videos || []),
                requestedCover: parsedBody.coverMediaId,
                coverImageIndex: coverImageIndexInput
            })
        };
        await assertProductImageLimit(req, imageUrls.length);
        resolveVariantImageReferences(payload, payload.images || []);

        // ── 4. Validate ───────────────────────────────────────────────────────
        const { error, value } = createProductSchema.validate(payload, { abortEarly: true });
        if (error) {
            await session.abortTransaction();
            return res.status(400).json({ success: false, error: error.details[0].message });
        }
        normalizeProductPublicationFields(value);
        await assertProductCollectionsOwned(req.tenantId, value.collections, session);
        const schedulePlanError = await assertScheduledPublishingPlan(req, value);
        if (schedulePlanError) {
            await session.abortTransaction();
            return res.status(403).json(schedulePlanError);
        }
        if (!(await ensureProductSchedulePermission(req, value))) {
            await session.abortTransaction();
            return res.status(403).json({ success: false, error: 'Missing staff permission: productsSchedule' });
        }

        // ── 5. Expand matrix → flat variants ──────────────────────────────────
        if (value.variantMatrix) {
            value.variants = expandMatrix(value.variantMatrix);
            value.options = value.options || normalizeProductOptions(value.variantMatrix.attributes);
            delete value.variantMatrix;
        } else if (value.variants) {
            value.variants = value.variants.map(normalizeIncomingVariant);
        } else {
            value.variants = [buildSimpleVariant({
                stock: value.simpleStock,
                pricing: value.pricing,
                lowStockThreshold: value.lowStockThreshold
            })];
        }
        assertVariantSet(value.variants, { requireSameDimensions: true });
        if (value.variants.some(variant => variant.stock > 0)) requireStockPermission(req);
        await assertProductMediaReferences({ product: value, uploaded: [...imageUrls, ...videoUrls], shopId: req.tenantId, session });
        await assertProductImageLimit(req, {
            images: value.images || imageUrls,
            coverMediaId: value.coverMediaId,
            variants: value.variants
        });

        value.slug = await getUniqueSlug({
            shopId: req.tenantId,
            requestedSlug: value.slug,
            title: value.title,
            session
        });

        delete value.simpleStock;

        // ── 6. Save ───────────────────────────────────────────────────────────
        await admitProducts({ shopId: req.tenantId, session, rows: [new Product({ ...value, shop_id: req.tenantId })] });
        const [product] = await Product.create([{
            ...value,
            shop_id: req.tenantId
        }], { session });

        const inventoryLogs = openingMovements({ product, userId: req.user._id });

        if (inventoryLogs.length > 0) {
            await InventoryLog.insertMany(inventoryLogs, { session });
        }

        if (Array.isArray(value.collections) && value.collections.length > 0) {
            await Collection.updateMany(
                { _id: { $in: value.collections }, shop_id: req.tenantId },
                { $addToSet: { productIds: product._id } },
                { session }
            );
        }

        await enqueueScheduledProductPublication({ product, shopId: req.tenantId, session });
        await completeProductSubmission(req, product._id, session);
        await commitProductChange(req, session);
        await afterProductCommit('cache invalidation', () => invalidateProductReadCaches(req.tenantId));

        await afterProductCommit('audit', () => logAudit({
            req,
            shop_id: req.tenantId,
            action: 'product.created',
            entityType: 'Product',
            entityId: product._id,
            entityLabel: product.title,
            after: {
                title: product.title,
                status: product.status,
                category: product.category,
                price: product.pricing?.sellingPrice
            }
        }));

        return res.status(201).json({
            success: true,
            message: 'Product created successfully',
            data:    product
        });

    } catch (err) {
        if (session.inTransaction() && !req.productCommitUncertain) await session.abortTransaction();
        if (transactionConflict(err)) return retryCatalog(res);
        if (err?.payload) return res.status(err.statusCode || 403).json(err.payload);
        console.error('Create product error:', err);
        const isDuplicateSlug = err.code === 11000 && err.keyPattern?.slug;

        return res.status(err.statusCode || (isDuplicateSlug ? 409 : 500)).json({
            success: false,
            error: isDuplicateSlug ? 'A product with this slug already exists. Try a different slug.' : (err.statusCode ? err.message : 'Failed to create product'),
            code: err.statusCode ? err.code : undefined
        });
    } finally {
        session.endSession();
    }
};

/**
 * @desc    Update a product (safe partial update)
 * @route   PATCH /api/admin/products/:id
 * @access  Private (Admin)
 */
exports.updateProduct = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const shopId = req.tenantId;
        const uploadedVideoUrls = req.files?.videos?.map(f => f.path).filter(Boolean) || [];
        let parsedBody;
        try {
            parsedBody = parseProductPayload(req.body);
        } catch (parseError) {
            await session.abortTransaction();
            return res.status(400).json({ success: false, error: parseError.message });
        }

        const existingImagesInput = parsedBody.existingImages;
        const directImagesInput = parsedBody.images;
        const removedImagesInput = parsedBody.removedImages;
        const coverImageIndexInput = parsedBody.coverImageIndex;
        const draftPhotoIds = parsedBody.draftPhotoIds;
        if (draftPhotoIds !== undefined && (req.files?.images?.length || directImagesInput !== undefined)) {
            throw Object.assign(new Error('Choose one upload method for the new product photos.'), { statusCode: 400 });
        }
        delete parsedBody.draftPhotoIds;
        delete parsedBody.existingImages;
        delete parsedBody.removedImages;
        delete parsedBody.coverImageIndex;

        if (uploadedVideoUrls.length) parsedBody.videos = uploadedVideoUrls;

        // ── 1. Sanitize attributes in incoming flat variants ──────────────────
        if (parsedBody.variants) {
            parsedBody.variants = parsedBody.variants.map(v => ({
                ...v,
                ...(v.attributes !== undefined ? { attributes: v.attributes.map(a => ({ name: a.name, value: a.value })) } : {})
            }));
        }

        // ── 2. Fetch product ──────────────────────────────────────────────────
        const product = await Product.findOne({
            _id:       req.params.id,
            shop_id:   shopId,
            isDeleted: false
        }).session(session);

        if (!product) throw Object.assign(new Error('Product not found'), { statusCode: 404 });
        const previousSlug = product.slug;
        const previousMedia = product.toObject();
        const previousCollections = (product.collections || []).map(String);

        // Consume the draft rows in the same transaction as the edit. Any
        // rejected save leaves the photos ready for another attempt.
        const uploadedImageUrls = draftPhotoIds !== undefined
            ? await takeDraftPhotos(req, draftPhotoIds, session)
            : req.files?.images?.map(f => f.path).filter(Boolean) || [];
        const hasImageUpdateIntent = existingImagesInput !== undefined || directImagesInput !== undefined ||
            removedImagesInput !== undefined || coverImageIndexInput !== undefined || uploadedImageUrls.length > 0;
        if (hasImageUpdateIntent) {
            const currentImages = Array.isArray(product.images) ? product.images.map(String).filter(Boolean) : [];
            const requestedExistingImages = Array.isArray(existingImagesInput)
                ? existingImagesInput.map(String).filter(Boolean)
                : Array.isArray(directImagesInput) ? directImagesInput.map(String).filter(Boolean) : currentImages;
            if (directImagesInput !== undefined && !Array.isArray(directImagesInput)) throw new Error('Images must be an array.');
            const removedImages = new Set(Array.isArray(removedImagesInput) ? removedImagesInput.map(String).filter(Boolean) : []);
            const keptExistingImages = requestedExistingImages
                .filter(imageUrl => existingImagesInput === undefined || currentImages.includes(imageUrl))
                .filter(imageUrl => !removedImages.has(imageUrl));
            const finalImages = [...new Set([...keptExistingImages, ...uploadedImageUrls])];
            const orderedImages = [...keptExistingImages, ...uploadedImageUrls];
            parsedBody.images = finalImages;
            if (parsedBody.coverMediaId && !coverMediaBelongsToProduct({
                images: finalImages,
                videos: parsedBody.videos || product.videos || [],
                coverMediaId: parsedBody.coverMediaId
            })) {
                await session.abortTransaction();
                return res.status(400).json({ success: false, error: 'Cover media must belong to this product.' });
            }
            parsedBody.coverMediaId = resolveCoverMediaId({
                images: orderedImages,
                videos: parsedBody.videos || product.videos || [],
                requestedCover: parsedBody.coverMediaId || product.coverMediaId,
                coverImageIndex: coverImageIndexInput
            });
            resolveVariantImageReferences(parsedBody, orderedImages);
        } else if (parsedBody.variants) {
            resolveVariantImageReferences(parsedBody, product.images || []);
        }

        if (!hasImageUpdateIntent && parsedBody.coverMediaId !== undefined) {
            if (!coverMediaBelongsToProduct({
                images: product.images || [],
                videos: parsedBody.videos || product.videos || [],
                coverMediaId: parsedBody.coverMediaId
            })) {
                await session.abortTransaction();
                return res.status(400).json({ success: false, error: 'Cover media must belong to this product.' });
            }
            parsedBody.coverMediaId = resolveCoverMediaId({
                images: product.images || [],
                videos: parsedBody.videos || product.videos || [],
                requestedCover: parsedBody.coverMediaId,
                coverImageIndex: coverImageIndexInput
            });
        }

        // ── 3. Validate ───────────────────────────────────────────────────────
        const { error, value } = updateProductSchema.validate(parsedBody, { abortEarly: true });
        if (error) {
            await session.abortTransaction();
            return res.status(400).json({ success: false, error: error.details[0].message });
        }
        normalizeProductPublicationFields(value, product);
        await assertProductCollectionsOwned(shopId, value.collections, session);
        if (value.slug && String(value.slug).toLowerCase() !== String(previousSlug || '').toLowerCase()) {
            await assertHistoricalSlugAvailable({
                shopId,
                resourceType: 'product',
                slug: value.slug,
                resourceId: product._id,
                session
            });
        }
        const schedulePlanError = await assertScheduledPublishingPlan(req, value);
        if (schedulePlanError) {
            await session.abortTransaction();
            return res.status(403).json(schedulePlanError);
        }
        if (!(await ensureProductSchedulePermission(req, value))) {
            await session.abortTransaction();
            return res.status(403).json({ success: false, error: 'Missing staff permission: productsSchedule' });
        }
        const beforeAudit = {
            title: product.title,
            status: product.status,
            category: product.category,
            price: product.pricing?.sellingPrice,
            totalStock: product.variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)
        };

        // ── 4. Snapshot current stock for inventory logging ───────────────────
        const { oldStockById, oldVariantByKey } = snapshotVariantStock(product);

        // ── 5. Update scalar fields ───────────────────────────────────────────
        const SCALAR = [
            'title',
            'slug',
            'description',
            'category',
            'tags',
            'collections',
            'imageAltText',
            'status',
            'publicationStatus',
            'publishAt',
            'publishedAt',
            'seo',
            'sellerFacts',
            'lowStockThreshold',
            'images',
            'coverMediaId',
            'videos',
            'options',
            'features',
            'specifications',
            'comments'
        ];
        for (const field of SCALAR) {
            if (value[field] !== undefined) product[field] = value[field];
        }
        if (
            product.planArchive?.active &&
            value.status !== undefined &&
            value.status !== 'Archived'
        ) {
            product.planArchive.active = false;
            product.planArchive.planKey = '';
            product.planArchive.archivedAt = null;
            product.planArchive.previousStatus = '';
            product.planArchive.previousIsActive = true;
            product.planArchive.reconciliationId = '';
        }
        if (value.publicationStatus !== undefined || value.publishAt !== undefined) {
            product.schedulePlanBlockedAt = null;
            product.schedulePlanBlockedReason = '';
            if (value.publicationStatus === 'scheduled') {
                product.planPausedPublication = {
                    active: false,
                    publishAt: null,
                    pausedAt: null,
                    planKey: ''
                };
            }
        }

        if (value.pricing) {
            updateProductPricing(product, value.pricing);
        }

        applyVariantOperations({ product, value, oldVariantByKey, canRemoveStock: vendorStaffHasPermission(req, 'inventoryManage') });
        if (product.variants.some(v => v.stock > 0 && !oldStockById.has(String(v._id)))) requireStockPermission(req);
        if (value.removeVariants || value.variantMatrix) {
            const retained = new Set(product.variants.map(variant => String(variant._id)));
            const removed = [...oldStockById.keys()].filter(variantId => !retained.has(variantId));
            if (removed.length) {
                const references = { shop_id: shopId, items: { $elemMatch: { productId: product._id, variantId: { $in: removed } } } };
                if (await Order.exists(references).session(session) || await PurchaseOrder.exists(references).session(session)) {
                    throw Object.assign(new Error('An order uses this variant. Set its status to Archived and save the product to stop selling it.'), { statusCode: 409 });
                }
            }
        }
        await assertProductMediaReferences({ product: product.toObject(), previous: previousMedia, uploaded: [...uploadedImageUrls, ...uploadedVideoUrls], shopId, session });
        await assertProductImageLimit(req, product.toObject(), previousMedia);
        await admitProducts({ shopId, session, rows: [product] });
        if (value.collections !== undefined) {
            await Collection.updateMany({ shop_id: shopId, _id: { $in: previousCollections } }, { $pull: { productIds: product._id } }, { session });
            await Collection.updateMany({ shop_id: shopId, _id: { $in: value.collections } }, { $addToSet: { productIds: product._id } }, { session });
        }

        // ── 7. Save ───────────────────────────────────────────────────────────
        await product.save({ session });
        await recordSlugRedirect({
            shopId,
            resourceType: 'product',
            resourceId: product._id,
            oldSlug: previousSlug,
            newSlug: product.slug,
            session
        });

        // ── 8. Batch inventory logs (single insertMany, not N awaits) ─────────
        const logsToInsert = buildStockAdjustmentLogs({
            product,
            oldStockById,
            shopId,
            userId: req.user._id
        });

        if (logsToInsert.length > 0) {
            await InventoryLog.insertMany(logsToInsert, { session });
        }

        await enqueueScheduledProductPublication({ product, shopId, session });
        await commitProductChange(req, session);
        await afterProductCommit('cache invalidation', () => invalidateProductReadCaches(shopId));
        await afterProductCommit('AI history', () =>
            require('../services/ai/aiContentHistoryService').confirmProductSave(shopId, product, req.user._id));
        await afterProductCommit('stock alerts', () => enqueueLowStockAlertsForLogs(logsToInsert));
        await afterProductCommit('audit', () => logAudit({
            req,
            shop_id: shopId,
            action: 'product.updated',
            entityType: 'Product',
            entityId: product._id,
            entityLabel: product.title,
            before: beforeAudit,
            after: {
                title: product.title,
                status: product.status,
                category: product.category,
                price: product.pricing?.sellingPrice,
                totalStock: product.variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)
            }
        }));

        return res.status(200).json({
            success: true,
            message: 'Product updated successfully',
            data:    product
        });

    } catch (err) {
        if (req.productCommitUncertain) {
            return res.status(503).json({
                success: false, code: 'PRODUCT_UPDATE_UNCERTAIN',
                error: 'We could not confirm the save. Refresh the product and check your changes before trying again.'
            });
        }
        if (session.inTransaction()) await session.abortTransaction();
        if (transactionConflict(err)) return retryCatalog(res);
        if (err?.payload) return res.status(err.statusCode || 403).json(err.payload);
        console.error('Update product error:', err);
        return res.status(err.statusCode || 400).json({
            success: false, error: err.message, code: err.statusCode ? err.code : undefined
        });
    } finally {
        session.endSession();
    }
};

/**
 * @desc    Soft delete a product
 * @route   DELETE /api/admin/products/:id
 * @access  Private (Admin)
 */
exports.deleteProduct = async (req, res) => {
    try {
        const product = await Product.findOneAndUpdate(
            {
                _id: req.params.id,
                shop_id: req.tenantId,
                isDeleted: false      // ✅ Prevents double-delete returning false success
            },
            { isDeleted: true },
            { returnDocument: 'after' }
        );

        if (!product) {
            return res.status(404).json({ success: false, error: "Product not found or already deleted" });
        }

        await invalidateProductReadCaches(req.tenantId);

        await logAudit({
            req,
            shop_id: req.tenantId,
            action: 'product.deleted',
            entityType: 'Product',
            entityId: product._id,
            entityLabel: product.title,
            severity: 'warning',
            before: {
                title: product.title,
                status: product.status,
                category: product.category
            }
        });

        const context = await getPlanContext(req);
        await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.USAGE_CHANGED, {
            req,
            shopId: req.tenantId,
            subscriptionId: context.subscription?._id,
            planKey: context.planKey,
            affectedResources: ['products'],
            metadata: { action: 'product_deleted', resource: 'products' }
        });

        res.status(200).json({ success: true, message: "Product deleted successfully" });

    } catch (err) {
        console.error("Delete product error:", err);
        res.status(500).json({ success: false, error: "Failed to delete product" });
    }
};

exports.exportProductsCsv = async (req, res) => {
    try {
        const ids = req.query.ids ? String(req.query.ids).split(',') : [];
        if (ids.some(id => !mongoose.isValidObjectId(id))) return res.status(400).json({ error: 'Invalid export selection' });
        const query = { shop_id: req.tenantId, isDeleted: false, ...(ids.length ? { _id: { $in: ids } } : {}), ...catalogProductFilter(req.query) };
        const products = await Product.find(query).sort({ createdAt: -1 });

        const headers = [
            'id',
            'title',
            'slug',
            'status',
            'category',
            'tags',
            'buyingPrice',
            'sellingPrice',
            'discount',
            'totalStock',
            'lowStockThreshold',
            'seoTitle',
            'seoDescription'
        ];

        const { csvCell } = require('../services/orders/reportExportService');

        const rows = products.map(product => [
            product._id,
            product.title,
            product.slug,
            product.status,
            product.category,
            (product.tags || []).join('|'),
            product.pricing?.buyingPrice,
            product.pricing?.sellingPrice,
            product.pricing?.discount,
            product.totalStock,
            product.lowStockThreshold,
            product.seo?.title,
            product.seo?.description
        ].map(csvCell).join(','));

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="products.csv"');
        res.status(200).send([headers.join(','), ...rows].join('\n'));
    } catch (err) {
        console.error('Export products error:', err);
        res.status(500).json({ success: false, error: 'Failed to export products' });
    }
};

exports.bulkUpdateProducts = async (req, res) => {
    let session;

    try {
        const { productIds, updates: requestedUpdates = {}, dryRun = false } = req.body;
        if (productIds?.length > 500) return res.status(400).json({ error: 'Select up to 500 products per bulk operation.' });

        if (!Array.isArray(productIds) || productIds.length === 0) {
            return res.status(400).json({ success: false, error: 'productIds are required' });
        }
        if (productIds.some(id => !mongoose.isValidObjectId(id))) {
            return res.status(400).json({ success: false, error: 'productIds must contain valid product IDs' });
        }

        const updates = validateBulkUpdates(requestedUpdates);
        session = await mongoose.startSession();
        session.startTransaction();

        const products = await Product.find({
            _id: { $in: productIds },
            shop_id: req.tenantId,
            isDeleted: false
        }).session(session);

        if (req.body.expectedVersions && products.some(product => req.body.expectedVersions[String(product._id)] !== product.updatedAt.toISOString())) throw new Error('A selected product changed. Close this preview and review again.');
        if (req.body.expectedVersions && products.length !== Object.keys(req.body.expectedVersions).length) throw new Error('A selected product is unavailable. Review again.');
        const snapshots = [];
        const preimages = new Map();
        const preview = [];
        const changedProducts = [];
        const reviewPrices = Boolean(updates.pricing) || updates.sellingPricePercent !== undefined || updates.buyingPricePercent !== undefined;
        for (const product of products) {
            const previous = product.toObject();
            applyBulkProductUpdates(product, updates);
            // Scheduled listings stay in Draft until the publishing job runs.
            if (product.publicationStatus === 'scheduled') product.status = 'Draft';
            await product.validate();
            const row = previewCatalogRow(product, previous, { requestedStatus: updates.status, reviewPrices });
            if (row.changed) {
                changedProducts.push(product);
                preimages.set(product, Object.fromEntries(['category', 'status', 'isActive', 'tags', 'pricing', 'lowStockThreshold', 'variants', 'seo', 'publicationStatus', 'publishAt', 'publishedAt', 'schedulePlanBlockedAt', 'schedulePlanBlockedReason'].map(key => [key, previous[key]])));
            }
            if (dryRun) {
                preview.push({ ...row, version: product.updatedAt.toISOString(), before: previous.pricing, after: product.pricing.toObject() });
            }
        }
        await admitProducts({ shopId: req.tenantId, session, rows: changedProducts, preview: dryRun });
        const count = changedProducts.length;
        const unchangedCount = products.length - count;
        if (dryRun || !count) {
            await session.abortTransaction();
            return res.json({ success: true, count, unchangedCount, ...(dryRun && { preview, ...previewCounts(preview) }) });
        }
        for (const product of changedProducts) {
            const before = preimages.get(product);
            await product.save({ session });
            const visibility = updates.isActive ?? before.isActive;
            if (product.isActive !== visibility) {
                await Product.updateOne({ _id: product._id, shop_id: req.tenantId }, { $set: { isActive: visibility } }, { session, timestamps: false });
                product.isActive = visibility;
            }
            snapshots.push({ productId: product._id, before, afterVersion: product.updatedAt });
        }
        await CatalogOperation.create([{ shop_id: req.tenantId, actor: req.user.name || String(req.user._id), count, updates, snapshots }], { session });
        await session.commitTransaction();
        const followUps = await Promise.allSettled([
            invalidateProductReadCaches(req.tenantId),
            ...changedProducts.map(product =>
                require('../services/ai/aiContentHistoryService').confirmProductSave(req.tenantId, product, req.user._id)
            ),
            logAudit({
                req,
                shop_id: req.tenantId,
                action: 'product.bulk_updated',
                entityType: 'Product',
                entityLabel: `${count} products`,
                after: { count, updates },
                metadata: { productIds: changedProducts.map(product => String(product._id)) }
            })
        ]);
        followUps.filter(result => result.status === 'rejected').forEach(result => {
            console.error('Bulk product update follow-up failed:', result.reason);
        });

        res.status(200).json({
            success: true,
            message: `${count} products updated`,
            count, unchangedCount
        });
    } catch (err) {
        if (session?.inTransaction()) await session.abortTransaction();
        if (transactionConflict(err)) return retryCatalog(res);
        console.error('Bulk update products error:', err);
        res.status(err.statusCode || 400).json({ success: false, code: err.code, error: err.message || 'Bulk update failed' });
    } finally {
        if (session) await session.endSession();
    }
};

exports.getCatalogActivity = async (req, res) => {
    try {
        const data = await CatalogOperation.find({ shop_id: req.tenantId }).select('-snapshots').sort({ createdAt: -1 }).limit(50).lean();
        res.json({ success: true, data });
    } catch { res.status(500).json({ error: 'Could not load catalog history' }); }
};

exports.undoCatalogOperation = async (req, res) => {
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const operation = await CatalogOperation.findOne({ _id: req.params.id, shop_id: req.tenantId, undoneAt: null }).session(session);
            if (!operation) throw new Error('Operation unavailable or already undone');
            const restored = [];
            for (const snapshot of operation.snapshots) {
                const product = await Product.findOne({ _id: snapshot.productId, shop_id: req.tenantId, isDeleted: false, updatedAt: snapshot.afterVersion }).session(session);
                if (!product) throw new Error('A product changed after this operation. Nothing was restored.');
                assertCatalogUndoBalance(product, snapshot.before);
                product.set(snapshot.before);
                restored.push({ product, snapshot });
            }
            await admitProducts({ shopId: req.tenantId, session, rows: restored.map(r => r.product) });
            for (const { product, snapshot } of restored) {
                await product.save({ session });
                await Product.updateOne({ _id: product._id, shop_id: req.tenantId }, { $set: { isActive: snapshot.before.isActive } }, { session, timestamps: false });
            }
            operation.undoneAt = new Date();
            await operation.save({ session });
        });
        await Promise.allSettled([invalidateProductReadCaches(req.tenantId), logAudit({ req, shop_id: req.tenantId, action: 'product.catalog_undone', entityType: 'Product', metadata: { operationId: req.params.id } })]);
        res.json({ success: true });
    } catch (error) { res.status(409).json({ error: error.message }); }
    finally { await session.endSession(); }
};

exports.bulkImportProducts = async (req, res) => {
    const { createHash } = require('node:crypto');
    const { products, mode = 'create', dryRun = false, operationId, thresholdScope = 'product', blankPolicy = 'keep' } = req.body;
    if (!['keep', 'clear'].includes(blankPolicy)) return res.status(400).json({ success: false, error: 'Choose whether to keep or clear blank metadata cells.' });
    if (!['product', 'all'].includes(thresholdScope) || !['create', 'update'].includes(mode) || !Array.isArray(products) || !products.length || products.length > 200 || typeof operationId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(operationId) || typeof dryRun !== 'boolean') {
        return res.status(400).json({ success: false, error: 'Choose a mode, operation ID and 1–200 rows.' });
    }
    const fingerprint = createHash('sha256').update(JSON.stringify({
        products, mode, ...(thresholdScope === 'all' && { thresholdScope }), ...(blankPolicy === 'clear' && { blankPolicy })
    })).digest('hex');
    const identity = { shop_id: req.tenantId, operationId };
    let session;
    try {
        const previous = await CatalogImport.findOne(identity).lean();
        if (previous) {
            if (previous.fingerprint !== fingerprint) return res.status(409).json({ success: false, error: 'This import ID was already used for different rows. Upload the file again.' });
            return res.json({ success: true, count: previous.count, unchangedCount: products.length - previous.count, replayed: true });
        }
        let remaining = null;
        if (dryRun && mode === 'create') {
            const context = await getPlanContext(req);
            const limit = context.limits.productCount;
            if (limit != null) {
                const used = await Product.countDocuments({ shop_id: req.tenantId, isDeleted: { $ne: true }, status: { $ne: 'Archived' } });
                remaining = Math.max(0, limit - used);
                const requested = products.filter(row => row?.status !== 'Archived').length;
                if (requested > remaining) return res.status(403).json({ error: `Your plan has ${remaining} remaining product slots. This file requires ${requested}.`, remaining });
            }
        }
        const pricePreview = [];
        const previewRows = [];
        const versions = {};
        session = await mongoose.startSession();
        let count = 0;
        await session.withTransaction(async () => {
            const errors = [];
            const documents = [];
            pricePreview.length = 0;
            previewRows.length = 0;
            const seen = new Set();
            for (let index = 0; index < products.length; index += 1) {
                try {
                    const row = prepareImportRow(products[index], mode);
                    if (mode === 'create' && (row.stock || row.totalStock)) requireStockPermission(req);
                    if (mode === 'update' && seen.has(row.id)) throw new Error('Duplicate product id in this file');
                    seen.add(row.id);
                    let product;
                    if (mode === 'update') {
                        product = await Product.findOne({ _id: row.id, shop_id: req.tenantId, isDeleted: false }).session(session);
                        if (!product) throw new Error('Product not found in this store');
                        const version = product.updatedAt.toISOString();
                        if (dryRun) versions[row.id] = version;
                        else if (req.body.expectedVersions && req.body.expectedVersions[row.id] !== version) throw new Error('Product changed after validation. Validate the file again.');

                    } else {
                        product = new Product({ shop_id: req.tenantId, title: row.title, slug: await getUniqueSlug({ shopId: req.tenantId, requestedSlug: row.slug, title: row.title, session }), description: row.description || 'Imported product. Please update the product description.', category: row.category || 'General', status: row.status || 'Draft', images: row.image ? [row.image] : [], pricing: { buyingPrice: 0, sellingPrice: 0, discount: 0 }, variants: [{ sku: row.sku || '', attributes: [], stock: row.stock ?? row.totalStock ?? 0, isActive: true }], seo: {}, lowStockThreshold: row.lowStockThreshold ?? 5 });
                        await assertProductMediaReferences({ product, shopId: req.tenantId, session });
                        await assertProductImageLimit(req, product);
                        const base = product.slug;
                        let suffix = 2;
                        while (documents.some(doc => doc.slug === product.slug)) product.slug = `${base}-${suffix++}`;
                    }
                    const previous = mode === 'update' ? product.toObject() : null;
                    applyImportRow(product, row, mode, thresholdScope, blankPolicy);
                    await product.validate();
                    const reviewPrices = mode === 'create' || ['sellingPrice', 'discount', 'buyingPrice'].some(key => row[key] !== undefined);
                    const { variants, ...detail } = previewCatalogRow(product, previous, { row: index + 2, reviewPrices });
                    if (dryRun) {
                        previewRows.push(detail);
                        if (reviewPrices || row.lowStockThreshold !== undefined) {
                            pricePreview.push({ row: detail.row, title: product.title, variants });
                        }
                    }
                    if (detail.changed) documents.push(product);
                } catch (error) {
                    if (error.code === 'INVENTORY_PERMISSION_REQUIRED') throw error;
                    errors.push({ row: index + 2, error: error.message });
                }
            }
            if (errors.length) { const error = new Error('Validation failed. No products were saved.'); error.rows = errors; throw error; }
            await admitProducts({ shopId: req.tenantId, session, rows: documents, preview: dryRun });
            count = documents.length;
            if (!dryRun) {
                for (const product of documents) {
                    const visibility = product.isActive;
                    await product.save({ session });
                    if (mode === 'update' && visibility !== product.isActive) await Product.updateOne({ _id: product._id, shop_id: req.tenantId }, { $set: { isActive: visibility } }, { session, timestamps: false });
                }
                if (mode === 'create') {
                    const movements = documents.flatMap(product => openingMovements({ product, userId: req.user._id, importId: operationId }));
                    if (movements.length) await InventoryLog.insertMany(movements, { session });
                }
                await CatalogImport.create([{ ...identity, fingerprint, count, mode }], { session });
            }
        });
        if (!dryRun && count) {
            const results = await Promise.allSettled([invalidateProductReadCaches(req.tenantId), logAudit({ req, shop_id: req.tenantId, action: 'product.catalog_imported', entityType: 'Product', entityLabel: `${count} products`, after: { count, mode }, metadata: { operationId } })]);
            results.filter(result => result.status === 'rejected').forEach(result => console.error('Import follow-up failed:', result.reason));
        }
        return res.json({
            success: true, count, unchangedCount: products.length - count, preview: dryRun,
            ...(dryRun && { previewRows, ...previewCounts(previewRows), pricePreview, remaining, versions })
        });
    } catch (error) {
        // A concurrent submission may have committed the same operation while this request waited.
        const previous = await CatalogImport.findOne(identity).lean().catch(() => null);
        if (previous?.fingerprint === fingerprint) return res.json({ success: true, count: previous.count, unchangedCount: products.length - previous.count, replayed: true });
        if (previous) return res.status(409).json({ success: false, error: 'This import ID was already used for different rows.' });
        if ([403,409].includes(error.statusCode)) return res.status(error.statusCode).json({ success: false, code: error.code, error: error.message });
        return res.status(400).json({ success: false, error: error.rows ? error.message : 'Import failed. No products were saved by this attempt. Retry the same file safely.', errors: error.rows || [] });
    } finally { if (session) await session.endSession(); }
};
