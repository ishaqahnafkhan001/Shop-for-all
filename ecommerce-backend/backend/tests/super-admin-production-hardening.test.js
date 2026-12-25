const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    redactAuditMetadata,
    serializeAbuseReportSummary,
    serializeJobSummary,
    serializePaymentSummary,
    serializePlatformAuditEvent,
    serializeReconciliationSummary,
    serializeSuperAdminShopDetail,
    serializeSuperAdminShopListItem,
    serializeVerificationSummary
} = require('../services/superAdmin/superAdminSerializers');
const { normalizeAuditIntent } = require('../services/platformAuditOutboxService');
const {
    hasPlatformPermission,
    isPlatformRole
} = require('../config/platformPermissions');
const { getReportingMonthRange } = require('../controllers/billingController');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const adminRoot = path.resolve(root, '..', '..', 'ecommerce-admin', 'src');
const readAdmin = file => fs.readFileSync(path.join(adminRoot, file), 'utf8');

const FORBIDDEN_RESPONSE_KEYS = new Set([
    'accessToken',
    'authorization',
    'credential',
    'documentUrl',
    'encryptionKey',
    'nidBackUrl',
    'nidFrontUrl',
    'nidNumberRaw',
    'password',
    'pathaoClientSecret',
    'pathaoPassword',
    'publicId',
    'redxToken',
    'refreshToken',
    'screenshotUrl',
    'secret',
    'storageKey',
    'token',
    'webhookSecret'
].map(key => key.toLowerCase()));

const collectForbiddenKeys = (value, found = [], trail = []) => {
    if (Array.isArray(value)) {
        value.forEach((item, index) => collectForbiddenKeys(item, found, [...trail, index]));
        return found;
    }
    if (!value || typeof value !== 'object') return found;
    Object.entries(value).forEach(([key, nested]) => {
        if (FORBIDDEN_RESPONSE_KEYS.has(key.toLowerCase())) found.push([...trail, key].join('.'));
        collectForbiddenKeys(nested, found, [...trail, key]);
    });
    return found;
};

test('purpose-specific Super Admin serializers omit protected shop and payment fields', () => {
    const unsafeShop = {
        _id: 'shop-1',
        shopName: 'Safe Shop',
        subdomain: 'safe-shop',
        redxToken: 'redx-secret',
        pathao: {
            clientSecret: 'pathao-secret',
            accessToken: 'pathao-token',
            refreshToken: 'refresh-token'
        },
        courierCredentials: { password: 'secret' },
        customDomain: {
            domain: 'shop.example.com',
            status: 'Verified',
            verificationToken: 'dns-secret'
        }
    };
    const payment = serializePaymentSummary({
        _id: 'payment-1',
        senderNumber: '01312349765',
        screenshotUrl: 'https://storage.example/proof.jpg',
        provider: 'manual_bkash',
        amount: 499,
        status: 'pending'
    });

    assert.deepEqual(collectForbiddenKeys(serializeSuperAdminShopListItem(unsafeShop)), []);
    assert.deepEqual(collectForbiddenKeys(serializeSuperAdminShopDetail(unsafeShop)), []);
    assert.deepEqual(collectForbiddenKeys(payment), []);
    assert.equal(payment.proofAvailable, false);
    assert.equal(serializePaymentSummary({ screenshotAssetId: 'opaque' }).proofAvailable, true);
    assert.equal(payment.senderNumber, '013****9765');
});

test('operational serializers never expose job payloads, locks, reporters, or raw reconciliation metadata', () => {
    const job = serializeJobSummary({
        _id: 'job-1',
        queue: 'billing',
        name: 'reconcile-subscription',
        status: 'failed',
        payload: {
            accessToken: 'secret-token',
            providerPayload: { customer: 'private' }
        },
        lockId: 'private-lock-id',
        lastError: 'Provider temporarily unavailable'
    });
    const reconciliation = serializeReconciliationSummary({
        _id: 'subscription-1',
        status: 'active',
        reconciliation: {
            status: 'failed',
            summary: {
                accessToken: 'secret-token',
                callbackUrl: 'https://private.example/callback'
            }
        }
    });
    const riskCase = serializeAbuseReportSummary({
        _id: 'risk-1',
        reporterEmail: 'reporter@example.com',
        reason: 'Suspicious storefront',
        status: 'Open'
    });

    assert.equal(job.hasPayload, true);
    assert.equal('payload' in job, false);
    assert.equal('lockId' in job, false);
    assert.equal(reconciliation.summary.accessToken, '[REDACTED]');
    assert.equal(reconciliation.summary.callbackUrl, '[REDACTED_URL]');
    assert.equal(riskCase.reporterEmail, '');
    assert.equal(riskCase.reporterAvailable, true);
    assert.deepEqual(collectForbiddenKeys({ job, riskCase }), []);
    assert.doesNotMatch(JSON.stringify(reconciliation), /secret-token|private\.example/);
});

test('sensitive credentials and operational payloads are default-hidden at the model boundary', () => {
    const account = read('models/Account.js');
    const user = read('models/User.js');
    const payment = read('models/PaymentTransaction.js');
    const job = read('models/Job.js');
    const auditOutbox = read('models/PlatformAuditOutbox.js');
    const auditService = read('services/platformAuditOutboxService.js');

    assert.match(account, /passwordHash:[\s\S]*select:\s*false/);
    assert.match(user, /password:[\s\S]*select:\s*false/);
    assert.match(payment, /screenshotUrl:[\s\S]*select:\s*false/);
    assert.match(job, /payload:[\s\S]*select:\s*false/);
    assert.match(job, /lockId:[\s\S]*select:\s*false/);
    assert.match(auditOutbox, /audit:[\s\S]*select:\s*false/);
    assert.match(auditService, /findOneAndUpdate\([\s\S]*\)\.select\('\+audit'\)/);
});

test('verification serializer masks NID and omits permanent document locations', () => {
    const serialized = serializeVerificationSummary({
        _id: 'verification-1',
        status: 'pending',
        nidName: 'Vendor Owner',
        nidNumber: '1234567890123',
        nidFrontUrl: 'https://storage.example/front.jpg',
        nidBackUrl: 'https://storage.example/back.jpg',
        nidDocuments: {
            front: { url: 'https://storage.example/front.jpg', publicId: 'private/front' },
            back: { url: 'https://storage.example/back.jpg', publicId: 'private/back' }
        }
    });

    assert.deepEqual(collectForbiddenKeys(serialized), []);
    assert.notEqual(serialized.nidNumber, '1234567890123');
    assert.doesNotMatch(JSON.stringify(serialized), /storage\.example|private\/front|private\/back/);
});

test('audit rendering and outbox normalization redact sensitive nested metadata', () => {
    const rendered = serializePlatformAuditEvent({
        _id: 'audit-1',
        action: 'billing.payment_verified',
        entityType: 'PaymentTransaction',
        message: 'Payment verified',
        metadata: {
            amount: 499,
            nested: {
                accessToken: 'do-not-render',
                url: 'https://storage.example/private'
            }
        }
    });
    assert.equal(rendered.metadata.nested.accessToken, '[REDACTED]');
    assert.equal(rendered.metadata.nested.url, '[REDACTED_URL]');

    const normalized = normalizeAuditIntent({
        action: 'billing.subscription_extend',
        entityType: 'Subscription',
        message: 'Subscription extended',
        metadata: {
            previousPeriodEnd: '2026-07-01T00:00:00.000Z',
            newPeriodEnd: '2026-08-01T00:00:00.000Z',
            password: 'never-store-this',
            internalModelDump: { token: 'never-store-this' }
        }
    });
    assert.deepEqual(Object.keys(normalized.metadata).sort(), ['newPeriodEnd', 'previousPeriodEnd']);
    assert.equal(redactAuditMetadata({ password: 'secret' }).password, '[REDACTED]');
});

test('platform roles have scoped permissions instead of implicit SuperAdmin access', () => {
    assert.equal(isPlatformRole('BillingAdmin'), true);
    assert.equal(hasPlatformPermission('BillingAdmin', 'billing.payments.review'), true);
    assert.equal(hasPlatformPermission('BillingAdmin', 'compliance.documents.view'), false);
    assert.equal(hasPlatformPermission('ComplianceReviewer', 'compliance.documents.view'), true);
    assert.equal(hasPlatformPermission('ComplianceReviewer', 'billing.payments.review'), false);
    assert.equal(hasPlatformPermission('SuperAdmin', 'platform.domains.manage'), true);
});

test('reporting month boundaries use the configured platform timezone', () => {
    const previousOffset = process.env.REPORTING_TIMEZONE_OFFSET_MINUTES;
    process.env.REPORTING_TIMEZONE_OFFSET_MINUTES = '360';
    try {
        const range = getReportingMonthRange(new Date('2026-07-31T20:00:00.000Z'));
        assert.equal(range.monthStart.toISOString(), '2026-07-31T18:00:00.000Z');
        assert.equal(range.nextMonthStart.toISOString(), '2026-08-31T18:00:00.000Z');
    } finally {
        if (previousOffset === undefined) delete process.env.REPORTING_TIMEZONE_OFFSET_MINUTES;
        else process.env.REPORTING_TIMEZONE_OFFSET_MINUTES = previousOffset;
    }
});

test('generic governance and invoice edits reject protected lifecycle fields', () => {
    const superAdminController = read('controllers/superAdminController.js');
    const billingController = read('controllers/billingController.js');

    assert.match(superAdminController, /UNSUPPORTED_SHOP_GOVERNANCE_FIELDS/);
    assert.doesNotMatch(superAdminController, /\{\s*\$set:\s*req\.body\s*\}/);
    assert.match(superAdminController, /A reason is required for a forced plan change/);
    assert.match(superAdminController, /PLAN_CHANGE_CONFLICT/);
    assert.match(billingController, /INVOICE_STATUS_ACTION_REQUIRED/);
    assert.match(billingController, /runCriticalGovernanceAction/);
});

test('courier credentials are default-hidden and loaded only by dedicated courier paths', () => {
    const shopModel = read('models/Shop.js');
    const courierConfig = read('services/courierConfigService.js');
    const courierController = read('controllers/courierController.js');
    const courierWorker = read('services/courierJobService.js');
    const pathaoWorker = read('services/pathaoSyncJobService.js');

    assert.match(shopModel, /tokenEncrypted:\s*\{\s*type:\s*String,\s*default:\s*'',\s*select:\s*false\s*\}/);
    assert.match(shopModel, /client_secret:\s*\{\s*type:\s*String,\s*default:\s*null,\s*select:\s*false\s*\}/);
    assert.match(shopModel, /password:\s*\{\s*type:\s*String,\s*default:\s*null,\s*select:\s*false\s*\}/);
    assert.match(courierConfig, /COURIER_CREDENTIAL_SELECT/);
    assert.match(courierController, /\.select\(COURIER_CREDENTIAL_SELECT\)/);
    assert.match(courierWorker, /\.select\(COURIER_CREDENTIAL_SELECT\)/);
    assert.match(pathaoWorker, /\.select\(COURIER_CREDENTIAL_SELECT\)/);
});

test('platform overview uses a bounded reporting window with supporting indexes', () => {
    const controller = read('controllers/superAdminController.js');
    const orderModel = read('models/Order.js');
    const invoiceModel = read('models/Invoice.js');
    const paymentModel = read('models/PaymentTransaction.js');

    assert.match(controller, /reportFrom/);
    const reports = read('services/orders/salesReportService.js');
    const receipts = read('services/billing/subscriptionReceipts.js');
    assert.match(controller, /platformBookings\(reportFrom, reportTo\)/);
    assert.match(controller, /monthlyReport\(reportFrom, reportTo\)/);
    assert.match(reports, /bookingsFor\(null, \{ \$gte: from, \$lt: to \}, session\)/);
    assert.match(reports, /Order\.find\(\{[^\n]*createdAt: dateMatch \}\)\.session\(session\)/);
    assert.match(reports, /\.select\('shop_id acceptedPricing'\)\.limit\(MAX_ROWS \+ 1\)/);
    assert.match(receipts, /occurredAt: range/);
    assert.doesNotMatch(controller, /\$sum:\s*'\$pricing\.total'/);
    assert.match(controller, /reportingWindow:\s*\{/);
    assert.match(orderModel, /orderSchema\.index\(\{\s*createdAt:\s*-1\s*\}\)/);
    assert.match(invoiceModel, /invoiceSchema\.index\(\{\s*status:\s*1,\s*paidAt:\s*1\s*\}\)/);
    assert.match(paymentModel, /paymentTransactionSchema\.index\(\{\s*shopId:\s*1,\s*createdAt:\s*-1\s*\}\)/);
});

test('Super Admin shop access uses effective plan entitlements instead of raw overrides', () => {
    const controller = read('controllers/superAdminController.js');
    const shopsPage = readAdmin('pages/superadmin/SuperAdminShops.jsx');
    const detailPage = readAdmin('pages/superadmin/ShopDetail.jsx');

    assert.match(controller, /getEffectiveFeatureSnapshot/);
    assert.match(controller, /effectiveFeatures/);
    assert.match(controller, /featureEntitlements/);
    assert.match(controller, /planDisplay:\s*PLAN_DEFINITIONS\.beginner\.name/);
    assert.match(controller, /populate\('planId', 'name slug features limits storeBuilderAccess storeBuilderCapabilities'\)/);
    assert.match(shopsPage, /shop\.effectiveFeatures/);
    assert.doesNotMatch(shopsPage, /shop\.featureFlags\?\.\[key\]\s*\?\s*'bg-emerald/);
    assert.match(detailPage, /entitlement\?\.planAllowed/);
});

test('Super Admin configuration workspaces are separated from Platform Overview', () => {
    const app = readAdmin('App.jsx');
    const sidebar = readAdmin('components/dashboard/Sidebar.jsx');
    const overviewPage = readAdmin('pages/superadmin/SuperAdminPanel.jsx');

    assert.match(app, /path="plans"/);
    assert.match(app, /path="announcements"/);
    assert.match(app, /path="domains"/);
    assert.match(sidebar, /label:\s*'Commerce'/);
    assert.match(sidebar, /label:\s*'Operations'/);
    assert.match(sidebar, /label:\s*'Communication'/);
    assert.match(sidebar, /label:\s*'Platform'/);
    assert.doesNotMatch(overviewPage, /API\.get\('\/super-admin\/plans'/);
    assert.doesNotMatch(overviewPage, /API\.get\('\/super-admin\/domains'/);
    assert.doesNotMatch(overviewPage, /API\.get\('\/super-admin\/announcements'/);
    assert.doesNotMatch(overviewPage, /API\.get\('\/super-admin\/failed-payments'/);
});

test('operational recovery routes require scoped permissions and recent authentication', () => {
    const routes = read('routes/superAdminRoutes.js');

    assert.match(routes, /'\/jobs\/:id\/retry'[\s\S]*workers\.jobs\.retry[\s\S]*requireRecentAuthentication[\s\S]*retryJob/);
    assert.match(routes, /'\/jobs\/:id\/cancel'[\s\S]*workers\.jobs\.cancel[\s\S]*requireRecentAuthentication[\s\S]*cancelJob/);
    assert.match(routes, /'\/jobs\/:id\/release-lock'[\s\S]*workers\.locks\.manage[\s\S]*requireRecentAuthentication[\s\S]*releaseJobLock/);
    assert.match(routes, /'\/reconciliations\/:id\/retry'[\s\S]*platform\.reconciliation\.retry[\s\S]*requireRecentAuthentication[\s\S]*retryReconciliation/);
    assert.match(routes, /'\/sessions\/:id\/revoke'[\s\S]*platform\.sessions\.manage[\s\S]*requireRecentAuthentication[\s\S]*revokePlatformSessions/);
});

test('platform settings report enforced authentication time and complete non-mock SMS configuration', async t => {
    const { getPlatformSettings } = require('../controllers/superAdminOperationsController');
    const { RECENT_AUTH_MAX_AGE_MS } = require('../middlewares/platformAuthorization');
    t.mock.method(require('../services/ai/aiHealthService'), 'getAiHealth', async () => ({}));
    const original = process.env;
    t.after(() => { process.env = original; });
    process.env = { SMS_PROVIDER_TOKEN: 'ignored', PLATFORM_RECENT_AUTH_MAX_AGE_MS: '1' };
    const readSettings = async () => {
        let settings;
        await getPlatformSettings({}, { json: response => { settings = response.data; } });
        assert.equal(settings.security.recentAuthenticationMinutes, RECENT_AUTH_MAX_AGE_MS / 60000);
        assert.doesNotMatch(JSON.stringify(settings), /fixture-key/);
        return settings.providers.smsConfigured;
    };
    assert.equal(await readSettings(), false);
    process.env.SMS_API_KEY = 'fixture-key';
    assert.equal(await readSettings(), false);
    process.env.SMS_API_BASE_URL = 'https://sms.example.invalid';
    assert.equal(await readSettings(), true);
    process.env.SMS_MOCK_MODE = 'true';
    assert.equal(await readSettings(), false);
});

test('admin email readiness checks the selected transport, actual sender, recipient and Resend tracking separately', async t => {
    const { getPlatformSettings } = require('../controllers/superAdminOperationsController');
    const { notificationConfiguration } = require('../scripts/check-notification-config');
    const { getFromEmail } = require('../services/mail/mailService');
    t.mock.method(require('../services/ai/aiHealthService'), 'getAiHealth', async () => ({}));
    const original = process.env;
    t.after(() => { process.env = original; });
    const read = async overrides => {
        process.env = { PUBLIC_API_URL: 'https://api.example.invalid', SMS_MOCK_MODE: 'true', ...overrides };
        let providers;
        await getPlatformSettings({}, { json: response => { providers = response.data.providers; } });
        const { issues, warnings } = notificationConfiguration();
        assert.doesNotMatch(JSON.stringify({ providers, issues, warnings }), /@example\.invalid|fixture-|whsec_/);
        return { providers, issues, warnings };
    };
    const smtp = { ADMIN_EMAIL_USER: 'admin@example.invalid', ADMIN_EMAIL_PASS: 'fixture-password' };
    const initial = await read(smtp);
    assert.deepEqual(initial.issues, []);
    assert.equal(initial.providers.emailProvider, 'smtp');
    assert.equal(initial.providers.adminEmailConfigured, true);
    assert.equal(initial.providers.registrationAlertRecipientConfigured, false);
    assert.match(initial.warnings.join(' '), /SUPER_ADMIN_EMAIL or PLATFORM_OWNER_EMAIL/);
    const production = await read({ ...smtp, NODE_ENV: 'production' });
    assert.match(production.issues.join(' '), /SUPER_ADMIN_EMAIL or PLATFORM_OWNER_EMAIL/);
    assert.equal(Object.hasOwn(initial.providers, 'resendWebhookConfigured'), false);
    assert.equal((await read({ ...smtp, ADMIN_EMAIL_PASS: ' ' })).providers.adminEmailConfigured, false);
    const invalid = await read({ ...smtp, EMAIL_PROVIDER: 'fixture-invalid-provider' });
    assert.equal(invalid.providers.emailProvider, 'invalid');
    assert.equal(invalid.providers.adminEmailConfigured, false);

    const resend = { EMAIL_PROVIDER: 'Resend', RESEND_API_KEY: 'fixture-key', EMAIL_USER: 'welcome@example.invalid' };
    const missingSender = await read(resend);
    assert.equal(getFromEmail('confirmation'), resend.EMAIL_USER);
    assert.equal(getFromEmail('admin'), undefined);
    assert.equal(missingSender.providers.emailProvider, 'resend');
    assert.equal(missingSender.providers.adminEmailConfigured, false);
    assert.match(missingSender.issues.join(' '), /ADMIN_EMAIL_USER or RESEND_FROM/);
    const ready = { ...resend, RESEND_FROM: 'alerts@example.invalid', PLATFORM_OWNER_EMAIL: 'owner@example.invalid',
        RESEND_WEBHOOK_SECRET: 'whsec_' + Buffer.alloc(32, 1).toString('base64') };
    const valid = await read(ready);
    assert.equal(getFromEmail('admin'), ready.RESEND_FROM);
    assert.deepEqual(valid.issues, []);
    assert.equal(valid.providers.adminEmailConfigured, true);
    assert.equal(valid.providers.registrationAlertRecipientConfigured, true);
    assert.doesNotMatch(valid.warnings.join(' '), /SUPER_ADMIN_EMAIL/);
    assert.equal(valid.providers.resendWebhookConfigured, true);
    const broken = await read({ ...ready, ADMIN_EMAIL_USER: 'fixture-invalid-sender',
        SUPER_ADMIN_EMAIL: 'fixture-invalid-recipient', RESEND_WEBHOOK_PREVIOUS_SECRET: 'fixture-bad-key' });
    assert.equal(broken.providers.adminEmailConfigured, false);
    assert.equal(broken.providers.registrationAlertRecipientConfigured, false);
    assert.equal(broken.providers.resendWebhookConfigured, false);
    assert.match(broken.issues.join(' '), /Admin email sender address is invalid/);
    assert.match(broken.issues.join(' '), /RESEND_WEBHOOK_PREVIOUS_SECRET/);
    const noKey = await read({ ...ready, ...smtp, RESEND_API_KEY: ' ', SUPER_ADMIN_EMAIL: 'recipient@example.invalid' });
    assert.equal(noKey.providers.adminEmailConfigured, false);
    assert.equal(noKey.providers.registrationAlertRecipientConfigured, true);
    assert.match(noKey.issues.join(' '), /RESEND_API_KEY is missing/);
});
