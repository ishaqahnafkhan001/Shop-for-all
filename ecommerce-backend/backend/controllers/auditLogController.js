const AuditLog = require('../models/AuditLog');
const { escapeRegex } = require('../utils/listQuery');
const { getShopPlanAccess } = require('../services/billing/planAccessService');
const { getActivityLogCutoff } = require('../services/billing/activityLogRetentionService');

exports.getAuditLogs = async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);
        const skip = (page - 1) * limit;
        const { search = '', action = '', entityType = '', severity = '' } = req.query;
        if (typeof search !== 'string' || search.length > 80 ||
            [action, entityType, severity].some(value => typeof value !== 'string')) {
            return res.status(400).json({ success: false, error: 'Use text filters and a search of up to 80 characters.' });
        }
        const access = req.planAccess || await getShopPlanAccess(req.tenantId);
        const retentionDays = access.limits.activityLogRetentionDays;
        const query = {
            shop_id: req.tenantId,
            createdAt: { $gte: getActivityLogCutoff(retentionDays) }
        };

        if (action) query.action = action;
        if (entityType) query.entityType = entityType;
        if (severity) query.severity = severity;
        if (search.trim()) {
            const term = new RegExp(escapeRegex(search.trim()), 'i');
            query.$or = [{ action: term }, { 'actor.name': term }, { 'actor.role': term }];
        }

        const [logs, total] = await Promise.all([
            AuditLog.find(query)
                .sort({ createdAt: -1, _id: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            AuditLog.countDocuments(query)
        ]);

        res.status(200).json({
            success: true,
            data: logs,
            pagination: {
                total,
                page,
                pages: Math.ceil(total / limit)
            },
            retention: {
                days: retentionDays,
                plan: access.planKey
            }
        });
    } catch (err) {
        console.error('Get audit logs error:', err);
        res.status(500).json({ success: false, error: 'Failed to load activity logs' });
    }
};
