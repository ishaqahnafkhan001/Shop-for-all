'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { visibleTargets, sectionObservation } = require('../services/storeBuilder/sectionAnalyticsService');
const storefront = file => import(pathToFileURL(path.join(__dirname, '../../../ecommerce-storefront/src', file)));

test('only enabled live sections can be measured, with keys scoped to their page', () => {
    const theme = {
        hero: { bannerSlides: [{ id: 'one' }, { id: 'two', enabled: false }] },
        allProducts: { isEnabled: false },
        homepageSections: [
            { id: 'a', title: 'Home' }, { id: 'b', isEnabled: false },
            { id: 'c', desktopSettings: { isVisible: false }, mobileSettings: { isVisible: false } },
            { id: 'd', mobileSettings: { isVisible: false } }
        ],
        customPages: [{ id: 'help', title: 'Help', sections: [{ id: 'e', title: 'Phone' }] }],
        savedSections: [{ section: { id: 'f', title: 'Unpublished' } }]
    };
    assert.deepEqual([...visibleTargets(theme).keys()], ['hero:one', 'section:a', 'section:d']);
    assert.deepEqual([...visibleTargets(theme, 'help').keys()], ['section:e']);
    assert.equal(visibleTargets(theme, 'absent').size, 0);
});

test('section observations cannot supply revenue, order identifiers or duplicate sections', () => {
    const activity = { key: 'catalog', token: 'a'.repeat(32), clicked: true };
    const valid = { eventType: 'section_activity', subdomain: 'demo', revision: 5, observations: [activity] };
    assert.equal(sectionObservation.validate(valid).error, undefined);
    for (const extra of [
        { value: 50 }, { order_id: 'abc' }, { eventType: 'section_order' },
        { observations: [{ ...activity, name: 'shopper' }] },
        { observations: [activity, { ...activity, token: 'b'.repeat(32) }] },
        { observations: [activity, { ...activity, key: 'other' }] }
    ]) assert.ok(sectionObservation.validate({ ...valid, ...extra }).error);
});

test('optional attribution travels only on placement and never changes the checkout or recovery payload', async () => {
    const { requestCheckout } = await storefront('app/[subdomain]/checkout/checkoutRecovery.mjs');
    const { projectHeaders } = await storefront('lib/storefrontProxy.mjs');
    const calls = [];
    const api = { post: async (url, body, options) => {
        calls.push({ url, body, headers: projectHeaders(new Headers(options.headers)) });
        return { status: 201, data: { orderId: 'confirmed' } };
    } };
    const token = 'a'.repeat(32);
    const expected = { idempotencyKey: 'order-id', checkoutSessionId: 'checkout-id' };
    const attempt = { ...expected, original: { body: JSON.stringify(expected), url: '/public/orders' } };
    await requestCheckout(api, 'demo', attempt, false, token);
    await requestCheckout(api, 'demo', attempt, true, token);
    await requestCheckout(api, 'demo', attempt, false);
    for (const entry of calls) assert.deepEqual(entry.body, expected);
    assert.equal(calls[0].headers.get('x-section-click'), token);
    assert.equal(calls[1].headers.has('x-section-click'), false);
    assert.equal(calls[2].headers.has('x-section-click'), false);
});
