'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { base, button, setup, action, waitFor } = require('./helpers/builderWorkflow.cjs');

// Hold a real response after the server acted, so the next edit races a known request.
async function deferResponse(page, url) {
    let signal, release;
    const ready = new Promise(resolve => { signal = resolve; });
    const resume = new Promise(resolve => { release = resolve; });
    await page.route(url, async route => {
        const response = await route.fetch();
        signal();
        await resume;
        await route.fulfill({ response });
    }, { times: 1 });
    return { ready, release };
}

test('undo reconciles drafts, delayed history cannot replace typing, and cancellation stays bound to one schedule',
    { timeout: 160000 }, async t => {
        const fixture = await browserFixture(t);
        const ctx = await createLaunchSafetyContext(fixture);
        const owner = ctx.vendorAClient();
        const expectedShopId = String(ctx.data.shops.shopA._id);
        // SB-20. Check the summary persisted in history for add, replace and remove.
        const revisions = [['Old published', '/old.png'], ['Earlier published', '/edited.png'], ['New published', '']];
        for (const [expectedRevision, [title, faviconUrl]] of revisions.entries()) {
            const response = await owner.unsafePatch(base, {
                expectedRevision, theme: { faviconUrl, hero: { bannerSlides: [{ id: 'offer', title }] } }
            });
            assert.equal(response.status, 200, response.body.error);
            assert.ok(response.body.data.changeSummary.some(row => row.area === 'Browser icon'));
        }
        const { page, draft, api } = await setup(t, fixture, ctx, await openBrowser(fixture, ctx));
        const click = name => button(page, name).click();
        const header = page.locator('[data-builder-header]');
        const headline = page.locator('[data-field-path="hero.bannerSlides.0.title"]');
        const edit = async () => {
            await page.getByRole('searchbox', { name: 'Find Store Builder settings' }).fill('headline');
            await page.getByRole('region', { name: 'Matching settings' }).getByRole('button').first().click();
        };
        const saved = async operation => {
            const [response] = await Promise.all([waitFor(page, 'PUT'), operation()]);
            assert.equal(response.status(), 200, await response.text());
            await header.getByText('Draft saved', { exact: true }).waitFor();
        };
        const preview = async (revision = 1) => {
            await action(page, 'Version history');
            const row = page.getByRole('listitem').filter({ hasText: 'Revision ' + revision }).filter({ has: button(page, 'Preview') });
            await row.getByText(/browser tab icon changed/i).waitFor();
            await button(row, 'Preview').click();
        };
        const local = () => page.evaluate(id => localStorage.getItem('scaleup:store-builder:draft:' + id), expectedShopId);
        await edit();

        // SB-07. Reversing a transient edit retains only the previously saved server copy.
        await saved(() => headline.fill('Draft A'));
        await headline.fill('Unwanted B');
        await headline.fill('Draft A');
        await header.getByText('Draft saved', { exact: true }).waitFor();
        assert.equal(await local(), null);
        await page.reload();
        await button(page, 'Restore draft').waitFor();
        assert.equal(await page.getByRole('combobox', { name: 'Recovery copy' }).count(), 0);
        await click('Restore draft');
        await edit();
        assert.equal(await headline.inputValue(), 'Draft A');
        await headline.fill('Transient value');
        const otherTab = JSON.parse(await local());
        const foreign = JSON.stringify({ ...otherTab, savedAt: new Date(Date.parse(otherTab.savedAt) + 1).toISOString() });
        await page.evaluate(([id, value]) => localStorage.setItem('scaleup:store-builder:draft:' + id, value),
            [expectedShopId, foreign]);
        await headline.fill('Draft A');
        await header.getByText('Draft saved', { exact: true }).waitFor();
        assert.equal(await local(), foreign);

        await page.route(api + '/draft', route => route.abort('internetdisconnected'), { times: 1 });
        await headline.fill('Offline draft');
        await header.getByText('Saved on this device only', { exact: true }).waitFor();
        assert.equal(JSON.parse(JSON.parse(await local()).snapshot).theme.hero.title, 'Offline draft');
        assert.equal((await draft()).theme.hero.title, 'Draft A');
        await saved(() => headline.fill('Back online'));

        // SB-02. A late preview must not overwrite newer work, even after it has saved.
        const old = await deferResponse(page, api + '/revisions/*');
        await preview();
        await old.ready;
        try { await saved(() => headline.fill('Latest typing')); } finally { old.release(); }
        await page.waitForLoadState('networkidle');
        assert.equal(await headline.inputValue(), 'Latest typing');
        assert.equal((await draft()).theme.hero.title, 'Latest typing');
        // Request two different previews. A slow older response must stay ignored.
        const older = await deferResponse(page, api + '/revisions/*');
        await preview(2);
        await older.ready;
        try { await saved(preview); } finally { older.release(); }
        await page.waitForLoadState('networkidle');
        assert.equal(await headline.inputValue(), 'Old published');
        await click('Publish');
        await page.getByRole('dialog').getByText(/browser tab icon changed/i).waitFor();
        await click('Schedule');
        await page.getByRole('dialog').getByText(/browser tab icon changed/i).waitFor();
        await click('Close schedule');
        await saved(() => click('Undo last change'));
        assert.equal(await headline.inputValue(), 'Latest typing');
        await Promise.all([waitFor(page, 'DELETE'), action(page, 'Discard all draft changes')]);
        await header.getByText('Published', { exact: true }).waitFor();

        // SB-05. Another tab cancels the original schedule and creates a different one.
        await saved(() => headline.fill('Anniversary sale'));
        await click('Publish');
        await click('Schedule');
        const [receipt] = await Promise.all([waitFor(page, 'POST', base + '/schedule'), click('Schedule publication')]);
        const first = (await receipt.json()).data;
        await click('Manage schedule');
        await page.getByText(/Scheduled headline.*Anniversary sale/).waitFor();
        await page.getByRole('dialog').getByText(/Hero content, links, or media changed/).waitFor();
        await click('Cancel schedule');
        await button(page, 'Confirm cancellation').waitFor();
        assert.equal((await owner.unsafeDelete(base + '/schedule/' + first.id, { expectedShopId })).status, 200);
        const replacement = await owner.unsafePost(base + '/schedule', {
            expectedShopId, expectedRevision: 3, expectedDraftUpdatedAt: first.expectedDraftUpdatedAt,
            publishAt: new Date(Date.now() + 7200000).toISOString()
        });
        assert.equal(replacement.status, 200, replacement.body.error);
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.getByText(/The schedule changed/).waitFor();
        assert.equal(await button(page, 'Confirm cancellation').count(), 0);
        assert.equal((await owner.get(base + '/schedule')).body.data.id, replacement.body.data.id);
        await click('Close schedule');

        // SB-01. Keeping a schedule restores the pinned content without another save.
        page.removeAllListeners('dialog');
        const keepSchedule = page.waitForEvent('dialog').then(async dialog => {
            const message = dialog.message();
            await dialog.dismiss();
            return message;
        });
        await click('Undo last change');
        assert.match(await keepSchedule, /Anniversary sale/);
        page.on('dialog', dialog => dialog.accept());
        await header.getByText('Draft saved', { exact: true }).waitFor();
        assert.equal(await headline.inputValue(), 'Anniversary sale');
        assert.equal((await owner.get(base + '/schedule')).body.data.status, 'scheduled');

        // Returning to live must retire the saved draft and invalidate its schedule.
        const [removed] = await Promise.all([waitFor(page, 'DELETE'), click('Undo last change')]);
        assert.equal(removed.status(), 200);
        await page.getByText(/Publication skipped/).first().waitFor();
        assert.equal(await headline.inputValue(), 'New published');
        assert.equal(await draft(), null);
        assert.equal(await local(), null);
        assert.equal((await owner.get(base + '/schedule')).body.data.status, 'skipped');

        // An undo while a write is in flight must use the receipt of that exact write.
        const held = await deferResponse(page, api + '/draft');
        await headline.fill('Too late');
        await held.ready;
        try { await click('Undo last change'); } finally { held.release(); }
        await header.getByText('Published', { exact: true }).waitFor();
        assert.equal(await draft(), null);
        assert.equal(await local(), null);
        assert.equal((await Shop.findById(expectedShopId)).themeRevision, 3);

        // A failed removal must remain visible and retryable. Reload must stay clean.
        await saved(() => headline.fill('Retry undo'));
        await page.route(api + '/draft', route => route.abort('internetdisconnected'), { times: 1 });
        await click('Undo last change');
        await header.getByText('Draft removal not confirmed').waitFor();
        assert.equal((await draft()).theme.hero.title, 'Retry undo');
        await Promise.all([waitFor(page, 'DELETE'), click('Retry removal')]);
        await header.getByText('Published', { exact: true }).waitFor();
        await page.reload();
        await edit();
        assert.equal(await headline.inputValue(), 'New published');
        assert.equal(await draft(), null);
        assert.equal(await local(), null);

        // Undo in a stale tab must not clear the newer server draft.
        await saved(() => headline.fill('This tab'));
        const current = await draft();
        const remote = await owner.unsafePut(base + '/draft', {
            basedOnRevision: 3, expectedDraftUpdatedAt: current.updatedAt, expectedShopId,
            theme: { hero: { title: 'Other tab' } }
        });
        assert.equal(remote.status, 200, remote.body.error);
        const [conflict] = await Promise.all([waitFor(page, 'DELETE'), click('Undo last change')]);
        assert.equal(conflict.status(), 409);
        await header.getByText('Conflict detected', { exact: true }).waitFor();
        assert.equal((await draft()).theme.hero.title, 'Other tab');
    });
