const express = require('express');
const router = express.Router();

const { protect } = require('../middlewares/auth');
const { authorize } = require('../middlewares/role');
const { requirePermission } = require('../middlewares/permission');
const { requireShopFeature } = require('../middlewares/featureGate');
const { getAdvancedAnalytics } = require('../controllers/analyticsController');
const { getSectionAnalytics } = require('../services/storeBuilder/sectionAnalyticsService');

router.get('/sections', protect, authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('storeBuilder'), requirePermission('analytics'),
    requireShopFeature('storeBuilder'), requireShopFeature('analytics'),
    async (req, res) => {
        const range = req.query.range ?? '30';
        if (!['7', '30', '90'].includes(range)) return res.status(400).json({ error: 'Choose 7, 30 or 90 days.' });
        res.set('Cache-Control', 'private, no-store');
        return res.json({ success: true, data: await getSectionAnalytics(req.tenantId, range) });
    });

router.get(
    '/',
    protect,
    authorize('VendorAdmin', 'VendorStaff'),
    requirePermission('analytics'),
    requireShopFeature('analytics'),
    getAdvancedAnalytics
);

module.exports = router;
