'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { action, base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('F01 F02 reload is read-only, older drafts require an explicit decision, discard clears both copies', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const owner = ctx.vendorAClient();
    assert.equal((await owner.unsafePut(base + '/draft', { theme: { hero: { title: 'Private draft' } },
        basedOnRevision: 0, expectedDraftUpdatedAt: null })).status, 200);
    assert.equal((await owner.unsafePatch('/api/admin/basic-store-settings', {
        policies: { privacy: 'New live policy' }, themeRevision: 0
    })).status, 200);
    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    const recovery = page.getByText('Unpublished draft found', { exact: true });
    await recovery.waitFor();
    await page.getByText(/live store has changed to revision 1/).waitFor();
    const before = await draft();
    const writes = [];
    page.on('request', r => { if (r.url().endsWith(base + '/draft')) writes.push(r.method()); });
    assert.ok(await button(page, 'Publish').isDisabled());
    await Promise.all([waitFor(page, 'GET', base), action(page, 'Reload published version')]);
    await recovery.waitFor();
    assert.deepEqual(await draft(), before);
    assert.deepEqual(writes, []);
    const [restored] = await Promise.all([waitFor(page, 'PUT'), button(page, 'Restore draft').click()]);
    assert.equal(restored.status(), 200);
    await recovery.waitFor({ state: 'hidden' });
    const recovered = await draft();
    assert.equal(recovered.theme.hero.title, 'Private draft');
    assert.equal(recovered.theme.policies.privacy, 'New live policy');
    assert.equal(recovered.basedOnRevision, 1);
    await page.getByRole('button', { name: /^Fonts & text/ }).click();
    const heading = page.getByRole('combobox', { name: /^Heading font/ });
    const [saved] = await Promise.all([waitFor(page, 'PUT'), heading.selectOption({ label: 'Arial' })]);
    assert.equal(saved.status(), 200);
    const [removed] = await Promise.all([waitFor(page, 'DELETE'), action(page, 'Discard all draft changes')]);
    assert.equal(removed.status(), 200);
    await page.getByText('Unpublished changes discarded.').waitFor();
    assert.equal(await draft(), null);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('scaleup:store-builder:draft:'))), false);
    await page.reload();
    await page.getByRole('button', { name: /^Fonts & text/ }).waitFor();
    assert.equal(await recovery.count(), 0);
    assert.deepEqual(writes, ['PUT', 'PUT', 'DELETE']);

    // A different editor updates the recovered copy before this tab discards.
    await page.getByRole('button', { name: /^Fonts & text/ }).click();
    await Promise.all([waitFor(page, 'PUT'), heading.selectOption({ label: 'Arial' })]);
    await page.reload();
    await recovery.waitFor();
    const version = (await draft()).updatedAt.toISOString();
    assert.equal((await owner.unsafePut(base + '/draft', { theme: { hero: { title: 'Other editor' } },
        basedOnRevision: 1, expectedDraftUpdatedAt: version })).status, 200);
    const [blocked] = await Promise.all([waitFor(page, 'DELETE'), button(page, 'Discard').click()]);
    assert.equal(blocked.status(), 409);
    assert.equal((await draft()).theme.hero.title, 'Other editor');
    const localCopy = () => page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('scaleup:store-builder:draft:')));
    assert.ok(await localCopy());
    await Promise.all([waitFor(page, 'GET', base), action(page, 'Reload published version')]);
    await page.getByRole('combobox', { name: /Recovery copy/ }).waitFor();
    const [discarded] = await Promise.all([waitFor(page, 'DELETE'), button(page, 'Discard').click()]);
    assert.equal(discarded.status(), 200);
    await recovery.waitFor({ state: 'hidden' });
    assert.equal(await draft(), null);
    assert.equal(await localCopy(), false);
});
