const crypto = require('crypto');
const User = require('../models/User');
const Product = require('../models/Product');
const Shop = require('../models/Shop');
const CustomerEmailCampaign = require('../models/CustomerEmailCampaign');
const CustomerEmailRecipient = require('../models/CustomerEmailRecipient');
const Job = require('../models/Job');
const { enqueueJob } = require('./jobQueueService');
const { sendMail, getFromEmail } = require('./mail/mailService');
const { isResendEnabled } = require('./mail/providers/resendProvider');
const { customerMessageTemplate } = require('./mail/templates/customMessageTemplate');
const { productPromotionTemplate } = require('./mail/templates/productPromotionTemplate');
const { escapeHtml } = require('./mail/templates/escapeHtml');
const { sanitizePublicProduct } = require('./publicProductSerializer');
const { hasFeature } = require('./shops/featureAccessService');
const { assertJobEntitlementStillValid } = require('./workers/jobEntitlementService');
const { createUnsubscribeUrl } = require('./marketing/marketingPreferenceService');

const { PLATFORM_ROOT_DOMAIN, isValidHostname, getPlatformSubdomainFromHostname,
    isCustomDomainFullyVerified, isValidCustomDomain, normalizeCustomDomain } = require('../utils/domainUtils');

const RETRY_WINDOW_MS = 23 * 60 * 60 * 1000; // Resend retains idempotency keys for 24 hours.
const MAX_ATTEMPTS = 3;
const cleanText = (value = '', max = 2000) => String(value || '').trim().slice(0, max);

const customerQuery = (shopId) => ({
    shop_id: shopId,
    role: 'Customer',
    status: { $ne: 'Suspended' },
    email: { $exists: true, $ne: '' },
    'marketingEmail.consentedAt': { $type: 'date' },
    'marketingEmail.unsubscribedAt': null,
    'marketingEmail.suppressedAt': null
});

const buildStoreBaseUrl = (shop = {}, customAllowed = false) => {
    const custom = shop.customDomain;
    if (customAllowed && isCustomDomainFullyVerified(custom) &&
        normalizeCustomDomain(custom.domain) === custom.domain && isValidCustomDomain(custom.domain)) {
        return 'https://' + custom.domain;
    }
    const host = shop.subdomain + '.' + PLATFORM_ROOT_DOMAIN;
    if (!shop.subdomain || !isValidHostname(host) || normalizeCustomDomain(host) !== host ||
        getPlatformSubdomainFromHostname(host) !== shop.subdomain ||
        (process.env.NODE_ENV === 'production' && process.env.PLATFORM_ROOT_DOMAIN !== PLATFORM_ROOT_DOMAIN)) {
        return '';
    }
    return 'https://' + host;
};

async function destination(shop) {
    if (!shop) return '';
    const customAllowed = isCustomDomainFullyVerified(shop.customDomain) && await hasFeature(shop._id, 'customDomain');
    return buildStoreBaseUrl(shop, customAllowed);
}

const createCampaignJob = async ({ shopId, sentBy, type, subject, operationId, message = '', productId = null, scheduledFor = null }) => {
    if (scheduledFor !== null && (typeof scheduledFor !== 'string' ||
        !Number.isFinite(Date.parse(scheduledFor)) || new Date(scheduledFor).toISOString() !== scheduledFor)) {
        throw Object.assign(new Error('Invalid campaign schedule.'), { statusCode: 400 });
    }
    if (typeof operationId !== 'string' || !/^[a-f0-9-]{36}$/.test(operationId)) {
        throw Object.assign(new Error('A campaign operation ID is required.'), { statusCode: 400 });
    }
    const cleanSubject = cleanText(subject, 160);
    const cleanMessage = cleanText(message, 5000);
    if (!cleanSubject || (type === 'plain' && !cleanMessage)) {
        const error = new Error('Subject and message are required.');
        error.statusCode = 400;
        throw error;
    }
    const inputFingerprint = crypto.createHash('sha256').update(JSON.stringify([
        String(sentBy), type, cleanSubject, cleanMessage, productId ? String(productId) : null,
        ...(scheduledFor ? [scheduledFor] : [])
    ])).digest('hex');
    const replay = async () => {
        const campaign = await CustomerEmailCampaign.findOne({ shopId, operationId }).select('+inputFingerprint');
        if (!campaign) return null;
        if (campaign.inputFingerprint !== inputFingerprint) {
            throw Object.assign(new Error('Campaign operation ID conflicts with existing input.'), { statusCode: 409 });
        }
        const job = await Job.findOne({ shop_id: shopId, queue: 'customer-email',
            idempotencyKey: 'customer_email:' + campaign._id }).select('_id');
        if (!job || !campaign.recipientSnapshotReady) {
            throw Object.assign(new Error('Campaign preparation is pending or needs review. Check history.'), { statusCode: 409 });
        }
        return { campaign, job, replayed: true };
    };
    const previous = await replay();
    if (previous) return previous;
    if (scheduledFor && Date.parse(scheduledFor) <= Date.now()) {
        throw Object.assign(new Error('Choose a future time for the campaign.'), { statusCode: 400 });
    }
    const shop = await Shop.findById(shopId).select('shopName subdomain customDomain').lean();
    if (!shop) {
        const error = new Error('Shop not found.');
        error.statusCode = 404;
        throw error;
    }
    let product = null;
    if (type === 'product') {
        const source = await Product.findOne({
            _id: productId, shop_id: shopId, isDeleted: false, isActive: true, status: 'Published'
        }).lean();
        if (!source) {
            const error = new Error('Product not found.');
            error.statusCode = 404;
            throw error;
        }
        const publicProduct = sanitizePublicProduct(source);
        product = {
            _id: publicProduct._id, slug: publicProduct.slug, title: publicProduct.title,
            description: publicProduct.description, images: publicProduct.images, pricing: publicProduct.pricing
        };
    }

    const storeBaseUrl = type === 'product' ? await destination(shop) : '';
    if (type === 'product' && !storeBaseUrl) {
        throw Object.assign(new Error('Store destination unavailable.'), { statusCode: 503 });
    }
    const customers = await User.find(customerQuery(shopId)).select('fullName email').lean();
    if (customers.length === 0) {
        const error = new Error('No customers have opted in to marketing email for this store.');
        error.statusCode = 400;
        throw error;
    }
    try {
        createUnsubscribeUrl({ shopId, customerId: customers[0]._id });
        if (!getFromEmail('admin') || (isResendEnabled() && !process.env.RESEND_API_KEY) ||
            (!isResendEnabled() && (!process.env.ADMIN_EMAIL_USER || !process.env.ADMIN_EMAIL_PASS))) {
            throw new Error('Marketing email provider is incomplete');
        }
    } catch {
        const error = new Error('Marketing email configuration is incomplete. Contact your platform administrator.');
        error.statusCode = 503;
        throw error;
    }
    let campaign;
    try {
        campaign = await CustomerEmailCampaign.create({
            shopId, sentBy, operationId, inputFingerprint, type, scheduledFor, subject: cleanSubject, message: cleanMessage,
            storeName: shop.shopName || 'Store', senderEmail: getFromEmail('admin'), storeBaseUrl,
            productId: product?._id || null, productSnapshot: product,
            recipientCount: customers.length, recipientSnapshotReady: false, status: 'preparing'
        });
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.operationId) {
            const existing = await replay();
            if (existing) return existing;
        }
        throw error;
    }
    try {
        for (let offset = 0; offset < customers.length; offset += 500) {
            await CustomerEmailRecipient.insertMany(customers.slice(offset, offset + 500).map(customer => ({
                shopId, campaignId: campaign._id, customerId: customer._id,
                email: customer.email.trim().toLowerCase(), customerName: customer.fullName,
                idempotencyKey: `campaign/${campaign._id}/customer/${customer._id}`,
                provider: isResendEnabled() ? 'resend' : 'smtp'
            })), { ordered: true });
        }
        return await CustomerEmailCampaign.db.transaction(async session => {
            const ready = await CustomerEmailCampaign.findOneAndUpdate({
                _id: campaign._id, shopId, status: 'preparing', recipientSnapshotReady: false
            }, { $set: { recipientSnapshotReady: true, status: 'queued' } }, { session, returnDocument: 'after' });
            if (!ready) throw new Error('Campaign preparation ownership changed.');
            const job = await enqueueJob({
                queue: 'customer-email', session, runAt: scheduledFor,
                name: type === 'product' ? 'customers.product_campaign' : 'customers.bulk_email',
                shop_id: shopId, payload: { campaignId: campaign._id },
                idempotencyKey: 'customer_email:' + campaign._id, maxAttempts: 10
            });
            return { campaign: ready, job };
        }, { writeConcern: { w: 'majority' } });
    } catch (error) {
        await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId, status: 'preparing' },
            { $set: { status: 'failed', lastError: 'Could not prepare campaign recipients.' } });
        throw error;
    }
};

// The worker claims the same Job document. A claim and a cancellation cannot
// both commit. Never describe a handoff to a provider as reversible.
async function cancelCampaign({ shopId, campaignId, actor }) {
    const unavailable = () => Object.assign(new Error('The campaign is no longer waiting to send.'), { statusCode: 409 });
    return CustomerEmailCampaign.db.transaction(async session => {
        const filter = { _id: campaignId, shopId, ...(actor.role === 'VendorAdmin' ? {} : { sentBy: actor._id }) };
        const campaign = await CustomerEmailCampaign.findOne(filter).session(session);
        if (!campaign) throw Object.assign(new Error('Campaign not found.'), { statusCode: 404 });
        if (campaign.status === 'cancelled') return false;
        if (campaign.status !== 'queued' || !campaign.recipientSnapshotReady) throw unavailable();
        const job = await Job.updateOne({
            shop_id: shopId, queue: 'customer-email', idempotencyKey: 'customer_email:' + campaignId,
            status: 'queued', attempts: 0
        }, { $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: 'Cancelled by merchant' } }, { session });
        if (!job.modifiedCount) throw unavailable();
        const recipients = await CustomerEmailRecipient.updateMany({
            campaignId, shopId, status: 'queued', attempts: 0
        }, { $set: { status: 'cancelled' } }, { session });
        if (recipients.modifiedCount !== campaign.recipientCount) throw unavailable();
        campaign.status = 'cancelled';
        await campaign.save({ session });
        return true;
    }, { writeConcern: { w: 'majority' } });
}

const buildRecipientHtml = (campaign, recipient) => {
    const html = campaign.type === 'product'
        ? productPromotionTemplate({
            storeName: campaign.storeName, customerName: recipient.customerName,
            subject: campaign.subject, message: campaign.message,
            product: campaign.productSnapshot,
            productUrl: `${campaign.storeBaseUrl}/products/${campaign.productSnapshot?.slug || campaign.productId}`
        })
        : customerMessageTemplate({
            senderName: campaign.storeName, name: recipient.customerName || 'Customer',
            email: recipient.email, subject: campaign.subject, message: campaign.message,
            year: campaign.createdAt.getUTCFullYear()
        });
    const unsubscribeUrl = createUnsubscribeUrl({ shopId: campaign.shopId, customerId: recipient.customerId });
    return html.replace('</body>', `<p style="font:12px Arial,sans-serif;text-align:center;color:#64748b">Marketing email from ${escapeHtml(campaign.storeName)}. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p></body>`);
};

const refreshCampaignCounts = async (campaign) => {
    const rows = await CustomerEmailRecipient.aggregate([
        { $match: { shopId: campaign.shopId, campaignId: campaign._id } },
        { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const count = Object.fromEntries(rows.map(row => [row._id, row.count]));
    const accepted = (count.accepted || 0) + (count.delivered || 0);
    const failed = (count.failed || 0) + (count.bounced || 0) + (count.complained || 0);
    const uncertain = count.uncertain || 0;
    const pending = (count.queued || 0) + (count.retryable || 0) + (count.submitting || 0);
    const status = pending ? 'sending'
        : uncertain ? 'needs_attention' : failed && !accepted ? 'failed' : 'completed';
    await CustomerEmailCampaign.updateOne(
        { _id: campaign._id, shopId: campaign.shopId, status: { $ne: 'cancelled' } },
        { $set: {
            sentCount: accepted, deliveredCount: count.delivered || 0,
            failedCount: failed, skippedCount: count.suppressed || 0,
            uncertainCount: uncertain, status,
            lastError: uncertain ? 'Some provider outcomes need reconciliation.'
                : failed ? `${failed} recipient emails failed.` : ''
        } }
    );
    return { pending, status };
};

function validRetry(recipient, now, attempt = recipient.attempts) {
    const first = recipient.firstSubmissionAt;
    return recipient.provider === 'resend' && recipient.idempotencyKey ===
        'campaign/' + recipient.campaignId + '/customer/' + recipient.customerId &&
        first instanceof Date && +first <= +now && +now - first < RETRY_WINDOW_MS &&
        Number.isInteger(attempt) && attempt > 0 && attempt < MAX_ATTEMPTS;
}

const claimRecipient = async (row, now) => {
    const staleAt = new Date(now.getTime() - 5 * 60 * 1000);
    const claimable = row.status === 'queued' ||
        (row.status === 'retryable' && row.nextAttemptAt && row.nextAttemptAt <= now) ||
        (row.status === 'submitting' && row.claimedAt && row.claimedAt <= staleAt);
    if (!claimable) return null;
    const retry = row.status === 'retryable';
    const observed = retry ? {
        provider: row.provider, customerId: row.customerId, idempotencyKey: row.idempotencyKey,
        firstSubmissionAt: row.firstSubmissionAt ?? null, attempts: row.attempts, nextAttemptAt: row.nextAttemptAt
    } : {};
    if (retry && !validRetry(row, now)) {
        await CustomerEmailRecipient.updateOne({
            _id: row._id, shopId: row.shopId, campaignId: row.campaignId, status: row.status, ...observed
        }, { $set: { status: 'uncertain', nextAttemptAt: null,
            lastError: 'Retry evidence requires review.' }, $unset: { claimId: '' } });
        return null;
    }
    const claimId = crypto.randomUUID();
    const recipient = await CustomerEmailRecipient.findOneAndUpdate(
        {
            _id: row._id, shopId: row.shopId, campaignId: row.campaignId,
            status: row.status, attempts: { $lt: MAX_ATTEMPTS },
            ...observed,
            ...(row.status === 'submitting' ? { claimedAt: { $lte: staleAt } } : {})
        },
        { $set: {
            status: 'submitting', claimId, claimedAt: now, nextAttemptAt: null,
            firstSubmissionAt: row.firstSubmissionAt || now
        }, $inc: { attempts: 1 } },
        { returnDocument: 'after' }
    );
    if (!recipient) return null;
    if (row.status === 'submitting' && (row.provider !== 'resend' ||
        now.getTime() - new Date(row.firstSubmissionAt || row.claimedAt).getTime() >= RETRY_WINDOW_MS)) {
        await CustomerEmailRecipient.updateOne(
            { _id: recipient._id, shopId: recipient.shopId, claimId },
            { $set: { status: 'uncertain', lastError: 'Provider submission outcome requires reconciliation.' }, $unset: { claimId: '' } }
        );
        return null;
    }
    return recipient;
};

const classifySendError = (error, recipient) => {
    const status = Number(error?.response?.status || 0);
    const code = String(error?.response?.data?.name || error?.response?.data?.code || '');
    if (code === 'invalid_idempotent_request') return 'uncertain';
    if (recipient.provider === 'resend' && status >= 400 && status < 500 &&
        status !== 429 && code !== 'concurrent_idempotent_requests') return 'failed';
    if (status === 429 && code !== 'concurrent_idempotent_requests' && validRetry(recipient, new Date())) return 'retryable';
    return 'uncertain';
};

async function campaignAuthority(campaign) {
    const { linked, staffGrant } = require('./identity/session');
    const actor = await require('../models/User').findOne({ _id: campaign.sentBy, shop_id: campaign.shopId,
        role: { $in: ['VendorAdmin', 'VendorStaff'] }, status: 'Active' }).lean();
    if (!actor?.account_id || !actor.membership_id) return false;
    const [account, member] = await Promise.all([
        require('../models/Account').findById(actor.account_id).lean(),
        require('../models/ShopMembership').findById(actor.membership_id).lean()
    ]);
    if (!linked(account, actor, member)) return false;
    return actor.role === 'VendorAdmin' || (await staffGrant(actor, member))?.permissions?.customers === true;
}

const processCustomerEmailCampaignJob = async (job) => {
    const campaign = await CustomerEmailCampaign.findOne({ _id: job.payload?.campaignId, shopId: job.shop_id });
    if (!campaign) throw new Error('Customer email campaign not found');
    const revoked = { cancelled: true, reason: 'Campaign authorization unavailable' };
    const revoke = async () => {
        await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId: job.shop_id, status: { $in: ['queued', 'sending'] } },
            { $set: { status: 'cancelled', lastError: revoked.reason } });
        return revoked;
    };
    if (!await campaignAuthority(campaign)) return revoke();
    if (!campaign.recipientSnapshotReady) {
        await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId: job.shop_id },
            { $set: { status: 'needs_attention', lastError: 'Legacy campaign has no consented recipient snapshot; create a new campaign.' } });
        return;
    }
    if (!(await hasFeature(job.shop_id, 'emailCampaigns'))) {
        await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId: job.shop_id },
            { $set: { status: 'cancelled', lastError: 'Customer email campaigns are not included in the current plan.' } });
        return { cancelled: true, reason: 'Customer email campaigns are not included in the current plan.' };
    }
    if (!['queued', 'sending'].includes(campaign.status)) return { cancelled: true, reason: 'Campaign no longer active.' };
    const started = await CustomerEmailCampaign.updateOne(
        { _id: campaign._id, shopId: job.shop_id, status: 'queued' },
        { $set: { status: 'sending', lastError: '' } }
    );
    if (campaign.status === 'queued' && !started.modifiedCount) return { cancelled: true, reason: 'Campaign state changed.' };

    const now = new Date();
    const rows = await CustomerEmailRecipient.find({
        shopId: job.shop_id, campaignId: campaign._id,
        $or: [
            { status: 'queued' }, { status: 'retryable', nextAttemptAt: { $lte: now } },
            { status: 'submitting', claimedAt: { $lte: new Date(+now - 300000) } }
        ]
    }).sort({ createdAt: 1, _id: 1 }).limit(5);
    for (const row of rows) {
        if (!(await hasFeature(job.shop_id, 'emailCampaigns'))) {
            await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId: job.shop_id },
                { $set: { status: 'cancelled', lastError: 'Campaign stopped because the email feature is unavailable.' } });
            return { cancelled: true, reason: 'Email campaign feature is unavailable.' };
        }
        if (!await campaignAuthority(campaign)) return revoke();
        await assertJobEntitlementStillValid({ job, feature: 'emailCampaigns' });
        if (row.status === 'submitting' || row.attempts >= MAX_ATTEMPTS) {
            // An abandoned handoff needs provider review even inside the deduplication window.
            await CustomerEmailRecipient.updateOne({ _id: row._id, shopId: job.shop_id, campaignId: campaign._id,
                status: row.status, attempts: row.attempts, claimedAt: row.claimedAt },
            { $set: { status: 'uncertain', lastError: 'Provider outcome requires review.' } });
            continue;
        }
        const recipient = await claimRecipient(row, new Date());
        if (!recipient) continue;
        const scope = { _id: recipient._id, shopId: job.shop_id, campaignId: campaign._id, claimId: recipient.claimId };
        if (recipient.provider !== (isResendEnabled() ? 'resend' : 'smtp') ||
            campaign.senderEmail !== getFromEmail('admin')) {
            await CustomerEmailRecipient.updateOne(scope,
                { $set: { status: 'uncertain', lastError: 'Mail provider or sender changed after campaign was queued.' }, $unset: { claimId: '' } });
            continue;
        }
        const linkChanged = campaign.type === 'product' && (!campaign.storeBaseUrl ||
            campaign.storeBaseUrl !== await destination(await Shop.findById(job.shop_id).select('subdomain customDomain').lean()));
        // Keep the opt-in read last, after any asynchronous destination checks.
        const customer = await User.findOne({
            _id: recipient.customerId, ...customerQuery(job.shop_id), email: recipient.email
        }).select('_id').lean();
        if (!customer) {
            await CustomerEmailRecipient.updateOne(scope,
                { $set: { status: 'suppressed', lastError: 'Marketing consent absent or customer unavailable.' }, $unset: { claimId: '' } });
            continue;
        }
        // Account for time spent on consent, authority and destination lookups.
        if (linkChanged || (row.status === 'retryable' && !validRetry(recipient, new Date(), recipient.attempts - 1))) {
            await CustomerEmailRecipient.updateOne(scope,
                { $set: { status: 'uncertain', lastError: 'Store destination or retry window requires review.' },
                    $unset: { claimId: '' } });
            continue;
        }
        try {
            const response = await sendMail({
                type: 'admin', to: recipient.email, subject: campaign.subject,
                senderName: campaign.storeName, html: buildRecipientHtml(campaign, recipient),
                idempotencyKey: recipient.provider === 'resend' ? recipient.idempotencyKey : undefined,
                tags: recipient.provider === 'resend' ? [
                    { name: 'shop_id', value: String(job.shop_id) },
                    { name: 'campaign_id', value: String(campaign._id) },
                    { name: 'recipient_id', value: String(recipient._id) }
                ] : undefined
            });
            const providerMessageId = recipient.provider === 'resend'
                ? String(response?.id || '') : String(response?.messageId || '');
            if (!providerMessageId) throw new Error('Provider response omitted message ID');
            await CustomerEmailRecipient.updateOne({ ...scope, status: 'submitting' }, {
                $set: { status: 'accepted', providerMessageId, acceptedAt: new Date(), lastError: '' },
                $unset: { claimId: '' }
            });
        } catch (error) {
            const status = classifySendError(error, recipient);
            await CustomerEmailRecipient.updateOne(scope, {
                $set: {
                    status,
                    nextAttemptAt: status === 'retryable' ? new Date(Date.now() + Math.min(60000, recipient.attempts * 15000)) : null,
                    lastError: status === 'uncertain' ? 'Provider outcome unknown; review before resending.' : 'Provider rejected or failed request.'
                },
                $unset: { claimId: '' }
            });
        }
    }
    const progress = await refreshCampaignCounts(campaign);
    if (progress.pending) return { pending: true, delayMs: rows.length ? 1000 : 15000 };
};

const recoverStaleCampaignQueueing = async ({ limit = 20 } = {}) => {
    const cutoff = new Date(Date.now() - 5 * 60 * 1000);
    const interrupted = { operationId: { $type: 'string' }, status: { $in: ['preparing', 'queued'] },
        recipientSnapshotReady: false, updatedAt: { $lte: cutoff } };
    const ids = await CustomerEmailCampaign.find(interrupted).sort({ updatedAt: 1, _id: 1 }).limit(limit).select('_id').lean();
    if (ids.length) await CustomerEmailCampaign.updateMany(
        { ...interrupted, _id: { $in: ids.map(row => row._id) } },
        { $set: { status: 'needs_attention', lastError: 'Recipient snapshot was interrupted; recreate this campaign.' } }
    );
    const campaigns = await CustomerEmailCampaign.find({
        operationId: { $type: 'string' }, status: { $in: ['queued', 'sending'] }, recipientSnapshotReady: true, updatedAt: { $lte: cutoff }
    }).sort({ updatedAt: 1, _id: 1 }).limit(limit).select('_id shopId type').lean();
    for (const campaign of campaigns) {
        const scope = {
            shop_id: campaign.shopId,
            queue: 'customer-email',
            name: campaign.type === 'product' ? 'customers.product_campaign' : 'customers.bulk_email',
            idempotencyKey: `customer_email:${campaign._id}`
        };
        const existing = await Job.findOne(scope).select('status').lean();
        if (existing?.status === 'dead') {
            await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId: campaign.shopId },
                { $set: { status: 'needs_attention', lastError: 'Campaign worker exhausted retries.' } });
            continue;
        }
        if (existing?.status === 'completed') {
            const progress = await refreshCampaignCounts(campaign);
            if (progress.pending) await CustomerEmailCampaign.updateOne(
                { _id: campaign._id, shopId: campaign.shopId },
                { $set: { status: 'needs_attention', lastError: 'Worker finished with unresolved recipients.' } }
            );
            continue;
        }
        // A new campaign and its job share one commit. A missing job is an
        // inconsistency, never authorization to recreate a delivery.
        const patch = !existing || existing.status === 'cancelled'
            ? { status: 'needs_attention', lastError: 'Campaign delivery needs review.' }
            : { updatedAt: new Date() };
        await CustomerEmailCampaign.updateOne({ _id: campaign._id, shopId: campaign.shopId,
            status: { $in: ['queued', 'sending'] }, updatedAt: { $lte: cutoff } }, { $set: patch });
    }
    return { checked: campaigns.length };
};

module.exports = {
    buildStoreBaseUrl, createCampaignJob, cancelCampaign, processCustomerEmailCampaignJob,
    refreshCampaignCounts, customerQuery, claimRecipient, classifySendError,
    recoverStaleCampaignQueueing
};
