const { existingOrder } = require('../services/billing/orderAccess');
const express = require('express');
const router = express.Router();
const multer = require('multer');
const { trafficLimit } = require('../middlewares/trafficLimit');

// =========================
// Middlewares
// =========================
const { protect } = require('../middlewares/auth');
const { authorize } = require('../middlewares/role');
const { requirePermission } = require('../middlewares/permission');
const { blockVerificationSuspendedShop } = require('../middlewares/vendorVerificationGuard');
const { requireShopFeature } = require('../middlewares/featureGate');
const {
    blockBillingSuspendedShop,
    requireProductLimit,
    requireStaffLimit
} = require('../middlewares/billingGate');
const {
    cloudinary,
    upload,
    brandUpload,
    essentialBrandingUpload
} = require('../config/cloudinary');
const { getShopPlanAccess, buildLimitError } = require('../services/billing/planAccessService');
const { SUBSCRIPTION_EVENTS, emitSubscriptionEvent } = require('../services/billing/subscriptionEvents');
const Product = require('../models/Product');
const { claimProductSubmission, checkProductUpdateScope, getProductSubmission, interruptedUploadMessage, recordInterruptedProductUpload } = require('../services/products/productSubmissionService');
const {
    reserveQuota
} = require('../services/billing/planQuotaReservationService');
const { getUniqueProductImageSources } = require('../services/products/productMediaService');
const { checkPhotoScope, listDraftPhotos, replayDraftPhoto, stageDraftPhoto } = require('../services/products/productDraftPhotos');

// =========================
// Controllers
// =========================

// Product Controllers
const {
    getShopProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    getSingleProduct,
    generateDescription,
    generateProductContent,
    exportProductsCsv,
    bulkUpdateProducts,
    bulkImportProducts,
    getCatalogProducts,
    getCatalogActivity,
    undoCatalogOperation
} = require('../controllers/productController');

// Order Controllers
const {
    getShopOrders,
    cancelOrder,
    updateOrderStatus,
    getDashboardStats,
    getDashboardOverview,
    syncOrderToPathao
} = require('../controllers/orderController');

// User / Customer Controllers
const { setCustomerStatus } = require('../controllers/identityTransitionController');
const {
    getShopCustomers,
    getShopUsers,
    createShopUser,
    updateShopUserPermissions,
    updateShopUser,
    removeShopStaff,
    getStaffSummary
} = require('../controllers/userController');

// Store / Pathao Controllers
const {
    getProductSeoContext,
    setupVendorPathaoStore,
    checkPendingPathaoStore,
    getCities,
    getZones,
    getAreas,
    linkExistingPathaoAccount
} = require('../controllers/storeController');
const {
    configureRedxCourier,
    createCourierShipment,
    createRedxPickupStoreAndConfigure,
    disconnectRedxCourier,
    getCourierSettings,
    getCourierShipmentInfo,
    getRedxPickupStoreList,
    searchRedxAreas,
    setDefaultCourier,
    trackCourierShipment
} = require('../controllers/courierController');

// Email Controllers
const {
    sendEmailToCustomer,
    createCustomerEmailCampaign,
    createProductEmailCampaign,
    listCustomerEmailCampaigns,
    cancelCustomerEmailCampaign,
    getCustomerEmailCampaignRecipients,
    setCustomerMarketingSuppression
} = require('../controllers/emailController');

// Returns / Activity / Notifications
const {
    getReturns,
    getReturnById,
    createReturn,
    updateReturnStatus,
    updateReturnRefund,
    updateReturn,
    deleteReturns
} = require('../controllers/returnController');
const { getAuditLogs } = require('../controllers/auditLogController');
const { getWelcomeDeliveryStatus } = require('../controllers/registrationWelcomeController');
const {
    getNotifications,
    getUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification
} = require('../controllers/notificationController');
const {
    getVendorVerificationStatus,
    submitVendorVerification,
    getVendorVerificationDocument,
    sendVendorPhoneOtp,
    verifyVendorPhoneOtp
} = require('../controllers/vendorVerificationController');
const { otpRateLimiter } = require('../middlewares/otpRateLimiter');
const {
    getAdminDataRequests,
    updateAdminDataRequest
} = require('../controllers/privacyController');
const {
    getVendorOnboarding
} = require('../controllers/onboardingController');
const {
    getBasicStoreSettings,
    updateBasicStoreSettings,
    uploadBasicStoreBrandAsset
} = require('../controllers/basicStoreSettingsController');
const {
    getStoreBranding,
    getStoreBrandingDestinations,
    updateStoreBranding,
    uploadStoreBrandingAsset,
    removeStoreBrandingAsset,
    resetStoreBranding
} = require('../controllers/storeBrandingController');
const {
    getVendorAnnouncements
} = require('../controllers/platformAnnouncementController');

// =========================
// Upload Config
// =========================
const productMediaUploadMiddleware = upload.fields([
    { name: 'images', maxCount: 15 },
    { name: 'videos', maxCount: 2 }
]);
const getUploadedProductMedia = (req) => Object.values(req.files || {}).flat().filter(Boolean);
const cleanupUploadedProductMedia = async (req) => {
    const uploaded = getUploadedProductMedia(req);
    await Promise.all(uploaded.map(file => {
        const publicId = file.public_id || file.filename;
        if (!publicId) return null;
        return cloudinary.uploader.destroy(publicId, {
            resource_type: file.resource_type || (file.mimetype?.startsWith('video/') ? 'video' : 'image')
        }).catch(() => null);
    }));
};
const registerFailedUploadCleanup = (req, res) => {
    if (req.productUploadCleanupRegistered) return;
    req.productUploadCleanupRegistered = true;
    res.once('finish', () => {
        if (res.statusCode >= 400 && !req.productCommitted && !req.productCommitUncertain) cleanupUploadedProductMedia(req).catch(() => {});
    });
};
const productMediaUpload = (req, res, next) => {
    if (res.destroyed) return;
    productMediaUploadMiddleware(req, res, async (err) => {
        if (!err) {
            registerFailedUploadCleanup(req, res);
            return next();
        }
        const interrupted = !req.complete || /^(Unexpected end of (form|file)|Multipart: Boundary not found)$/i.test(err.message);
        if (interrupted) {
            await recordInterruptedProductUpload(req).catch(error => {
                console.error('Could not record interrupted product upload:', error.message);
            });
        }
        await cleanupUploadedProductMedia(req);
        if (res.destroyed) return;
        if (interrupted) return res.status(400).json({ success: false, code: 'PRODUCT_UPLOAD_INTERRUPTED', error: interruptedUploadMessage });
        const planLimit = err.code === 'PLAN_IMAGE_LIMIT';
        if (planLimit && req.planAccess) {
            const limit = req.planAccess.limits.imagesPerProduct;
            const payload = await buildLimitError(req.planAccess, 'imagesPerProduct', req.planImageUploadCount, limit);
            await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.QUOTA_REACHED, {
                req,
                shopId: req.tenantId,
                subscriptionId: req.planAccess.subscription?._id,
                planKey: req.planAccess.planKey,
                affectedResources: ['images'],
                metadata: { resource: 'images', usage: payload.usage, notifyVendor: false }
            });
            return res.status(403).json(payload);
        }
        return res.status(planLimit ? 403 : req.productSubmission && err.code === 'PRODUCT_UPLOAD_FAILED' ? 503 : 400).json({
            success: false,
            code: planLimit ? 'PLAN_LIMIT_REACHED' : err.code === 'PRODUCT_UPLOAD_FAILED' ? 'PRODUCT_UPLOAD_FAILED' : 'INVALID_PRODUCT_MEDIA',
            ...(planLimit && { limitKey: 'imagesPerProduct' }),
            error: err.message || 'Invalid product media.'
        });
    });
};
const parseMultipartArray = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};
const reserveProductImageCapacity = async (req, res, next) => {
    try {
        const uploadedImages = req.files?.images || [];
        if (!uploadedImages.length || !req.params.id) return next();
        const context = req.planAccess || await getShopPlanAccess(req.tenantId);
        req.planAccess = context;
        const limit = context.limits.imagesPerProduct;
        if (limit === null) return next();

        const product = await Product.findOne({
            _id: req.params.id,
            shop_id: req.tenantId,
            isDeleted: false
        }).select('images coverMediaId variants.image').lean();
        if (!product) return next();

        const currentImages = (product.images || []).map(String).filter(Boolean);
        const requestedExisting = req.body.existingImages === undefined
            ? currentImages
            : parseMultipartArray(req.body.existingImages)
                .map(String)
                .filter(image => currentImages.includes(image));
        const removed = new Set(parseMultipartArray(req.body.removedImages).map(String));
        const keptImages = requestedExisting.filter(image => !removed.has(image));
        const baseProduct = {
            images: keptImages,
            coverMediaId: removed.has(String(product.coverMediaId || '')) ? '' : product.coverMediaId,
            variants: (product.variants || []).filter(variant => !removed.has(String(variant.image || '')))
        };
        const baseUsage = getUniqueProductImageSources(baseProduct).length;
        const uploadedSources = getUniqueProductImageSources({
            images: uploadedImages.map(file => file.path)
        });
        const requested = uploadedSources.length;

        try {
            await reserveQuota({
                shopId: req.tenantId,
                resource: `images:${req.params.id}`,
                requested,
                limit,
                getCommittedUsage: async () => baseUsage
            });
        } catch (error) {
            if (error.code !== 'PLAN_LIMIT_REACHED') throw error;
            await cleanupUploadedProductMedia(req);
            const payload = await buildLimitError(context, 'imagesPerProduct', baseUsage, limit);
            await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.QUOTA_REACHED, {
                req,
                shopId: req.tenantId,
                subscriptionId: context.subscription?._id,
                planKey: context.planKey,
                affectedResources: ['images'],
                metadata: { resource: 'images', usage: payload.usage, notifyVendor: false }
            });
            return res.status(403).json(payload);
        }

        return next();
    } catch (error) {
        await cleanupUploadedProductMedia(req);
        return res.status(500).json({
            success: false,
            code: 'IMAGE_QUOTA_CHECK_FAILED',
            error: 'Unable to verify product image capacity.'
        });
    }
};
const attachPlanAccess = async (req, res, next) => {
    try {
        req.planAccess = req.planAccess || await getShopPlanAccess(req.tenantId);
        next();
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'PLAN_ACCESS_FAILED',
            error: error.statusCode ? error.message : 'Unable to verify plan access.'
        });
    }
};
// 500 variants with five 50-character names and 80-character values can
// exceed 1 MiB as UTF-8 JSON. The provider still receives only a sample.
const productAiVariantBytes = 1280 * 1024;
const productAiImageBytes = 5 * 1024 * 1024;
const productAiImageUploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: productAiImageBytes,
        files: 3, fields: 32, fieldSize: productAiVariantBytes, parts: 35, headerPairs: 100
    },
    fileFilter: (req, file, cb) => {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
            return cb(new Error('Unsupported image type'));
        }

        cb(null, true);
    }
}).fields([{ name: 'image', maxCount: 1 }, { name: 'images', maxCount: 3 }]);
const productAiImageUpload = (req, res, next) => {
    const invalid = (errorCode, message) => res.status(400).json({ success: false, configured: true, errorCode, message });
    if (Number(req.headers['content-length']) > 3 * productAiImageBytes + 2 * 1024 * 1024) {
        return invalid('AI_REQUEST_TOO_LARGE', 'Use up to three images of 5 MiB each and no more than 2 MiB of form data.');
    }
    productAiImageUploadMiddleware(req, res, (err) => {
        if (err) {
            if (err.code === 'LIMIT_FILE_SIZE') return invalid('AI_IMAGE_TOO_LARGE', 'Use an image of 5 MiB or smaller for AI suggestions.');
            if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
                return invalid('AI_IMAGE_COUNT', 'Send up to three product images for AI suggestions.');
            }
            if (err.code === 'LIMIT_FIELD_VALUE') {
                return invalid('AI_FIELD_TOO_LARGE', err.field === 'variants'
                    ? 'Variant details exceed the 1,280 KiB AI input limit. Shorten the option names or values.'
                    : 'A product field is too large for AI suggestions. Shorten the product details.');
            }
            if (err.code === 'LIMIT_FIELD_COUNT' || err.code === 'LIMIT_PART_COUNT' || err.code === 'LIMIT_FIELD_KEY') {
                return invalid('AI_INVALID_INPUT', 'Check the number and names of the product fields.');
            }
            return invalid('AI_IMAGE_UNSUPPORTED', 'Use JPG, PNG, or WebP product images for AI suggestions.');
        }
        // Multer has one parser limit. Allow 20 full rows of UTF-8 Bangla
        // text for specifications/notes and retain the smaller scalar cap.
        if (req.is('multipart/form-data')) {
            for (const [key, value] of Object.entries(req.body)) {
                const rows = key === 'specifications' || key === 'comments';
                const limit = key === 'variants' ? productAiVariantBytes : (rows ? 48 : 16) * 1024;
                if (Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value)) > limit) {
                    return invalid('AI_FIELD_TOO_LARGE', rows
                        ? 'Specifications and notes must each be 48 KiB or smaller for AI suggestions.'
                        : 'A product field exceeds its AI input limit. Shorten the product details.');
                }
            }
        }
        next();
    });
};
const productAiLimiter = trafficLimit('productAiLimiter', {
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 30 : 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many AI suggestion requests. Please try again later.'
    }
});
const brandingMutationLimiter = trafficLimit('brandingMutationLimiter', {
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        code: 'BRANDING_RATE_LIMITED',
        message: 'Too many branding changes. Please wait a few minutes and try again.'
    }
});
const setBrandingAssetTarget = target => (req, _res, next) => {
    req.brandingAssetTarget = target;
    next();
};
const uploadEssentialBrandingAsset = (req, res, next) => {
    essentialBrandingUpload.single('asset')(req, res, error => {
        if (!error) return next();
        const tooLarge = error.code === 'LIMIT_FILE_SIZE';
        return res.status(400).json({
            success: false,
            code: tooLarge ? 'BRANDING_ASSET_TOO_LARGE' : 'INVALID_BRANDING_ASSET',
            message: tooLarge
                ? 'This branding image is too large.'
                : 'Use a supported image with valid file contents and dimensions.'
        });
    });
};
const { returnProofUpload, vendorNidUpload } = require('../middlewares/privateUploads');

// ======================================================
// VENDOR ONBOARDING
// ======================================================

router.get(
    '/onboarding',
    protect,
    authorize('VendorAdmin'),
    getVendorOnboarding
);

router.get(
    '/announcements',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    getVendorAnnouncements
);

const aiPreferences = require('../controllers/aiPreferencesController');
const aiContent = require('../controllers/aiMerchantContentController');
const historyAccess = [protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('products')];
router.get('/ai/history', ...historyAccess, aiContent.historyList);
router.post('/ai/history', ...historyAccess, blockBillingSuspendedShop, blockVerificationSuspendedShop, aiContent.historySave);
router.get('/ai/history/:id/review', ...historyAccess, aiContent.historyReview);
router.post('/ai/history/:id/apply', ...historyAccess, aiContent.historyApply);
router.put('/ai/history/:id/feedback', ...historyAccess, aiContent.historyFeedback);
router.delete('/ai/history/:id', ...historyAccess, aiContent.historyDelete);
router.get('/ai/preferences', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('settings'), aiPreferences.get);
router.put('/ai/preferences', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('settings'), blockBillingSuspendedShop, blockVerificationSuspendedShop, aiPreferences.save);

router.get(
    '/basic-store-settings',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    getBasicStoreSettings
);

router.patch(
    '/basic-store-settings',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    updateBasicStoreSettings
);

router.post(
    '/basic-store-settings/brand-asset',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    brandUpload.single('asset'),
    uploadBasicStoreBrandAsset
);

router.get(
    '/store-branding',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    requireShopFeature('basicStoreBranding'),
    getStoreBranding
);

router.get(
    '/store-branding/destinations',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    requireShopFeature('basicStoreBranding'),
    getStoreBrandingDestinations
);

router.patch(
    '/store-branding',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    requireShopFeature('basicStoreBranding'),
    brandingMutationLimiter,
    updateStoreBranding
);

for (const target of ['logo', 'favicon', 'hero']) {
    router.post(
        `/store-branding/${target}`,
        protect,
        authorize('VendorAdmin', 'VendorStaff'),
        requirePermission('settings'),
        requireShopFeature('basicStoreBranding'),
        brandingMutationLimiter,
        setBrandingAssetTarget(target),
        uploadEssentialBrandingAsset,
        uploadStoreBrandingAsset
    );
    router.delete(
        `/store-branding/${target}`,
        protect,
        authorize('VendorAdmin', 'VendorStaff'),
        requirePermission('settings'),
        requireShopFeature('basicStoreBranding'),
        brandingMutationLimiter,
        setBrandingAssetTarget(target),
        removeStoreBrandingAsset
    );
}

router.post(
    '/store-branding/reset',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('settings'),
    requireShopFeature('basicStoreBranding'),
    brandingMutationLimiter,
    resetStoreBranding
);

// ======================================================
// VENDOR VERIFICATION
// ======================================================

router.get(
    '/vendor-verification/status',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    getVendorVerificationStatus
);

router.post(
    '/vendor-verification/submit',
    protect,
    authorize('VendorAdmin'),
    requirePermission('settings'),
    vendorNidUpload,
    submitVendorVerification
);

router.get(
    '/vendor-verification/document/:type',
    protect,
    authorize('VendorAdmin'),
    requirePermission('settings'),
    getVendorVerificationDocument
);

router.post(
    '/vendor-verification/phone/send-otp',
    protect,
    authorize('VendorAdmin'),
    otpRateLimiter,
    sendVendorPhoneOtp
);

router.post(
    '/vendor-verification/phone/verify-otp',
    protect,
    authorize('VendorAdmin'),
    otpRateLimiter,
    verifyVendorPhoneOtp
);

router.get(
    '/privacy/data-requests',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('privacyRequests'),
    getAdminDataRequests
);

router.patch(
    '/privacy/data-requests/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('privacyRequests'),
    updateAdminDataRequest
);

router.post('/privacy/data-requests/:id/export', protect, authorize('VendorAdmin'),
    requirePermission('privacyRequests'), require('../controllers/privacyController').prepareExport);

// ======================================================
// EMAIL ROUTES
// ======================================================

router.get('/registration/welcome-deliveries', protect, authorize('VendorAdmin'),
    requirePermission('notifications'), getWelcomeDeliveryStatus);

router.post(
    '/customers/send-email',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'),
    requireShopFeature('customerSection'),
    sendEmailToCustomer
);

router.post(
    '/customers/email-campaigns',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'),
    requireShopFeature('customerSection'),
    requireShopFeature('emailCampaigns'),
    createCustomerEmailCampaign
);

router.get('/customers/email-campaigns', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'), requireShopFeature('customerSection'), listCustomerEmailCampaigns);
router.post('/customers/email-campaigns/:id/cancel', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'), requireShopFeature('customerSection'),
    requireShopFeature('emailCampaigns'), cancelCustomerEmailCampaign);
router.get('/customers/email-campaigns/:id/recipients', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'), requireShopFeature('customerSection'), getCustomerEmailCampaignRecipients);
router.patch('/customers/:id/marketing-suppression', protect, authorize('VendorAdmin'),
    requirePermission('customers'), requireShopFeature('customerSection'), setCustomerMarketingSuppression);

router.post(
    '/customers/product-email-campaigns',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'),
    requireShopFeature('customerSection'),
    requireShopFeature('emailCampaigns'),
    createProductEmailCampaign
);

// ======================================================
// NOTIFICATIONS
// ======================================================

router.get(
    '/notifications',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('notifications'),
    requireShopFeature('notifications'),
    getNotifications
);

router.get(
    '/notifications/unread-count',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('notifications'),
    requireShopFeature('notifications'),
    getUnreadCount
);

router.patch(
    '/notifications/read-all',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('notifications'),
    requireShopFeature('notifications'),
    markAllNotificationsRead
);

router.patch(
    '/notifications/:id/read',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('notifications'),
    requireShopFeature('notifications'),
    markNotificationRead
);

router.delete(
    '/notifications/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('notifications'),
    requireShopFeature('notifications'),
    deleteNotification
);

// ======================================================
// RETURNS / REFUNDS
// ======================================================

router.get(
    '/returns',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    getReturns
);

router.get('/returns/available/:orderId', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'), existingOrder('return'), require('../controllers/returnController').returnAvailability);

router.get(
    '/returns/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    getReturnById
);

router.post(
    '/returns',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    existingOrder('return'),
    returnProofUpload,
    createReturn
);

router.patch(
    '/returns/:id/status',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    existingOrder('return'),
    updateReturnStatus
);

router.patch(
    '/returns/:id/refund',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    existingOrder('refund'),
    updateReturnRefund
);

router.patch(
    '/returns/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    blockBillingSuspendedShop,
    updateReturn
);

router.delete(
    '/returns',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('returns'),
    blockBillingSuspendedShop,
    deleteReturns
);

// ======================================================
// ACTIVITY LOGS
// ======================================================

router.get(
    '/audit-logs',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('activityLogs'),
    requireShopFeature('activityLogs'),
    getAuditLogs
);

// ======================================================
// PATHAO / STORE SETTINGS
// ======================================================

router.post(
    '/settings/pathao-link',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    linkExistingPathaoAccount
);

router.post(
    '/settings/pathao-store',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    setupVendorPathaoStore
);

router.post(
    '/settings/pathao-store/check',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    checkPendingPathaoStore
);

const deliveryRates = require('../controllers/deliveryRatesController');
router.get('/shipping/rates', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('shipping'), deliveryRates.getRates);
router.put('/shipping/rates', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('shipping'), blockBillingSuspendedShop, blockVerificationSuspendedShop, deliveryRates.saveRates);

router.get(
    '/shipping/couriers',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    getCourierSettings
);

router.post(
    '/shipping/couriers/redx/configure',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    configureRedxCourier
);

router.patch(
    '/shipping/couriers/redx',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    configureRedxCourier
);

router.post(
    '/shipping/couriers/redx/areas/search',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    searchRedxAreas
);

router.get(
    '/shipping/couriers/redx/pickup-stores',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    getRedxPickupStoreList
);

router.post(
    '/shipping/couriers/redx/pickup-store',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    createRedxPickupStoreAndConfigure
);

router.delete(
    '/shipping/couriers/redx',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    disconnectRedxCourier
);

router.post(
    '/shipping/couriers/default',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    blockBillingSuspendedShop,
    setDefaultCourier
);

// Location APIs
router.get(
    '/pathao/cities',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    getCities
);

router.get(
    '/pathao/cities/:cityId/zones',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    getZones
);

router.get(
    '/pathao/zones/:zoneId/areas',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('shipping'),
    getAreas
);

// ======================================================
// AI / UTILITIES
// ======================================================

router.post(
    '/generate-description',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    requireShopFeature('aiProductCreation'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    productAiLimiter,
    generateDescription
);

router.post(
    '/products/ai/content-suggest',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    requireShopFeature('aiProductCreation'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    productAiLimiter,
    productAiImageUpload,
    generateProductContent
);

// ======================================================
// PRODUCT MANAGEMENT
// ======================================================

router.get(
    '/products/seo-context',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    getProductSeoContext
);

router.get(
    '/products',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    getShopProducts
);

router.get('/catalog/activity', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('catalogTools'), requireShopFeature('bulkProductTools'), getCatalogActivity);
router.post('/catalog/activity/:id/undo', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('catalogTools'), requireShopFeature('bulkProductTools'), blockBillingSuspendedShop, blockVerificationSuspendedShop, undoCatalogOperation);

router.get('/catalog/products', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('catalogTools'), requireShopFeature('bulkProductTools'), getCatalogProducts);

router.get(
    '/products/export.csv',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('catalogTools'),
    requireShopFeature('bulkProductTools'),
    exportProductsCsv
);

router.post(
    '/products/bulk-import',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('catalogTools'),
    requireShopFeature('bulkProductTools'),
    blockBillingSuspendedShop,
    async (req, res, next) => {
        try {
            const previous = typeof req.body?.operationId === 'string' && await require('../models/CatalogImport').exists({ shop_id: req.tenantId, operationId: req.body.operationId });
            if (previous || req.body?.mode === 'update' || req.body?.dryRun === true) return next();
            if (req.body?.products?.some?.(row => row?.status === 'Archived')) return next();
            return requireProductLimit((request) => Array.isArray(request.body?.products) ? request.body.products.length : 1)(req, res, next);
        } catch (error) { next(error); }
    },
    blockVerificationSuspendedShop,
    bulkImportProducts
);

router.patch(
    '/products/bulk',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('catalogTools'),
    requireShopFeature('bulkProductTools'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    bulkUpdateProducts
);

router.get('/product-submissions/:key', protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('products'), getProductSubmission);

const draftPhotoAccess = [protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('products'), checkPhotoScope];
const draftPhotoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 + 1, files: 1, fields: 0 } }).single('photo');
router.get('/product-drafts/:draftId/photos', ...draftPhotoAccess, listDraftPhotos);
router.post('/product-drafts/:draftId/photos/:photoKey', ...draftPhotoAccess, blockBillingSuspendedShop, blockVerificationSuspendedShop,
    replayDraftPhoto, (req, res, next) => draftPhotoUpload(req, res, error => {
        if (res.destroyed) return;
        if (!error) return next();
        return res.status(400).json({
            error: error.code === 'LIMIT_FILE_SIZE' ? 'Choose a photo up to 10 MiB.' : 'The photo upload was incomplete. Try this photo again.'
        });
    }), stageDraftPhoto);

router.get(
    '/products/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    getSingleProduct
);

router.post(
    '/products',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    claimProductSubmission,
    blockBillingSuspendedShop,
    requireProductLimit(),
    blockVerificationSuspendedShop,
    productMediaUpload,
    createProduct
);

router.patch(
    '/products/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('products'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    attachPlanAccess,
    productMediaUpload,
    checkProductUpdateScope,
    reserveProductImageCapacity,
    updateProduct
);

router.delete(
    '/products/:id',
    protect,
    authorize('VendorAdmin'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    deleteProduct
);

// ======================================================
// ORDER MANAGEMENT
// ======================================================

router.get('/orders/:id/forma/:assetId', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'), (req, res) => require('../services/assets/forma').grantHandler(req, res));

router.get(
    '/orders',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    getShopOrders
);

router.patch(
    '/orders/:id/cancel',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    existingOrder('cancellation'),
    blockVerificationSuspendedShop,
    cancelOrder
);

router.patch(
    '/orders/:id/status',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    existingOrder('fulfillment'),
    blockVerificationSuspendedShop,
    updateOrderStatus
);

router.post(
    '/orders/:id/pathao',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    existingOrder('fulfillment'),
    blockVerificationSuspendedShop,
    syncOrderToPathao
);

router.post(
    '/orders/:id/courier',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    existingOrder('fulfillment'),
    blockVerificationSuspendedShop,
    createCourierShipment
);

router.get(
    '/orders/:id/courier/track',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    trackCourierShipment
);

router.get(
    '/orders/:id/courier/info',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('orders'),
    getCourierShipmentInfo
);

// ======================================================
// CUSTOMER MANAGEMENT
// ======================================================

router.get(
    '/customers',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'),
    requireShopFeature('customerSection'),
    getShopCustomers
);

const customerRecords = require('../controllers/customerRecordController');
router.get('/customers/:id/purchases', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('customers'), requirePermission('orders'), requireShopFeature('customerSection'),
    customerRecords.purchases);
router.patch('/customers/:id/label', protect, authorize('VendorAdmin'),
    requirePermission('customers'), requireShopFeature('customerSection'),
    blockVerificationSuspendedShop, customerRecords.updateLabel);

router.patch(
    '/customers/:id/status',
    protect,
    authorize('VendorAdmin'),
    requireShopFeature('customerSection'),
    setCustomerStatus
);

// ======================================================
// USER / STAFF MANAGEMENT
// ======================================================

router.get(
    '/staff/summary',
    protect,
    authorize('VendorAdmin'),
    getStaffSummary
);

router.get(
    '/users',
    protect,
    authorize('VendorAdmin'),
    requireShopFeature('staffAccounts'),
    getShopUsers
);

router.post(
    '/users',
    protect,
    authorize('VendorAdmin'),
    requireShopFeature('staffAccounts'),
    requireStaffLimit,
    createShopUser
);

router.patch(
    '/users/:id/permissions',
    protect,
    authorize('VendorAdmin'),
    requireShopFeature('staffAccounts'),
    updateShopUserPermissions
);

router.patch(
    '/users/:id',
    protect,
    authorize('VendorAdmin'),
    requireShopFeature('staffAccounts'),
    updateShopUser
);

router.delete(
    '/users/:id',
    protect,
    authorize('VendorAdmin'),
    requireShopFeature('staffAccounts'),
    removeShopStaff
);

// ======================================================
// DASHBOARD / ANALYTICS
// ======================================================

router.get(
    '/dashboard-overview',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('overview'),
    getDashboardOverview
);

router.get(
    '/dashboard-stats',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('analytics'),
    requireShopFeature('analytics'),
    getDashboardStats
);

// =========================
// Export Router
// =========================
module.exports = router;
