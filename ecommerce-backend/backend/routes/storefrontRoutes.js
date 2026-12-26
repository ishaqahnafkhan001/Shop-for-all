const { existingOrder } = require('../services/billing/orderAccess');
// storefrontRoutes.js

const express = require('express');
const router = express.Router();
const deliveryRates = require('../controllers/deliveryRatesController');

const { trafficLimit } = require('../middlewares/trafficLimit');

// =========================
// Middlewares
// =========================
const { resolveTenant } = require('../middlewares/tenant');
const { withCheckoutRead } = require('../services/checkout/checkoutWindow');
const { rejectCheckout } = require('../services/checkout/checkoutExecution');

// Release the lookup slot before Express continues into authentication or
// checkout. The existing middleware still verifies each request from storage.
async function resolveCheckoutTenant(req, res, next) {
    let verified = false;
    try {
        await withCheckoutRead(res, () => resolveTenant(req, res, () => { verified = true; }));
    } catch (error) {
        if (!res.destroyed && !res.headersSent) return rejectCheckout(req, res, error);
        return;
    }
    if (verified && !res.destroyed) next();
}
const { protect } = require('../middlewares/auth');
const { otpRateLimiter } = require('../middlewares/otpRateLimiter');
const { returnProofUpload } = require('../middlewares/privateUploads');

// =========================
// Controllers
// =========================

// Store Controllers
const {
    getStoreInfo,
    getStorefrontThemeRevision,
    getStorefrontBootstrap,
    getStorefrontSitemapData,
    getStorefrontSlugRedirect,
    getSingleProduct,
    getBatchProducts,
    getCartRecommendations
} = require('../controllers/storeController');

// Product Controllers
const {
    getShopProducts
} = require('../controllers/productController');

// Order Controllers
const {
    getMyOrders,
    getOrderById,
    createOrder
} = require('../controllers/orderController');
const {
    sendCheckoutOtp,
    verifyCheckoutOtp
} = require('../controllers/checkoutOtpController');

// Review Controllers
const {
    getProductReviews,
    addProductReview
} = require('../controllers/reviewController');

// Public Controllers
const {
    sendTrackedOrderAccessOtp,
    verifyTrackedOrderAccessOtp,
    trackPublicOrder,
    cancelTrackedOrder,
    createTrackedReturnRequest
} = require('../controllers/publicController');
const {
    getCustomerDataRequests,
    createCustomerDataRequest
} = require('../controllers/privacyController');
const {
    getPublicCollections,
    getPublicCollectionBySlug
} = require('../controllers/collectionController');


const publicOrderLookupLimiter = trafficLimit('publicOrderLookupLimiter', {
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 30 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: req => ({ success: false, code: 'ORDER_RATE_LIMITED', requestId: req.id, error: 'Too many order access attempts. Please try again later.' })
});

const publicOrderActionLimiter = trafficLimit('publicOrderActionLimiter', {
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 20 : 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: req => ({ success: false, code: 'ORDER_RATE_LIMITED', requestId: req.id, error: 'Too many order actions. Please try again later.' })
});

// ======================================================
// STORE INFO
// ======================================================

router.get('/:subdomain/shipping/quote', resolveTenant, deliveryRates.quote);
router.get('/:subdomain/shipping/rates', resolveTenant, deliveryRates.getRates);

router.get(
    '/:subdomain/bootstrap',
    resolveTenant,
    getStorefrontBootstrap
);

router.get('/:subdomain/theme-revision', resolveTenant, getStorefrontThemeRevision);

router.get(
    '/:subdomain/info',
    resolveTenant,
    getStoreInfo
);

router.get(
    '/:subdomain/seo/sitemap',
    resolveTenant,
    getStorefrontSitemapData
);

router.get(
    '/:subdomain/seo/redirect/:type/:slug',
    resolveTenant,
    getStorefrontSlugRedirect
);

// ======================================================
// COLLECTION ROUTES
// ======================================================

router.get(
    '/:subdomain/collections',
    resolveTenant,
    getPublicCollections
);

router.get(
    '/:subdomain/collections/:slug',
    resolveTenant,
    getPublicCollectionBySlug
);

// ======================================================
// PRODUCT ROUTES
// ======================================================

router.get(
    '/:subdomain/products',
    resolveTenant,
    getShopProducts
);

router.get(
    '/:subdomain/products/batch',
    resolveTenant,
    getBatchProducts
);

router.get(
    '/:subdomain/recommendations/cart',
    resolveTenant,
    getCartRecommendations
);

router.get(
    '/:subdomain/products/:id',
    resolveTenant,
    getSingleProduct
);

// ======================================================
// REVIEW ROUTES
// ======================================================

router.get(
    '/:subdomain/products/:id/reviews',
    resolveTenant,
    getProductReviews
);

router.post(
    '/:subdomain/products/:id/reviews',
    resolveTenant,
    protect,
    require('../middlewares/role').authorize('Customer'),
    addProductReview
);

// ======================================================
// ORDER ROUTES
// ======================================================

router.post('/:subdomain/forma/proof',
    trafficLimit('artworkProof', {
        max: process.env.NODE_ENV === 'production' ? 12 : 100,
        windowMs: 15 * 60 * 1000,
        standardHeaders: true, legacyHeaders: false,
        message: { error: 'Too many design previews. Keep your draft and try again later.' }
    }),
    resolveTenant, (req, res) => require('../services/assets/forma').proofHandler(req, res));

router.post(
    '/:subdomain/checkout/send-otp',
    resolveTenant,
    otpRateLimiter,
    sendCheckoutOtp
);

router.post(
    '/:subdomain/checkout/verify-otp',
    resolveTenant,
    otpRateLimiter,
    verifyCheckoutOtp
);

const { quoteHandler } = require('../services/checkout/agreement');
const library = require('../services/checkout/shopperLibrary');
router.get('/:subdomain/chapter-pages/:id', resolveTenant, require('../services/assets/chapterPages').readPublished);
const libraryAccess = [resolveTenant, protect, require('../middlewares/role').authorize('Customer')];
router.get('/:subdomain/library/:kind', ...libraryAccess, library.handler);
router.post('/:subdomain/library/:kind', ...libraryAccess, library.handler);
router.post('/:subdomain/selections/check', resolveCheckoutTenant, require('../services/checkout/selections').handler);
router.get('/:subdomain/boxly/windows', resolveCheckoutTenant, require('../services/checkout/selections').windowHandler);
router.post('/:subdomain/checkout/quote', resolveCheckoutTenant, quoteHandler(true));
router.post('/:subdomain/checkout/quote/account', resolveCheckoutTenant, protect, quoteHandler(false));

const discovery = require('../services/checkout/checkoutDiscovery');
router.post('/:subdomain/checkout/recovery/send-otp', resolveTenant, otpRateLimiter, discovery.send);
router.post('/:subdomain/checkout/recovery/verify-otp', resolveTenant, otpRateLimiter, discovery.verify);
router.post('/:subdomain/checkout/recovery', resolveTenant,
    (req, res, next) => req.cookies?.token || req.headers.authorization ? protect(req, res, next) : next(),
    discovery.recent);

router.post(
    '/:subdomain/checkout/status',
    resolveTenant,
    (req, res, next) => req.cookies?.token || req.headers.authorization ? protect(req, res, next) : next(),
    require('../services/checkout/checkoutExecution').checkoutStatus
);

router.post(
    '/:subdomain/orders',
    resolveCheckoutTenant,
    protect,
    createOrder
);

router.get(
    '/:subdomain/my-orders',
    resolveTenant,
    existingOrder('tracking'),
    protect,
    getMyOrders
);

router.get(
    '/:subdomain/my-orders/:orderId',
    resolveTenant,
    existingOrder('tracking'),
    protect,
    getOrderById
);

// ======================================================
// PUBLIC TRACKING
// ======================================================

router.get(
    '/:subdomain/track-order/:orderId',
    resolveTenant,
    existingOrder('tracking'),
    publicOrderLookupLimiter,
    trackPublicOrder
);

router.post(
    '/:subdomain/orders/:orderId/access/send-otp',
    resolveTenant,
    existingOrder('tracking'),
    publicOrderLookupLimiter,
    sendTrackedOrderAccessOtp
);

router.post(
    '/:subdomain/orders/:orderId/access/verify-otp',
    resolveTenant,
    existingOrder('tracking'),
    publicOrderLookupLimiter,
    verifyTrackedOrderAccessOtp
);

router.post(
    '/:subdomain/orders/:orderId/cancel',
    resolveTenant,
    existingOrder('cancellation'),
    publicOrderActionLimiter,
    cancelTrackedOrder
);

router.post(
    '/:subdomain/orders/:orderId/returns',
    resolveTenant,
    existingOrder('return'),
    publicOrderActionLimiter,
    returnProofUpload,
    createTrackedReturnRequest
);

router.get(
    '/:subdomain/privacy/data-requests',
    resolveTenant,
    protect,
    require('../middlewares/role').authorize('Customer'),
    getCustomerDataRequests
);

router.post(
    '/:subdomain/privacy/data-requests',
    resolveTenant,
    protect,
    require('../middlewares/role').authorize('Customer'),
    createCustomerDataRequest
);

// =========================
// Export Router
// =========================
module.exports = router;
