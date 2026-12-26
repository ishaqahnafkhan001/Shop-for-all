'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { action, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('F07 F08 F09 F10 F19 editor typing, close control, zoom, offline copy, retry and modal keyboard focus', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const { page, draft, api } = await setup(t, fixture, ctx, browser);
    const zoom = page.getByRole('combobox', { name: 'Preview zoom' });
    const frame = page.locator('[data-preview-viewport]').first();
    for (const value of ['0.75', '1']) {
        await zoom.selectOption(value);
        await page.waitForFunction(expected => {
            const host = document.querySelector('[data-preview-viewport]');
            return host?.scrollWidth === expected && getComputedStyle(host).overflowX === 'auto';
        }, 1180 * Number(value));
        const reachable = await frame.evaluate(node => {
            node.scrollLeft = node.scrollWidth;
            return node.scrollLeft > 0 && node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
        });
        assert.ok(reachable);
    }
    await zoom.selectOption('fit');
    await page.getByRole('button', { name: /^Header & menu/ }).click();
    const type = async (placeholder, text) => {
        const input = page.getByPlaceholder(placeholder, { exact: true }).first();
        await input.click();
        await input.press('Control+a');
        await page.keyboard.type(text, { delay: 45 });
        assert.equal(await input.inputValue(), text);
        assert.ok(await input.evaluate(el => el === document.activeElement));
    };
    await type('Shop', 'Journal');
    await button(page, 'Add sub link').first().click();
    await type('Sub label', 'Accessories');
    const child = page.getByPlaceholder('Sub label').first();
    await child.press('Backspace');
    const [typed] = await Promise.all([waitFor(page, 'PUT'), page.keyboard.insertText('s and bags')]);
    assert.equal(typed.status(), 200);
    await page.getByText('Draft saved', { exact: true }).waitFor();
    assert.equal(await child.inputValue(), 'Accessories and bags');
    assert.ok(await child.evaluate(el => el === document.activeElement));

    // Follow the same DOM nodes when the merchant reorders or removes siblings.
    const labels = page.getByPlaceholder('Shop', { exact: true });
    const original = await labels.first().elementHandle();
    const nested = await child.elementHandle();
    await button(page, 'Add link').click();
    await button(page, 'Move link down').first().click();
    assert.ok(await labels.nth(1).evaluate((el, first) => el === first, original));
    await button(page, 'Delete link').first().click();
    assert.ok(await labels.first().evaluate((el, first) => el === first, original));
    assert.ok(await child.evaluate((el, first) => el === first, nested));
    await button(page, 'Close settings panel').click();
    await page.getByRole('button', { name: /^Footer/ }).click();
    await button(page, 'Add link').click();
    await type('Refund policy', 'Contact');
    await button(page, 'Close settings panel').click();
    await page.getByRole('button', { name: /^Fonts & text/ }).click();
    let deny = true;
    await page.route(api + '/draft', route => {
        if (!deny || route.request().method() !== 'PUT') return route.fallback();
        return route.fulfill({ status: 429, json: { code: 'RATE_LIMITED' },
            headers: { 'Access-Control-Allow-Origin': fixture.origin, 'Access-Control-Allow-Credentials': 'true' } });
    });
    await page.getByRole('combobox', { name: /^Heading font/ }).selectOption({ label: 'Arial' });
    await page.getByText('Saved on this device only', { exact: true }).waitFor();
    await page.getByText(/Last server save/).waitFor();
    deny = false;
    const [saved] = await Promise.all([waitFor(page, 'PUT'), button(page, 'Retry save').click()]);
    assert.equal(saved.status(), 200);
    await page.getByText('Draft saved', { exact: true }).waitFor();
    assert.equal((await draft()).theme.typography.headingFont, 'Arial');
    // Revert the test links and edit typography again on a clean document.
    await Promise.all([waitFor(page, 'DELETE'), action(page, 'Discard all draft changes')]);
    await page.getByText('Unpublished changes discarded.').waitFor();
    await page.context().setOffline(true);
    await page.getByRole('combobox', { name: /^Heading font/ }).selectOption({ label: 'Arial' });
    await page.getByText('Saved on this device only', { exact: true }).waitFor();
    assert.equal(await draft(), null);
    await button(page, 'Close settings panel').click();
    await page.context().setOffline(false);
    const [retried] = await Promise.all([waitFor(page, 'PUT'), button(page, 'Retry save').click()]);
    assert.equal(retried.status(), 200);
    await page.getByText('Draft saved', { exact: true }).waitFor();
    await button(page, 'Publish').click();
    const modal = page.getByRole('dialog', { name: 'Publish storefront changes?' });
    await modal.waitFor();
    assert.ok(await modal.locator('#publish-store-title').evaluate(el => el === document.activeElement));
    assert.equal(await modal.evaluate(el => el.scrollTop), 0);
    for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        assert.ok(await modal.evaluate(el => el.contains(document.activeElement)));
    }
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    assert.ok(await button(page, 'Publish').evaluate(el => el === document.activeElement));
});
