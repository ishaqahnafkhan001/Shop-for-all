const Shop = require('../../models/Shop');
const Order = require('../../models/Order');
const Review = require('../../models/Review');
const AbuseReport = require('../../models/AbuseReport');
const ReturnRequest = require('../../models/ReturnRequest');
const { isBillingSuspension } = require('../billing/subscriptionService');
const { isVerificationSuspension } = require('../vendorVerificationService');
const { getShopPlanAccess } = require('../billing/planAccessService');

const BADGE_THRESHOLDS = {
    minShopAgeDays: 60,
    minCompletedSales: 100,
    minAverageRating: 4.0,
    minReviewCount: 20,
    maxUnresolvedAbuseReports: 0,
    maxRefundRate: 0.15,
    analysisApproveScore: 85,
    analysisReviewScore: 70
};

const ratingDisplay = new Intl.NumberFormat('en', { maximumFractionDigits: 2, roundingMode: 'floor' });

const daysBetween = (from, to = new Date()) => {
    if (!from) return 0;
    return Math.floor((to.getTime() - new Date(from).getTime()) / (24 * 60 * 60 * 1000));
};

const collectLinks = (theme = {}) => {
    const links = [];
    const pushLink = (item) => {
        if (!item) return;
        if (item.url) links.push(String(item.url));
        if (Array.isArray(item.children)) item.children.forEach(pushLink);
    };

    (theme.navigation || []).forEach(pushLink);
    (theme.footer?.links || []).forEach(pushLink);
    [
        'facebookUrl',
        'instagramUrl',
        'twitterUrl',
        'youtubeUrl',
        'tiktokUrl'
    ].forEach(key => {
        if (theme.footer?.[key]) links.push(String(theme.footer[key]));
    });
    return links;
};

const hasFacebookLink = (shop) => {
    return collectLinks(shop?.theme || {}).some(link => {
        try {
            const url = new URL(link);
            return ['https:', 'http:'].includes(url.protocol) &&
                /(^|\.)(facebook\.com|fb\.com)$/.test(url.hostname) &&
                !url.username && !url.password && /[^/]/.test(url.pathname);
        } catch {
            return false;
        }
    });
};

const getReviewStats = async (shopId) => {
    const [stats] = await Review.aggregate([
        { $match: { shop_id: shopId, ...Review.getEligibilityQuery(), rating: { $in: [1, 2, 3, 4, 5] } } },
        // A legacy author or product pointer alone is not evidence of a buyer.
        // Require the same reciprocal active membership as a new customer session.
        { $lookup: { from: 'products', localField: 'product_id', foreignField: '_id', as: 'item',
            pipeline: [{ $match: { shop_id: shopId, isDeleted: { $ne: true } } }, { $project: { _id: 1 } }] } },
        { $unwind: '$item' },
        { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'buyer',
            pipeline: [{ $match: { shop_id: shopId, status: 'Active', role: 'Customer', checkoutGuest: { $ne: true } } },
                { $project: { membership_id: 1, account_id: 1, email: 1 } }] } },
        { $unwind: '$buyer' },
        { $lookup: { from: 'shopmemberships', localField: 'buyer.membership_id', foreignField: '_id', as: 'membership',
            pipeline: [{ $match: { shop_id: shopId, role: 'Customer', status: 'Active' } },
                { $project: { legacyUser_id: 1, account_id: 1 } }] } },
        { $unwind: '$membership' },
        { $match: { $expr: { $and: [
            { $eq: ['$membership.legacyUser_id', '$buyer._id'] },
            { $eq: ['$membership.account_id', '$buyer.account_id'] }
        ] } } },
        { $lookup: { from: 'accounts', localField: 'buyer.account_id', foreignField: '_id', as: 'account',
            pipeline: [{ $match: { status: 'Active', platformRole: 'None' } }, { $project: { email: 1 } }] } },
        { $unwind: '$account' },
        { $match: { $expr: { $eq: ['$account.email', '$buyer.email'] } } },
        {
            $group: {
                _id: '$shop_id',
                averageRating: { $avg: '$rating' },
                reviewCount: { $sum: 1 }
            }
        }
    ]);

    return {
        // Eligibility and risk analysis both use this value. A 3.95 is below 4.
        averageRating: stats?.averageRating ?? 0,
        reviewCount: stats?.reviewCount || 0
    };
};

const getEligibilitySnapshot = async (shopId) => {
    const shop = await Shop.findById(shopId).select(
        'createdAt plan theme verification approvalStatus isActive suspensionReason restrictions ' +
        'badgeStatus badgeType badgeApprovedAt badgeExpiresAt badgeRevokedAt badgeRevokedReason'
    );
    if (!shop) throw new Error('Shop not found');

    const access = await getShopPlanAccess(shop);
    const subscription = access.subscription;
    const plan = access.planName;
    const [
        completedSales,
        unresolvedAbuseReports,
        reviewStats,
        returnCount
    ] = await Promise.all([
        Order.countDocuments({ shop_id: shop._id, status: 'Delivered', isDeleted: { $ne: true } }),
        AbuseReport.countDocuments({ shop_id: shop._id, status: { $in: ['Open', 'Reviewing'] } }),
        getReviewStats(shop._id),
        ReturnRequest.countDocuments({ shop_id: shop._id, isDeleted: { $ne: true }, status: { $in: ['Requested', 'Approved', 'Refunded'] } })
    ]);

    const refundRate = completedSales > 0 ? returnCount / completedSales : 0;

    return {
        shop,
        subscription,
        snapshot: {
            plan,
            trustSystemIncluded: Boolean(access.features.trustSystem),
            subscriptionStatus: access.subscriptionStatus || 'missing',
            verificationStatus: shop.verification?.status || 'not_submitted',
            shopAgeDays: daysBetween(shop.createdAt),
            completedSales,
            facebookLinkPresent: hasFacebookLink(shop),
            averageRating: reviewStats.averageRating,
            reviewCount: reviewStats.reviewCount,
            unresolvedAbuseReports,
            refundRate
        }
    };
};

const buildRequirementChecklist = (shop, subscription, snapshot) => {
    const activePaidSubscription = subscription?.status === 'active';
    const planEligible = snapshot.trustSystemIncluded === true;
    const phoneVerified = shop.verification?.phoneVerified === true;
    const verificationApproved = snapshot.verificationStatus === 'approved' && phoneVerified;
    const activeShop = shop.isActive === true &&
        shop.approvalStatus === 'Approved' &&
        !isVerificationSuspension(shop) &&
        !isBillingSuspension(shop);

    return [
        {
            key: 'activeSubscription',
            label: 'Active paid subscription',
            complete: activePaidSubscription,
            detail: `Current subscription status: ${snapshot.subscriptionStatus}`
        },
        {
            key: 'eligiblePlan',
            label: 'Growth or Pro plan',
            complete: planEligible,
            detail: `Current plan: ${snapshot.plan}`
        },
        {
            key: 'verificationApproved',
            label: 'NID approved and owner phone verified',
            complete: verificationApproved,
            detail: `NID ${snapshot.verificationStatus.replace(/_/g, ' ')} · Phone ${phoneVerified ? 'verified' : 'unverified'}`
        },
        {
            key: 'shopAge',
            label: `Shop age at least ${BADGE_THRESHOLDS.minShopAgeDays} days`,
            complete: snapshot.shopAgeDays >= BADGE_THRESHOLDS.minShopAgeDays,
            detail: `${snapshot.shopAgeDays} days old`
        },
        {
            key: 'completedSales',
            label: `At least ${BADGE_THRESHOLDS.minCompletedSales} delivered orders`,
            complete: snapshot.completedSales >= BADGE_THRESHOLDS.minCompletedSales,
            detail: `${snapshot.completedSales} delivered orders`
        },
        {
            key: 'facebookLink',
            label: 'Facebook page link added',
            complete: snapshot.facebookLinkPresent,
            detail: 'Add a facebook.com or fb.com link in Store Builder navigation/footer.'
        },
        {
            key: 'activeShop',
            label: 'Active and approved shop',
            complete: activeShop,
            detail: activeShop ? 'Shop is active' : (shop.suspensionReason || 'Shop must be active and approved')
        },
        {
            key: 'abuseReports',
            label: 'No unresolved abuse reports',
            complete: snapshot.unresolvedAbuseReports <= BADGE_THRESHOLDS.maxUnresolvedAbuseReports,
            detail: `${snapshot.unresolvedAbuseReports} unresolved reports`
        },
        {
            key: 'averageRating',
            label: `Average rating at least ${BADGE_THRESHOLDS.minAverageRating}`,
            complete: snapshot.averageRating >= BADGE_THRESHOLDS.minAverageRating,
            detail: `${ratingDisplay.format(snapshot.averageRating || 0)} average rating`
        },
        {
            key: 'reviewCount',
            label: `At least ${BADGE_THRESHOLDS.minReviewCount} product reviews`,
            complete: snapshot.reviewCount >= BADGE_THRESHOLDS.minReviewCount,
            detail: `${snapshot.reviewCount} reviews`
        }
    ];
};

const getBadgeEligibility = async (shopId) => {
    const { shop, subscription, snapshot } = await getEligibilitySnapshot(shopId);
    const checklist = buildRequirementChecklist(shop, subscription, snapshot);
    const eligible = checklist.every(item => item.complete);

    return {
        shop,
        subscription,
        snapshot,
        checklist,
        eligible,
        missingRequirements: checklist.filter(item => !item.complete)
    };
};

module.exports = {
    BADGE_THRESHOLDS,
    getBadgeEligibility,
    getEligibilitySnapshot,
    buildRequirementChecklist,
    hasFacebookLink
};
