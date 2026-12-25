'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');
const { cloudinary } = require('../../ecommerce-backend/backend/config/cloudinary');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Asset = require('../../ecommerce-backend/backend/models/StoreBuilderAsset');
const { button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('reuse a builder image and crop a separate phone banner without publishing or overwriting the desktop image', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop_id = ctx.data.shops.shopA._id;
    const live = () => Shop.findById(shop_id).select('theme themeRevision').lean();
    const before = await live();
    const url = 'https://cdn.example.com/campaign.png';
    const crop = 'https://cdn.example.com/cropped.webp';
    const original = await Asset.create({
        shop_id, url, publicId: 'campaign', originalName: 'campaign.png', width: 800, height: 400, status: 'active'
    });
    const png = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#145588' } }).png().toBuffer();
    const uploads = [];
    t.mock.method(cloudinary.uploader, 'upload_stream', (_options, callback) => {
        const parts = [];
        return new Writable({
            write(chunk, _encoding, done) { parts.push(chunk); done(); },
            async final(done) {
                try {
                    const buffer = Buffer.concat(parts);
                    const { width, height } = await sharp(buffer).metadata();
                    uploads.push({ width, height, buffer });
                    callback(null, { public_id: 'cropped', secure_url: crop, resource_type: 'image', width, height, bytes: buffer.length });
                    done();
                } catch (error) { done(error); }
            }
        });
    });

    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    const headers = { 'Access-Control-Allow-Origin': '*' };
    await page.route(url, route => route.fulfill({ contentType: 'image/png', body: png, headers }));
    await page.route(crop, route => route.fulfill({ contentType: 'image/webp', body: uploads[0].buffer, headers }));
    await page.getByRole('button', { name: /^Main banner/i }).first().click();
    const trigger = button(page, 'Media library for Banner image');
    const library = page.getByRole('dialog', { name: 'Media library' });
    const editor = page.getByRole('dialog', { name: 'Edit image' });
    await trigger.click();
    await library.getByRole('searchbox').fill('campaign');
    await button(library, 'campaign.png').click();
    const [response] = await Promise.all([waitFor(page, 'PUT'), button(library, 'Use image').click()]);
    assert.equal(response.status(), 200);
    assert.equal((await draft()).theme.hero.bannerSlides[0].desktopImage, url);
    assert.equal(uploads.length, 0);

    await page.locator('summary').filter({ hasText: /^Advanced settings/ }).first().click();
    await button(page, 'Edit image for Mobile image').click();
    await editor.locator('canvas').first().waitFor();
    assert.equal(await editor.locator('canvas').count(), 2);
    assert.equal(await editor.getByRole('combobox').inputValue(), 'mobile');
    await editor.getByRole('slider', { name: 'Zoom' }).press('End');
    await editor.getByRole('slider', { name: 'Horizontal position' }).press('End');
    const [saved] = await Promise.all([waitFor(page, 'PUT'), button(editor, 'Save cropped copy').click()]);
    assert.equal(saved.status(), 200);
    assert.equal(uploads.length, 1);
    assert.equal(uploads[0].width, 80);
    assert.equal(uploads[0].height, 100);
    const slide = (await draft()).theme.hero.bannerSlides[0];
    assert.equal(slide.mobileImage, crop);
    assert.equal(slide.desktopImage, url);
    assert.equal((await Asset.findById(original._id)).status, 'active');
    assert.equal((await Asset.findOne({ shop_id, url: crop })).status, 'temporary');

    await trigger.click();
    await library.locator('input[type=file]').setInputFiles({ name: 'local.png', mimeType: 'image/png', buffer: png });
    await editor.locator('canvas').first().waitFor();
    await page.keyboard.press('Escape');
    await editor.waitFor({ state: 'hidden' });
    assert.equal(uploads.length, 1);

    // A completed upload belongs to the selected slide, even if it moves.
    await button(page, 'Add slide').click();
    await page.locator('[data-field-path="hero.bannerSlides.1.title"]').fill('Second slide');
    await page.getByRole('tablist', { name: 'Hero slides' }).getByRole('tab').first().click();
    const started = Promise.withResolvers();
    const release = Promise.withResolvers();
    await page.route('**/api/store-builder/admin/image', async route => {
        started.resolve();
        await release.promise;
        await route.fulfill({ json: { success: true, data: { url: crop } } });
    });
    await page.getByLabel('Upload banner image', { exact: true }).setInputFiles({
        name: 'replacement.png', mimeType: 'image/png', buffer: png
    });
    await started.promise;
    const reordered = page.waitForResponse(response => response.request().method() === 'PUT'
        && response.request().postDataJSON()?.theme?.hero?.bannerSlides?.[1]?.desktopImage === crop);
    try { await button(page, 'Move slide down').click(); }
    finally { release.resolve(); }
    assert.equal((await reordered).status(), 200);
    const [second, first] = (await draft()).theme.hero.bannerSlides;
    assert.equal(second.title, 'Second slide');
    assert.equal(second.desktopImage, '');
    assert.equal(first.id, slide.id);
    assert.equal(first.desktopImage, crop);
    assert.deepEqual(await live(), before);
});
