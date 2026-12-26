'use strict';

const cors = require('cors');

// Keep submission metadata off the general, credentialed CORS allowlist.
// The HTTP boundary still validates the origin and transport before this runs.
function productCors(base, env = process.env) {
    const admin = env.ADMIN_APP_URL || (env.NODE_ENV === 'development' && 'http://localhost:5173');
    const scoped = cors({
        ...base,
        methods: ['GET', 'POST'],
        allowedHeaders: [...base.allowedHeaders, 'X-Product-Actor', 'X-Product-Shop',
            'X-Product-Submission', 'X-Product-Fingerprint']
    });
    return (req, res, next) => {
        if (!admin || req.get('origin') !== admin) return next();
        return scoped(req, res, next);
    };
}

const paths = [
    '/api/admin/products',
    '/api/admin/product-submissions/:key',
    '/api/admin/product-drafts/:draftId/photos',
    '/api/admin/product-drafts/:draftId/photos/:photoKey'
];

module.exports = { productCors, paths };
