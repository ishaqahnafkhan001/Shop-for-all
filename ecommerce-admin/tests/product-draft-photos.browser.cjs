const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { Writable } = require('node:stream');
const { createLaunchSafetyContext, Product } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { cloudinary } = require('../../ecommerce-backend/backend/config/cloudinary');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');

test('photos upload before save and survive refresh, independent retry, and reordering', { timeout: 90000 }, async t => {
    const fixture = await browserFixture(t);
    const { origin } = fixture;
    const ctx = await createLaunchSafetyContext(fixture);
    const original = cloudinary.uploader.upload_stream;
    let uploads = 0;
    cloudinary.uploader.upload_stream = (options, callback) => new Writable({
        write(_chunk, _encoding, done) { done(); },
        final(done) {
            uploads++;
            callback(null, {
                public_id: `${options.folder}/${options.public_id}`,
                secure_url: `https://example.com/${options.public_id}.webp`
            });
            done();
        }
    });
    const browser = await openBrowser(fixture, ctx);
    fixture.after(() => {
        cloudinary.uploader.upload_stream = original;
    });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token, domain: 'localhost', path: '/', httpOnly: true }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).png().toBuffer();
    await page.route('https://example.com/**', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' }));
    const rejected = [];
    let calls = 0;
    let active = 0;
    let peak = 0;
    const staged = [];
    await page.route('**/api/admin/product-drafts/*/photos/*', async route => {
        if (++calls === 2) {
            rejected.push(route.request().url());
            return route.fulfill({ status: 503, json: { error: 'Injected photo failure.' } });
        }
        active++;
        peak = Math.max(peak, active);
        try {
            const response = await route.fetch();
            const body = await response.json();
            if (response.ok()) staged.push(body.data.id);
            return await route.fulfill({ response });
        } finally { active--; }
    });
    await page.goto(origin + '/dashboard/products/add');
    const title = page.locator('#title');
    await title.fill('Photos first test product');
    const pickerBeforeTitle = await page.locator('input[type=file]').first().evaluate(input =>
        Boolean(input.compareDocumentPosition(document.querySelector('#title')) & Node.DOCUMENT_POSITION_FOLLOWING));
    assert.equal(pickerBeforeTitle, true);
    await page.locator('input[type=file]').first().setInputFiles(Array.from({ length: 12 }, (_, index) => ({
        name: `photo-${index + 1}.png`, mimeType: 'image/png', buffer: png
    })));
    await page.getByText(/11 of 12 photos uploaded/).waitFor();
    assert.equal(await Product.countDocuments({ title: 'Photos first test product' }), 0);
    const retry = page.getByRole('button', { name: /Retry photo \d/ });
    await retry.click();
    await page.getByText(/12 of 12 photos uploaded/).waitFor();
    assert.equal(calls, 13);
    assert.ok(peak <= 2);
    assert.equal(rejected.length, 1);
    assert.equal(uploads, 12);
    await page.getByRole('button', { name: 'Save draft on this device' }).click();
    await page.getByText('Draft saved on this device.').waitFor();
    await page.reload();
    await page.getByText(/12 of 12 photos uploaded/).waitFor();
    assert.equal(await title.inputValue(), 'Photos first test product');
    assert.equal(calls, 13);
    assert.equal(staged.length, 12);
    await page.getByRole('button', { name: 'Right', exact: true }).first().click();
    await page.getByRole('button', { name: 'Make cover', exact: true }).last().click();
    await page.locator('#description').fill('Product saved after photos upload and refresh.');
    await page.locator('#buyingPrice').fill('20');
    await page.locator('#sellingPrice').fill('50');
    await page.locator('#status').selectOption('Draft');
    const request = page.waitForRequest(req => req.url().endsWith('/api/admin/products') && req.method() === 'POST');
    await page.getByRole('button', { name: 'Save Product', exact: true }).click();
    const body = (await request).postData();
    assert.match(body, /name="draftPhotoIds"/);
    assert.doesNotMatch(body, /filename=/);
    await page.getByText(/Product added successfully/).waitFor();
    const product = await Product.findOne({ title: 'Photos first test product' }).lean();
    assert.equal(product.images.length, 12);
    assert.equal(product.coverMediaId, product.images[11]);
    assert.equal(uploads, 12);
});
