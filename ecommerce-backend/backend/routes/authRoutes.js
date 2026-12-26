// routes/authRoutes.js

const express = require('express');
const { trafficLimit } = require('../middlewares/trafficLimit');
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
    trafficLimit('stepUp', {
        windowMs: 15 * 60 * 1000,
        max: process.env.NODE_ENV === 'production' ? 8 : 80,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, error: 'Too many authentication attempts. Please try again later.' }
    }),
    stepUpAuthentication
);

const { inspectStaff, acceptStaff } = require('../services/staff/invitations');
const invitationLimiter = trafficLimit('invitationLimiter', {
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'production' ? 10 : 200,
    standardHeaders: true, legacyHeaders: false,
    message: { success: false, error: 'Too many attempts. Please try again later.' }
});
router.post('/staff-invitations/inspect', invitationLimiter, inspectStaff);
router.post('/staff-invitations/accept', invitationLimiter, acceptStaff);
router.post('/support-invitations/inspect', invitationLimiter, getSupportInvitation);
router.post('/support-invitations/accept', invitationLimiter, acceptSupportInvitation);
// Retire old path proofs without disclosing whether they were ever valid.
router.get('/support-invitations/:token', (_req, res) => res.status(404).json({ error: 'Request a new invitation.' }));

const recoveryLimit = trafficLimit('recoveryLimit', {
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' }
});

// Request password reset OTP
router.post(
    '/forgot-password',
    recoveryLimit,
    forgotPassword
);

// Verify password reset OTP
router.post(
    '/verify-reset-otp',
    recoveryLimit,
    verifyResetOtp
);

// Complete password reset
router.post(
    '/reset-password',
    recoveryLimit,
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
    optionalAuth,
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
router.get('/private-assets/:token', protect, require('../services/assets/privateAssets').serve);

module.exports = router;
