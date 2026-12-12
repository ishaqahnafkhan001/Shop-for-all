'use strict';

const { createHmac, randomUUID, timingSafeEqual } = require('node:crypto');
const { Types } = require('mongoose');
const Attempt = require('../../models/CheckoutAttempt');
const { digest, fault } = require('./checkoutExecution');
const { latest, receiptDigest } = require('./checkoutReconciliation');

const name = id => 'checkoutClosure_' + id.slice(0, 24);
const mac = (shop, id, session, expires) => createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify(['checkout-closure-v1', String(shop), id, session, expires])).digest('hex');

// Only server-generated keys are eligible. This capability permits sealing a
// missing reservation, never reading a receipt, cancelling or issuing an order.
function issue(req, res) {
    const key = 'checkout-' + randomUUID();
    const shop = String(req.tenantId);
    const id = digest(['checkout', shop, key]);
    const session = digest([shop, req.body.checkoutSessionId]);
    const expires = Date.now() + 86400000;
    const production = process.env.NODE_ENV === 'production';
    res.cookie(name(id), expires + '.' + mac(shop, id, session, expires), {
        httpOnly: true, secure: production, partitioned: production, sameSite: production ? 'none' : 'lax',
        path: '/api/storefront', expires: new Date(expires)
    });
    return key;
}

async function closeUnstarted(req, { _id, sessionDigest }) {
    const deny = () => { throw fault('CHECKOUT_AUTH_EXPIRED'); };
    const shop = req.tenantId;
    const value = req.cookies?.[name(_id || '')];
    if (!_id || !sessionDigest || typeof value !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(value)) deny();
    const expires = Number(value.slice(0, 13));
    const signature = mac(shop, _id, sessionDigest, expires);
    if (expires <= Date.now() || !timingSafeEqual(Buffer.from(value.slice(14)), Buffer.from(signature))) deny();

    // This record competes for exactly the same unique key as reserve().
    // A late request has a different actor and fingerprint and cannot replace
    // this terminal record. An existing purchase or uncertain attempt wins.
    const actor = digest(['closure', signature]);
    const record = {
        _id, shop_id: shop, sessionDigest, actor, fingerprint: digest(['never-submit', signature]),
        orderId: new Types.ObjectId(), operationId: randomUUID(), version: 1,
        state: 'failed', phase: 'aborted', decisionAt: new Date(), proofUntil: new Date(expires),
        reviewReason: 'closed_before_reservation', receipt: { closedBeforeReservation: true }
    };
    record.receiptDigest = receiptDigest(record);
    try {
        await new Attempt(record).save({ w: 'majority', timeoutMS: 3500 });
    } catch (err) {
        if (err.code !== 11000) throw err;
        const prior = await latest(Attempt.findOne({ _id, shop_id: shop, actor, sessionDigest,
            state: 'failed', phase: 'aborted', reviewReason: 'closed_before_reservation' }));
        if (!prior || prior.receiptDigest !== receiptDigest(prior)) deny();
    }
    throw fault('CHECKOUT_NOT_PLACED');
}

module.exports = { issue, closeUnstarted };
