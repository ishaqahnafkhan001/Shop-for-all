'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, setShopPlan, Order } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Return = require('../../ecommerce-backend/backend/models/ReturnRequest');
const DataRequest = require('../../ecommerce-backend/backend/models/DataRequest');

const barrier = () => {
    let release;
    const ready = new Promise(resolve => { release = resolve; });
    return { release, ready };
};

test('return and order UI waits for a matching outcome, survives lost replies and ignores stale detail reads', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const order = ctx.data.orders.orderA;
    const vendor = ctx.vendorAClient();
    const seed = { shop_id: shop._id, customer_id: order.customer, order_id: order._id,
        items: [order.items[0].toObject()] };
    const active = await Return.create({ ...seed, reason: 'Active fixture', operationKey: 'synthetic' });
    const earlier = await Return.create({ ...seed, status: 'Rejected', reason: 'Prior fixture' });
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addCookies([{ name: 'token', value: vendor.jar.token, domain: 'localhost', path: '/',
        httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on('dialog', dialog => dialog.accept());
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto(fixture.origin + '/dashboard/returns');
    const first = barrier(), finish = barrier();
    const path = '**/api/admin/returns';
    await page.route(path + '/' + earlier._id, async route => {
        const response = await route.fetch();
        first.release();
        await finish.ready;
        await route.fulfill({ response });
    });
    const view = reason => page.locator('tr').filter({ hasText: reason }).getByRole('button', { name: 'View' });
    await view('Prior fixture').click();
    await first.ready;
    await view('Active fixture').click();
    await button('Mark Approved').waitFor();
    const reply = page.waitForResponse(r => r.url().endsWith('/returns/' + earlier._id));
    finish.release();
    await reply;
    await page.getByText(String(active._id), { exact: true }).waitFor();
    assert.equal(await page.getByText(String(earlier._id), { exact: true }).count(), 0);
    await page.reload();

    const delayed = barrier(), release = barrier();
    let deletes = 0;
    await page.route(path, async route => {
        if (route.request().method() !== 'DELETE') return route.continue();
        deletes++;
        if (deletes === 1) {
            delayed.release();
            await release.ready;
            return route.fulfill({ json: { success: true, outcome: 'completed', data: {
                removed: [], deletedCount: 0, alreadyDeleted: []
            } } });
        }
        const committed = await route.fetch();
        assert.equal(committed.status(), 200);
        await route.abort('failed');
    });
    const remove = button('Delete');
    await remove.evaluate(node => { node.click(); node.click(); });
    await delayed.ready;
    assert.equal(await remove.isDisabled(), true);
    assert.equal(deletes, 1);
    const noSuccess = async () => assert.equal(await page.getByText('Return request deleted', { exact: true }).count(), 0);
    await noSuccess();
    release.release();
    const uncertain = page.getByText(/Return outcome unconfirmed/);
    await uncertain.waitFor();
    await noSuccess();
    assert.equal((await Return.findById(active._id)).isDeleted, false);
    await button('Refresh returns').click();
    await uncertain.waitFor({ state: 'hidden' });
    await remove.click();
    await uncertain.waitFor();
    await noSuccess();
    assert.equal(deletes, 2);
    assert.equal((await Return.findById(active._id)).isDeleted, true);
    await button('Refresh returns').click();
    await remove.waitFor({ state: 'detached' });

    await page.goto(fixture.origin + '/dashboard/orders');
    await page.route('**/api/admin/orders/' + order._id + '/cancel', async route => {
        if (route.request().method() !== 'PATCH') return route.continue();
        await route.fulfill({ json: { success: true, outcome: 'completed',
            data: { _id: String(ctx.data.orders.orderB._id), status: 'Cancelled' } } });
    });
    await button('View order ' + String(order._id).slice(-6).toUpperCase()).click();
    await page.getByText('Cancel order', { exact: true }).click();
    await page.getByLabel('Cancellation reason').fill('Synthetic cancellation');
    await button('Confirm cancellation').click();
    await page.getByText(/Order change unconfirmed/).waitFor();
    assert.equal(await page.getByText('Order cancelled', { exact: true }).count(), 0);
    assert.equal((await Order.findById(order._id)).status, 'Pending');
    await button('Refresh orders').click();
    await page.getByText(/Order change unconfirmed/).waitFor({ state: 'hidden' });

    await setShopPlan({ shopId: shop._id, plan: ctx.data.plans.beginner });
    await DataRequest.insertMany(Array.from({ length: 21 }, () => ({
        shop_id: shop._id, customer_id: order.customer, type: 'delete'
    })));
    await page.goto(fixture.origin + '/dashboard/privacy-requests');
    await page.getByText(/Page 1 of 2 · 21 requests · 1 remaining/).waitFor();
    await button('Next').click();
    await page.getByText(/Page 2 of 2 · 21 requests · 0 remaining/).waitFor();
    assert.ok(await button('Next').isDisabled());
    assert.equal(await button('Review').count(), 1);
    await button('Previous').click();
    await page.getByText(/Page 1 of 2/).waitFor();
});
