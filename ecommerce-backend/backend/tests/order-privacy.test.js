'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { Types } = require('mongoose');
const { EventEmitter } = require('node:events');
const {
    sanitizeOrderForCustomer, sanitizeOrderDetailForCustomer, sanitizeOrdersForCustomer, sanitizeTrackedOrder
} = require('../services/orderPrivacyService');
const logger = require('../services/logger');
const { requestContext } = require('../middlewares/requestContext');
const { errorHandler } = require('../middlewares/error');

const marker = 'private-fixture-value';
const forbidden = new RegExp(marker + '|buyingPrice|checkoutIdentity|verifiedCollection|codLiabilityPaisa|__v|transactionId|rawResponse|internalNote|otp|staffId|shop_id|customer_id');
const assertClean = value => assert.equal(forbidden.test(JSON.stringify(value)), false, 'A private field escaped');

test('receipt, history, detail, tracking and return projections do not inherit document fields', () => {
    const product = new Types.ObjectId();
    const order = {
        _id: new Types.ObjectId(), __v: 3, checkoutIdentity: { accountId: marker }, shop_id: marker,
        customer: { email: marker, checkoutGuest: true }, checkoutIdempotencyKey: marker,
        courierShipment: { rawResponse: marker, lastError: marker, charge: 100 }, pathaoLastError: marker,
        items: [{
            productId: { _id: product, staffId: marker, images: ['https://example.invalid/test?token=' + marker] },
            title: 'Shirt', attributes: [{ name: 'Color', value: 'Red', internalNote: marker }],
            quantity: 1, price: 1200, total: 1200, buyingPrice: 599, hidden: marker
        }],
        status: 'Cancelled', createdAt: new Date(),
        pricing: { total: 1200, shipping: 0, buyingPrice: 599 },
        payment: { status: 'Pending', method: 'COD', transactionId: marker,
            verifiedCollection: { reference: marker }, codLiabilityPaisa: 120000 },
        promotion: { code: 'SALE', ignored: marker },
        shipping: { cost: 30, rateSnapshot: { ruleId: marker }, address: {
            fullName: 'Buyer', city: 'Dhaka', phone: '01700000000', newField: marker } },
        cancellation: { cancelledBy: 'vendor', note: marker, reason: marker },
        timeline: [{ type: 'internal', message: marker }],
        toObject: () => { throw Error('Broad serialization attempted'); }
    };
    const request = {
        _id: new Types.ObjectId(), requestedBy: marker, status: 'Received', reason: marker, proof: {
            images: [{ url: marker }] }, internalNote: marker,
        refund: { reference: marker, status: 'Pending', amount: 300, updatedBy: marker }
    };
    const receipt = sanitizeOrderForCustomer(order);
    const detail = sanitizeOrderDetailForCustomer(order);
    const [history] = sanitizeOrdersForCustomer([order]);
    const track = sanitizeTrackedOrder(order, request, { canRequestReturn: false });
    for (const projection of [receipt, history, detail, track]) {
        assertClean(projection);
        assert.equal(projection._id, String(order._id));
        assert.equal(projection.items[0].productId, String(product));
        assert.deepEqual(projection.items[0].attributes, [{ name: 'Color', value: 'Red' }]);
    }
    assert.equal(order.items[0].buyingPrice, 599);
    assert.equal(history.shipping, undefined);
    assert.equal(receipt.shipping.address, undefined);
    assert.equal(detail.shipping.address.phone, '017****0000');
    assert.deepEqual(sanitizeOrderForCustomer(receipt), receipt);
    assert.equal(track.shippingCost, 0);
    assert.equal(track.totalAmount, 1200);
    assert.deepEqual(track.returnRequest.refund, { status: 'Pending', amount: 300 });
    assert.equal(track.returnRequest.reason, '');
    assert.equal(track.returnRequest.proof, undefined);
    assert.equal(track.cancellation.reason, '');
    assert.equal(track.shippingAddress.phone, '017****0000');
});

test('unknown nested values cannot masquerade as scalar customer fields', () => {
    const poison = { secret: marker, toHexString: marker, toJSON: () => marker };
    const order = {
        _id: poison, status: poison, updatedAt: poison,
        items: [{ productId: poison, title: poison, price: poison, attributes: [{ value: poison }] }],
        pricing: { discount: poison }, promotion: { code: poison, freeShipping: poison },
        payment: { method: poison, paidAt: poison }, shipping: { address: { phone: poison, city: poison } }
    };
    assertClean(sanitizeOrderForCustomer(order));
    assertClean(sanitizeTrackedOrder(order, { refund: { status: poison } }, {}));
    assertClean(sanitizeOrdersForCustomer([order]));
});

test('logs and fallback errors redact request URLs, query values, proofs and driver details', t => {
    const lines = [];
    for (const key of ['log', 'warn', 'error']) t.mock.method(console, key, line => lines.push(line));
    const error = Object.assign(new Error('E11000 ' + marker), {
        name: 'MongoServerError', code: 11000, keyValue: { email: marker }
    });
    const req = {
        headers: { 'x-request-id': marker }, originalUrl: '/reset/' + marker + '?token=' + marker,
        method: 'POST', route: { path: '/reset/:token' }
    };
    const res = Object.assign(new EventEmitter(), {
        statusCode: 200,
        setHeader(name, value) { this[name] = value; },
        status(value) { this.statusCode = value; return this; },
        json(body) { this.body = body; this.emit('finish'); }
    });
    requestContext(req, res, () => errorHandler(error, req, res, assert.fail));
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'DUPLICATE_VALUE');
    assert.equal(res.body.requestId, res['x-request-id']);
    assert.match(res.body.requestId, /^[0-9a-f-]{36}$/);
    assert.equal(res.body.stack, undefined);
    assertClean(res.body);
    logger.warn('write_failed', {
        idempotencyKey: marker, rawResponse: marker, checkoutSessionId: marker,
        nested: { originalUrl: marker, path: marker, query: marker, recoveryProof: marker },
        headers: { authorization: marker }, error
    });
    assert.equal(lines.length, 3);
    assert.equal(lines.some(line => /private-fixture-value|E11000|keyValue|\.test\.js/.test(line)), false);
    assert.equal(JSON.parse(lines[0]).route, '/reset/:token');
    assert.equal(JSON.parse(lines[1]).requestId, req.id);
});

test('EA-26 fallback responses control validation, conflict and unknown errors and never write twice', t => {
    const logs = [];
    t.mock.method(console, 'error', line => logs.push(line));
    const req = { id: 'synthetic-request', method: 'POST', originalUrl: '/reset/' + marker };
    for (const [input, status, code] of [
        [{ name: 'ValidationError', errors: { field: { message: marker } } }, 400, 'INVALID_REQUEST'],
        [{ name: 'CastError', kind: 'ObjectId' }, 404, 'NOT_FOUND'],
        [{ status: 409 }, 409, 'CONFLICT'],
        [{ status: 200 }, 500, 'INTERNAL_ERROR'],
        [{ statusCode: 503 }, 500, 'INTERNAL_ERROR']
    ]) {
        const res = {
            status(value) { this.statusCode = value; return this; },
            json(body) { this.body = body; }
        };
        errorHandler(Object.assign(new Error(marker), input), req, res, assert.fail);
        assert.equal(res.statusCode, status);
        assert.equal(res.body.code, code);
        assert.equal(res.body.requestId, req.id);
        assert.equal(res.body.success, false);
        assertClean(res.body);
    }
    const response = { headersSent: true, status: assert.fail, destroy: t.mock.fn() };
    errorHandler(new Error(marker), req, response, assert.fail);
    assert.equal(response.destroy.mock.callCount(), 1);
    assert.equal(logs.some(line => line.includes(marker)), false);
});
