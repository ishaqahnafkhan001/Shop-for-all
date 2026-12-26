require('dotenv').config();

const express = require('express');

const cookieParser = require('cookie-parser');
const cors = require('cors');
const helmet = require('helmet');
const { trafficLimit } = require('./middlewares/trafficLimit');

const connectDB = require('./config/db');

const { errorHandler } = require('./middlewares/error');
const { csrfProtection } = require('./middlewares/csrf');
const { requestContext } = require('./middlewares/requestContext');

const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const storefrontRoutes = require('./routes/storefrontRoutes');
const publicRoutes = require('./routes/publicRoutes');
const marketingRoutes = require('./routes/marketingRoutes');
const resendWebhookRoutes = require('./routes/resendWebhookRoutes');
const inventoryRoutes = require('./routes/inventory');
const bannerRoutes = require('./routes/bannerRoutes');
const storeBuilderRoutes = require('./routes/storeBuilderRoutes');
const promotionRoutes = require('./routes/promotionRoutes');
const scheduledSaleRoutes = require('./routes/scheduledSaleRoutes');
const collectionRoutes = require('./routes/collectionRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const analyticsEventRoutes = require('./routes/analyticsEventRoutes');
const growthRoutes = require('./routes/growthRoutes');
const superAdminRoutes = require('./routes/superAdminRoutes');
const billingRoutes = require('./routes/billingRoutes');
const vendorBillingUsageRoutes = require('./routes/vendorBillingUsageRoutes');
const { initializeSubscriptionEventHandlers } = require('./services/billing/subscriptionEventHandlers');
const badgeRoutes = require('./routes/badgeRoutes');
const adminSupportRoutes = require('./routes/adminSupportRoutes');
const supportRoutes = require('./routes/supportRoutes');

const app = express();
initializeSubscriptionEventHandlers();
const { httpPolicy, bindStorefront } = require('./middlewares/httpSecurity');
const boundary = httpPolicy();
app.set('trust proxy', boundary.trusted);

const buildInfo = {
    version: 'mail-resend-2026-06-07-02',
    commit: process.env.RAILWAY_GIT_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA || 'local',
    nodeEnv: process.env.NODE_ENV || 'development'
};

const isProduction = process.env.NODE_ENV === 'production';

const generalLimiter = trafficLimit('generalLimiter', {
    windowMs: 15 * 60 * 1000,
    max: isProduction ? 1000 : 5000,
    standardHeaders: true,
    legacyHeaders: false,
    message: req => ({ success: false, code: 'RATE_LIMITED', requestId: req.id, error: 'Too many requests. Please try again later.' })
});

const authLimiter = trafficLimit('authLimiter', {
    windowMs: 15 * 60 * 1000,
    max: isProduction ? 30 : 300,
    // Session restoration and CSRF token reads already have the general API limit.
    skip: req => ['GET', 'HEAD'].includes(req.method) && /^\/(me|csrf-token)\/?$/i.test(req.path),
    standardHeaders: true,
    legacyHeaders: false,
    message: req => {
        const minutes = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 60000));
        return { error: `Too many authentication attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` };
    }
});

const publicWriteOptions = {
    windowMs: 15 * 60 * 1000,
    max: isProduction ? 60 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: req => ({ success: false, code: 'RATE_LIMITED', requestId: req.id, error: 'Too many requests. Please try again later.' })
};
const publicWrites = trafficLimit('publicWriteLimiter', publicWriteOptions);
const sectionWrites = trafficLimit('sectionAnalyticsLimiter', publicWriteOptions);
// Optional impressions must never spend a guest's checkout quota.
const publicWriteLimiter = (req, res, next) => (
    req.baseUrl === '/api/analytics' && req.body?.eventType === 'section_activity' ? sectionWrites : publicWrites
)(req, res, next);

const sanitizeMongoOperators = (value) => {
    if (!value || typeof value !== 'object') return false;

    let removed = false;
    for (const key of Object.keys(value)) {
        if (key.startsWith('$') || key.includes('.')) {
            delete value[key];
            removed = true;
            continue;
        }

        if (sanitizeMongoOperators(value[key])) removed = true;
    }
    return removed;
};

const sanitizeRequest = (req, res, next) => {
    // Strict writes can reject the entire payload if sanitization removed a field.
    req.bodyFieldsRemoved = sanitizeMongoOperators(req.body);
    sanitizeMongoOperators(req.params);
    sanitizeMongoOperators(req.query);
    next();
};

app.use(requestContext);
app.use(helmet());
app.use(boundary.headers);
const { productCors, paths: productCorsPaths } = require('./middlewares/productCors');
app.options(productCorsPaths, productCors(boundary.cors));
app.use(cors(boundary.cors));
app.use(require('./middlewares/uploadAdmission').uploadAdmission());
app.use(express.json({
    limit: '1mb',
    verify: (req, res, body) => {
        if (req.path === '/api/webhooks/resend') req.rawBody = Buffer.from(body);
    }
}));
app.use(cookieParser());
app.use(sanitizeRequest);

// Platform probes are independent of application traffic limits. Keep
// responses minimal and never publish worker identities or queue details.
const { databaseReady, workerReady } = require('./services/workers/health');
app.get('/api/live', (req, res) => res.set('Cache-Control', 'no-store').json({ success: true }));
app.get('/api/worker-ready', async (req, res) => {
    const ok = await workerReady();
    res.set('Cache-Control', 'no-store').status(ok ? 200 : 503).json({ success: ok });
});
app.get('/api/health', readiness);
app.get('/api/ready', readiness);
async function readiness(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!await databaseReady() || !await require('./middlewares/trafficLimit').quotaReady()) return res.status(503).json({ success: false, status: 'unavailable' });
    return res.status(200).json({
        success: true,
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: Math.round(process.uptime()),
        database: 'connected'
    });
}

app.use(generalLimiter);
app.use(csrfProtection);
app.use(bindStorefront);

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/storefront', storefrontRoutes);
app.use('/api/public', publicWriteLimiter, publicRoutes);
// The parent /api/public middleware already charges this request.
app.use('/api/public/marketing', marketingRoutes);
app.use('/api/webhooks/resend', resendWebhookRoutes);
app.use('/api/analytics', publicWriteLimiter, analyticsEventRoutes);
app.use('/api/admin/inventory', inventoryRoutes);
app.use('/api/banners', bannerRoutes);
app.use('/api/store-builder', storeBuilderRoutes);
app.use('/api/promotions', promotionRoutes);
app.use('/api/admin/scheduled-sales', scheduledSaleRoutes);
app.use('/api/admin/collections', collectionRoutes);
app.use('/api/admin/categories', categoryRoutes);
app.use('/api/admin/growth', growthRoutes);
app.use('/api/admin/analytics', analyticsRoutes);
app.use('/api/admin/billing', billingRoutes);
app.use('/api/vendor/billing', vendorBillingUsageRoutes);
app.use('/api/admin/badges', badgeRoutes);
app.use('/api/admin/support', adminSupportRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/super-admin', superAdminRoutes);

app.get('/', (req, res) => {
    res.send('API is running successfully...');
});

// Express defaults to echoing the URL on unmatched routes, including path tokens.
app.use((req, res) => res.status(404).json({
    success: false, code: 'ROUTE_NOT_FOUND', requestId: req.id, error: 'Route not found.'
}));
app.use((error, req, res, next) => {
    if (error?.code !== 'QUOTA_UNAVAILABLE') return next(error);
    return res.status(503).json({ success: false, code: error.code, requestId: req.id, error: 'Service unavailable.' });
});
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    if (isProduction) {
        require('./services/identity/apiConfiguration').validateApiConfiguration();
        const domain = process.env.PLATFORM_ROOT_DOMAIN;
        if (!domain || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) ||
            !process.env.API_HOSTS || !process.env.ADMIN_APP_URL || !process.env.PUBLIC_API_URL) {
            throw Error('Explicit API and storefront origins required');
        }
        const api = new URL(process.env.PUBLIC_API_URL);
        if (api.protocol !== 'https:' || api.username || api.password || api.port || api.search || api.hash ||
            !['/', '/api', '/api/'].includes(api.pathname) ||
            !process.env.API_HOSTS.split(',').map(value => value.trim()).includes(api.hostname)) {
            throw Error('API destination mismatch');
        }
    }
    if (!await require('./middlewares/trafficLimit').quotaReady()) throw Error('Shared traffic quotas unavailable');
    const host = process.env.NODE_ENV === 'development' && process.env.SFA_ISOLATED_DEV === '1' ? '127.0.0.1' : '0.0.0.0';
    await connectDB.forApi(host);
    app.listen(PORT, host, () => {
        console.log(
            `🚀 Server running in ${
                process.env.NODE_ENV || 'development'
            } mode on port ${PORT}`
        );
        console.log(
            `[Build] version=${buildInfo.version} commit=${buildInfo.commit}`
        );
    });
};

if (require.main === module) {
    startServer().catch((error) => {
        console.error(`Failed to start server: ${error.message}`);
        process.exit(1);
    });
}

module.exports = app;
