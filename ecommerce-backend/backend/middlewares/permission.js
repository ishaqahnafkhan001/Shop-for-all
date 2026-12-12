'use strict';

exports.requirePermission = permission => (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please login first' });
    if (req.tenantId && String(req.tenantId) === String(req.user.shop_id) &&
        (req.user.role === 'VendorAdmin' || (req.user.role === 'VendorStaff' &&
        Object.hasOwn(req.user.permissions || {}, permission) && req.user.permissions[permission] === true))) return next();
    return res.status(403).json({ error: 'Permission denied' });
};
