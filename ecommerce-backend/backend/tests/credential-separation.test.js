'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomBytes, createHmac } = require('node:crypto');
const axios = require('axios');
const { sealPathao, openPathao, encryptSecret, decryptSecret } = require('../utils/secretCrypto');
const { getPathaoToken } = require('../services/pathaoService');
const { getRedxPickupStoreInfo } = require('../services/redx/redxService');
const { verifyResendWebhook } = require('../services/mail/resendWebhookService');
const { createUnsubscribeToken, parseUnsubscribeToken } = require('../services/marketing/marketingPreferenceService');
const { createOrderAccessToken, verifyOrderAccessToken } = require('../services/orders/orderAccessService');
const { signProof, verifyProof } = require('../services/identity/proofMac');

const fresh = () => randomBytes(32).toString('hex');
const fixture = (t, patch) => {
    const original = process.env;
    process.env = { ...original, ...patch };
    t.after(() => { process.env = original; });
};
const shopId = '123456789012345678901234';
const other = '123456789012345678901235';

test('merchant credentials bind shop, live environment and field and support explicit retained-key reads', t => {
    const retired = fresh();
    const current = fresh();
    const config = keys => JSON.stringify({ active: keys.current ? 'current' : 'retired', keys });
    fixture(t, { SFA_COURIER_KEYS: config({ retired }) });
    const credentials = { client_id: fresh(), client_secret: fresh(), username: fresh(), password: ' ' + fresh() + ' ', isLive: true };
    const saved = sealPathao(shopId, credentials);
    assert.equal(Object.keys(saved).filter(key => key !== 'isLive').every(key => saved[key].startsWith('v2:retired:')), true);
    const context = { shopId, field: 'redx.token' };
    const token = fresh();
    const storedToken = encryptSecret(token, context);
    process.env.SFA_COURIER_KEYS = config({ current, retired });
    assert.ok(encryptSecret(token, context).startsWith('v2:current:'));
    assert.equal(decryptSecret(storedToken, context) === token, true);
    assert.equal(JSON.stringify(openPathao(shopId, saved)).includes(credentials.password), true);
    for (const operation of [
        () => openPathao(other, saved),
        () => openPathao(shopId, { ...saved, isLive: false }),
        () => openPathao(shopId, { ...saved, password: saved.username }),
        () => decryptSecret(storedToken, { ...context, shopId: other }),
        () => decryptSecret(storedToken.replace(':retired:', ':current:'), context),
        () => decryptSecret(storedToken + ':extra', context),
        () => decryptSecret(storedToken.slice(0, -2), context),
        () => decryptSecret('plaintext', context),
        () => decryptSecret('iv:tag:legacy', context)
    ]) assert.throws(operation, { code: 'KEYS_UNAVAILABLE' });
    process.env.SFA_COURIER_KEYS = config({ current });
    assert.throws(() => openPathao(shopId, saved), { code: 'KEYS_UNAVAILABLE' });
    delete process.env.SFA_COURIER_KEYS;
    process.env.JWT_SECRET = retired;
    process.env.CSRF_SECRET = retired;
    process.env.COURIER_SECRET = retired;
    assert.throws(() => decryptSecret(storedToken, context), { code: 'KEYS_UNAVAILABLE' });
    assert.throws(() => sealPathao(shopId, credentials), { code: 'KEYS_UNAVAILABLE' });
});

test('invalid merchant ciphertext or missing key stops before either courier client receives credentials', async t => {
    fixture(t, { SFA_COURIER_KEYS: '{}', REDX_BASE_URL: 'https://redx.example.test' });
    const create = t.mock.method(axios, 'create', () => { throw Error('Unexpected provider creation'); });
    const post = t.mock.method(axios, 'post', async () => { throw Error('Unexpected provider request'); });
    await assert.rejects(getPathaoToken({ client_id: fresh(), client_secret: fresh(), username: fresh(), password: fresh(), isLive: true }, shopId));
    await assert.rejects(getRedxPickupStoreInfo({ shop: { _id: shopId }, pickupStoreId: '42', token: fresh() }));
    assert.equal(create.mock.callCount() + post.mock.callCount(), 0);
});

test('retained proof keys validate bounded order grants while other purposes and retired versions fail', t => {
    const previous = fresh(), active = fresh();
    fixture(t, { SFA_PROOF_KEYS: JSON.stringify({ active: 'old', keys: { old: previous } }) });
    const scope = { shopId, orderId: other };
    const grant = createOrderAccessToken(scope);
    const proof = signProof('otp-code', 'sample');
    assert.equal(verifyProof('otp-grant', 'sample', proof), false);
    assert.equal(verifyProof('shipping-quote', 'sample', proof), false);
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'next', keys: { old: previous, next: active } });
    assert.ok(verifyOrderAccessToken(grant, scope).valid);
    assert.ok(!verifyOrderAccessToken(grant, { ...scope, shopId: other }).valid);
    assert.ok(signProof('otp-code', 'sample').startsWith('v2~next~'));
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'next', keys: { next: active } });
    assert.ok(!verifyOrderAccessToken(grant, scope).valid);
    assert.equal(verifyProof('otp-code', 'sample', proof), false);
    delete process.env.SFA_PROOF_KEYS;
    process.env.JWT_SECRET = previous;
    assert.throws(() => createOrderAccessToken(scope), { code: 'KEYS_UNAVAILABLE' });
});

test('Resend validates exact raw bytes and canonical signatures with explicit overlap, marketing links use independent keys', t => {
    const prior = randomBytes(32);
    const current = randomBytes(32);
    const previous = fresh();
    fixture(t, {
        RESEND_WEBHOOK_SECRET: 'whsec_' + current.toString('base64'),
        RESEND_WEBHOOK_PREVIOUS_SECRET: 'whsec_' + prior.toString('base64'),
        MARKETING_UNSUBSCRIBE_SECRET: previous
    });
    const body = Buffer.from([0xff, 0x41]);
    const id = 'event-fixture';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = 'v1,' + createHmac('sha256', prior).update(id + '.' + timestamp + '.').update(body).digest('base64');
    const event = { id, timestamp, body, signature };
    assert.equal(verifyResendWebhook(event), true);
    assert.equal(verifyResendWebhook({ ...event, signature: signature + '!' }), false);
    assert.equal(verifyResendWebhook({ ...event, body: Buffer.from([0xfe, 0x41]) }), false);
    delete process.env.RESEND_WEBHOOK_PREVIOUS_SECRET;
    assert.equal(verifyResendWebhook(event), false);
    const link = createUnsubscribeToken({ shopId, customerId: other });
    process.env.MARKETING_UNSUBSCRIBE_SECRET = fresh();
    process.env.MARKETING_UNSUBSCRIBE_PREVIOUS_SECRET = previous;
    assert.equal(parseUnsubscribeToken(link).shopId, shopId);
    assert.equal(parseUnsubscribeToken(link + '.other'), null);
    delete process.env.MARKETING_UNSUBSCRIBE_PREVIOUS_SECRET;
    assert.equal(parseUnsubscribeToken(link), null);
});
