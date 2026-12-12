'use strict';

const { randomUUID } = require('node:crypto');
const Attempt = require('../../models/CheckoutAttempt');
const { createOtp, verifyOtp, markOtpDeliveryFailed, PURPOSES } = require('../otpService');
const sms = require('../sms/smsProviderService');
const { normalizeBDPhone } = require('../../utils/phoneUtils');
const { checkAuthenticatedBuyer } = require('./checkoutIdentity');
const { latest, contactHashes, confirm, matchesOrder, findOrder, receiptDigest } = require('./checkoutReconciliation');
const { digest, cookieName, pending, rejectCheckout, fault } = require('./checkoutExecution');

const deny = () => { throw fault('CHECKOUT_AUTH_EXPIRED'); };
const scope = req => {
    const { idempotencyKey: key, checkoutSessionId: session } = req.body || {};
    if (key == null && session == null) return {};
    if (![key, session].every(x => typeof x === 'string' && x.trim() && x.length <= 120)) deny();
    return { _id: digest(['checkout', String(req.tenantId), key.trim()]),
        sessionDigest: digest([String(req.tenantId), session]) };
};

async function discover(req, res, phone) {
    if (!phone && req.body?.closeIfUnstarted === true) {
        return require('./checkoutClosure').closeUnstarted(req, scope(req));
    }
    const shop = req.tenantId;
    const filters = { shop_id: shop, createdAt: { $gte: new Date(Date.now() - 86400000) }, ...scope(req) };
    if (phone) {
        filters.contact = { $in: contactHashes(shop, phone) };
    } else if (req.user) {
        await checkAuthenticatedBuyer({ shopId: shop, user: req.user });
        filters.actor = digest(['customer', String(req.user.accountId), String(req.user._id)]);
    } else {
        const actors = Object.entries(req.cookies || {}).filter(([key, value]) =>
            /^checkoutRecovery_[a-f0-9]{24}$/.test(key) && require('./recoveryKeys').currentGrant(value)
        ).slice(0, 24).map(([, value]) => digest(['guest', value]));
        if (!actors.length) deny();
        filters.actor = { $in: actors };
        filters.proofUntil = { $gt: new Date() };
    }

    const a = await latest(Attempt.findOne(filters).sort({ createdAt: -1, _id: -1 }));
    if (!a || a.version !== 1) deny();
    if (!phone && !req.user) {
        const secret = req.cookies[cookieName(a.sessionDigest)];
        if (!secret || digest(['guest', secret]) !== a.actor || !(a.proofUntil > new Date())) deny();
    }
    if (a.state === 'abandoned' || a.state === 'failed') {
        if (!a.operationId || a.phase !== (a.state === 'failed' ? 'aborted' : 'abandoned') || await findOrder(a) || a.receiptDigest !== receiptDigest(a)) deny();
        throw fault('CHECKOUT_NOT_PLACED');
    }
    const order = await findOrder(a);
    if (!order && a.state === 'pending') return pending(req, res);
    if (!matchesOrder(a, order)) deny();
    if (phone) {
        if (!a.receipt.order || normalizeBDPhone(order.shipping?.address?.phone) !== phone) deny();
    } else if (req.user) {
        if (String(order.customer) !== String(req.user._id) || a.receipt.order) deny();
    } else if (!a.receipt.order) deny();

    if (a.state === 'pending') await confirm({ _id: a._id, shopId: shop }, order).catch(() => {});
    return res.json({ success: true, idempotent: true, orderId: order._id,
        createdAt: a.createdAt, total: a.receipt.total });
}

const protect = handler => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { return await handler(req, res); }
    catch (error) { return rejectCheckout(req, res, error); }
};
const challenge = (req, requestId) => {
    const phone = typeof req.body?.phone === 'string' && normalizeBDPhone(req.body.phone);
    if (!phone || typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId)) throw fault('INVALID_OTP');
    return { identifier: phone, purpose: PURPOSES.checkoutRecovery, channel: 'sms',
        metadata: { shopId: String(req.tenantId), requestId } };
};

const send = protect(async (req, res) => {
    const requestId = randomUUID();
    const params = challenge(req, requestId);
    // A lookup never reveals whether the number has an order before verification.
    const token = await createOtp(params);
    if (!token.success) return res.status(429).json({ success: false, code: 'OTP_RATE_LIMITED', requestId: req.id });
    try {
        await sms.sendSms({ mobile: params.identifier,
            message: 'Your recent checkout recovery code is ' + token.otp + '. Do not share this code.' });
    } catch {
        await markOtpDeliveryFailed({ ...params, otp: token.otp });
        throw fault('CHECKOUT_RETRYABLE');
    }
    return res.json({ success: true, requestId });
});
const verify = protect(async (req, res) => {
    const params = challenge(req, req.body?.requestId);
    const otp = req.body?.otp;
    if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) throw fault('INVALID_OTP');
    const verified = await verifyOtp({ ...params, otp, consume: true });
    if (!verified.success) throw fault('INVALID_OTP');
    return discover(req, res, params.identifier);
});

module.exports = { recent: protect((req, res) => discover(req, res)), send, verify };
