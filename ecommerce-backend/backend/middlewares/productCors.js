'use strict';

const cors = require('cors');
const productEditPath = /^\/api\/admin\/products\/[a-f\d]{24}\/?$/i;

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
    const edit = cors({
        ...base,
        methods: ['PATCH'],
        allowedHeaders: [...base.allowedHeaders, 'X-Product-Actor', 'X-Product-Shop']
    });
    return (req, res, next) => {
        if (!admin || req.get('origin') !== admin) return next();
        if (productEditPath.test(req.path)) {
            return req.get('access-control-request-method') === 'PATCH' ? edit(req, res, next) : next();
        }
        return scoped(req, res, next);
    };
}

const paths = [
    '/api/admin/products',
    productEditPath,
    '/api/admin/product-submissions/:key',
    '/api/admin/product-drafts/:draftId/photos',
    '/api/admin/product-drafts/:draftId/photos/:photoKey'
];

module.exports = { productCors, paths };
