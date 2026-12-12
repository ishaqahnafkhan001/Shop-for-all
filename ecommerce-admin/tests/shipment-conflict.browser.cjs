'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { courierContext, redx } = require('../../ecommerce-backend/backend/tests/helpers/courierFixture.cjs');
const { createLaunchSafetyContext, Order, Product, makeCheckoutPayload, addCheckoutProof } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Intent = require('../../ecommerce-backend/backend/models/ShipmentIntent');
const Job = require('../../ecommerce-backend/backend/models/Job');
const { claimNextJob } = require('../../ecommerce-backend/backend/services/jobQueueService');
const { processCourierJob } = require('../../ecommerce-backend/backend/services/courierJobService');

test('a competing parcel request refreshes the merchant view and an unknown outcome blocks cancellation', { timeout: 120000 }, async t => {
    const fixture = await browserFixture(t);
    const { ctx, vendor, duringParcel, calls } = await courierContext(fixture, await createLaunchSafetyContext(fixture));
    const shop = ctx.data.shops.shopA;
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(ctx.data.products.productA), idempotencyKey: randomUUID()
    } });
    const result = await ctx.client().unsafePost('/api/public/orders', payload);
    assert.equal(result.status, 201);
    const id = result.body.orderId;
    const scope = { shop_id: shop._id, _id: id };
    await Order.updateOne(scope, { $set: { status: 'Confirmed' } });
    const endpoint = '/api/admin/orders/' + id;
    const stock = async () => (await Product.findById(ctx.data.products.productA.product._id)).variants[0].stock;
    const initial = await stock();

    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addCookies([{ name: 'token', value: vendor.jar.token, domain: 'localhost', path: '/',
        httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const submissions = [];
    page.on('request', request => {
        if (request.method() === 'POST' && request.url().includes(endpoint)) submissions.push(request.url());
    });
    await page.goto(fixture.origin + '/dashboard/orders');
    await page.getByRole('button', { name: 'Create parcel', exact: true }).click();
    const dispatch = page.getByRole('button', { name: 'Queue parcel with Pathao' });
    await dispatch.waitFor();
    assert.equal((await vendor.unsafePost(endpoint + '/courier', redx(1280))).status, 202);
    const conflict = page.waitForResponse(r => r.url().endsWith(endpoint + '/pathao') && r.request().method() === 'POST');
    await dispatch.click();
    const response = await conflict;
    assert.equal(response.status(), 409);
    assert.equal((await response.json()).code, 'SHIPMENT_CONFLICT');
    await page.getByText(/Another courier request already exists/).waitFor();
    await page.getByText('RedX Queued', { exact: true }).first().waitFor();
    const noDispatch = async () => assert.equal(await page.getByRole('button', { name: /Create parcel|Retry courier/ }).count(), 0);
    await noDispatch();
    const view = page.getByRole('button', { name: 'View order ' + id.slice(-6).toUpperCase() });
    await view.click();
    await page.getByText('Cancel order', { exact: true }).click();
    await page.getByLabel('Cancellation reason').fill('Synthetic request before provider response');

    // The modal is now stale. A single deterministic parcel submission loses
    // its acknowledgement before this operator confirms cancellation.
    duringParcel(async () => { throw new Error('Synthetic transport timeout'); });
    const job = await claimNextJob({ queues: ['courier'] });
    await processCourierJob(job);
    assert.deepEqual(calls, [['redx', 1280]]);
    assert.equal((await Order.findOne(scope)).shipmentState, 'unknown');
    const cancelled = page.waitForResponse(r => r.url().endsWith(endpoint + '/cancel') && r.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Confirm cancellation' }).click();
    assert.equal((await cancelled).status(), 409);
    await page.getByText(/Courier acceptance is unresolved/).first().waitFor();
    await page.reload();
    await page.getByText('RedX Outcome unknown', { exact: true }).first().waitFor();
    await noDispatch();
    await view.click();
    await page.getByText(/Courier acceptance is unresolved/).first().waitFor();
    assert.equal(await page.getByText('Cancel order', { exact: true }).count(), 0);
    assert.equal(submissions.length, 1);
    assert.equal(await Intent.countDocuments({ shop_id: shop._id, orderId: id, active: true }), 1);
    assert.equal(await Job.countDocuments({ shop_id: shop._id, queue: 'courier' }), 1);
    assert.equal(await stock(), initial);
});
