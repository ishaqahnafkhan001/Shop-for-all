const PlatformAnnouncement = require('../models/PlatformAnnouncement');
const Shop = require('../models/Shop');
const Subscription = require('../models/Subscription');
const { resolveSubscriptionAccess } = require('../services/billing/subscriptionAccessResolver');
const { normalizePlanKey, PLAN_ORDER, SUBSCRIPTION_STATUS_REGISTRY } = require('../config/subscriptionPlans');

const isSameId = (a, b) => String(a || '') === String(b || '');

const serializeVendorAnnouncement = (announcement) => ({
    _id: announcement._id,
    title: announcement.title,
    message: announcement.message,
    severity: announcement.severity,
    createdAt: announcement.createdAt,
    publishedAt: announcement.publishedAt,
    expiresAt: announcement.expiresAt
});

const getVendorAnnouncementContext = async (shopId) => {
    if (!shopId) {
        return {
            shop: null,
            isTrial: false,
            activePlanNames: new Set(),
            activePlanIds: new Set(),
            activePlanKeys: new Set(),
            subscriptionStatus: ''
        };
    }

    const [shop, subscription] = await Promise.all([
        Shop.findById(shopId).select('plan').lean(),
        Subscription.findOne({ shopId }).populate('planId', 'name').lean()
    ]);

    const activePlanNames = new Set();
    const activePlanIds = new Set();
    const activePlanKeys = new Set();
    let isTrial = false;
    let subscriptionStatus = '';

    if (subscription) {
        const access = resolveSubscriptionAccess({ subscription, shop });
        subscriptionStatus = access.subscriptionStatus || subscription.status || '';
        const planName = subscription.activePlanName || subscription.planId?.name || '';
        const planKey = subscription.activePlanSlug || planName;
        if (planName) activePlanNames.add(planName);
        if (planKey) activePlanKeys.add(normalizePlanKey(planKey));
        if (subscription.planId?._id) activePlanIds.add(String(subscription.planId._id));
        if (access.subscriptionStatus === 'trialing') {
            isTrial = true;
        }

        if (access.subscriptionStatus === 'active' && subscription.planId?.name) {
            activePlanNames.add(subscription.planId.name);
            activePlanIds.add(String(subscription.planId._id));
            activePlanKeys.add(normalizePlanKey(subscription.activePlanSlug || subscription.planId.name));
        }

        if (access.subscriptionStatus === 'trialing' && (subscription.activePlanName || subscription.planId?.name)) {
            activePlanNames.add(subscription.activePlanName || subscription.planId.name);
            activePlanKeys.add(normalizePlanKey(subscription.activePlanSlug || subscription.activePlanName || subscription.planId.name));
            if (subscription.planId?._id) {
                activePlanIds.add(String(subscription.planId._id));
            }
        }
    }

    if (!subscription && shop?.plan) {
        const { status, activePlanSlug, name } = shop.plan;
        subscriptionStatus = { Trialing: 'trialing', Active: 'active', PastDue: 'past_due', Cancelled: 'cancelled' }[status] || '';
        isTrial = subscriptionStatus === 'trialing';
        if (name) activePlanNames.add(name);
        if (activePlanSlug || name) activePlanKeys.add(normalizePlanKey(activePlanSlug || name));
    }

    return {
        shop,
        isTrial,
        activePlanNames,
        activePlanIds,
        activePlanKeys,
        subscriptionStatus
    };
};

const matchesAnnouncementTarget = (announcement, { shopId, context }) => {
    const { targetAudience } = announcement;
    if (targetAudience !== undefined && !['all_vendors', 'all_shops', 'shop', 'plan'].includes(targetAudience)) return false;
    if (targetAudience === 'shop' && !announcement.targetShopId) return false;
    if (announcement.targetShopId && !isSameId(announcement.targetShopId, shopId)) return false;

    const targetPlans = announcement.targetPlans ?? [];
    const targetStatuses = announcement.subscriptionStatuses ?? announcement.targetStatuses ?? [];
    if (!Array.isArray(targetPlans) || targetPlans.some(key => !PLAN_ORDER.includes(key))) return false;
    if (!Array.isArray(targetStatuses) || targetStatuses.some(status => !SUBSCRIPTION_STATUS_REGISTRY.includes(status))) return false;
    if (announcement.targetPlan != null && typeof announcement.targetPlan !== 'string') return false;
    const targetPlan = (announcement.targetPlan || '').trim();
    if (announcement.targetPlan && !targetPlan) return false;
    if (targetAudience === 'plan' && !announcement.targetPlanId && !targetPlan &&
        !targetPlans.length && !targetStatuses.length) return false;
    if (announcement.targetPlanId && !context.activePlanIds.has(String(announcement.targetPlanId))) {
        return false;
    }
    if (targetPlans.length && !targetPlans.some(plan => context.activePlanKeys.has(plan))) {
        return false;
    }
    if (targetStatuses.length && !targetStatuses.includes(context.subscriptionStatus)) {
        return false;
    }
    if (targetPlan) {
        if (targetPlan.toLowerCase() === 'trial') return context.isTrial;
        return context.activePlanNames.has(targetPlan) || context.activePlanKeys.has(targetPlan.toLowerCase());
    }

    return true;
};

exports.getVendorAnnouncements = async (req, res) => {
    try {
        const now = new Date();
        const shopId = req.tenantId || req.user?.shopId || req.user?.shop_id;
        const context = await getVendorAnnouncementContext(shopId);

        const query = {
            isPublished: true,
            archivedAt: null,
            targetShopId: { $in: [null, context.shop?._id ?? null] },
            $and: [
                {
                    $or: [
                        { isActive: true },
                        { isActive: { $exists: false } }
                    ]
                },
                {
                    $or: [
                        { startAt: null },
                        { startAt: { $exists: false } },
                        { startAt: { $lte: now } }
                    ]
                },
                {
                    $or: [
                        { expiresAt: null },
                        { expiresAt: { $exists: false } },
                        { expiresAt: { $gte: now } }
                    ]
                },
                {
                    $or: [
                        { audience: 'All' },
                        { audience: req.user?.role }
                    ]
                }
            ]
        };
        // Sorting the severity strings directly puts Critical behind both other levels.
        const candidates = PlatformAnnouncement.aggregate([
            { $match: query },
            { $set: { priority: { $indexOfArray: [['Info', 'Warning', 'Critical'], '$severity'] } } },
            { $sort: { priority: -1, publishedAt: -1, createdAt: -1, _id: -1 } }
        ]).cursor({ batchSize: 30 });

        // Apply the display limit only after filtering. Newer notices for
        // other plans must not push this vendor's announcements out of view.
        const announcements = [];
        for await (const item of candidates) {
            if (matchesAnnouncementTarget(item, { shopId, context })) announcements.push(serializeVendorAnnouncement(item));
            if (announcements.length === 5) break;
        }

        res.status(200).json({
            success: true,
            data: announcements
        });
    } catch (err) {
        console.error('Get vendor announcements error:', err);
        res.status(500).json({ success: false, error: 'Failed to load announcements' });
    }
};
