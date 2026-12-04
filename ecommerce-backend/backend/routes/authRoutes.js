// routes/authRoutes.js

const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();

// =========================
// Middlewares
// =========================
const { optionalAuth, protect } = require('../middlewares/auth');
const { issueCsrfToken } = require('../middlewares/csrf');
const { otpRateLimiter } = require('../middlewares/otpRateLimiter');
const superAdminRegistration = require('../controllers/superAdminRegistration');

// =========================
// Controllers
// =========================
const {
    registerVendor,
    registerCustomer,
    checkSubdomain,
    login,
    logout,
    getMe,
    sendOTP,
    forgotPassword,
    verifyResetOtp,
    resetPassword,
    updatePassword,
    stepUpAuthentication
} = require('../controllers/authController');
const {
    getSupportInvitation,
    acceptSupportInvitation
} = require('../controllers/supportController');

// ======================================================
// AUTH ROUTES
// ======================================================

router.get(
    '/csrf-token',
    issueCsrfToken
);

router.get(
    '/check-subdomain',
    checkSubdomain
);

// Vendor Registration
router.post(
    '/register',
    registerVendor
);

// Customer Registration
router.post(
    '/register-customer',
    registerCustomer
);

// Send OTP
router.post(
    '/send-otp',
    otpRateLimiter,
    sendOTP
);

router.post('/super-admin-registration/verify', superAdminRegistration.inspect);
router.post('/super-admin-registration', superAdminRegistration.register);

// Login
router.post(
    '/login',
    login
);

router.post(
    '/step-up',
    protect,
    rateLimit({
        windowMs: 15 * 60 * 1000,
        max: process.env.NODE_ENV === 'production' ? 8 : 80,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, error: 'Too many authentication attempts. Please try again later.' }
    }),
    stepUpAuthentication
);

router.get(
    '/support-invitations/:token',
    getSupportInvitation
);

router.post(
    '/support-invitations/:token/accept',
    acceptSupportInvitation
);

// Request password reset OTP
router.post(
    '/forgot-password',
    forgotPassword
);

// Verify password reset OTP
router.post(
    '/verify-reset-otp',
    verifyResetOtp
);

// Complete password reset
router.post(
    '/reset-password',
    resetPassword
);

// Authenticated password change
router.put(
    '/update-password',
    protect,
    updatePassword
);

// Logout
router.post(
    '/logout',
    logout
);

// Get Current Logged In User
router.get(
    '/me',
    optionalAuth,
    getMe
);

// =========================
// Export Router
// =========================
module.exports = router;
