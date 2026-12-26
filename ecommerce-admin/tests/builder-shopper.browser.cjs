'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Order, Product, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button, setup } = require('./helpers/builderWorkflow.cjs');

test('shopper preview uses the draft, follows links, changes variants and completes a local checkout without writes', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const product = ctx.data.products.productA.product;
    await Product.updateOne({ _id: product._id }, { $push: { variants: {
        attributes: [{ name: 'Size', value: 'Large' }], sku: 'preview-large', stock: 4, pricing: { price: 1500 },
        inventory: { stock: 4, reservedStock: 0 }, isActive: true, status: 'active'
    } } });
    await Shop.updateOne({ _id: shop._id }, { $set: {
        'theme.hero.ctaLabel': 'Browse our offer', 'theme.hero.ctaUrl': '/products/shop-a-product',
        'theme.navigation': [{ label: 'Shop category', url: '/categories/Shop%20A%20Category' }]
    } });
    const before = await Product.findById(product._id).lean();
    const orders = await Order.countDocuments({ shop_id: shop._id });
    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    const writes = [];
    page.on('request', request => {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(new URL(request.url()).pathname);
    });
    const panel = page.locator('#builder-workspace-preview');
    const frame = panel.frameLocator('iframe');
    await button(panel, 'Try as shopper').click();
    await frame.getByRole('link', { name: 'Shop category' }).first().click();
    await frame.getByRole('heading', { name: 'Shop A Category' }).waitFor();
    await frame.getByRole('link', { name: 'View Shop A Product' }).click();
    await button(frame, 'Large').click();
    await button(frame, 'Add to Cart').click();
    await button(panel, 'Cart (1)').waitFor();
    // Builder projections omit private variant metadata such as the SKU.
    assert.match(await frame.locator('body').innerText(), /Size:\s*Large/i);
    assert.match(await frame.locator('body').innerText(), /1500|1,500/);
    await button(frame, 'Increase quantity for Shop A Product').click();
    await button(panel, 'Cart (2)').waitFor();
    await frame.getByRole('link', { name: 'Proceed to Checkout' }).click();
    const complete = frame.getByRole('button', { name: 'Complete test checkout' }).first();
    assert.ok(await complete.isDisabled());
    await frame.getByLabel('Full Name').fill('Fictional buyer');
    await frame.locator('#checkout-policy-consent').check();
    await complete.click();
    await frame.getByRole('heading', { name: 'Test checkout complete' }).waitFor();
    await button(panel, 'Cart (0)').waitFor();

    await button(panel, 'Home').click();
    await button(panel, 'Preview Phone').click();
    await frame.getByRole('link', { name: 'Browse our offer' }).first().click();
    // The phone action bar is fixed to the iframe's bottom. Scroll the outer
    // workspace to that edge, just as a merchant would on a shorter screen.
    await panel.locator('iframe').evaluate(element => element.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await button(frame, 'Add Shop A Product to cart').click();
    await button(panel, 'Cart (1)').waitFor();
    await button(panel, 'Reset test').click();
    await button(panel, 'Cart (0)').waitFor();
    await button(panel, 'Edit').click();
    await frame.locator('[data-builder-section]').first().waitFor();
    assert.deepEqual(writes, []);
    assert.equal(await draft(), null);
    assert.equal(await Order.countDocuments({ shop_id: shop._id }), orders);
    assert.deepEqual(await Product.findById(product._id).lean(), before);
});
