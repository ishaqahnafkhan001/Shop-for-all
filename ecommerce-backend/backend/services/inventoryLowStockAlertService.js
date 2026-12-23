const Product = require('../models/Product');
const Shop = require('../models/Shop');
const { createNotification } = require('./notificationService');
const { enqueueJob } = require('./jobQueueService');
const {
    getVendorAdminEmails,
    buildVendorEventEmail
} = require('./vendorNotificationEmailService');
const mail = require('./vendorNotificationEmailService');
const logger = require('./logger');
const { hasFeature } = require('./shops/featureAccessService');
const { assertJobEntitlementStillValid } = require('./workers/jobEntitlementService');

const LOW_STOCK_ALERT_QUEUE = 'inventory-alerts';
const LOW_STOCK_ALERT_JOB = 'inventory.low_stock_alert';
const DEFAULT_LOW_STOCK_THRESHOLD = 5;

const toNumber = (value, fallback = 0) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
};


const buildVariantLabel = (variant = {}) => {
    const attributes = Array.isArray(variant.attributes) ? variant.attributes : [];
    const label = attributes
        .map(attribute => [attribute.name, attribute.value].filter(Boolean).join(': '))
        .filter(Boolean)
        .join(', ');

    return label || variant.sku || 'Default variant';
};

const getLowStockThreshold = (product = {}, variant = {}) => (
    toNumber(
        variant?.inventory?.lowStockThreshold,
        toNumber(product?.lowStockThreshold, DEFAULT_LOW_STOCK_THRESHOLD)
    )
);

const shouldQueueLowStockAlert = ({ product, variant, beforeStock, afterStock }) => {
    const threshold = getLowStockThreshold(product, variant);
    return {
        threshold,
        shouldAlert: toNumber(beforeStock) > threshold && toNumber(afterStock) <= threshold
    };
};

const resetLowStockAlertState = async ({ shopId, productId, variantId, session = null }) => Product.updateOne(
    {
        _id: productId,
        shop_id: shopId,
        isDeleted: false,
        'variants._id': variantId
    },
    {
        $set: {
            'variants.$.inventory.lowStockAlertActive': false,
            'variants.$.inventory.lowStockAlertStatus': 'not_triggered',
            'variants.$.inventory.lowStockAlertSentAt': null
        }
    }, { session }
);

const markLowStockAlertQueued = async ({ shopId, productId, variantId, session = null }) => Product.updateOne(
    {
        _id: productId,
        shop_id: shopId,
        isDeleted: false,
        variants: {
            $elemMatch: {
                _id: variantId,
                ...(!session && { 'inventory.lowStockAlertStatus': { $nin: ['queued', 'sent'] } })
            }
        }
    },
    {
        $set: {
            'variants.$.inventory.lowStockAlertActive': true,
            'variants.$.inventory.lowStockAlertStatus': 'queued',
            'variants.$.inventory.lowStockAlertSentAt': null
        }
    }, { session }
);

const markLowStockAlertSent = async ({ shopId, productId, variantId }) => Product.updateOne(
    {
        _id: productId,
        shop_id: shopId,
        isDeleted: false,
        'variants._id': variantId
    },
    {
        $set: {
            'variants.$.inventory.lowStockAlertActive': true,
            'variants.$.inventory.lowStockAlertStatus': 'sent',
            'variants.$.inventory.lowStockAlertSentAt': new Date()
        }
    }
);

const markLowStockAlertFailed = async ({ shopId, productId, variantId }) => Product.updateOne(
    {
        _id: productId,
        shop_id: shopId,
        isDeleted: false,
        'variants._id': variantId
    },
    {
        $set: {
            'variants.$.inventory.lowStockAlertActive': true,
            'variants.$.inventory.lowStockAlertStatus': 'failed'
        }
    }
);

const enqueueLowStockAlertFromStockChange = async ({
    shopId,
    productId,
    variantId,
    beforeStock,
    afterStock,
    source = 'inventory',
    referenceId = null,
    session = null,
    observedProduct = null
}) => {
    try {
        if (!shopId || !productId || !variantId) return null;
        if (!(await hasFeature(shopId, 'lowStockAlerts'))) {
            return null;
        }

        const product = observedProduct || await Product.findOne({
            _id: productId,
            shop_id: shopId,
            isDeleted: false
        }).select('title slug lowStockThreshold variants').lean();

        if (!product) return null;
        const variant = (product.variants || []).find(item => String(item._id) === String(variantId));
        if (!variant) return null;

        const { threshold, shouldAlert } = shouldQueueLowStockAlert({
            product,
            variant,
            beforeStock,
            afterStock
        });

        if (toNumber(afterStock) > threshold) {
            await resetLowStockAlertState({ shopId, productId, variantId, session });
            return null;
        }

        if (!shouldAlert) return null;

        const currentStatus = variant?.inventory?.lowStockAlertStatus || (variant?.inventory?.lowStockAlertActive ? 'sent' : 'not_triggered');
        // A transactional adjustment already proved a new threshold crossing.
        // Its movement owns the event even if a previous job is still queued.
        if (!session && ['queued', 'sent'].includes(currentStatus)) return null;

        const thresholdCrossingVersion = referenceId || `${toNumber(beforeStock)}:${toNumber(afterStock)}:${threshold}`;
        const idempotencyKey = [
            'low-stock',
            shopId,
            productId,
            variantId,
            thresholdCrossingVersion
        ].join(':');

        const job = await enqueueJob({
            queue: LOW_STOCK_ALERT_QUEUE,
            name: LOW_STOCK_ALERT_JOB,
            shop_id: shopId,
            payload: {
                productId,
                variantId,
                beforeStock: toNumber(beforeStock),
                afterStock: toNumber(afterStock),
                threshold,
                source,
                referenceId
            },
            idempotencyKey,
            session
        });

        if (!job?._id) return null;

        await markLowStockAlertQueued({ shopId, productId, variantId, session });
        return job;
    } catch (error) {
        if (session) throw error;
        logger.warn('low_stock_alert_enqueue_failed', {
            shopId,
            productId,
            variantId,
            source,
            error
        });
        return null;
    }
};

const enqueueLowStockAlertsForLogs = async (logs = [], checkoutProducts = null) => {
    const stockLogs = (logs || []).filter(log => log?.shop_id && log?.productId && log?.variantId);
    const results = [];

    for (const log of stockLogs) {
        // The sale only decremented stock. Above-threshold lines with an
        // idle latch need neither another capability read nor a reset write.
        const product = checkoutProducts?.get(String(log.productId));
        const variant = product?.variants?.find(v => String(v._id) === String(log.variantId));
        if (variant && String(product.shop_id) === String(log.shop_id) && log.type === 'ORDER' &&
            log.afterStock <= log.beforeStock && !variant.inventory?.lowStockAlertActive &&
            ['not_triggered', undefined, null].includes(variant.inventory?.lowStockAlertStatus) &&
            log.afterStock > getLowStockThreshold(product, variant)) continue;
        results.push(await enqueueLowStockAlertFromStockChange({
            shopId: log.shop_id,
            productId: log.productId,
            variantId: log.variantId,
            beforeStock: log.beforeStock,
            afterStock: log.afterStock,
            source: log.type || 'inventory',
            referenceId: log.referenceId
        }));
    }

    return results.filter(Boolean);
};

const processLowStockAlertJob = async (job) => {
    if (job.name !== LOW_STOCK_ALERT_JOB) {
        throw new Error(`Unsupported inventory alert job: ${job.name}`);
    }

    const {
        productId,
        variantId,
        beforeStock,
        afterStock,
        threshold,
        source
    } = job.payload || {};

    if (!(await hasFeature(job.shop_id, 'lowStockAlerts'))) {
        await resetLowStockAlertState({
            shopId: job.shop_id,
            productId,
            variantId
        });
        logger.info('low_stock_alert_cancelled_plan_blocked', {
            jobId: job._id,
            shopId: job.shop_id,
            productId,
            variantId
        });
        return {
            cancelled: true,
            reason: 'Low-stock alerts are not included in the current plan.'
        };
    }

    const [shop, product] = await Promise.all([
        Shop.findById(job.shop_id).select('shopName name subdomain').lean(),
        Product.findOne({
            _id: productId,
            shop_id: job.shop_id,
            isDeleted: false
        }).select('title slug lowStockThreshold variants').lean()
    ]);

    if (!shop || !product) {
        logger.info('low_stock_alert_noop_missing_resource', {
            jobId: job._id,
            shopId: job.shop_id,
            productId
        });
        return null;
    }

    const variant = (product.variants || []).find(item => String(item._id) === String(variantId));
    if (!variant) {
        logger.info('low_stock_alert_noop_missing_variant', {
            jobId: job._id,
            productId,
            variantId
        });
        return null;
    }

    const effectiveThreshold = Number.isFinite(Number(threshold))
        ? Number(threshold)
        : getLowStockThreshold(product, variant);
    const currentStock = toNumber(variant.stock);

    if (currentStock > effectiveThreshold) {
        await resetLowStockAlertState({
            shopId: job.shop_id,
            productId,
            variantId
        });
        logger.info('low_stock_alert_noop_restocked', {
            jobId: job._id,
            productId,
            variantId,
            currentStock,
            threshold: effectiveThreshold
        });
        return null;
    }

    const shopName = shop.shopName || shop.name || 'Your store';
    const variantLabel = buildVariantLabel(variant);
    const sku = variant.sku || 'N/A';
    const productTitle = product.title || 'Product';
    const adminBaseUrl = String(process.env.ADMIN_APP_URL || process.env.ADMIN_URL || '').replace(/\/+$/, '');
    const actionUrl = adminBaseUrl ? `${adminBaseUrl}/dashboard/products/edit/${product._id}` : '';
    const title = `Low stock: ${productTitle}`;
    const message = `${productTitle} (${variantLabel}) has ${currentStock} left. Low-stock threshold is ${effectiveThreshold}.`;

    await assertJobEntitlementStillValid({
        job,
        feature: 'lowStockAlerts'
    });
    await createNotification({
        shop_id: job.shop_id,
        type: 'inventory',
        sourceJobId: job._id,
        title,
        message,
        entityType: 'Product',
        entityId: product._id,
        severity: 'warning',
        metadata: {
            productId,
            variantId,
            beforeStock,
            afterStock,
            currentStock,
            threshold: effectiveThreshold,
            source
        }
    });

    const recipients = await getVendorAdminEmails(job.shop_id);
    if (recipients.length === 0) {
        logger.warn('low_stock_alert_no_recipient', {
            jobId: job._id,
            shopId: job.shop_id
        });
        await markLowStockAlertFailed({
            shopId: job.shop_id,
            productId,
            variantId
        });
        return null;
    }

    const html = buildVendorEventEmail({
        title,
        intro: `A product variant in ${shopName} has reached its configured low-stock threshold.`,
        rows: [
            { label: 'Product', value: productTitle },
            { label: 'Variant', value: variantLabel },
            { label: 'SKU', value: sku },
            { label: 'Previous stock', value: toNumber(beforeStock) },
            { label: 'Current stock', value: currentStock },
            { label: 'Low-stock threshold', value: effectiveThreshold }
        ],
        actionLabel: 'Review product',
        actionUrl
    });

    await assertJobEntitlementStillValid({
        job,
        feature: 'lowStockAlerts'
    });
    await mail.sendVendorNotificationEmail({
        to: recipients,
        idempotencyKey: `inventory.low_stock:${job._id}`,
        subject: `Low stock warning: ${productTitle}`,
        senderName: 'ScaleUp Inventory',
        type: 'admin',
        html,
        text: `${message}\nSKU: ${sku}`
    });

    await markLowStockAlertSent({
        shopId: job.shop_id,
        productId,
        variantId
    });

    logger.info('low_stock_alert_sent', {
        jobId: job._id,
        shopId: job.shop_id,
        productId,
        variantId,
        recipientCount: recipients.length
    });

    return true;
};

module.exports = {
    LOW_STOCK_ALERT_QUEUE,
    LOW_STOCK_ALERT_JOB,
    DEFAULT_LOW_STOCK_THRESHOLD,
    buildVariantLabel,
    getLowStockThreshold,
    shouldQueueLowStockAlert,
    enqueueLowStockAlertFromStockChange,
    enqueueLowStockAlertsForLogs,
    processLowStockAlertJob,
    markLowStockAlertQueued,
    markLowStockAlertSent,
    markLowStockAlertFailed
};
