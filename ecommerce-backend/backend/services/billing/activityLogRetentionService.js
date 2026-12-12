const AuditLog = require('../../models/AuditLog');
const { getShopPlanAccess } = require('./planAccessService');

const { fairScan } = require('../workers/fairScan');
const DAY_MS = 24 * 60 * 60 * 1000;

const getActivityLogCutoff = (retentionDays, now = new Date()) => (
    new Date(new Date(now).getTime() - (Number(retentionDays) * DAY_MS))
);

const cleanupExpiredActivityLogs = async ({ batchSize = 500, now = new Date() } = {}) => fairScan({
    key: 'activity-retention', Model: AuditLog, select: '_id shop_id createdAt',
    filter: { createdAt: { $lt: getActivityLogCutoff(7, now) } },
    limit: Math.min(Math.max(Number(batchSize) || 500, 1), 2000),
    async visit(rows) {
        const shops = new Map();
        for (const row of rows) {
            const key = String(row.shop_id);
            if (!shops.has(key)) shops.set(key, []);
            shops.get(key).push(row._id);
        }
        let deleted = 0, held = 0;
        for (const [shopId, ids] of shops) {
            try {
                const access = await getShopPlanAccess(shopId);
                const days = access.limits.activityLogRetentionDays;
                if (!Number.isInteger(days) || days < 7 || days > 3650 || !access.subscription) {
                    held += ids.length;
                    continue;
                }
                const result = await AuditLog.deleteMany({
                    shop_id: shopId, _id: { $in: ids }, createdAt: { $lt: getActivityLogCutoff(days, now) }
                });
                deleted += result.deletedCount;
            } catch {
                // Orphaned rows and unavailable policy remain for review.
                held += ids.length;
            }
        }
        return { deleted, held };
    }
});

module.exports = {
    DAY_MS,
    getActivityLogCutoff,
    cleanupExpiredActivityLogs
};
