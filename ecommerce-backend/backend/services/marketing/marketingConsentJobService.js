const User = require('../../models/User');
const Shop = require('../../models/Shop');
const { sendMail } = require('../mail/mailService');
const { escapeHtml } = require('../mail/templates/escapeHtml');
const { createConfirmUrl, newIntentId } = require('./marketingPreferenceService');

const processMarketingConsentJob = async (job, send = sendMail) => {
    if (job.name !== 'marketing.confirm_email') throw new Error('Unsupported marketing consent job');
    const pending = {
        _id: job.payload?.customerId, shop_id: job.shop_id, role: 'Customer', status: 'Active',
        'marketingEmail.pendingOrderId': job.payload?.orderId,
        'marketingEmail.pendingAt': { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        'marketingEmail.suppressedAt': null
    };
    const customer = await User.findOne(pending)
        .select('email checkoutGuest +guestMarketingEmail marketingEmail.pendingAt marketingEmail.pendingIntentId').lean();
    if (!customer) return;
    const email = customer.checkoutGuest ? customer.guestMarketingEmail : customer.email;
    if (!email) return;
    if (customer.checkoutGuest && await User.exists({
        shop_id: job.shop_id, email,
        $or: [
            { role: { $ne: 'Customer' } }, { status: 'Suspended' },
            { 'marketingEmail.suppressedAt': { $ne: null } },
            { 'marketingEmail.consentedAt': { $ne: null }, 'marketingEmail.unsubscribedAt': null }
        ]
    })) return;
    const shop = await Shop.findOne({ _id: job.shop_id, isActive: true }).select('shopName').lean();
    if (!shop?.shopName) return;
    const shopName = String(shop.shopName).replace(/\s+/g, ' ').trim();
    if (!shopName) return;
    let intentId = customer.marketingEmail.pendingIntentId;
    if (!intentId) {
        // A previously queued intent can still send a neutral link. Never put
        // order or customer IDs into a newly issued confirmation.
        intentId = newIntentId();
        const claimed = await User.updateOne({ ...pending, 'marketingEmail.pendingIntentId': null },
            { $set: { 'marketingEmail.pendingIntentId': intentId } });
        if (!claimed.modifiedCount) return;
    }
    const url = createConfirmUrl({
        shopId: job.shop_id, intentId, email,
        expiresAt: new Date(customer.marketingEmail.pendingAt).getTime() + 7 * 24 * 60 * 60 * 1000
    });
    await send({
        type: 'admin', to: email,
        subject: `Confirm your email subscription to ${shopName}`,
        senderName: shopName,
        text: `Confirm your subscription to offers from ${shopName} within 7 days: ${url}`,
        html: `<div style="font:16px Arial,sans-serif;line-height:1.6"><h1>Confirm your subscription</h1><p>Confirm your email address to subscribe to offers from ${escapeHtml(shopName)}. This link expires in 7 days.</p><p><a href="${escapeHtml(url)}">Confirm subscription</a></p><p>If you did not request this, ignore this email.</p></div>`,
        idempotencyKey: `marketing-confirmation/${job.shop_id}/${intentId}`
    });
};

module.exports = { processMarketingConsentJob };
