'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildStoreBaseUrl, classifySendError } = require('../services/customerEmailCampaignService');
const { PLATFORM_ROOT_DOMAIN } = require('../utils/domainUtils');

test('campaign product links require the current store and a fully eligible custom domain', () => {
    const shop = { subdomain: 'merchant', customDomain: {
        status: 'Verified', domain: 'mailstore.invalid', ownershipVerified: true, routingVerified: true
    } };
    const standard = 'https://merchant.' + PLATFORM_ROOT_DOMAIN;
    assert.equal(buildStoreBaseUrl(shop), standard);
    assert.equal(buildStoreBaseUrl(shop, true), 'https://mailstore.invalid');
    for (const change of [{ ownershipVerified: false }, { routingVerified: false },
        { planInactive: true }, { domain: 'mailstore.invalid/path' }]) {
        assert.equal(buildStoreBaseUrl({ ...shop, customDomain: { ...shop.customDomain, ...change } }, true), standard);
    }
    for (const subdomain of ['admin', '', 'shop', 'other.invalid', 'localhost:3000']) {
        assert.equal(buildStoreBaseUrl({ subdomain }), '');
    }
});

test('only a definitive 429 with valid retry evidence can schedule another campaign handoff', () => {
    const row = { firstSubmissionAt: new Date(), attempts: 1, provider: 'resend', campaignId: 'a',
        customerId: 'b', idempotencyKey: 'campaign/a/customer/b' };
    const limit = { response: { status: 429 } };
    assert.equal(classifySendError(limit, row), 'retryable');
    for (const change of [{ attempts: 3 }, { provider: 'smtp' }, { firstSubmissionAt: null },
        { firstSubmissionAt: new Date(Date.now() + 60000) }, { idempotencyKey: '' }]) {
        assert.equal(classifySendError(limit, { ...row, ...change }), 'uncertain');
    }
    assert.equal(classifySendError({ response: { status: 429, data: { name: 'concurrent_idempotent_requests' } } }, row), 'uncertain');
});

test('mail submission and status retrieval disable redirects on the fixed transport', async t => {
    const axios = require('axios');
    const provider = require('../services/mail/providers/resendProvider');
    const prior = process.env.RESEND_API_KEY;
    t.after(() => {
        if (prior === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = prior;
    });
    process.env.RESEND_API_KEY = require('node:crypto').randomUUID();
    const calls = [];
    for (const method of ['post', 'get']) {
        t.mock.method(axios, method, async (...args) => {
            calls.push([method, args.at(-1).maxRedirects]);
            return { data: {} };
        });
    }
    await provider.sendResendMail({ to: 'test@campaign.invalid', from: 'fixture@campaign.invalid' });
    await provider.retrieveResendMail('synthetic');
    assert.deepEqual(calls, [['post', 0], ['get', 0]]);
});
