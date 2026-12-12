'use strict';

const { permits } = require('../services/identity/access');

exports.requirePermission = permission => (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please login first' });
    if (typeof permission === 'string' && permits(req, {
        roles: ['VendorAdmin', 'VendorStaff'], capability: permission, resourceShop: req.tenantId
    })) return next();
    return res.status(403).json({ error: 'Permission denied' });
};
