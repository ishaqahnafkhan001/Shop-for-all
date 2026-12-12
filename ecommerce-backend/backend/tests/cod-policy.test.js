const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const Order = require('../models/Order');
const { CollectionHold, totalPaisa, initializeCod, assertFulfillment, shipmentAmount, refundablePaisa } =
    require('../services/orders/codPolicy');
const { guestPaymentSchema, createOrderSchema } = require('../validations/orderValidation');
const { sanitizeOrderForCustomer } = require('../services/orderPrivacyService');
const { buildRedxParcelPayload } = require('../services/redx/redxService');

const order = () => ({
    _id: new Types.ObjectId(), shop_id: new Types.ObjectId(), customer: new Types.ObjectId(), status: 'Pending',
    items: [{ productId: new Types.ObjectId(), variantId: new Types.ObjectId(), title: 'Item',
        quantity: 2, price: 100, total: 200, buyingPrice: 10, couponDiscount: 0 }],
    pricing: { subtotal: 200, discount: 0, shipping: 80.15, tax: 0, total: 280.15 },
    shipping: { zone: 'Inside Dhaka', cost: 80.15, address: {
        fullName: 'Synthetic Customer', phone: '01700000000', addressLine: '123 Example Road', city: 'Dhaka'
    } },
    payment: { method: 'COD', status: 'Pending', codLiabilityPaisa: 28015 }
});
const proof = () => ({ amountPaisa: 28015, verifiedAt: new Date(), reference: 'synthetic-proof' });

test('CO-05 checkout accepts COD only, including both legacy guest aliases', () => {
    for (const fields of [{}, { paymentMethod: 'COD' }, { payment: { method: 'COD' } }]) {
        assert.ifError(guestPaymentSchema.validate(fields).error);
    }
    for (const method of ['BKASH', 'NAGAD', 'CARD', 'unknown', null, '', ['COD']]) {
        assert.ok(guestPaymentSchema.validate({ paymentMethod: method }).error);
        assert.ok(guestPaymentSchema.validate({ paymentMethod: 'COD', payment: { method } }).error);
        assert.ok(guestPaymentSchema.validate({ paymentMethod: method, payment: { method: 'COD' } }).error);
        assert.ok(createOrderSchema.extract('payment').validate({ method }).error);
    }
    for (const payment of [null, {}, { method: 'COD', status: 'Paid' }, { method: 'COD', verifiedCollection: proof() }]) {
        assert.ok(guestPaymentSchema.validate({ payment }).error);
        assert.ok(createOrderSchema.extract('payment').validate(payment).error);
    }
});

test('CO-05 new order model binds the validated liability and rejects unverified settlement', async () => {
    const row = order();
    delete row.payment.codLiabilityPaisa;
    const document = new Order(row);
    await document.validate();
    assert.equal(document.payment.codLiabilityPaisa, 28015);
    for (const fields of [{ method: 'CARD' }, { status: 'Paid' }, { verifiedCollection: proof() }, { codLiabilityPaisa: 0 }]) {
        await assert.rejects(new Order({ ...row, payment: { ...row.payment, ...fields } }).validate(), CollectionHold);
    }
    assert.equal(totalPaisa({ subtotal: 1, discount: 0.9, shipping: 0.2 }), 30);
    assert.throws(() => totalPaisa({ subtotal: 1, discount: 0.911, shipping: 0.2 }), CollectionHold);
});

test('CO-05 courier collection is derived only from the outstanding exact COD balance', () => {
    const row = order();
    for (const amount of [undefined, 280.15, '280.15']) assert.equal(shipmentAmount(row, amount), 280.15);
    for (const amount of [0, null, false, [], {}, '', ' ', '2.8015e2', '280.150', 280.151, 280, 281, Infinity, NaN, -1]) {
        assert.throws(() => shipmentAmount(row, amount), CollectionHold);
    }
    const redx = { order: row, shop: { couriers: { redx: { enabled: true, tokenEncrypted: 'fixture', pickupStoreId: '42' } } },
        shipmentInput: { deliveryArea: 'Dhaka', deliveryAreaId: '1' } };
    assert.equal(buildRedxParcelPayload(redx).cash_collection_amount, 280.15);
    redx.shipmentInput.cashCollectionAmount = 0;
    assert.throws(() => buildRedxParcelPayload(redx), CollectionHold);
    Object.assign(row.payment, { status: 'Paid', verifiedCollection: proof() });
    assert.equal(shipmentAmount(row), 0);
    assert.equal(buildRedxParcelPayload(redx).cash_collection_amount, 0);
    assert.throws(() => shipmentAmount(row, 280.15), CollectionHold);
    row.status = 'Delivered';
    assert.equal(refundablePaisa(row), 28015);
});

test('CO-05 a fully discounted shipment needs consistent lines, promotion and shipping', () => {
    const row = order();
    Object.assign(row.pricing, { total: 0, discount: 200, shipping: 0 });
    row.shipping.cost = 0;
    row.payment.codLiabilityPaisa = 0;
    assert.throws(() => shipmentAmount(row, 0), CollectionHold);
    row.promotion = { code: 'FULL', discountAmount: 200 };
    row.items[0].couponDiscount = 200;
    initializeCod(row);
    assert.equal(shipmentAmount(row, 0), 0);
    assert.throws(() => refundablePaisa({ ...row, status: 'Delivered' }), CollectionHold);
    row.shipping.cost = 1;
    assert.throws(() => shipmentAmount(row), CollectionHold);
    row.shipping.cost = 0;
    row.items[0].quantity = 3;
    assert.throws(() => shipmentAmount(row), CollectionHold);
});

test('CO-05 isolated historical examples are held without inferring payment or writing liability', () => {
    const cases = [
        { method: 'CARD' }, { method: 'BKASH', status: 'Paid', verifiedCollection: proof() },
        { status: 'Failed' }, { status: 'Refunded' }, { status: 'Paid' }, { transactionId: 'unverified' },
        { codLiabilityPaisa: undefined }, { codLiabilityPaisa: 0 }, { verifiedCollection: proof() },
        ...[{ amountPaisa: 0 }, { amountPaisa: 28014 }, { amountPaisa: 28016 }, { reference: ' ' },
            { verifiedAt: new Date(Date.now() + 60000) }, { verifiedAt: null }].map(fields =>
            ({ status: 'Paid', verifiedCollection: { ...proof(), ...fields } }))
    ];
    for (const fields of cases) {
        const row = order();
        Object.assign(row.payment, fields);
        const original = structuredClone(row.payment);
        for (const status of ['Confirmed', 'Processing', 'Shipped', 'Delivered']) {
            assert.throws(() => assertFulfillment(row, status), CollectionHold);
        }
        assert.throws(() => shipmentAmount(row), CollectionHold);
        assert.throws(() => refundablePaisa({ ...row, status: 'Delivered' }), CollectionHold);
        assert.deepEqual(row.payment, original);
    }
    for (const status of ['Cancelled', 'Returned', 'Delivered', 'Shipped']) {
        assert.throws(() => shipmentAmount({ ...order(), status }), CollectionHold);
        assert.throws(() => assertFulfillment({ ...order(), status }, 'Pending'), CollectionHold);
    }
});

test('CO-05 explicit evidence cannot leak through JSON, customer replay or hydrated defaults', () => {
    const row = order();
    Object.assign(row.payment, { status: 'Paid', verifiedCollection: proof() });
    const document = Order.hydrate(row);
    assert.equal(shipmentAmount(document), 0);
    assert.equal(JSON.parse(JSON.stringify(document)).payment.verifiedCollection, undefined);
    assert.equal(sanitizeOrderForCustomer(row).payment.verifiedCollection, undefined);
    assert.equal(sanitizeOrderForCustomer(document).payment.verifiedCollection, undefined);
    assert.equal(row.payment.verifiedCollection.reference, 'synthetic-proof');
    delete row.payment.method;
    assert.throws(() => shipmentAmount(Order.hydrate(row)), CollectionHold);
});
