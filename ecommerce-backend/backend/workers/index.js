require('dotenv').config();

const connectDB = require('../config/db');
const {
    claimNextJob,
    completeJob,
    cancelJob,
    failJob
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
const { cleanupProductSubmissionAssets } = require('../services/products/productSubmissionService');
const { cleanupDraftPhotos } = require('../services/products/productDraftPhotos');
let nextProductAssetCleanupAt = 0;
const { hasFeature } = require('../services/shops/featureAccessService');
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

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS || 3000);
const BILLING_LIFECYCLE_INTERVAL_MS = Math.max(
    60 * 1000,
    Number(process.env.BILLING_LIFECYCLE_INTERVAL_MS) || 15 * 60 * 1000
);
let shuttingDown = false;
let nextActivityCleanupAt = 0;
let nextStoreBuilderAssetCleanupAt = 0;
let nextSubscriptionReconciliationAt = 0;
let nextBillingLifecycleAt = 0;
let nextAiRecoveryAt = 0;
let nextCheckoutRecoveryAt = 0;
let nextEmailReconciliationAt = 0;

const handlers = {
    notifications: processShopEventJob,
    [BILLING_NOTIFICATION_QUEUE]: processBillingNotificationJob,
    [ORDER_RECEIPT_QUEUE]: processOrderReceiptJob,
    courier: processCourierJob,
    badges: processBadgeAnalysisJob,
    'customer-email': processCustomerEmailCampaignJob,
    'marketing-consent': processMarketingConsentJob,
    [SCHEDULED_PRODUCT_QUEUE]: processScheduledProductJob,
    [LOW_STOCK_ALERT_QUEUE]: processLowStockAlertJob,
    [REGISTRATION_NOTIFICATION_QUEUE]: processRegistrationNotificationJob,
    support: processSupportJob
};

const QUEUE_FEATURES = Object.freeze({
    badges: 'trustSystem',
    'customer-email': 'emailCampaigns',
    [SCHEDULED_PRODUCT_QUEUE]: 'scheduledProductPublishing',
    [LOW_STOCK_ALERT_QUEUE]: 'lowStockAlerts'
});

const ENTITLEMENT_INDEPENDENT_QUEUES = new Set([
    'support',
    'courier', // The shipment worker checks current operational access inside the handoff transaction.
    BILLING_NOTIFICATION_QUEUE,
    ORDER_RECEIPT_QUEUE,
    REGISTRATION_NOTIFICATION_QUEUE
]);

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const processNextJob = async () => {
    const job = await claimNextJob({ queues: Object.keys(handlers) });
    if (!job) return false;

    const handler = handlers[job.queue];
    if (!handler) {
        await failJob(job, new Error(`No handler registered for queue ${job.queue}`));
        return true;
    }

    try {
        const requiredFeature = QUEUE_FEATURES[job.queue];
        if (requiredFeature && !(await hasFeature(job.shop_id, requiredFeature))) {
            await cancelJob(job, `${requiredFeature} is not included in the current plan.`);
            logger.info('job_cancelled_plan_blocked', {
                jobId: job._id,
                shopId: job.shop_id,
                queue: job.queue,
                feature: requiredFeature
            });
            return true;
        }

        if (job.queue !== 'courier') await assertJobEntitlementStillValid({
            job,
            feature: requiredFeature,
            allowInactive: ENTITLEMENT_INDEPENDENT_QUEUES.has(job.queue),
            expectedEntitlementVersion: ENTITLEMENT_INDEPENDENT_QUEUES.has(job.queue)
                ? null
                : job.entitlementVersion
        });
        const result = await handler(job);
        if (result?.busy) return true;
        if (job.queue === 'courier' && result?.blocked) await holdQueued(job);
        if (result?.cancelled) {
            await cancelJob(job, result.reason || 'Cancelled by handler');
            return true;
        }
        await completeJob(job);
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
        if (job.queue === 'badges') {
            await markBadgeAnalysisFailed(job, error);
        }
        if (job.queue === LOW_STOCK_ALERT_QUEUE && Number(job.attempts || 0) >= Number(job.maxAttempts || 5)) {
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

const run = async () => {
    await connectDB();
    logger.info('worker_started', { queues: Object.keys(handlers) });

    while (!shuttingDown) {
        if (Date.now() >= nextCheckoutRecoveryAt) {
            nextCheckoutRecoveryAt = Date.now() + 15000;
            try {
                const { sweep } = require('../services/checkout/checkoutReconciliation');
                const counts = await sweep({ limit: 20 });
                if (counts.scanned) logger.info('checkout_reconciliation', counts);
            } catch {
                logger.warn('checkout_reconciliation_unavailable');
            }
            try {
                const { recoverExpiredSubmissions } = require('../services/courierJobService');
                const held = await recoverExpiredSubmissions();
                if (held) logger.warn('shipment_interventions', { held });
            } catch {
                logger.warn('shipment_recovery_unavailable');
            }
        }
        if (Date.now() >= nextProductAssetCleanupAt) {
            nextProductAssetCleanupAt = Date.now() + 60 * 1000;
            try {
                await cleanupProductSubmissionAssets({ limit: 50 });
                await cleanupDraftPhotos();
            } catch (error) {
                logger.error('product_submission_asset_cleanup_failed', { error: String(error?.message || error) });
            }
        }
        if (Date.now() >= nextEmailReconciliationAt) {
            nextEmailReconciliationAt = Date.now() + 60 * 1000;
            try {
                await reconcileResendCampaignRecipients({ limit: 20 });
                await reconcileResendWelcomeDeliveries({ limit: 20 });
                await recoverStaleCampaignQueueing({ limit: 20 });
            } catch (_) {
                logger.error('campaign_email_reconciliation_failed', { code: 'EMAIL_RECONCILIATION_UNAVAILABLE' });
            }
        }
        if (getAiConfig().accountingVersion === 2 && Date.now() >= nextAiRecoveryAt) {
            nextAiRecoveryAt = Date.now() + 10000;
            try {
                const recovery = await reconcileStaleAiOperations({ limit: 50 });
                if (recovery.scanned) logger.info('ai_accounting_recovery', recovery);
            } catch (_) {
                logger.error('ai_accounting_recovery_failed', { code: 'AI_RECOVERY_UNAVAILABLE' });
            }
        }
        if (Date.now() >= nextBillingLifecycleAt) {
            nextBillingLifecycleAt = Date.now() + BILLING_LIFECYCLE_INTERVAL_MS;
            try {
                const lifecycle = await runBillingLifecycleCheck();
                logger.info(
                    lifecycle.skipped
                        ? 'billing_lifecycle_skipped'
                        : 'billing_lifecycle_processed',
                    lifecycle
                );
            } catch (error) {
                logger.error('billing_lifecycle_failed', {
                    error: String(error?.message || error)
                });
            }
        }

        const processed = await processNextJob();
        if (!processed) {
            try {
                await processNextAuditIntent();
            } catch (error) {
                logger.error('platform_audit_outbox_failed', {
                    error: String(error?.message || error)
                });
            }
            await processOverdueScheduledProducts({ limit: 25 });
            await processScheduledSaleStates({ limit: 50 });
            if (Date.now() >= nextActivityCleanupAt) {
                const cleanup = await cleanupExpiredActivityLogs({ batchSize: 500 });
                nextActivityCleanupAt = Date.now() + (6 * 60 * 60 * 1000);
                logger.info('activity_log_retention_processed', cleanup);
            }
            if (Date.now() >= nextStoreBuilderAssetCleanupAt) {
                await require('../services/assets/privateAssets').sweep();
                const cleanup = await cleanupExpiredStoreBuilderAssets({ limit: 100 });
                nextStoreBuilderAssetCleanupAt = Date.now() + (60 * 60 * 1000);
                logger.info('store_builder_asset_cleanup_processed', cleanup);
            }
            if (Date.now() >= nextSubscriptionReconciliationAt) {
                const [downgrades, planChanges] = await Promise.all([
                    processDueDowngrades({ limit: 20 }),
                    processPendingSubscriptionReconciliations({ limit: 20 })
                ]);
                nextSubscriptionReconciliationAt = Date.now() + (60 * 1000);
                if (downgrades.processed > 0) {
                    logger.info('subscription_downgrades_processed', downgrades);
                }
                if (planChanges.processed > 0) {
                    logger.info('subscription_reconciliations_processed', planChanges);
                }
            }
            await sleep(POLL_INTERVAL_MS);
        }
    }

    logger.info('worker_stopped');
    process.exit(0);
};

process.on('SIGINT', () => { shuttingDown = true; });
process.on('SIGTERM', () => { shuttingDown = true; });

run().catch(error => {
    logger.error('worker_fatal', { error });
    process.exit(1);
});
