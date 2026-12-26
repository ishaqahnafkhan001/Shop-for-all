'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { base, button, waitFor } = require('./helpers/builderWorkflow.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');

test('Phone draft safety keeps each move, the newest image and unsaved typing across cancelled navigation',
    { timeout: 150000 }, async t => {
        const fixture = await browserFixture(t);
        const ctx = await createLaunchSafetyContext(fixture);
        const owner = ctx.vendorAClient();
        const seed = await owner.unsafePatch(base, { expectedRevision: 0, theme: {
            hero: { bannerSlides: [{ id: 'offer', title: 'Live headline' }] },
            homepageSections: ['First', 'Second', 'Third'].map((title, sortOrder) => ({
                id: 'block-' + sortOrder, type: 'PromoBlock', title, sortOrder, settings: { text: 'Delivery' }
            }))
        } });
        assert.equal(seed.status, 200);
        const draft = () => Draft.findOne({ shop_id: ctx.data.shops.shopA._id }).lean();
        const browser = await openBrowser(fixture, ctx);
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
        await context.addCookies([{ name: 'token', value: owner.jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
        const page = await context.newPage();
        const errors = [], warnings = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => {
            if (!dialog.message().includes('no saved copy')) return dialog.accept();
            warnings.push(dialog.message());
            return dialog.dismiss();
        });
        const tap = name => button(page, name).tap();
        const header = page.locator('[data-builder-header]');
        const panel = page.locator('#builder-workspace-edit');
        const title = panel.locator('[data-field-path="hero.bannerSlides.0.title"]');
        const nav = page.locator('#dashboard-navigation');
        const navigate = async name => {
            await tap('Open navigation');
            const link = nav.getByRole('link', { name, exact: true });
            if (!await link.isVisible()) await nav.getByRole('searchbox').fill(name);
            await link.tap();
        };
        const editHeadline = async () => {
            await page.getByRole('searchbox', { name: 'Find Store Builder settings' }).fill('headline');
            await page.getByRole('region', { name: 'Matching settings' }).getByRole('button').first().tap();
            await title.waitFor();
        };
        await page.goto(fixture.origin + '/dashboard/store-builder');
        await header.waitFor({ timeout: 60000 });
        page.setDefaultTimeout(15000);

        // SB-22. A double move should not coalesce like two keystrokes.
        await tap('Store');
        await tap('More actions for First');
        const order = () => page.locator('[data-builder-row] .sb-nav-target').allInnerTexts();
        await tap('Move section down');
        await tap('Move section down');
        assert.deepEqual(await order(), ['Second', 'Third', 'First']);
        await tap('Undo last change');
        assert.deepEqual(await order(), ['Second', 'First', 'Third']);
        await tap('Undo last change');
        assert.deepEqual(await order(), ['First', 'Second', 'Third']);

        // SB-06. Hold the response until a newer URL has been persisted.
        await editHeadline();
        await button(panel, 'Image').tap();
        const release = Promise.withResolvers();
        const newer = 'https://cdn.example.com/chosen.png';
        await page.route('**/api/store-builder/admin/image', async route => {
            await release.promise;
            await route.fulfill({ json: { success: true, data: { url: 'https://cdn.example.com/late.png' } } });
        });
        const upload = panel.getByLabel('Upload banner image', { exact: true });
        const url = panel.locator('[data-field-path="hero.bannerSlides.0.desktopImage"]');
        try {
            await Promise.all([page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith(base + '/image')),
                upload.setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: Buffer.from('synthetic upload') })]);
            await panel.locator('summary').filter({ hasText: 'Paste or edit image URL' }).first().tap();
            const [saved] = await Promise.all([waitFor(page, 'PUT'), url.fill(newer)]);
            assert.equal(saved.status(), 200);
            assert.equal((await draft()).theme.hero.bannerSlides[0].desktopImage, newer);
        } finally {
            release.resolve();
        }
        await page.getByText('Image uploaded. Your newer changes were kept.').waitFor();
        assert.equal(await url.inputValue(), newer);
        assert.equal((await draft()).theme.hero.bannerSlides[0].desktopImage, newer);

        // SB-13. Discarding a recovery copy while already on the published
        // snapshot must not suppress the first new undo checkpoint.
        await page.reload();
        await button(page, 'Discard').waitFor({ timeout: 30000 });
        await Promise.all([waitFor(page, 'DELETE'), tap('Discard')]);
        await header.getByText('Published', { exact: true }).waitFor();
        await tap('Store');
        await editHeadline();
        await Promise.all([waitFor(page, 'PUT'), title.fill('First new edit')]);
        await Promise.all([waitFor(page, 'DELETE'), tap('Undo last change')]);
        assert.equal(await title.inputValue(), 'Live headline');
        assert.equal(await draft(), null);

        // SB-03. Build an actual same-document history entry before testing
        // browser Back, then exercise the dashboard link under the same fault.
        await navigate('Overview');
        await header.waitFor({ state: 'detached' });
        await navigate('Store Builder');
        await header.waitFor();
        await tap('Store');
        await editHeadline();
        await page.evaluate(() => {
            const original = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) {
                if (key.startsWith('scaleup:store-builder:draft:')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
                return original.call(this, key, value);
            };
        });
        await page.route('**/api/store-builder/admin/draft', route => route.request().method() === 'PUT'
            ? route.abort('internetdisconnected') : route.fallback());
        await title.fill('Keep this unsaved headline');
        await Promise.all([page.waitForEvent('dialog'), page.evaluate(() => history.back())]);
        await page.waitForURL(fixture.origin + '/dashboard/store-builder');
        assert.equal(warnings.length, 1);
        assert.equal(await title.inputValue(), 'Keep this unsaved headline');
        await header.getByText(/Draft not saved/).waitFor();
        await navigate('Overview');
        assert.equal(warnings.length, 2);
        assert.equal(await title.inputValue(), 'Keep this unsaved headline');
        assert.equal(await draft(), null);
        await page.keyboard.press('Escape');
        await nav.waitFor({ state: 'hidden' });
        await tap('Log out');
        assert.equal(warnings.length, 3);
        assert.equal(await title.inputValue(), 'Keep this unsaved headline');

        // Once a server copy exists, normal navigation must work again even
        // though device storage remains unavailable.
        await page.unroute('**/api/store-builder/admin/draft');
        await Promise.all([waitFor(page, 'PUT'), tap('Retry save')]);
        await header.getByText('Draft saved', { exact: true }).waitFor();
        await navigate('Overview');
        await header.waitFor({ state: 'detached' });
        assert.equal(warnings.length, 3);
        assert.equal((await draft()).theme.hero.title, 'Keep this unsaved headline');
        assert.deepEqual(errors, []);
        await context.close();
    });
