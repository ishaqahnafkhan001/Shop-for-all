const { permits } = require('../services/identity/access');
const {
    PLATFORM_ROLES,
    isPlatformRole
} = require('../config/platformPermissions');

const configuredAge = Number(process.env.PLATFORM_RECENT_AUTH_MAX_AGE_MS);
const RECENT_AUTH_MAX_AGE_MS = Number.isSafeInteger(configuredAge) && configuredAge > 0
    ? Math.max(60 * 1000, configuredAge)
    : 15 * 60 * 1000;

const requirePlatformRole = (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', error: 'Please login first.' });
    }
    if (!isPlatformRole(req.user.role) || !permits(req, { platform: true, roles: PLATFORM_ROLES })) {
        return res.status(403).json({ success: false, code: 'PLATFORM_ACCESS_DENIED', error: 'Platform access denied.' });
    }
    return next();
};

const requirePlatformPermission = (permission) => (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', error: 'Please login first.' });
    }
    if (typeof permission !== 'string' || !permits(req, { roles: PLATFORM_ROLES, platform: true, capability: permission })) {
        return res.status(403).json({
            success: false,
            code: 'PLATFORM_PERMISSION_REQUIRED',
            permission,
            error: `Missing platform permission: ${permission}`
        });
    }
    return next();
};

const requireRecentAuthentication = (req, res, next) => {
    const authTime = req.user?.authTime;
    const age = Date.now() - authTime;
    if (!permits(req, { platform: true, roles: PLATFORM_ROLES, recent: RECENT_AUTH_MAX_AGE_MS }) || !Number.isSafeInteger(authTime) || authTime <= 0 || age < 0 || age > RECENT_AUTH_MAX_AGE_MS) {
        return res.status(403).json({
            success: false,
            code: 'RECENT_AUTH_REQUIRED',
            error: 'Confirm your password before performing this sensitive action.',
            maxAgeSeconds: Math.floor(RECENT_AUTH_MAX_AGE_MS / 1000)
        });
    }
    return next();
};

const requireBilling = requirePlatformPermission('billing.subscriptions.modify');

// Enforce at the mutation boundary even when a caller enters via shop governance.
const authorizePlanChange = (req, res, change) => requirePlatformRole(req, res, () => {
    if (!req.user.accountId || !req.user._id || typeof req.user.role !== 'string'
        || !Number.isSafeInteger(req.platformAuthTime) || req.platformAuthTime !== req.user.authTime) {
        return res.status(403).json({ success: false, code: 'RECENT_AUTH_REQUIRED',
            error: 'Sign in again to change a subscription.' });
    }
    return requireBilling(req, res, () => requireRecentAuthentication(req, res, change));
});

module.exports = {
    authorizePlanChange,
    RECENT_AUTH_MAX_AGE_MS,
    requirePlatformPermission,
    requirePlatformRole,
    requireRecentAuthentication
};
