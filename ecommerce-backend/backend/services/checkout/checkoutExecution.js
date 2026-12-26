'use strict';

const recoveryKeys = require('./recoveryKeys');

const { randomUUID, createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const mongoose = require('mongoose');
const CheckoutAttempt = require('../../models/CheckoutAttempt');
const recovery = require('./checkoutReconciliation');
const { initialGuestAttempt } = require('./initialGuestReads');
const { transactionDeadline, acquireTransaction, withCheckoutRead } = require('./checkoutWindow');
const { sanitizeOrderForCustomer } = require('../orderPrivacyService');
const { enqueueCheckoutNotifications } = require('./checkoutNotifications');
const { checkAuthenticatedBuyer } = require('./checkoutIdentity');
const logger = require('../logger');

// Telemetry is outside the purchase transaction and cannot change the order,
// its receipt, replay identity, recovery or the response returned to the buyer.
function attributePlacement(req, shopId, order) {
    const token = req.headers?.['x-section-click'];
    if (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return;
    Promise.resolve().then(() => require('../storeBuilder/sectionAnalyticsService')
        .recordSectionOrder(shopId, order._id, token)).catch(() => {});
}

const VERSION = 1;
const MAX_LINES = 50;
const MAX_UNITS = 500;
const digest = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) :
    value && typeof value === 'object'
        ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]))
        : value;

const secrets = (shopId, sessionId, proof) => recoveryKeys.candidates('guest-recovery',
    ['checkout-recovery-v1', String(shopId), sessionId, proof], 'base64url');
const recoverySecret = (...args) => secrets(...args)[0];
const cookieName = sessionDigest => 'checkoutRecovery_' + sessionDigest.slice(0, 24);
const issueRecoveryCookie = (req, res, proof, expiresAt) => {
    const production = process.env.NODE_ENV === 'production';
    const name = cookieName(digest([String(req.tenantId), req.body.checkoutSessionId]));
    res.cookie(name, recoverySecret(req.tenantId, req.body.checkoutSessionId, proof), {
        httpOnly: true, secure: production, partitioned: production, sameSite: production ? 'none' : 'lax',
        path: '/api', expires: new Date(expiresAt)
    });
    res.set('Cache-Control', 'no-store');
};
const fault = code => Object.assign(new Error(code), { code });
const errors = {
    SELECTION_UNAVAILABLE: [409, 'A selection changed or is missing. Please review the group.'],
    SELECTION_RESTRICTED: [403, 'This store cannot currently accept this type of selection.'],
    BOX_CAPACITY: [409, 'This box is full. Remove an item or choose a larger box.'],
    BOX_LIMIT: [409, 'Review the allowed quantities or gift message length.'],
    BOX_WINDOW: [409, 'This delivery window is full or unavailable. Edit the box to choose another window or standard delivery.'],
    FIT_INCOMPATIBLE: [409, 'This part is marked incompatible with that vehicle.'],
    DESIGN_REQUIRED: [409, 'This option needs a print design. Open the studio and approve your proof.'],
    DESIGN_EXPIRED: [409, 'Your design proof expired. Open the design and review it again.'],
    QUOTE_CHANGED: [409, 'Prices or terms changed. Review the updated total and confirm again.'],
    QUOTE_EXPIRED: [409, 'This quote expired. Refresh and confirm the latest total.'],
    QUANTITY_CONFLICT: [409, 'Choose a valid quantity for the selected option.'],
    PRODUCT_UNAVAILABLE: [409, 'An option is unavailable. Please review the cart.'],
    PLAN_REVIEW_REQUIRED: [409, 'This store cannot accept orders until its plan is reviewed.'],
    SUBSCRIPTION_INACTIVE: [403, 'This store is not accepting new orders.'],
    CHECKOUT_NOT_PLACED: [409, 'The previous purchase did not commit.'],
    CHECKOUT_CONTACT_INVALID: [400, 'Enter a valid checkout email.'],
    INVALID_CHECKOUT: [400, 'Check your order details and try again.'],
    CHECKOUT_LIMIT: [400, 'Reduce the number of items or quantities before ordering.'],
    INVALID_OTP: [400, 'Phone verification is invalid or expired.'],
    PHONE_OTP_REQUIRED: [400, 'Verify your phone before ordering.'],
    INVALID_PROMOTION: [400, 'Coupon is not valid for this order.'],
    COLLECTION_HOLD: [400, 'Review the order amount and cash on delivery details.'],
    CHECKOUT_CONTACT_MISMATCH: [400, 'The delivery phone must match the verified phone.'],
    CHECKOUT_AUTH_EXPIRED: [403, 'Checkout authorization is missing or expired.'],
    CHECKOUT_KEY_CONFLICT: [409, 'This request was already used for different order details.'],
    CHECKOUT_IN_PROGRESS: [409, 'Checkout is still processing. Check the original request.'],
    OUT_OF_STOCK: [409, 'Insufficient stock for the selected items.'],
    INVENTORY_REVIEW_REQUIRED: [409, 'The selected inventory needs review before ordering.'],
    SHIPPING_REVIEW_REQUIRED: [400, 'Delivery charges changed or expired. Review the charge before ordering.'],
    CHECKOUT_RETRYABLE: [503, 'Checkout could not be completed. Retry the same request.']
};
function rejectCheckout(req, res, err) {
    const key = Object.hasOwn(errors, err?.code) ? err.code : 'CHECKOUT_RETRYABLE';
    if (key === 'PLAN_REVIEW_REQUIRED') logger.warn('checkout_plan_review_required', { requestId: req.id });
    const [status, error] = errors[key];
    return res.status(status).json({ success: false, code: key === 'OUT_OF_STOCK' ? 'INSUFFICIENT_STOCK' : key,
        requestId: req.id, error,
        ...(Number.isInteger(err?.selectionIndex) ? { index: err.selectionIndex } : {}), ...(['QUOTE_CHANGED', 'QUOTE_EXPIRED'].includes(key) && err.quote ? { quote: err.quote } : {}) });
}
const pending = (req, res) => res.status(202).json({
    success: false, code: 'CHECKOUT_PENDING', requestId: req.id, message: 'Checking the original order. Do not place another order.'
});
const snapshot = (newOrder, guest) => ({
    orderId: newOrder._id, total: newOrder.pricing.total,
    ...(guest ? { order: sanitizeOrderForCustomer(newOrder) } : {})
});
const receipt = (res, data, replay) => res.status(replay ? 200 : 201).json({
    success: true, idempotent: replay, message: 'Order placed successfully',
    orderId: data.orderId, total: data.total,
    ...(data.order ? { order: sanitizeOrderForCustomer(data.order) } : {})
});

function identity(req, shopId, guest, statusOnly = false) {
    const body = req.body || {};
    const { checkoutSessionId, phoneVerificationToken, idempotencyKey, ...fields } = body;
    const header = req.get('idempotency-key');
    if (typeof checkoutSessionId !== 'string' || !checkoutSessionId.trim() || checkoutSessionId.length > 120 ||
        (idempotencyKey != null && typeof idempotencyKey !== 'string') ||
        (header && idempotencyKey && header.trim() !== idempotencyKey.trim())) throw fault('INVALID_CHECKOUT');
    // Older clients omitted a request key. Their verified session is the stable namespace.
    const key = (idempotencyKey || header || checkoutSessionId).trim();
    if (!key || key.length > 120) throw fault('INVALID_CHECKOUT');
    if (!statusOnly && (typeof phoneVerificationToken !== 'string' || !phoneVerificationToken || phoneVerificationToken.length > 512)) {
        throw fault('PHONE_OTP_REQUIRED');
    }
    const sessionDigest = digest([String(shopId), checkoutSessionId]);
    const candidates = guest && !statusOnly ? secrets(shopId, checkoutSessionId, phoneVerificationToken) : [];
    const secret = guest && (statusOnly ? req.cookies?.[cookieName(sessionDigest)] : candidates[0]);
    if (guest && !recoveryKeys.currentGrant(secret)) throw fault('CHECKOUT_AUTH_EXPIRED');
    const actor = guest ? digest(['guest', secret]) : digest(['customer', String(req.user.accountId), String(req.user._id)]);
    const _id = digest(['checkout', String(shopId), key]);
    // Include the complete accepted payload, including the signed quote, address,
    // line ordering, consent version and promotion. Never store the raw proof.
    const proofDigest = statusOnly ? null : digest([phoneVerificationToken]);
    const input = statusOnly ? null : canonical(fields);
    const forActor = value => digest([VERSION, _id, value, sessionDigest, proofDigest, input]);
    const fingerprint = statusOnly ? null : forActor(actor);
    const alternatives = candidates.slice(1).map(value => {
        const historical = digest(['guest', value]);
        return { actor: historical, fingerprint: forActor(historical) };
    });
    return { _id, key, shopId, actor, sessionDigest, fingerprint, guest, alternatives };
}

function validateCart(items) {
    if (!Array.isArray(items) || !items.length || items.length > MAX_LINES) throw fault('CHECKOUT_LIMIT');
    let units = 0;
    for (const line of items) {
        const n = line?.quantity;
        if (!Number.isSafeInteger(n) || n < 1 || n > 100 || (units += n) > MAX_UNITS) throw fault('CHECKOUT_LIMIT');

        const product = line.productId || line.product;
        const variant = line.variantId ?? line.selectedVariant?._id;
        if (!mongoose.isObjectIdOrHexString(product) ||
            (variant != null && !mongoose.isObjectIdOrHexString(variant)) ||
            (line.product && line.productId && line.product !== line.productId) ||
            (line.selectedVariant?._id && line.variantId && line.selectedVariant._id !== line.variantId)) {
            throw fault('INVALID_CHECKOUT');
        }
    }
}

const transient = err => err.code === 112 || err.code === 24 || err.hasErrorLabel?.('TransientTransactionError');
const unknown = err => err.hasErrorLabel?.('UnknownTransactionCommitResult') ||
    ['MongoOperationTimeoutError', 'MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoServerSelectionError'].includes(err.name);

const repository = {
    start: remaining => mongoose.startSession({ defaultTimeoutMS: remaining }),
    find: id => recovery.latest(CheckoutAttempt.findOne({ _id: id._id, shop_id: id.shopId })),
    initialGuest: id => initialGuestAttempt(id, repository.find),
    fetch: recovery.findOrder,
    reserve: async (id, order, proofUntil, acceptedReceipt) => {
        const record = {
            _id: id._id, shop_id: id.shopId, orderId: order._id, customerId: order.customer,
            actor: id.actor, sessionDigest: id.sessionDigest, fingerprint: id.fingerprint,
            activeSession: id.sessionDigest, operationId: id.operationId,
            phase: 'prepared', state: 'pending', reconcileAfter: new Date(Date.now() + 30000),
            version: VERSION, receipt: JSON.parse(JSON.stringify(acceptedReceipt)), proofUntil,
            ...(id.guest ? { contact: recovery.contactHash(id.shopId, order.shipping.address.phone) } : {})
        };
        record.receiptDigest = recovery.receiptDigest(record);
        if (id.previousOperation) {
            const changed = await CheckoutAttempt.replaceOne({
                _id: id._id, shop_id: id.shopId, actor: id.actor, fingerprint: id.fingerprint,
                operationId: id.previousOperation, state: { $in: ['failed', 'abandoned'] }
            }, { ...record, previousOperation: id.previousOperation }, { ...recovery.WRITE, runValidators: true });
            if (changed.matchedCount !== 1) throw fault('CHECKOUT_IN_PROGRESS');
        } else {
            await new CheckoutAttempt(record).save({ w: 'majority', timeoutMS: 3500 });
        }
    },
    beginCommit: recovery.beginCommit,
    confirm: recovery.confirm,
    confirmCommitted: recovery.confirmCommitted,
    release: recovery.failKnown,
    notify: enqueueCheckoutNotifications,
    checkBuyer: checkAuthenticatedBuyer
};

function execution(store) {
    async function recover(id, req, res, phase = 'read') {
        const attempt = phase === 'initial' && id.guest && id.fingerprint && store.initialGuest
            ? await store.initialGuest(id) : await store.find(id);
        if (!attempt) return false;
        if (attempt.actor !== id.actor) {
            const prior = id.alternatives?.find(entry => entry.actor === attempt.actor);
            if (prior) Object.assign(id, prior);
        }
        if (attempt.version !== VERSION || attempt.actor !== id.actor || attempt.sessionDigest !== id.sessionDigest ||
            !(attempt.proofUntil > new Date())) throw fault('CHECKOUT_AUTH_EXPIRED');
        if (id.fingerprint && attempt.fingerprint !== id.fingerprint) throw fault('CHECKOUT_KEY_CONFLICT');
        if (['abandoned', 'failed'].includes(attempt.state)) {
            if (!attempt.operationId || attempt.phase !== (attempt.state === 'failed' ? 'aborted' : 'abandoned') || await store.fetch(attempt) ||
                attempt.receiptDigest !== recovery.receiptDigest(attempt)) throw fault('CHECKOUT_AUTH_EXPIRED');
            if (!id.fingerprint) throw fault('CHECKOUT_NOT_PLACED');
            id.previousOperation = attempt.operationId;
            return false;
        }
        const order = await store.fetch(attempt);
        if (!order) {
            if (phase === 'commit') return false;
            if (phase === 'racing' || ((phase === 'initial' || phase === 'read') && id.fingerprint)) throw fault('CHECKOUT_IN_PROGRESS');
            if (attempt.state === 'confirmed') throw fault('CHECKOUT_AUTH_EXPIRED');
            pending(req, res);
            return true;
        }
        if (!recovery.matchesOrder(attempt, order)) throw fault('CHECKOUT_AUTH_EXPIRED');
        if (!id.guest && String(order.customer) !== String(req.user._id)) throw fault('CHECKOUT_AUTH_EXPIRED');
        if (attempt.state !== 'confirmed') await store.confirm(id, order).catch(() => {});
        if (phase === 'commit') attributePlacement(req, id.shopId, order);
        receipt(res, attempt.receipt, true);
        return true;
    }

    async function run({ req, res, guest, shopId, resolveShopId, place }) {
        res.set?.('Cache-Control', 'no-store');
        let id, release;
        try {
            validateCart(req.body.items);
            const replay = await withCheckoutRead(res, async () => {
                // Resolve public routes under the same short read slot as recovery.
                // The transactional route lookup still runs independently on each attempt.
                if (guest && resolveShopId) shopId = await resolveShopId();
                if (!shopId) throw fault('INVALID_CHECKOUT');
                if (!guest) await store.checkBuyer({ shopId, user: req.user, session: null });
                id = identity(req, shopId, guest);
                return recover(id, req, res, 'initial');
            });
            if (replay) return;
            const deadline = transactionDeadline(res, 12000);
            release = await acquireTransaction(res, deadline);
            if (res.destroyed) return;
            const checkDeadline = () => {
                const remaining = deadline - Date.now();
                if (remaining <= 0) throw fault('CHECKOUT_RETRYABLE');
                return Math.min(remaining, 4000);
            };
            for (let attempt = 1; attempt <= 4; attempt++) {
                checkDeadline();
                id.operationId = randomUUID();
                const session = await store.start(Math.max(1, deadline - Date.now()));
                let reserved = false, reservation;
                try {
                    session.startTransaction({ readConcern: { level: 'snapshot' },
                        writeConcern: { w: 'majority' }, maxCommitTimeMS: 4000 });
                    const result = await place(session, id.key, checkDeadline);
                    const { order, proofUntil } = result;
                    await store.notify({ shop_id: shopId, order, session, customer: result.customer,
                        admission: result.admission, checkDeadline });
                    if (Date.now() >= deadline) throw fault('CHECKOUT_RETRYABLE');
                    if (!(proofUntil > new Date())) throw fault('CHECKOUT_AUTH_EXPIRED');
                    result.assertCurrent?.();
                    reservation = order;
                    const acceptedReceipt = snapshot(order, guest);
                    await store.reserve(id, order, proofUntil, acceptedReceipt);
                    checkDeadline();
                    result.assertCurrent?.();
                    await store.beginCommit(id, order);
                    result.assertCurrent?.();
                    reserved = true;
                    // A commit may be retried on this session only. Never abort
                    // after crossing this boundary or start a second purchase.
                    for (let commit = 1; ; commit++) {
                        try {
                            await session.commitTransaction({ timeoutMS: Math.max(1, Math.min(deadline - Date.now(), 4000)) });
                            break;
                        } catch (err) {
                            if (await recover(id, req, res, 'commit')) return;
                            // The first commit returning a definitive transaction
                            // abort permits a new transaction. Never release a
                            // reservation after a prior unknown acknowledgement.
                            if (commit === 1 && !unknown(err) && err.hasErrorLabel?.('TransientTransactionError')) {
                                if (!(await store.release(id, order)).modifiedCount) return pending(req, res);
                                reserved = false;
                                reservation = null;
                                throw err;
                            }
                            if (!unknown(err) || commit >= 2 || Date.now() >= deadline) return pending(req, res);
                        }
                    }
                    await (store.confirmCommitted || store.confirm)(id, order).catch(() => {});
                    attributePlacement(req, shopId, order);
                    for (const effect of result.afterCommit || []) {
                        Promise.resolve().then(effect).catch(() => logger.warn('checkout_followup_failed', { requestId: req.id }));
                    }
                    return receipt(res, acceptedReceipt, false);
                } catch (err) {
                    if (reserved) return pending(req, res);
                    if (session.inTransaction()) await session.abortTransaction().catch(() => {});
                    // Before commit was invoked even a lost reserve write
                    // may safely be compensated by this exact proposed order.
                    if (reservation) await store.release(id, reservation);
                    if (await recover(id, req, res, 'racing')) return;
                    if (err.code === 11000 && (err.keyPattern?._id || err.keyPattern?.activeSession)) throw fault('CHECKOUT_IN_PROGRESS');
                    if (!transient(err)) throw err;
                    const base = req.body.items.length >= 25 ? 140 : 60;
                    const backoff = base * 2 ** (attempt - 1) + Math.floor(Math.random() * 30);
                    if (attempt >= 4 || Date.now() + backoff >= deadline) throw fault('CHECKOUT_IN_PROGRESS');
                    await delay(backoff);
                    if (await recover(id, req, res)) return;
                } finally {
                    await session.endSession().catch(() => {});
                }
            }
        } catch (err) {
            if (!res.headersSent && !res.destroyed) return rejectCheckout(req, res, err);
        } finally {
            release?.();
        }
    }

    async function status(req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const guest = !req.user;
            if (!guest) await store.checkBuyer({ shopId: req.tenantId, user: req.user, session: null });
            const id = identity(req, req.tenantId, guest, true);
            if (!(await recover(id, req, res))) throw fault('CHECKOUT_AUTH_EXPIRED');
        } catch (err) { return rejectCheckout(req, res, err); }
    }
    return { run, status };
}

const checkout = execution(repository);
module.exports = { executeCheckout: checkout.run, checkoutStatus: checkout.status,
    validateCart, execution, issueRecoveryCookie, rejectCheckout, fault, cookieName, identity, digest, pending };
