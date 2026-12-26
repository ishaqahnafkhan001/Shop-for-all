'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { createLaunchSafetyContext, addCheckoutProof, makeCheckoutPayload } = require('../helpers/launchSafetyHarness');
const AnalyticsEvent = require('../../models/AnalyticsEvent');
const { recordSectionOrder, visibleTargets } = require('../../services/storeBuilder/sectionAnalyticsService');

const report = '/api/admin/analytics/sections';
const event = '/api/analytics/event';
const token = 'a'.repeat(32);
const base = { eventType: 'section_activity', subdomain: 'launchshopa', revision: 1 };
const section = { id: 'benefits', type: 'PromoBlock', title: 'Benefits', settings: { text: 'Hello' } };
async function seed(t) {
    const ctx = await createLaunchSafetyContext(t);
    const result = await ctx.vendorAClient().unsafePatch('/api/store-builder/admin', {
        expectedRevision: 0, theme: {
            hero: { bannerSlides: [{ id: 'featured', title: 'Featured' }] },
            homepageSections: [section, { ...section, id: 'hidden', isEnabled: false }],
            customPages: [{ id: 'page', slug: 'story', title: 'Story', sections: [{ ...section, id: 'picks' }] }]
        }
    });
    assert.equal(result.status, 200, result.text.slice(0, 250));
    return ctx;
}

test('a legacy banner and both promotional sections survive mixed activity batches', async t => {
    const ctx = await createLaunchSafetyContext(t);
    assert.ok(visibleTargets({ hero: { title: 'Welcome' } }).has('hero:hero-slide-1'));
    const hero = { title: 'Welcome', bannerSlides: [] };
    const homepageSections = ['Summer sale', 'Autumn event'].map((title, i) => ({
        id: 'promo-' + i, type: 'Banner', title: 'Promotional banner', settings: { title }
    }));
    const vendor = ctx.vendorAClient();
    const published = await vendor.unsafePatch('/api/store-builder/admin', { expectedRevision: 0, theme: { hero, homepageSections } });
    assert.equal(published.status, 200, published.text);
    const observed = await ctx.client().post(event, { ...base, observations: [
        { key: 'hero:hero-slide-1', token, clicked: true },
        { key: 'section:promo-0', token: 'b'.repeat(32), clicked: false },
        { key: 'section:promo-1', token: 'c'.repeat(32), clicked: false }
    ] });
    assert.equal(observed.status, 201, observed.text);
    const { shopA } = ctx.data.shops;
    const payload = await addCheckoutProof({ shop: shopA, payload: makeCheckoutPayload(ctx.data.products.productA) });
    const order = await ctx.client().unsafePost('/api/public/orders', payload, { headers: { 'x-section-click': token } });
    assert.equal(order.status, 201, order.text);
    const credit = () => AnalyticsEvent.exists({ shop_id: shopA._id, origin: 'sections-v1', eventType: 'section_order', order_id: order.body.orderId });
    for (let i = 0; i < 40 && !await credit(); i++) await wait(50);
    const { rows } = (await vendor.get(report)).body.data;
    assert.equal(rows.length, 3);
    assert.equal(rows.find(row => row.key === 'hero:hero-slide-1').clicks, 1);
    assert.equal(rows.find(row => row.key === 'hero:hero-slide-1').orders, 1);
    assert.equal(rows.find(row => row.key === 'section:promo-0').title, 'Summer sale');
    assert.equal(rows.find(row => row.key === 'section:promo-1').title, 'Autumn event');
    // Historical observations pre-date headline capture and have no position.
    await AnalyticsEvent.updateMany({ shop_id: shopA._id, origin: 'sections-v1', 'metadata.key': /^section:promo-/ },
        { $set: { 'metadata.title': 'Promotional banner' } });
    const history = (await vendor.get(report)).body.data.rows;
    assert.equal(history.find(row => row.key === 'section:promo-0').title, 'Promotional banner · promo-0');
    assert.equal(history.find(row => row.key === 'section:promo-1').title, 'Promotional banner · promo-1');
});

test('only live sections are counted, deduplicated by impression and reported to authorized staff of that shop', async t => {
    const ctx = await seed(t);
    const post = (entry, context) => ctx.client().post(event, { ...base, observations: [{ token, clicked: false, ...entry }], ...context });
    const key = 'section:benefits';
    for (const extra of [{ order_id: 'invalid' }, { title: 'fake' }, { value: 88 }, { key, token: 'x' }]) {
        assert.equal((await post({ key, ...extra })).status, 400);
    }
    assert.equal((await post({ key: 'section:hidden' })).status, 204);
    assert.equal((await post({ key: 'section:picks' })).status, 204);
    assert.equal((await post({ key }, { revision: 0 })).status, 204);
    assert.equal((await post({ key }, { subdomain: 'launchshopb', revision: 0 })).status, 204);
    assert.equal((await post({ key }, { observations: Array.from({ length: 33 }, () => ({ key, token, clicked: false })) })).status, 400);
    const first = await post({ key, clicked: true });
    assert.equal(first.status, 201, first.text);
    assert.equal((await post({ key })).status, 201);
    assert.equal((await post({ key, clicked: true })).status, 201);
    assert.equal((await post({ key, token: 'b'.repeat(32) })).status, 201);
    assert.equal((await post({ key: 'hero:featured', token: 'c'.repeat(32) })).status, 201);
    assert.equal((await post({ key: 'section:picks', token: 'd'.repeat(32) }, { pageId: 'page' })).status, 201);
    const response = await ctx.vendorAClient().get(report + '?range=7');
    assert.equal(response.status, 200, response.text);
    assert.equal(response.body.data.rows.length, 3);
    assert.deepEqual(response.body.data.rows[0], { key, page: 'home', title: 'Benefits', pageTitle: 'Homepage', views: 2, clicks: 1, orders: 0 });
    assert.ok(response.body.data.rows.some(row => row.pageTitle === 'Story' && row.key === 'section:picks'));
    assert.doesNotMatch(response.text, /sessionId|customer_id|order_id|@launch|token/);
    assert.equal((await ctx.vendorAClient().get(report + '?range=5000')).status, 400);
    assert.deepEqual((await ctx.vendorBClient().get(report)).body.data.rows, []);
    assert.equal((await ctx.staffAClient().get(report)).status, 403);
    assert.equal((await ctx.client().get(report)).status, 401);
});

test('a committed checkout can credit its recent clicked section once, with stale and unrelated tokens ignored', async t => {
    const ctx = await seed(t);
    const { shops: { shopA, shopB }, products: { productA } } = ctx.data;
    const view = await ctx.client().post(event, { ...base, observations: [
        { key: 'section:benefits', clicked: true, token }, { key: 'hero:featured', clicked: false, token: 'd'.repeat(32) }
    ] });
    assert.equal(view.status, 201, view.text);
    const payload = await addCheckoutProof({ shop: shopA, payload: makeCheckoutPayload(productA) });
    const response = await ctx.client().unsafePost('/api/public/orders', payload, { headers: { 'x-section-click': token } });
    assert.equal(response.status, 201, response.text);
    const orderId = response.body.orderId;
    const count = () => AnalyticsEvent.countDocuments({ origin: 'sections-v1', eventType: 'section_order', shop_id: shopA._id, order_id: orderId });
    for (let i = 0; i < 40 && !await count(); i++) await wait(50);
    assert.equal(await count(), 1);
    assert.equal(await recordSectionOrder(shopA._id, orderId, token), false);
    assert.equal(await recordSectionOrder(shopB._id, orderId, token), false);
    assert.equal(await recordSectionOrder(shopA._id, shopB._id, token, new Date(Date.now() + 1801000)), false);
    assert.equal(await recordSectionOrder(shopA._id, shopB._id, 'd'.repeat(32)), false);
    assert.equal((await ctx.vendorAClient().get(report)).body.data.rows[0].orders, 1);
    const invalid = await addCheckoutProof({ shop: shopA, payload: makeCheckoutPayload(productA) });
    const unaffected = await ctx.client().unsafePost('/api/public/orders', invalid, { headers: { 'x-section-click': 'invalid' } });
    assert.equal(unaffected.status, 201, unaffected.text);
    assert.equal(await count(), 1);
});
