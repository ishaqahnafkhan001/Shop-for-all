'use strict';

const recoveryKeys = require('./recoveryKeys');

const { randomUUID, timingSafeEqual } = require('node:crypto');
const { Types } = require('mongoose');
const Attempt = require('../../models/CheckoutAttempt');
const { digest, fault } = require('./checkoutExecution');
const { latest, receiptDigest, WRITE } = require('./checkoutReconciliation');

const name = id => 'checkoutClosure_' + id.slice(0, 24);
const signatures = (shop, id, session, expires) => recoveryKeys.candidates('checkout-closure',
    ['checkout-closure-v1', String(shop), id, session, expires]);

// Only server-generated keys are eligible. This capability permits sealing a
// missing reservation, never reading a receipt, cancelling or issuing an order.
function issue(req, res) {
    const key = 'checkout-' + randomUUID();
    const shop = String(req.tenantId);
    const id = digest(['checkout', shop, key]);
    const session = digest([shop, req.body.checkoutSessionId]);
    const expires = Date.now() + 86400000;
    const production = process.env.NODE_ENV === 'production';
    res.cookie(name(id), expires + '.' + signatures(shop, id, session, expires)[0], {
        httpOnly: true, secure: production, partitioned: production, sameSite: production ? 'none' : 'lax',
        path: '/api/storefront', expires: new Date(expires)
    });
    return key;
}

async function closeUnstarted(req, { _id, sessionDigest }) {
    const deny = () => { throw fault('CHECKOUT_AUTH_EXPIRED'); };
    const shop = req.tenantId;
    const value = req.cookies?.[name(_id || '')];
    if (!_id || !sessionDigest || typeof value !== 'string' || !/^\d{13}\.(?:[a-zA-Z0-9_-]{1,24}\.)?[a-f0-9]{64}$/.test(value)) deny();
    const expires = Number(value.slice(0, 13));
    const signature = value.slice(14);
    if (expires <= Date.now() || !signatures(shop, _id, sessionDigest, expires).some(candidate =>
        candidate.length === signature.length && timingSafeEqual(Buffer.from(candidate), Buffer.from(signature)))) deny();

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
        await Attempt.insertMany([record], { ...WRITE, ordered: true });
    } catch (err) {
        if (err.code !== 11000) throw err;
        const prior = await latest(Attempt.findOne({ _id, shop_id: shop, actor, sessionDigest,
            state: 'failed', phase: 'aborted', reviewReason: 'closed_before_reservation' }));
        if (!prior || prior.receiptDigest !== receiptDigest(prior)) deny();
    }
    throw fault('CHECKOUT_NOT_PLACED');
}

module.exports = { issue, closeUnstarted };
