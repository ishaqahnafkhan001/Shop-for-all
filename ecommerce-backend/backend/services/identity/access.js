'use strict';

const { isPlatformRole, hasPlatformPermission } = require('../../config/platformPermissions');
const { getCurrentSubscriptionForShop, isBillingSuspension } = require('../billing/subscriptionService');
const { resolveSubscriptionAccess } = require('../billing/subscriptionAccessResolver');
const { getDefaultDeadline, isVerificationSuspension } = require('../vendorVerificationService');
const Shop = require('../../models/Shop');
const VendorVerification = require('../../models/VendorVerification');

// Called after the issuer, all links and the current revision vector have been
// checked. Handlers cannot turn a body, query or session claim into a principal.
const bindings = new WeakMap();
function bind(req) {
    const user = req.user;
    if (!user?.accountId || !user._id || user.sessionFormat !== 2) throw Error('No verified identity');
    const tenant = String(req.tenantId || '');
    if (isPlatformRole(user.role) ? (tenant || user.membershipId) :
        (!tenant || !user.membershipId || tenant !== String(user.shopId))) throw Error('Invalid workspace');
    Object.freeze(user.permissions);
    bindings.set(req, { actor: Object.freeze(user), tenant });
}

function current(req) {
    const bound = bindings.get(req);
    return bound && req.user === bound.actor && String(req.tenantId || '') === bound.tenant ? bound.actor : null;
}

function permits(req, { roles, capability, platform, resourceShop, owner, recent } = {}) {
    const actor = current(req);
    if (!actor || !Array.isArray(roles) || !roles.includes(actor.role)) return false;
    if (recent !== undefined && (!Number.isSafeInteger(recent) || !Number.isSafeInteger(actor.authTime) ||
        actor.authTime <= 0 || actor.authTime > Date.now() || Date.now() - actor.authTime > recent)) return false;
    if (isPlatformRole(actor.role)) {
        return platform === true && resourceShop === undefined && owner === undefined &&
            (capability === undefined || hasPlatformPermission(actor.role, capability));
    }
    if (platform || !req.tenantId || (resourceShop !== undefined && String(resourceShop) !== actor.shopId) ||
        (owner !== undefined && String(owner) !== actor.id)) return false;
    if (capability === undefined) return true;
    return actor.role === 'VendorAdmin' || (actor.role === 'VendorStaff' &&
        Object.hasOwn(actor.permissions, capability) && actor.permissions[capability] === true);
}

function operation(req) {
    const mount = String(req.baseUrl || '').toLowerCase();
    const route = typeof req.route?.path === 'string' ? req.route.path : '';
    if (mount === '/api/auth') return 'identity';
    if (mount === '/api/storefront') return 'customer';
    if (mount.startsWith('/api/super-admin') || mount === '/api/support') {
        return route.startsWith('/finance/') ? 'finance' : 'platform';
    }
    if (['/api/admin/billing', '/api/vendor/billing', '/api/admin/support'].includes(mount) ||
        (mount === '/api/admin' && /^\/(vendor-verification|privacy|notifications)(\/|$)/.test(route))) return 'recovery';
    if (mount === '/api/admin' && (/^\/returns(\/|$)/.test(route) ||
        ['/orders/:id/cancel', '/orders/:id/status'].includes(route))) return 'obligation';
    if (['GET', 'HEAD'].includes(req.method)) return 'read';
    return 'operational';
}

function verificationBlocked(shop, record) {
    if (!shop) return true;
    const deadline = new Date(record?.verificationDeadline || shop.verification?.deadline || getDefaultDeadline(shop));
    const approved = String(record?.status || shop.verification?.status).toLowerCase() === 'approved' &&
        shop.verification?.phoneVerified === true;
    return isVerificationSuspension(shop) || (!approved && !(deadline.getTime() >= Date.now()));
}

async function restrict(req) {
    const actor = current(req);
    if (!actor) return 'AUTH_REQUIRED';
    const kind = operation(req);
    if (kind !== 'operational' || !['VendorStaff', 'VendorAdmin'].includes(actor.role)) return null;
    // Read only. Never create an entitlement or normalize a shop to authorize a write.
    const [shop, subscription, record] = await Promise.all([
        Shop.findById(actor.shopId).select('createdAt verification suspensionReason restrictions plan isActive approvalStatus').lean(),
        getCurrentSubscriptionForShop(actor.shopId),
        VendorVerification.findOne({ shop_id: actor.shopId }).select('status verificationDeadline').lean()
    ]);
    if (!shop) return 'SHOP_CONTEXT_REQUIRED';
    if (verificationBlocked(shop, record)) return 'VERIFICATION_REQUIRED';
    if (!subscription || !shop.isActive || shop.approvalStatus === 'Suspended' || isBillingSuspension(shop) ||
        !resolveSubscriptionAccess({ shop, subscription }).isOperational) return 'SUBSCRIPTION_INACTIVE';
    return null;
}

module.exports = { bind, current, permits, operation, restrict, verificationBlocked };
