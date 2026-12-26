const { blockBillingSuspendedShop } = require('../middlewares/billingGate');
const express = require('express');
const { trafficLimit } = require('../middlewares/trafficLimit');
const router = express.Router();

const { protect } = require('../middlewares/auth');
const { authorize } = require('../middlewares/role');
const { resolveTenant } = require('../middlewares/tenant');
const { blockVerificationSuspendedShop } = require('../middlewares/vendorVerificationGuard');
const { requireShopFeature, requireShopFeatureWhenCustomDomainChanges } = require('../middlewares/featureGate');
const { requirePermission } = require('../middlewares/permission');
const { brandUpload, storeBuilderUpload } = require('../config/cloudinary');
const {
    getStoreBuilderSettings,
    updateStoreBuilderSettings,
    getStoreBuilderSeoBootstrap,
    saveStoreBuilderSeoDraft,
    deleteStoreBuilderSeoDraft,
    publishStoreBuilderSeo,
    suggestStoreSeo,
    getStoreBuilderReviews,
    getStoreBuilderCollections,
    getStoreBuilderCatalog,
    getSectionProducts,
    getStoreBuilderDraft,
    saveStoreBuilderDraft,
    deleteStoreBuilderDraft,
    getStoreBuilderRevisions,
    getStoreBuilderRevision,
    restoreStoreBuilderRevision,
    getStoreBuilderAssets,
    deleteStoreBuilderAsset,
    uploadStoreBuilderLogo,
    uploadStoreBuilderImage,
    getPublicStorefrontSettings
} = require('../controllers/storeBuilderController');
const { checkVendorCustomDomainDns } = require('../controllers/customDomainController');
const { suggestStoreDesign } = require('../controllers/storeDesignController');

const storeBuilderWriteLimiter = trafficLimit('storeBuilderWriteLimiter', {
    windowMs: 5 * 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, code: 'RATE_LIMITED', error: 'Too many Store Builder changes. Please wait a moment.' }
});
// Autosave must never spend the quota for publishing, restoring or DNS checks.
const storeBuilderDraftLimiter = trafficLimit('storeBuilderDraftLimiter', {
    windowMs: 5 * 60 * 1000,
    limit: 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, code: 'RATE_LIMITED', error: 'Draft saving is temporarily limited. Keep this tab open and retry shortly.' }
});
const storeBuilderUploadLimiter = trafficLimit('storeBuilderUploadLimiter', {
    windowMs: 15 * 60 * 1000,
    limit: 80,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, code: 'RATE_LIMITED', error: 'Too many Store Builder uploads. Please try again later.' }
});
const storeBuilderAiLimiter = trafficLimit('storeBuilderAiLimiter', {
    windowMs: 15 * 60 * 1000,
    limit: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, code: 'RATE_LIMITED', error: 'Too many Store Builder AI requests. Please try again later.' }
});

const chapterPages = require('../services/assets/chapterPages');
const chapterAccess = [protect, authorize('VendorAdmin', 'VendorStaff'), requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'), requireShopFeature('advancedStoreDesign')];
router.post('/admin/chapter-pages', ...chapterAccess, blockBillingSuspendedShop, blockVerificationSuspendedShop,
    storeBuilderUploadLimiter, chapterPages.upload);
router.get('/admin/chapter-pages/:id', ...chapterAccess, chapterPages.readPreview);

router.get(
    '/admin',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderSettings
);

router.get(
    '/admin/bootstrap',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderSettings
);

router.get(
    '/admin/seo/bootstrap',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('homepageSeo'),
    getStoreBuilderSeoBootstrap
);

router.put(
    '/admin/seo/draft',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('homepageSeo'),
    blockVerificationSuspendedShop,
    storeBuilderDraftLimiter,
    saveStoreBuilderSeoDraft
);

router.delete(
    '/admin/seo/draft',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('homepageSeo'),
    blockVerificationSuspendedShop,
    storeBuilderWriteLimiter,
    deleteStoreBuilderSeoDraft
);

router.post(
    '/admin/seo/publish',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('homepageSeo'),
    blockVerificationSuspendedShop,
    storeBuilderWriteLimiter,
    publishStoreBuilderSeo
);

router.post(
    '/admin/seo/ai-suggest',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('homepageSeo'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    storeBuilderAiLimiter,
    suggestStoreSeo
);

router.post(
    '/admin/design/ai-suggest',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('aiProductCreation'),
    blockBillingSuspendedShop,
    blockVerificationSuspendedShop,
    storeBuilderAiLimiter,
    suggestStoreDesign
);

router.patch(
    '/admin',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeatureWhenCustomDomainChanges('customDomain'),
    blockVerificationSuspendedShop,
    storeBuilderWriteLimiter,
    updateStoreBuilderSettings
);

router.get(
    '/admin/draft',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderDraft
);

router.put(
    '/admin/draft',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    blockVerificationSuspendedShop,
    storeBuilderDraftLimiter,
    saveStoreBuilderDraft
);

router.delete(
    '/admin/draft',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    blockVerificationSuspendedShop,
    deleteStoreBuilderDraft
);

router.get(
    '/admin/revisions',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderRevisions
);

router.get(
    '/admin/revisions/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderRevision
);

router.post(
    '/admin/revisions/:id/restore',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    blockVerificationSuspendedShop,
    storeBuilderWriteLimiter,
    restoreStoreBuilderRevision
);

router.post(
    '/admin/custom-domain/check',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    requireShopFeature('customDomain'),
    blockVerificationSuspendedShop,
    storeBuilderWriteLimiter,
    checkVendorCustomDomainDns
);

const schedule = require('../controllers/storeBuilderScheduleController');
const scheduleAccess = [
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder')
];
router.get('/admin/schedule', ...scheduleAccess, schedule.read);
router.post('/admin/schedule', ...scheduleAccess, blockVerificationSuspendedShop, storeBuilderWriteLimiter, schedule.create);
router.delete('/admin/schedule/:id', ...scheduleAccess, blockVerificationSuspendedShop, storeBuilderWriteLimiter, schedule.cancel);

router.get(
    '/admin/collections',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderCollections
);

router.get(
    '/admin/catalog',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderCatalog
);

router.get(
    '/admin/section-products',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getSectionProducts
);

router.get(
    '/admin/reviews',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderReviews
);

router.post(
    '/admin/logo',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    blockVerificationSuspendedShop,
    storeBuilderUploadLimiter,
    brandUpload.single('logo'),
    uploadStoreBuilderLogo
);

router.post(
    '/admin/image',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    blockVerificationSuspendedShop,
    storeBuilderUploadLimiter,
    storeBuilderUpload.single('image'),
    uploadStoreBuilderImage
);

router.get(
    '/admin/assets',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    getStoreBuilderAssets
);

router.delete(
    '/admin/assets/:id',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'),
    requireShopFeature('storeBuilder'),
    blockVerificationSuspendedShop,
    deleteStoreBuilderAsset
);

router.get(
    '/storefront/:subdomain',
    resolveTenant,
    getPublicStorefrontSettings
);

module.exports = router;
