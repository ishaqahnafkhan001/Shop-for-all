'use strict';

// No socket, merchant credential, paid call or external delivery. These tests
// observe local request shaping only. No provider guarantee is inferred.
const { randomBytes } = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { sealPathao, encryptSecret } = require('../utils/secretCrypto');
const pathao = require('../services/pathaoService');
const redx = require('../services/redx/redxService');
const dispatch = require('../services/orders/dispatchAdapter');
const { verify } = require('../services/finance/verification');
const { readAiConfig } = require('../config/ai');
const { sendResendMail } = require('../services/mail/providers/resendProvider');

function isolated(t, reply) {
    const original = process.env;
    const adapter = axios.defaults.adapter;
    const calls = [];
    process.env = { ...original, REDX_BASE_URL: 'https://parcel.invalid',
        SFA_COURIER_KEYS: JSON.stringify({ active: 'case', keys: { case: randomBytes(32).toString('hex') } }),
        RESEND_API_KEY: randomBytes(32).toString('hex') };
    axios.defaults.adapter = async config => {
        calls.push(config);
        return { data: reply(config, calls.length) };
    };
    t.after(() => { process.env = original; axios.defaults.adapter = adapter; });
    return calls;
}

test('Courier base configuration rejects plaintext and non-origin destinations before creating a request', async t => {
    const calls = isolated(t, () => ({}));
    for (const origin of ['http://courier.invalid', 'https://user@courier.invalid',
        'https://courier.invalid/path', 'https://courier.invalid?x=1', 'courier.invalid']) {
        process.env.PATHAO_BASE_URL = process.env.REDX_BASE_URL = origin;
        await assert.rejects(pathao.createPathaoOrder('fixture', {}));
        assert.throws(() => redx.getApiBaseUrl());
    }
    assert.equal(calls.length, 0);
    process.env.REDX_BASE_URL = 'https://parcel.invalid/v1.0.0-beta/';
    assert.equal(redx.getApiBaseUrl(), 'https://parcel.invalid/v1.0.0-beta');
});

const shopId = '234567890123456789012345';
test('CO-13 CO-14 Pathao credentials retain the merchant environment and a lost reply issues one local call', async t => {
    const calls = isolated(t, (request, number) => {
        if (number === 2) throw Error('private transport detail');
        if (request.url.endsWith('/issue-token')) return { access_token: 'fixture' };
        throw Error('Unexpected call');
    });
    const credentials = sealPathao(shopId, { client_id: 'fixture', client_secret: 'fixture',
        username: 'fixture', password: 'fixture', isLive: false });
    await assert.rejects(pathao.getPathaoToken({ ...credentials, isLive: true }, shopId));
    await assert.rejects(pathao.getPathaoToken(credentials, '334567890123456789012345'));
    assert.equal(calls.length, 0);
    const token = await pathao.getPathaoToken(credentials, shopId);
    await assert.rejects(pathao.createPathaoOrder(token,
        { merchant_order_id: 'local-only', amount_to_collect: 127.55 }, false),
    { message: 'Failed to create order in Pathao' });
    assert.equal(calls.length, 2);
    assert.equal(new URL(calls[0].url).hostname, 'courier-api-sandbox.pathao.com');
    assert.equal(new URL(calls[1].url).origin, new URL(calls[0].url).origin);
    assert.equal(calls[1].headers.Authorization, 'Bearer fixture');
    assert.equal(calls[1].maxRedirects, 0);
    assert.equal(calls[1].timeout, 15000);
    assert.equal(JSON.parse(calls[1].data).amount_to_collect, 127.55);
    assert.equal(dispatch.available(), false);
    await assert.rejects(dispatch.submit(), /unavailable/);
    assert.equal(calls.length, 2);
});

test('CO-05 CO-14 REDX rejects liability overrides and missing tracking never authorizes cash or a retry', async t => {
    const calls = isolated(t, () => ({ status: 'success' }));
    const tokenEncrypted = encryptSecret('fixture', { shopId, field: 'redx.token' });
    const shop = { _id: shopId, couriers: { redx: {
        enabled: true, status: 'Active', pickupStoreId: '42', tokenEncrypted
    } } };
    const order = {
        _id: 'local-only', status: 'Confirmed',
        shipping: { address: { fullName: 'Fixture Guest', addressLine: 'Fixture', phone: '01700000000' }, cost: 80 },
        items: [{ price: 47.55, quantity: 1, total: 47.55, title: 'Fixture' }],
        pricing: { subtotal: 47.55, discount: 0, total: 127.55, shipping: 80 },
        payment: { method: 'COD', status: 'Pending', codLiabilityPaisa: 12755 }
    };
    const shipmentInput = { deliveryArea: 'Dhaka', deliveryAreaId: '42' };
    await assert.rejects(redx.createRedxParcel({ shop, order, shipmentInput: { ...shipmentInput, cashCollectionAmount: 0 } }));
    await assert.rejects(redx.createRedxParcel({ shop: { ...shop, _id: '334567890123456789012345' }, order, shipmentInput }));
    assert.equal(calls.length, 0);
    await assert.rejects(redx.createRedxParcel({ shop, order, shipmentInput }), { message: 'RedX request failed' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/parcel');
    process.env.REDX_TIMEOUT_MS = '0';
    await assert.rejects(redx.createRedxParcel({ shop, order, shipmentInput }));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].baseURL, 'https://parcel.invalid/v1.0.0-beta');
    assert.equal(calls[0].headers.get('API-ACCESS-TOKEN'), 'Bearer fixture');
    assert.equal(calls[0].maxRedirects, 0);
    assert.equal(calls[0].timeout, 15000);
    const parcel = JSON.parse(calls[0].data);
    assert.equal(parcel.merchant_invoice_id, order._id);
    assert.equal(parcel.cash_collection_amount, 127.55);
    assert.equal(await verify({ status: 'success', amountPaisa: 12755 }), false);
    assert.equal(dispatch.available(), false);
    assert.equal(order.payment.status, 'Pending');
});

test('CO-42 a delivery key identifies one email recipient and provider timeout has no implicit resend', async t => {
    const calls = isolated(t, () => { throw Error('fixture timeout'); });
    await assert.rejects(sendResendMail({ from: 'team@example.invalid', to: 'buyer@example.invalid',
        subject: 'Fixture', text: 'Fixture', idempotencyKey: 'fixture-operation' }), /fixture timeout/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.get('Idempotency-Key'), 'fixture-operation');
    assert.deepEqual(JSON.parse(calls[0].data).to, ['buyer@example.invalid']);
    assert.equal(calls[0].timeout, 15000);
});

test('PL-27 an API key alone cannot select spending policy and a different model invalidates approval', () => {
    assert.equal(readAiConfig({ OPENAI_API_KEY: 'fixture' }).spendingPolicy, null);
    const model = 'gpt-fixture';
    const policy = { model, approved: true, tenantMicros: 20, platformMicros: 25,
        tenantConcurrency: 1, platformConcurrency: 2, draftMicros: 3, researchMicros: 4, repairMicros: 3 };
    const env = { OPENAI_MODEL: model, AI_SPENDING_POLICY: JSON.stringify(policy) };
    assert.equal(readAiConfig(env).spendingPolicy.tenantMicros, 20);
    assert.throws(() => readAiConfig({ ...env, OPENAI_MODEL: 'gpt-other' }));
});
