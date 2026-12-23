const AuditLog = require('../../models/AuditLog');
const { permits } = require('../identity/access');
const { getShopPlanAccess } = require('../billing/planAccessService');
const { getActivityLogCutoff } = require('../billing/activityLogRetentionService');
const { mergeStatusHistory } = require('./orderStatusService');

async function attachHistoricalStatus(req, orders) {
    const shopId = req.tenantId;
    if (!orders.length || !permits(req, {
        roles: ['VendorAdmin', 'VendorStaff'], capability: 'activityLogs', resourceShop: shopId
    })) return;
    const plan = req.planAccess || await getShopPlanAccess(shopId);
    if (!plan.shopOperational || !plan.isOperational || !plan.features.activityLogs) return;

    const events = await AuditLog.find({
        shop_id: shopId, entityType: 'Order', action: 'order.status_updated',
        entityId: { $in: orders.map(order => order._id) },
        createdAt: { $gte: getActivityLogCutoff(plan.limits.activityLogRetentionDays) }
    }).select('entityId before.status after.status createdAt').sort({createdAt: 1, _id: 1}).lean();
    const byOrder = new Map();
    for (const event of events) {
        const key = String(event.entityId);
        if (!byOrder.has(key)) byOrder.set(key, []);
        byOrder.get(key).push(event);
    }
    for (const order of orders) {
        order.timeline = mergeStatusHistory(order.timeline, byOrder.get(String(order._id)));
    }
}

module.exports = { attachHistoricalStatus };
