const path = require('node:path');
const { parsed: fileSettings } = require('dotenv').config();

const connectDB = require('../config/db');
const {
    claimNextJob,
    completeJob,
    cancelJob,
    failJob, inputFingerprint, beginHandoff, quarantineStale, deferJob, owned
} = require('../services/jobQueueService');
const { BILLING_NOTIFICATION_QUEUE, processBillingNotificationJob } = require('../services/billing/billingNotificationService');
const { processShopEventJob } = require('../services/shopEventNotificationService');
const { ORDER_RECEIPT_QUEUE, processOrderReceiptJob } = require('../services/orders/orderEmailService');
const { processCourierJob, holdQueued } = require('../services/courierJobService');
const { processCustomerEmailCampaignJob, recoverStaleCampaignQueueing } = require('../services/customerEmailCampaignService');
const { reconcileResendCampaignRecipients, reconcileResendWelcomeDeliveries } = require('../services/mail/campaignReconciliationService');
const { processMarketingConsentJob } = require('../services/marketing/marketingConsentJobService');
const {
    processBadgeAnalysisJob,
    markBadgeAnalysisFailed
} = require('../services/badges/badgeAnalysisService');
const {
    SCHEDULED_PRODUCT_QUEUE,
    processScheduledProductJob,
    processOverdueScheduledProducts
} = require('../services/products/scheduledProductService');
const {
    LOW_STOCK_ALERT_QUEUE,
    processLowStockAlertJob,
    markLowStockAlertFailed
} = require('../services/inventoryLowStockAlertService');
const { processScheduledSaleStates } = require('../services/sales/scheduledSaleService');
const { processSupportJob } = require('../services/support/supportNotificationService');
const logger = require('../services/logger');
const { reconcileStaleAiOperations } = require('../services/ai/aiAccountingRecoveryService');
const { getAiConfig } = require('../config/ai');
const { cleanupExpiredActivityLogs } = require('../services/billing/activityLogRetentionService');
const { initializeSubscriptionEventHandlers } = require('../services/billing/subscriptionEventHandlers');
const { cleanupExpiredStoreBuilderAssets } = require('../services/storeBuilder/storeBuilderAssetService');
const { PUBLICATION_QUEUE, processScheduledPublication } = require('../services/storeBuilder/scheduledPublication');
const { cleanupProductSubmissionAssets } = require('../services/products/productSubmissionService');
const { cleanupDraftPhotos } = require('../services/products/productDraftPhotos');
const { createSupervisor } = require('../services/workers/supervisor');
const { startProbe, heartbeat } = require('../services/workers/health');
const { probeOptions, startupFailure } = require('../services/workers/startup');
const mongoose = require('mongoose');
const { processDueDowngrades } = require('../services/billing/subscriptionDowngradeService');
const { runBillingLifecycleCheck } = require('../services/billing/billingLifecycleService');
const {
    processPendingSubscriptionReconciliations
} = require('../services/billing/subscriptionReconciliationService');
const {
    assertJobEntitlementStillValid
} = require('../services/workers/jobEntitlementService');
const { processNextAuditIntent } = require('../services/platformAuditOutboxService');
const {
    REGISTRATION_NOTIFICATION_QUEUE,
    processRegistrationNotificationJob
} = require('../services/registrationNotificationService');

initializeSubscriptionEventHandlers();

const interval = (name, normal, min, max) => {
    const raw = Number(process.env[name]);
    return Number.isSafeInteger(raw) && raw >= min && raw <= max ? raw : normal;
};
const POLL_INTERVAL_MS = interval('WORKER_POLL_INTERVAL_MS', 3000, 250, 10000);
const BILLING_LIFECYCLE_INTERVAL_MS = interval('BILLING_LIFECYCLE_INTERVAL_MS', 60000, 10000, 15 * 60000);

const handlers = {
    notifications: processShopEventJob,
    [BILLING_NOTIFICATION_QUEUE]: processBillingNotificationJob,
    [ORDER_RECEIPT_QUEUE]: processOrderReceiptJob,
    courier: processCourierJob,
    badges: processBadgeAnalysisJob,
    'customer-email': processCustomerEmailCampaignJob,
    'marketing-consent': processMarketingConsentJob,
    [SCHEDULED_PRODUCT_QUEUE]: processScheduledProductJob,
    [PUBLICATION_QUEUE]: processScheduledPublication,
    [LOW_STOCK_ALERT_QUEUE]: processLowStockAlertJob,
    [REGISTRATION_NOTIFICATION_QUEUE]: processRegistrationNotificationJob,
    support: processSupportJob
};

const QUEUE_FEATURES = Object.freeze({
    badges: 'trustSystem',
    'customer-email': 'emailCampaigns',
    [SCHEDULED_PRODUCT_QUEUE]: 'scheduledProductPublishing',
    [PUBLICATION_QUEUE]: 'storeBuilder',
    [LOW_STOCK_ALERT_QUEUE]: 'lowStockAlerts'
});

const cursors = new Map();
const processNextJob = async (queue) => {
    const job = await claimNextJob({ queues: [queue], verifiedOnly: true, afterTenant: cursors.get(queue) });
    if (!job) return false;
    cursors.set(queue, job.shop_id);
    const handler = handlers[job.queue];
    if (!handler) {
        await failJob(job, new Error(`No handler registered for queue ${job.queue}`));
        return true;
    }

    try {
        if (job.inputFingerprint !== inputFingerprint(job)) {
            throw Object.assign(new Error('Job input requires review.'), { permanent: true });
        }
        // Courier owns its own transactional preflight, submission and hold.
        if (queue !== 'courier') {
            await assertJobEntitlementStillValid({ job, feature: QUEUE_FEATURES[queue] });
        }
        // These deliveries have no independent, durable uncertainty ledger.
        // Claim the external boundary before invoking any effect. Never
        // automatically replay an unresolved handoff, even after worker loss.
        if (['notifications', 'support', ORDER_RECEIPT_QUEUE, LOW_STOCK_ALERT_QUEUE,
            'marketing-consent'].includes(queue) ||
            (queue === BILLING_NOTIFICATION_QUEUE && job.name === 'email') ||
            (queue === REGISTRATION_NOTIFICATION_QUEUE && job.name === 'registration.super_admin_alert')) {
            await beginHandoff(job);
        }
        const result = await handler(job);
        if (result?.pending) {
            await deferJob(job, result.delayMs);
            return true;
        }
        if (result?.busy) return true;
        if (job.queue === 'courier' && result?.blocked) await holdQueued(job);
        if (result?.cancelled) {
            await cancelJob(job, result.reason || 'Cancelled by handler');
            return true;
        }
        if (queue !== PUBLICATION_QUEUE || !result?.committed) await completeJob(job);
        logger.info('job_completed', { jobId: job._id, queue: job.queue, name: job.name });
    } catch (error) {
        if (error?.code === 'JOB_ENTITLEMENT_SUPPRESSED') {
            logger.info('job_suppressed_entitlement_changed', {
                jobId: job._id,
                shopId: job.shop_id,
                queue: job.queue,
                reason: error.message
            });
            return true;
        }
        if (!await require('../models/Job').exists(owned(job))) return true;
        if (job.queue === 'badges') {
            await markBadgeAnalysisFailed(job, error);
        }
        if (job.queue === LOW_STOCK_ALERT_QUEUE && (job.handoffAt || Number(job.attempts || 0) >= Number(job.maxAttempts || 5))) {
            await markLowStockAlertFailed({
                shopId: job.shop_id,
                productId: job.payload?.productId,
                variantId: job.payload?.variantId
            });
        }
        await failJob(job, error);
    }

    return true;
};

const task = (every, run, timeout = 60000) => ({ every, run, timeout });
const tasks = {
    audit: { ...task(3000, async () => Boolean(await processNextAuditIntent())), drain: true },
    checkout: task(15000, () => require('../services/checkout/checkoutReconciliation').sweep({ limit: 20 })),
    shipment: task(15000, () => require('../services/courierJobService').recoverExpiredSubmissions()),
    handoffs: task(30000, quarantineStale),
    publication: task(5000, () => processOverdueScheduledProducts({ limit: 25 })),
    sales: task(5000, () => processScheduledSaleStates({ limit: 50 })),
    billing: task(BILLING_LIFECYCLE_INTERVAL_MS, () => runBillingLifecycleCheck(), 180000),
    downgrades: task(15000, () => processDueDowngrades({ limit: 20 })),
    planChanges: task(15000, () => processPendingSubscriptionReconciliations({ limit: 20 })),
    retention: task(60000, () => cleanupExpiredActivityLogs({ batchSize: 100 })),
    privateAssets: task(60000, () => require('../services/assets/privateAssets').sweep()),
    storeAssets: task(60000, () => cleanupExpiredStoreBuilderAssets({ limit: 25 })),
    productAssets: task(60000, () => cleanupProductSubmissionAssets({ limit: 25 })),
    drafts: task(60000, cleanupDraftPhotos),
    campaignReplies: task(60000, () => reconcileResendCampaignRecipients({ limit: 2 })),
    welcomeReplies: task(60000, () => reconcileResendWelcomeDeliveries({ limit: 2 })),
    campaignQueue: task(60000, () => recoverStaleCampaignQueueing({ limit: 20 })),
    ai: task(10000, () => getAiConfig().accountingVersion === 2 && reconcileStaleAiOperations({ limit: 50 })),
    ...Object.fromEntries(Object.keys(handlers).map(queue => ['queue:' + queue,
        { ...task(POLL_INTERVAL_MS, () => processNextJob(queue), 240000), drain: true }]))
};

async function run() {
    const options = probeOptions();
    // Only this backend's local .env can identify the development login.
    const savedUri = path.relative(path.resolve(__dirname, '..'), process.cwd()) === ''
        ? fileSettings?.MONGO_URI || fileSettings?.MONGODB_URI : undefined;
    await connectDB.forWorker(options.host, savedUri);
    if (process.argv.includes('--check')) {
        // Exercise the real role, schema and bind checks without a heartbeat or job claims.
        const probe = await startProbe({ ...options, ready: async () => false });
        const healthPort = probe.address().port;
        await new Promise(resolve => probe.close(resolve));
        await mongoose.disconnect();
        logger.info('worker_startup_check_passed', { healthPort });
        // Queue imports can hold a persistent Redis connection even without a supervisor.
        // Flush the result before closing this check-only process.
        process.stdout.write('', () => process.exit(0));
        return;
    }
    const ownerId = require('node:crypto').randomUUID();
    const health = heartbeat({
        ownerId, snapshot: () => supervisor.snapshot(),
        onMetrics: metrics => logger.info('worker_queue_metrics', metrics)
    });
    const supervisor = createSupervisor({
        tasks: { ...tasks, heartbeat: task(5000, health.pulse, 10000), metrics: task(30000, health.report) },
        warn: (name, failures) => logger.warn('worker_lane_failed', { name, failures })
    });
    const probe = await startProbe({ ...options, ready: health.ready });
    supervisor.start();
    logger.info('worker_started', { queues: Object.keys(handlers) });
    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        const watchdog = setTimeout(() => process.exit(1), 25000);
        const drained = supervisor.stop(15000);
        await health.revoke().catch(() => {});
        probe.close();
        const clean = await drained;
        await mongoose.disconnect().catch(() => {});
        logger.info('worker_stopped', { clean });
        clearTimeout(watchdog);
        process.exit(clean ? 0 : 1);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
}

if (require.main === module) run().catch(error => {
    logger.error('worker_fatal', startupFailure(error));
    process.exit(1);
});
