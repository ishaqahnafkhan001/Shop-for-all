'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { Writable } = require('node:stream');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, createProduct, Product } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { cloudinary } = require('../../ecommerce-backend/backend/config/cloudinary');
const Photo = require('../../ecommerce-backend/backend/models/ProductDraftPhoto');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');

// Use real 12 MP JPEGs without adding large photos to the repository. The
// isolated runner owns the temporary directory and removes it after the run.
async function cameraFiles(temp, qualities) {
    if (!qualities.length) return [];
    const directory = await fs.mkdtemp(path.join(temp, 'camera-'));
    const raw = Buffer.alloc(4000 * 3000 * 3);
    let seed = 18929;
    for (let i = 0; i < raw.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        raw[i] = seed >>> 24;
    }
    const files = [];
    for (const quality of qualities) {
        raw[quality * 17] = quality;
        const filename = path.join(directory, 'camera-' + quality + '.jpg');
        const { size } = await sharp(raw, { raw: { width: 4000, height: 3000, channels: 3 } })
            .jpeg({ quality }).toFile(filename);
        assert.ok(size >= 5_000_000 && size <= 9_000_000);
        files.push({ filename, size });
    }
    return files;
}

async function editor(t, { fixture, ctx, browser, product }, qualities) {
    const files = await cameraFiles(fixture.temp, qualities);
    const uploads = [];
    t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => {
        const chunks = [];
        return new Writable({
            write(chunk, encoding, done) { chunks.push(chunk); done(); },
            async final(done) {
                try {
                    const buffer = Buffer.concat(chunks);
                    const { width, height, format } = await sharp(buffer).metadata();
                    uploads.push({ id: options.public_id, bytes: buffer.length, width, height, format });
                    callback(null, {
                        public_id: options.folder + '/' + options.public_id,
                        secure_url: 'https://example.com/' + options.public_id + '.webp'
                    });
                    done();
                } catch (error) { done(error); }
            }
        });
    });
    const destroy = t.mock.method(cloudinary.uploader, 'destroy', async () => ({ result: 'ok' }));
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    t.after(() => context.close());
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token, domain: 'localhost', path: '/', httpOnly: true }]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const png = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'blue' } }).png().toBuffer();
    for (const host of ['res.cloudinary.com', 'example.com']) {
        await page.route('https://' + host + '/**', route => route.fulfill({ contentType: 'image/png', body: png }));
    }
    await page.goto(fixture.origin + '/dashboard/products/edit/' + product._id);
    const picker = page.locator('input[type=file]').first();
    await picker.waitFor({ state: 'attached' });
    const save = page.getByRole('button', { name: 'Save changes', exact: true }).first();
    return { page, picker, save, product, uploads, destroy, files };
}

async function largeUploads(t, setup) {
    const { page, picker, save, product, uploads, destroy, files } = await editor(t, setup, [59, 63, 67, 72, 77, 82, 86]);
    // Measure just browser decode, scale and encode. No network or queue wait.
    await page.evaluate(() => {
        const decode = HTMLImageElement.prototype.decode;
        const encode = HTMLCanvasElement.prototype.toBlob;
        window.cameraTimes = [];
        let start;
        HTMLImageElement.prototype.decode = function (...args) {
            if (this.src.startsWith('blob:')) start = performance.now();
            return decode.apply(this, args);
        };
        HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
            if (this.width !== 1200 || this.height !== 900 || type !== 'image/webp') {
                return encode.call(this, callback, type, quality);
            }
            const began = start;
            return encode.call(this, blob => {
                window.cameraTimes.push({ ms: Math.round(performance.now() - began), bytes: blob.size });
                callback(blob);
            }, type, quality);
        };
    });
    let active = 0, peak = 0;
    const calls = [], patches = [];
    page.on('request', req => {
        if (req.method() === 'PATCH' && req.url().endsWith('/products/' + product._id)) patches.push(req);
    });
    await page.route('**/api/admin/product-drafts/*/photos/*', async route => {
        const url = route.request().url();
        const attempt = calls.push(url);
        active++;
        peak = Math.max(peak, active);
        try {
            if (attempt === 2) return await route.fulfill({ status: 504, json: { error: 'test timeout' } });
            const response = await route.fetch();
            assert.equal(response.ok(), true, 'Photo stage should succeed');
            if (attempt === 3) return await route.abort('timedout');
            await route.fulfill({ response });
        } finally { active--; }
    });
    await picker.setInputFiles(files.map(f => f.filename));
    await page.getByText('6 of 7 photos uploaded').waitFor({ timeout: 45000 });
    const retry = page.getByRole('button', { name: /^Retry photo \d/ });
    await retry.waitFor();
    assert.equal(await retry.count(), 1);
    assert.equal(uploads.length, 6);
    assert.equal(calls.length, 7);
    await save.click();
    await page.getByText(/Retry or remove the photos/).first().waitFor();
    assert.equal(patches.length, 0);
    assert.deepEqual((await Product.findById(product._id).lean()).images, [...product.images]);
    await retry.click();
    await page.getByText('7 of 7 photos uploaded').waitFor();
    assert.equal(calls.length, 8);
    assert.equal(calls[7], calls[1]);
    assert.equal(uploads.length, 7);
    assert.ok(peak <= 2);
    const times = await page.evaluate(() => window.cameraTimes);
    assert.equal(times.length, 7, 'Retry reuses the prepared image');
    assert.ok(times.every(row => Number.isFinite(row.ms)));
    assert.ok(uploads.every(u => u.width === 1200 && u.height === 900 && u.format === 'webp'));
    const ready = await Photo.find({ shop_id: product.shop_id, state: 'ready' }).lean();
    assert.equal(ready.length, 7);
    const byId = new Map(ready.map(row => [String(row._id), row.url]));
    await page.getByRole('button', { name: 'Make cover', exact: true }).last().click();
    await save.click();
    await page.waitForURL('**/dashboard/products');
    assert.equal(patches.length, 1);
    const body = patches[0].postData();
    assert.doesNotMatch(body, /filename=|name="images"/);
    const ids = JSON.parse(body.match(/name="draftPhotoIds"\r?\n\r?\n(\[[^\r\n]+\])/)[1]);
    assert.equal(new Set(ids).size, 7);
    const persisted = await Product.findById(product._id).lean();
    assert.deepEqual(persisted.images, [...product.images, ...ids.map(id => byId.get(id))]);
    assert.equal(persisted.coverMediaId, persisted.images.at(-1));
    assert.equal(await Photo.countDocuments({ shop_id: product.shop_id }), 0);
    assert.equal(destroy.mock.callCount(), 0);
    const sizes = files.map(f => f.size);
    const sum = values => values.reduce((a, b) => a + b, 0);
    t.diagnostic('PHOTO_TIMING ' + JSON.stringify({
        sizes, times, sourceBytes: sum(sizes), compressedBytes: sum(uploads.map(u => u.bytes)),
        compressionMs: sum(times.map(row => row.ms)), requests: calls.length, peak,
        stored: uploads.length, patches: patches.length, patchBytes: Buffer.byteLength(body)
    }));
}

async function deadlines(t, setup) {
    const { page, picker, save, product, uploads, destroy, files } = await editor(t, setup, [86]);
    await page.evaluate(() => {
        const encode = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (...args) {
            if (this.width === 1200 && this.height === 900) return;
            return encode.apply(this, args);
        };
    });
    let patches = 0;
    await page.route('**/api/admin/products/' + product._id, async route => {
        if (route.request().method() !== 'PATCH') return route.continue();
        patches++;
        const response = await route.fetch();
        assert.ok(response.ok());
        await route.abort('timedout');
    });
    await picker.setInputFiles(files[0].filename);
    await page.getByText(/Compression took too long/).waitFor({ timeout: 35000 });
    await page.getByText('1 of 1 photos uploaded').waitFor();
    assert.equal(uploads.length, 1);
    assert.equal(uploads[0].bytes, files[0].size);
    assert.equal(uploads[0].format, 'jpeg');
    await save.click();
    await page.getByRole('button', { name: 'Reload product', exact: true }).waitFor();
    assert.ok(await save.isDisabled());
    assert.equal(patches, 1);
    assert.equal((await Product.findById(product._id).lean()).images.length, product.images.length + 1);
    assert.equal(destroy.mock.callCount(), 0);
}

async function expiredUpload(t, setup) {
    const { page, picker, save, product, uploads } = await editor(t, setup, []);
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'green' } }).png().toBuffer();
    await picker.setInputFiles(['first.png', 'next.png'].map(name => ({ name, mimeType: 'image/png', buffer: png })));
    await page.getByText('2 of 2 photos uploaded').waitFor();
    const ids = uploads.map(row => row.id);
    assert.equal(ids.length, 2);
    // The browser still has a valid-looking confirmation. Simulate expiry
    // on the server between the last upload and Save.
    await Photo.updateOne({ _id: ids[0] }, { $set: { expiresAt: new Date(0) } });
    await save.click();
    const retry = page.getByRole('button', { name: /^Retry photo \d/ });
    await retry.waitFor();
    assert.equal(await retry.count(), 1);
    assert.deepEqual((await Product.findById(product._id).lean()).images, [...product.images]);
    await retry.click();
    await page.getByText('2 of 2 photos uploaded').waitFor();
    assert.equal(uploads.length, 3);
    await save.click();
    await page.waitForURL('**/dashboard/products');
    const saved = await Product.findById(product._id).lean();
    assert.equal(saved.images.length, product.images.length + 2);
    assert.ok(saved.images.includes('https://example.com/' + ids[1] + '.webp'));
    assert.ok(!saved.images.includes('https://example.com/' + ids[0] + '.webp'));
}

test('Edit product photo uploads', { timeout: 225000 }, async t => {
    // Share the isolated API's one allowed dashboard origin, but use a fresh
    // browser context and independent product for each scenario.
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const { product } = await createProduct({ shop: ctx.data.shops.shopA, title: 'Deadline product', slug: 'deadline-product' });
    await t.test('seven large JPEGs, lost acknowledgement and individual retry', child =>
        largeUploads(child, { fixture, ctx, browser, product: ctx.data.products.productA.product }));
    await t.test('stalled encoder falls back to original, lost PATCH blocks duplicate saves', child =>
        deadlines(child, { fixture, ctx, browser, product }));
    const extra = await createProduct({ shop: ctx.data.shops.shopA, title: 'Expiry check', slug: 'expiry-check' });
    await t.test('one expired confirmation leaves the other photo ready', child =>
        expiredUpload(child, { fixture, ctx, browser, product: extra.product }));
});
