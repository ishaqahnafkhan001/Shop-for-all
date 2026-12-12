const User = require('../../models/User');
const Shop = require('../../models/Shop');
const Subscription = require('../../models/Subscription');
const { getPlanByIdOrNameOrDefault } = require('../billing/billingPlanService');
const { resolveSubscriptionAccess } = require('../billing/subscriptionAccessResolver');
const { ensureSubscriptionExists } = require('../billing/subscriptionService');
const { computeEffectiveFeatures, getEffectivePlanRef, getPlanFeatures } = require('../shops/featureAccessService');

const { STAFF_PERMISSION_KEYS, DEFAULT_STAFF_PERMISSIONS } = require('../../config/staffPermissions');

const normalizeStaffLimit = (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string' && value.trim().toLowerCase() === 'unlimited') return null;

    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;
    if (numeric < 0) return null;
    return Math.max(0, Math.floor(numeric));
};

const sanitizeStaffPermissions = (input = {}, base = DEFAULT_STAFF_PERMISSIONS) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)
        || Object.entries(input).some(([key, value]) => !STAFF_PERMISSION_KEYS.includes(key) || typeof value !== 'boolean')) {
        throw Object.assign(new Error('Permissions must contain only supported boolean values.'), { statusCode: 400 });
    }
    return STAFF_PERMISSION_KEYS.reduce((acc, key) => {
        acc[key] = Object.prototype.hasOwnProperty.call(input, key) ? input[key] : base[key] === true;
        return acc;
    }, {});
};

const getEffectivePlanForShop = async (shop, subscription) => {
    return getPlanByIdOrNameOrDefault(getEffectivePlanRef(shop, subscription));
};

const getStaffCapacity = async (shopId, session = null) => {
    const shop = await Shop.findById(shopId).session(session)
        .select('shopName plan featureFlags isActive approvalStatus suspensionReason verification')
        .lean();

    if (!shop) {
        const err = new Error('Shop not found');
        err.statusCode = 404;
        throw err;
    }

    const subscription = await ensureSubscriptionExists(shop, { session });
    if (session) {
        // Compete for the same shop write before committing a new seat. A
        // transaction racing a subscription or shop change must retry.
        const options = { session, timestamps: false };
        await Shop.updateOne({ _id: shopId }, { $inc: { __v: 1 } }, options);
        await Subscription.updateOne({ _id: subscription._id }, { $inc: { __v: 1 } }, options);
    }
    const planFeatures = await getPlanFeatures(shop, subscription);
    const usedStaffCount = await User.countDocuments({
        shop_id: shopId, role: 'VendorStaff', status: 'Active'
    }).session(session);
    const access = resolveSubscriptionAccess({ subscription, shop });
    const effectiveFeatures = computeEffectiveFeatures(shop, planFeatures, access);
    const plan = await getEffectivePlanForShop(shop, subscription);
    const staffLimit = normalizeStaffLimit(plan.staffLimit);
    const featureEnabled = Boolean(effectiveFeatures.staffAccounts);
    const remainingStaffSlots = staffLimit === null
        ? null
        : Math.max(staffLimit - usedStaffCount, 0);
    const canAddStaff = featureEnabled && (
        staffLimit === null || usedStaffCount < staffLimit
    );

    let message = '';
    if (!featureEnabled) {
        message = 'Staff accounts are not available on your current plan.';
    } else if (staffLimit === 0) {
        message = 'Your current plan does not include staff accounts.';
    } else if (staffLimit !== null && usedStaffCount >= staffLimit) {
        message = 'You have reached your staff limit for this plan.';
    }

    return {
        staffLimit,
        usedStaffCount,
        remainingStaffSlots,
        canAddStaff,
        featureEnabled,
        planName: plan.name || shop.plan?.name || 'Starter',
        subscriptionStatus: access.subscriptionStatus,
        message
    };
};

module.exports = {
    STAFF_PERMISSION_KEYS,
    DEFAULT_STAFF_PERMISSIONS,
    normalizeStaffLimit,
    sanitizeStaffPermissions,
    getStaffCapacity
};
