// Run with runIsolatedMongo.cjs --browser product-ai-seo.browser.cjs.
process.env.OPENAI_API_KEY = 'synthetic-test-key';
process.env.OPENAI_MODEL = 'gpt-synthetic-test';
process.env.AI_ACCOUNTING_VERSION = '2';
process.env.AI_SPENDING_POLICY = JSON.stringify({
    approved: true, model: 'gpt-synthetic-test', tenantMicros: 400, platformMicros: 500,
    tenantConcurrency: 8, platformConcurrency: 8, draftMicros: 3, repairMicros: 3, researchMicros: 5
});
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Writable } = require('node:stream');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Product, setShopPlan } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { Responses } = require('../../ecommerce-backend/backend/node_modules/openai/resources/responses/responses');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');
const { uploader } = require('../../ecommerce-backend/backend/node_modules/cloudinary').v2;

test('Add Product isolates AI review, protects corrections, previews SEO and enforces opening stock permissions', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    await setShopPlan({ shopId: ctx.data.shops.shopA._id, plan: ctx.data.plans.growth });
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    let saves = 0, uploads = 0, output, prompt;
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
        if (request.method() === 'POST' && request.url().endsWith('/api/admin/products')) saves++;
    });
    t.mock.method(uploader, 'upload_stream', (_, done) => new Writable({
        write(chunk, encoding, next) { next(); },
        final(next) {
            const id = ++uploads;
            done(null, { public_id: 'mock/' + id, secure_url: 'https://example.com/mock-' + id + '.webp', resource_type: 'image', bytes: 100 });
            next();
        }
    }));
    t.mock.method(uploader, 'destroy', async () => ({ result: 'ok' }));
    t.mock.method(Responses.prototype, 'create', async input => {
        prompt = input.input[0].content[0].text;
        return { status: 'completed', output_text: JSON.stringify(output), usage: { input_tokens: 12, output_tokens: 8, total_tokens: 20 } };
    });
    const small = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#333399' } }).png().toBuffer();
    await page.route('https://example.com/**', route => route.fulfill({ contentType: 'image/png', body: small }));
    const field = id => page.locator('#' + id);
    const button = name => page.getByRole('button', { name, exact: true });
    const review = page.getByRole('dialog', { name: 'Review before applying' });
    const photo = buffer => page.locator('input[type=file]').first().setInputFiles({ name: 'shirt.png', mimeType: 'image/png', buffer });
    const add = async client => {
        await context.clearCookies();
        await context.addCookies(['localhost', '127.0.0.1'].map(domain => ({
            name: 'token', domain, value: client.jar.token, path: '/', httpOnly: true, sameSite: 'Lax'
        })));
        const response = page.waitForResponse(r => r.url().endsWith('/admin/products/seo-context') && r.request().method() === 'GET');
        await page.goto(fixture.origin + '/dashboard/products/add');
        await field('title').waitFor();
        assert.equal((await response).status(), 200);
        assert.equal(await page.getByRole('switch', { name: 'Web search' }).isChecked(), false);
        await field('buyingPrice').fill('300');
        await field('sellingPrice').fill('500');
    };
    const generate = async (name, result) => {
        output = result;
        const done = page.waitForResponse(r => r.url().endsWith('/ai/content-suggest') && r.request().method() === 'POST');
        await button(name).click();
        const response = await done;
        const payload = await response.json();
        assert.equal(response.status(), 200, payload.message);
        await review.waitFor();
        return payload;
    };
    const save = async () => {
        const done = page.waitForResponse(r => r.url().endsWith('/api/admin/products') && r.request().method() === 'POST');
        await button('Save Product').click();
        const response = await done;
        assert.equal(response.status(), 201, (await response.json()).error);
        await page.waitForURL('**/dashboard/products');
    };

    await add(ctx.vendorAClient());
    await page.getByText(/Saving will publish this product/).waitFor();
    await field('status').selectOption('Draft');
    await page.getByText(/Saving will keep this product in Draft/).waitFor();
    await field('status').selectOption('Archived');
    await page.getByText(/Saving will archive this product/).waitFor();
    await field('status').selectOption('Published');
    const large = await sharp(randomBytes(1600 * 1200 * 3), { raw: { width: 1600, height: 1200, channels: 3 } }).png().toBuffer();
    assert(large.length > 5 * 1024 * 1024);
    await photo(large);
    const initial = { productTitle: 'Cotton shirt', description: 'Blue cotton shirt with a collar.', imageAlt: 'Shirt with buttons' };
    await generate('Generate product details from photos', initial);
    await button('Apply all suggestions').click();
    assert.equal(await field('title').inputValue(), initial.productTitle);
    assert.equal(await field('seoTitle').inputValue(), '');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await field('category').fill('Clothing');
    await field('defaultStock').fill('3');
    await field('seller-fact-brand').fill('Acme');
    assert.equal(await field('status').inputValue(), 'Published');
    const result = await generate('Generate all content', {
        seoTitle: 'Button-down shirt', seoDescription: 'Explore the blue shirt with buttons.',
        description: 'Long sleeve shirt with buttons.', imageAlt: 'Blue shirt with a collar',
        whyBuy: [{ point: 'Easy care', reason: 'Machine wash on a gentle cycle.' }],
        specifications: [{ label: 'Size', value: 'Small' }], extraNotes: ['Check measurements before ordering.']
    });
    assert.equal(result.usedImage, true);
    await review.getByText(/characters in the search preview/).waitFor();
    await review.getByText(/Short description .*verified detail/).waitFor();
    await review.getByText('Edit suggested wording before Apply').click();
    for (const [key, limit] of Object.entries({ seoTitle: 70, seoDescription: 170, imageAlt: 160, description: 3000 })) {
        assert.equal(await review.getByLabel('Suggested ' + key, { exact: true }).getAttribute('maxlength'), String(limit));
    }
    const spec = review.getByRole('textbox', { name: 'value', exact: true });
    await review.getByText('Search title with store name').waitFor();
    await spec.fill('Medium');
    for (const input of await review.locator('input').all()) await input.press('Enter');
    await page.locator('form').filter({ has: field('title') }).evaluate(form => form.requestSubmit());
    assert.equal(await review.isVisible(), true);
    assert.equal(saves, 0);
    await button('Apply all suggestions').click();
    const reason = page.getByPlaceholder(/^e.g. Engraved/);
    const rows = page.getByPlaceholder('Value (e.g. Cotton)');
    assert.equal(await rows.first().inputValue(), 'Medium');
    await reason.fill('Hand wash only.');
    assert.equal(await page.getByText(/Inputs changed\. Generate again before applying/).count(), 0);
    await rows.nth(0).fill('Extra Large');
    await rows.nth(1).fill('Compare sizes.');
    await button('Undo last AI apply').click();
    assert.equal(await reason.inputValue(), 'Hand wash only.');
    assert.deepEqual(await rows.evaluateAll(list => list.map(input => input.value)), ['Extra Large', 'Compare sizes.']);
    assert.equal(await field('description').inputValue(), initial.description);
    await page.getByText('Generate another content section').click();
    const partial = await generate('Generate SEO', { seoTitle: 'Cotton shirt', seoDescription: '' });
    assert.equal(partial.meta.source, 'mixed');
    await review.getByText(/Filled from product details.*SEO description.*No weekly AI credit used/).waitFor();
    assert.equal(partial.usage.used, result.usage.used);
    assert.match(prompt, /Hand wash only/);
    assert.doesNotMatch(prompt, /Machine wash/);
    await page.keyboard.press('Escape');
    await review.waitFor({ state: 'hidden' });
    assert.equal(await field('seoTitle').inputValue(), '');
    await button('Fill empty SEO fields').click();
    assert.equal(await button('Fill empty SEO fields').isDisabled(), true);
    assert.equal(await field('seoTitle').inputValue(), 'Cotton shirt | Clothing');
    await reason.fill('');
    await button('Save Product').click();
    await page.getByText('Each selling point needs both a point and why it matters.').waitFor();
    assert.equal(saves, 0);
    await page.getByPlaceholder('e.g. Design').fill('');
    await field('title').fill('নীল সুতির শাড়ি');
    await field('seoTitle').fill('নীল সুতির শাড়ি');
    await field('seoDescription').fill('বিবরণ '.repeat(23));
    assert.equal(await field('slug').getAttribute('placeholder'), 'nil-sutir-shari');
    await page.getByText('https://launchshopa.scaleup.codes/products/nil-sutir-shari', { exact: true }).waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /noindex, nofollow|your-store\.com|source: Unknown/i);
    for (const [id, max] of Object.entries({ seoTitle: 70, seoDescription: 170, imageAltText: 160, slug: 80 })) {
        assert.equal(await field(id).getAttribute('maxlength'), String(max));
    }
    await save();
    assert.equal(saves, 1);
    const published = await ctx.client().get('/api/storefront/launchshopa/products/nil-sutir-shari');
    assert.equal(published.status, 200);
    assert.equal(published.body.seo.title, 'নীল সুতির শাড়ি');
    assert.deepEqual(published.body.features, []);
    assert.equal(published.body.brand, 'Acme');
    assert.equal(published.body.sellerFacts, undefined);

    await add(ctx.staffAClient());
    await field('title').fill('Staff draft shirt');
    await field('description').fill('Draft description with no opening stock.');
    await field('status').selectOption('Draft');
    await photo(small);
    assert.equal(await field('defaultStock').isDisabled(), true);
    await page.getByPlaceholder('e.g. color').fill('color');
    const option = page.getByPlaceholder('Type option, press Enter');
    await option.fill('red');
    await option.press('Enter');
    assert.equal(await page.locator('tbody tr input[type=number][step="1"]').first().isDisabled(), true);
    await save();
    const staffProduct = await Product.findOne({ title: 'Staff draft shirt' }).lean();
    assert.equal(staffProduct.variants[0].stock, 0);
    assert.equal(staffProduct.status, 'Draft');

    await add(ctx.vendorAClient());
    await field('title').fill('Cotton shirt');
    await page.getByLabel('AI language', { exact: true }).selectOption('bn');
    for (const attribute of ['color', 'size']) {
        if (attribute === 'size') await button('Add attribute').click();
        await page.getByPlaceholder('e.g. color').last().fill(attribute);
        const input = page.getByPlaceholder(/Type option, press Enter|Add more…/).last();
        for (let i = 0; i < 12; i++) {
            await input.fill(attribute + '-' + i);
            await input.press('Enter');
        }
    }
    await page.getByText('144 combos', { exact: true }).waitFor();
    const localized = await generate('Generate all content', {
        description: 'শার্টের রং ও মাপ বেছে নিন।', seoTitle: 'Everyday wear', seoDescription: 'Select a size.'
    });
    assert.equal(localized.usedImage, false);
    assert.equal(localized.meta.source, 'deterministic_fallback');
    assert.equal(localized.meta.errorCode, 'AI_RESPONSE_LANGUAGE');
    assert.match(prompt, /color-11/);
    assert.match(prompt, /size-11/);
    await button('Apply all suggestions').click();
    assert.equal(await field('imageAltText').inputValue(), '');
    for (const id of ['seoTitle', 'seoDescription']) {
        assert.match(await field(id).inputValue(), /\p{Script=Bengali}/u);
    }
    await page.getByText('Generate another content section').click();
    assert.equal(await button('Generate alt text').isDisabled(), true);
    await page.getByText('144 active variants for AI').waitFor();
    await button('Add attribute').click();
    const name = page.getByPlaceholder('e.g. color').last();
    await name.pressSequentially('storage capacity');
    assert.equal(await name.inputValue(), 'storage capacity');
    const nextOption = page.getByPlaceholder(/Type option, press Enter|Add more…/).last();
    for (const size of ['16 GB', '32 GB', '64 GB', '128 GB']) {
        await nextOption.fill(size);
        await nextOption.press('Enter');
    }
    await page.getByRole('alert').filter({ hasText: '576 combinations exceed the limit of 500' }).waitFor();
    assert.equal(await button('Generate all content').isDisabled(), true);
    assert.equal(await button('Save Product').isDisabled(), true);
    await nextOption.press('Backspace');
    await page.getByText('432 combos', { exact: true }).waitFor();
    assert.equal(await button('Generate all content').isEnabled(), true);
    assert.equal(saves, 2);
    assert.deepEqual(errors, []);
});
