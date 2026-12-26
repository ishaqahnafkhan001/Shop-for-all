const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../../models/User');
const ConsentLog = require('../../models/ConsentLog');
const { enqueueJob } = require('../jobQueueService');

// Retain the historical dedicated one-click key explicitly during rotation.
// Old unsubscribe links have no expiry, so retirement requires a user-facing opt-out plan.
const signingKeys = () => {
    const current = process.env.MARKETING_UNSUBSCRIBE_SECRET;
    const previous = process.env.MARKETING_UNSUBSCRIBE_PREVIOUS_SECRET;
    const keys = previous ? [current, previous] : [current];
    if (new Set(keys).size !== keys.length || keys.some(value => !value || Buffer.byteLength(value) < 32 ||
        value === process.env.JWT_SECRET || value === process.env.CSRF_SECRET)) {
        throw new Error('Marketing signing keys unavailable');
    }
    return keys;
};
const sign = (payload, key) => crypto.createHmac('sha256', key).update(payload).digest('base64url');
const signToken = (data) => {
    const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
    return payload + '.' + sign(payload, signingKeys()[0]);
};

const parseToken = (token) => {
    const [payload, signature, extra] = String(token || '').split('.');
    if (!payload || extra !== undefined || !signature || payload.length > 512 || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
    if (!signingKeys().some(key => crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload, key))))) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        const id = data?.purpose === 'confirm_intent' ? data.intentId : data?.customerId;
        if (data?.v !== 1 || !/^[a-f\d]{24}$/i.test(data.shopId) || !/^[a-f\d]{24}$/i.test(id)) return null;
        return data;
    } catch { return null; }
};

const createUnsubscribeToken = ({ shopId, customerId }) => signToken({
    v: 1, purpose: 'unsubscribe', shopId: String(shopId), customerId: String(customerId)
});
const parseUnsubscribeToken = (token) => {
    const data = parseToken(token);
    return data?.purpose === 'unsubscribe' ? data : null;
};

const hashEmail = (email) => crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex');
const createConfirmToken = ({ shopId, customerId, orderId, intentId, email, expiresAt }) => signToken({
    v: 1, shopId: String(shopId), emailHash: hashEmail(email),
    ...(intentId
        ? { purpose: 'confirm_intent', intentId: String(intentId) }
        : { purpose: 'confirm', customerId: String(customerId), orderId: String(orderId) }),
    exp: Number(expiresAt || Date.now() + 7 * 24 * 60 * 60 * 1000)
});
const parseConfirmToken = (token) => {
    const data = parseToken(token);
    if (!data || !/^[a-f\d]{64}$/i.test(data.emailHash) || !Number.isFinite(data.exp) || data.exp < Date.now()) return null;
    if (data.purpose === 'confirm_intent') return data;
    if (data.purpose !== 'confirm' || !/^[a-f\d]{24}$/i.test(data.orderId)) return null;
    return data;
};

const createUnsubscribeUrl = ({ shopId, customerId }) => {
    const base = process.env.PUBLIC_API_URL || (process.env.NODE_ENV !== 'production' ? 'http://localhost:5000' : '');
    if (!base) throw new Error('PUBLIC_API_URL is required for marketing email');
    const url = new URL('/api/public/marketing/unsubscribe', base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
        throw new Error('PUBLIC_API_URL must use HTTPS in production');
    }
    url.searchParams.set('token', createUnsubscribeToken({ shopId, customerId }));
    return url.toString();
};

const createConfirmUrl = ({ shopId, customerId, orderId, intentId, email, expiresAt }) => {
    const base = process.env.PUBLIC_API_URL || (process.env.NODE_ENV !== 'production' ? 'http://localhost:5000' : '');
    if (!base) throw new Error('PUBLIC_API_URL is required for marketing confirmation');
    const url = new URL('/api/public/marketing/confirm', base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
        throw new Error('PUBLIC_API_URL must use HTTPS in production');
    }
    url.searchParams.set('token', createConfirmToken({ shopId, customerId, orderId, intentId, email, expiresAt }));
    return url.toString();
};

const newIntentId = () => new mongoose.Types.ObjectId(crypto.randomBytes(12));

const recordCheckoutMarketingConsent = async ({ shopId, customerId, orderId, session }) => {
    const customer = await User.findOne({ _id: customerId, shop_id: shopId, role: 'Customer' })
        .select('email checkoutGuest marketingEmail +guestMarketingEmail').session(session || null).lean();
    if (!customer || customer.marketingEmail?.suppressedAt ||
        (customer.checkoutGuest && !customer.guestMarketingEmail) ||
        (customer.marketingEmail?.consentedAt && !customer.marketingEmail?.unsubscribedAt)) return;
    const now = new Date();
    await User.updateOne(
        { _id: customerId, shop_id: shopId, role: 'Customer', 'marketingEmail.suppressedAt': null },
        { $set: {
            'marketingEmail.pendingAt': now,
            'marketingEmail.pendingOrderId': orderId,
            'marketingEmail.pendingIntentId': newIntentId()
        } },
        { session }
    );
    await enqueueJob({
        queue: 'marketing-consent', name: 'marketing.confirm_email', shop_id: shopId,
        payload: { customerId, orderId },
        idempotencyKey: `marketing.confirm:${shopId}:${orderId}:${customerId}`,
        session
    });
};

// A guest's confirmation grants marketing consent only. Resolve the marketing
// profile after proof and never copy the guest's order, name or phone onto it.
const confirmCheckoutMarketing = async ({ scope, ip, userAgent, session }) => {
    const pending = {
        shop_id: scope.shopId, role: 'Customer', status: 'Active',
        'marketingEmail.suppressedAt': null,
        'marketingEmail.pendingAt': { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        ...(scope.purpose === 'confirm_intent'
            ? { 'marketingEmail.pendingIntentId': scope.intentId }
            : { _id: scope.customerId, 'marketingEmail.pendingOrderId': scope.orderId, checkoutGuest: { $ne: true } })
    };
    const owner = await User.findOne(pending)
        .select('email checkoutGuest marketingEmail.pendingOrderId +guestMarketingEmail').session(session).lean();
    if (!owner?.marketingEmail?.pendingOrderId) return false;
    const email = owner.checkoutGuest ? owner.guestMarketingEmail : owner.email;
    if (!email || hashEmail(email) !== scope.emailHash) return false;
    let profile = owner;
    if (owner.checkoutGuest) {
        profile = await User.findOne({ shop_id: scope.shopId, email })
            .select('role status checkoutGuest marketingEmail').session(session).lean();
        if (profile && (profile.role !== 'Customer' || profile.status !== 'Active' || profile.checkoutGuest ||
            profile.marketingEmail?.suppressedAt)) return false;
    }
    const consumed = await User.updateOne({ ...pending, _id: owner._id }, {
        $unset: { guestMarketingEmail: '', 'marketingEmail.pendingIntentId': '' },
        $set: { 'marketingEmail.pendingAt': null, 'marketingEmail.pendingOrderId': null }
    }, { session });
    if (!consumed.modifiedCount) return false;
    const now = new Date();
    const recipient = await User.findOneAndUpdate(
        { shop_id: scope.shopId, email, role: 'Customer', ...(profile && { _id: profile._id }) },
        {
            $set: {
                'marketingEmail.consentedAt': now,
                'marketingEmail.consentSource': 'email_confirmed_checkout_v1',
                'marketingEmail.unsubscribedAt': null
            },
            $setOnInsert: { fullName: 'Subscriber', password: '!' + crypto.randomBytes(32).toString('hex') }
        },
        { session, upsert: !profile, returnDocument: 'after', runValidators: true }
    );
    await ConsentLog.create([{
        shop_id: scope.shopId, customer_id: recipient._id,
        order_id: owner.checkoutGuest ? null : owner.marketingEmail.pendingOrderId, type: 'marketing',
        version: 'email_confirmed_checkout_v1', acceptedAt: now,
        ip: String(ip || '').slice(0, 80), userAgent: String(userAgent || '').slice(0, 500)
    }], { session });
    return true;
};

const confirmMarketingConsent = async ({ token, ip, userAgent }) => {
    const scope = parseConfirmToken(token);
    if (!scope) return false;
    const session = await mongoose.startSession();
    try {
        return await session.withTransaction(() => confirmCheckoutMarketing({ scope, ip, userAgent, session }));
    } finally { await session.endSession(); }
};

const unsubscribeCustomer = async (token) => {
    const scope = parseUnsubscribeToken(token);
    if (!scope) return false;
    const result = await User.updateOne(
        { _id: scope.customerId, shop_id: scope.shopId, role: 'Customer' },
        { $set: {
            'marketingEmail.unsubscribedAt': new Date(),
            'marketingEmail.pendingAt': null,
            'marketingEmail.pendingOrderId': null
        } }
    );
    return result.matchedCount > 0;
};

module.exports = {
    createUnsubscribeToken, parseUnsubscribeToken, createUnsubscribeUrl,
    createConfirmToken, parseConfirmToken, createConfirmUrl, newIntentId,
    recordCheckoutMarketingConsent, confirmMarketingConsent, unsubscribeCustomer
};
