'use strict';

const boundedTransaction = require('../boundedTransaction');
const { createHash, randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const Shipment = require('../../models/ShipmentIntent');
const Order = require('../../models/Order');
const Shop = require('../../models/Shop');
const Job = require('../../models/Job');
const Subscription = require('../../models/Subscription');
const { allowsSubscriptionAction } = require('../billing/subscriptionAccessResolver');
const { getCourierSummary, COURIER_CREDENTIAL_SELECT } = require('../courierConfigService');
const { toLocalBDPhone } = require('../../utils/phoneUtils');
const { enqueueJob } = require('../jobQueueService');
const adapter = require('./dispatchAdapter');
const { shipmentAmount, inputPaisa, CollectionHold } = require('./codPolicy');
const { accepted } = require('../finance/accepted');
const { facts } = require('../finance/facts');

class ShipmentUnavailable extends Error {}
const hold = () => { throw new CollectionHold('Check the order, courier settings and verified collection amount.'); };
const conflict = (review = false) => {
    const error = new Error(review ? 'Shipment outcome requires review. Do not resend.' :
        'Another shipment request already exists for this order.');
    error.code = review ? 'SHIPMENT_REVIEW_REQUIRED' : 'SHIPMENT_CONFLICT';
    error.statusCode = 409;
    throw error;
};
const equal = (a, b) => String(a) === String(b);
const activeFor = (order, session) => Shipment.findOne({
    shop_id: order.shop_id, orderId: order._id, active: true
}).session(session || null);

async function eligible(shop, order, session) {
    if (!shop || !order || !equal(shop._id, order.shop_id) || !shop.isActive ||
        shop.approvalStatus !== 'Approved' || order.isDeleted ||
        !['Pending', 'Confirmed', 'Processing'].includes(order.status)) hold();
    const subscription = await Subscription.findOne({ shopId: shop._id }).session(session || null).lean();
    if (!subscription || !allowsSubscriptionAction({ subscription, shop, action: 'fulfillment' })) hold();
    // This is an existing obligation. Fence concurrent suspension but accept a
    // renewal when current access still permits work. Never create a plan here.
    if (session) {
        const opts = { session, timestamps: false };
        for (const [Model, id] of [[Subscription, subscription._id], [Shop, shop._id]]) {
            const result = await Model.updateOne({ _id: id }, { $inc: { __v: 1 } }, opts);
            if (result.matchedCount !== 1) hold();
        }
    }
    return true;
}

function normalized(value) {
    if (Array.isArray(value)) return value.map(normalized);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value).sort().map(key => [key, normalized(value[key])]));
    }
    return value;
}
function digest(provider, payload, order, shop) {
    const request = provider === 'pathao' ? payload.request : payload.shipmentInput;
    const pickup = provider === 'pathao' ? shop.pathaoStoreId : shop.couriers?.redx?.pickupStoreId;
    const data = JSON.parse(JSON.stringify({ provider, request, pickup, address: order.shipping.address,
        pricing: accepted(order), order: order._id, tenant: order.shop_id, generation: order.shipmentVersion,
        payment: order.payment.status, financeRevision: order.financeRevision }));
    return createHash('sha256').update(JSON.stringify(normalized(data))).digest('hex');
}

async function liability(order, amount, session) {
    const due = shipmentAmount(order, amount);
    if (order.payment.status === 'Paid') {
        const verifiedAt = +order.payment.verifiedCollection.verifiedAt;
        if (order.payment.transactionId || !(verifiedAt >= +order.createdAt) ||
            (order.payment.paidAt != null && !(+order.payment.paidAt >= +order.createdAt &&
                +order.payment.paidAt <= verifiedAt))) hold();
    }
    const snapshot = accepted(order);
    const ledger = await facts(order, session);
    if (ledger.held || ledger.pending.length || ledger.refundedPaisa ||
        ledger.collectedPaisa + inputPaisa(due) !== snapshot.totalPaisa) hold();
    return due;
}
async function verifyRequest(intent, job, order, session, shop) {
    const p = job?.payload;
    if (!intent?.active || !p || !order || !equal(intent.shop_id, job.shop_id) ||
        !equal(order.shop_id, job.shop_id) || !equal(intent.orderId, order._id) ||
        !equal(order._id, p.orderId) || !equal(intent.jobId, job._id) ||
        (p.shopId && !equal(job.shop_id, p.shopId)) || intent.operationId !== p.operationId ||
        intent.provider !== p.provider || intent.expectedVersion !== order.shipmentVersion ||
        job.queue !== 'courier' || job.name !== (intent.provider === 'pathao' ? 'pathao.sync_order' : 'courier.create_parcel')) hold();
    shop = shop || await Shop.findById(job.shop_id).select(COURIER_CREDENTIAL_SELECT).session(session || null);
    if (!shop || !equal(shop._id, job.shop_id) || !getCourierSummary(shop)[intent.provider]?.enabled ||
        intent.fingerprint !== digest(intent.provider, p, order, shop)) hold();
    const amount = intent.provider === 'pathao' ? p.request?.amount_to_collect : p.shipmentInput?.cashCollectionAmount;
    if (amount === undefined || inputPaisa(await liability(order, amount, session)) !== intent.liabilityPaisa) hold();
    return true;
}

function pathaoRequest(body) {
    const data = {};
    for (const field of ['recipient_name', 'recipient_phone', 'recipient_address', 'item_weight', 'special_instruction']) {
        const value = body[field];
        if (value === undefined) continue;
        if (field === 'item_weight' && typeof value === 'number' && Number.isFinite(value) && value > 0) data[field] = value;
        else if (typeof value === 'string' && value.length <= 500) data[field] = value;
        else hold();
    }
    return data;
}
async function queue({ shopId, orderId, provider, body }, session) {
    const shop = await Shop.findById(shopId).select(COURIER_CREDENTIAL_SELECT).session(session);
    const order = await Order.findOne({ _id: orderId, shop_id: shopId, isDeleted: false })
        .select('+payment.verifiedCollection').session(session);
    if (!shop || !order) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
    const scope = { shop_id: shopId, orderId: order._id };
    const active = await activeFor(order, session);
    if (active && !['queued', 'claimed'].includes(active.state)) conflict(true);
    if (active && active.provider !== provider) conflict();
    const pathao = provider === 'pathao';
    if (!['redx', 'pathao'].includes(provider) || !getCourierSummary(shop)[provider]?.enabled ||
        (pathao && !shop.pathaoStoreId)) hold();
    await eligible(shop, order, session);
    const amount = await liability(order, pathao ? body.amount_to_collect : body.shipmentInput?.cashCollectionAmount, session);
    const payload = { provider, shopId, orderId: order._id };
    if (pathao) payload.request = { ...pathaoRequest(body), amount_to_collect: amount };
    else {
        if (!body.shipmentInput?.deliveryArea || !body.shipmentInput.deliveryAreaId ||
            !toLocalBDPhone(order.shipping?.address?.phone)) hold();
        payload.shipmentInput = { ...body.shipmentInput, cashCollectionAmount: amount };
    }
    if (active) {
        if (digest(provider, payload, order, shop) !== active.fingerprint) conflict();
        if (!await Job.exists({ _id: active.jobId, shop_id: shopId, queue: 'courier',
            'payload.operationId': active.operationId, status: { $in: ['queued', 'running'] } }).session(session)) conflict(true);
        return { order, jobId: active.jobId, replay: true };
    }
    const prior = await Shipment.findOne(scope).sort({ generation: -1 }).session(session);
    if (prior && (prior.active || prior.state !== 'confirmed_failed' || !prior.failureEvidence ||
        prior.generation !== order.shipmentVersion || prior.providerReference)) conflict(true);
    if (!prior && (order.shipmentVersion || order.courierShipment?.status !== 'not_queued' || order.pathaoSyncStatus !== 'not_queued' ||
        await Job.exists({ shop_id: shopId, queue: 'courier',
            'payload.orderId': { $in: [order._id, String(order._id)] } }).session(session))) conflict(true);

    // Existing operations retain their replay and review semantics. Abort the
    // transaction, including eligibility writes, before reserving a new one.
    if (adapter.available() !== true) throw new ShipmentUnavailable();
    const generation = order.shipmentVersion + 1;
    const operationId = payload.operationId = randomUUID();
    const now = new Date();
    const changed = await Order.updateOne({ _id: order._id, shop_id: shopId, isDeleted: false,
        shipmentVersion: order.shipmentVersion, status: order.status, financeRevision: order.financeRevision },
    { $inc: { shipmentVersion: 1 }, $set: {
        shipmentState: 'queued', shippingProvider: provider,
        courierShipment: { provider, status: 'queued', trackingId: '', lastError: '', lastSyncedAt: now },
        ...(pathao ? { pathaoSyncStatus: 'queued', pathaoLastError: '' } : {})
    } }, { session });
    if (!changed.matchedCount) conflict(true);
    order.shipmentVersion = generation;
    const job = await enqueueJob({ queue: 'courier', name: pathao ? 'pathao.sync_order' : 'courier.create_parcel',
        shop_id: shopId, payload, session, maxAttempts: 3, idempotencyKey: 'shipment:' + operationId });
    if (job.payload?.operationId !== operationId) conflict(true);
    await Shipment.create([{ ...scope, operationId, provider, jobId: job._id, state: 'queued',
        generation, expectedVersion: generation, liabilityPaisa: inputPaisa(amount),
        fingerprint: digest(provider, payload, order, shop) }], { session });
    return { order: await Order.findById(order._id).session(session), jobId: job._id, replay: false };
}

async function dispatch(req, res, provider, body) {
    try {
        const { order, jobId, replay } = await boundedTransaction(mongoose.connection, session =>
            queue({ orderId: req.params.id, shopId: req.tenantId, provider, body }, session),
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 12000 });
        return res.status(202).json({ success: true, status: order.shipmentState, jobId,
            data: { _id: order._id, status: order.status, shippingProvider: order.shippingProvider,
                shipmentState: order.shipmentState, courierShipment: { provider, status: order.courierShipment.status },
                payment: { method: order.payment.method, status: order.payment.status } },
            message: replay ? 'Shipment already queued' : 'Shipment queued' });
    } catch (error) {
        if (error instanceof ShipmentUnavailable) {
            return res.status(503).json({ success: false, requestId: req.id,
                code: 'SHIPMENT_UNAVAILABLE', error: 'Courier dispatch is unavailable. No shipment was queued.' });
        }
        const status = error.code === 11000 ? 409 : [400, 404, 409].includes(error.statusCode) ? error.statusCode : 503;
        const review = status === 503 || error.code === 'SHIPMENT_REVIEW_REQUIRED';
        return res.status(status).json({ success: false, requestId: req.id,
            code: review ? 'SHIPMENT_REVIEW_REQUIRED' : status === 409 ? 'SHIPMENT_CONFLICT' : 'SHIPMENT_INVALID',
            error: status === 404 ? 'Order not found.' : status === 400 ? 'Check the courier and COD amount.' :
                review ? 'Check the original shipment before proceeding.' : 'Another shipment request exists.' });
    }
}
module.exports = { activeFor, eligible, verifyRequest, dispatch };
