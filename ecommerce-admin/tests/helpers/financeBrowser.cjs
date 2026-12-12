'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

async function openReview(browser, origin, client, orderId) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies([{ name: 'token', value: client.jar.token, domain: 'localhost', path: '/',
        httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin + '/super-admin/cod');
    await page.getByLabel('Order ID', { exact: true }).fill(String(orderId));
    const response = page.waitForResponse(r => r.url().endsWith('/finance/orders/' + orderId) && r.request().method() === 'GET');
    await page.getByRole('button', { name: 'Look up order' }).click();
    assert.equal((await response).status(), 200);
    await page.getByText('Order balances', { exact: true }).waitFor();
    return page;
}

async function verifySubmission(page, button, expectedStatus, evidence) {
    const response = page.waitForResponse(r => r.url().includes('/finance/') && r.request().method() === 'POST');
    await page.getByRole('button', { name: button, exact: true }).click();
    const result = await response;
    assert.equal(result.status(), expectedStatus, (await result.json()).code);
    assert.equal((await result.text()).includes(evidence), false);
    assert.match(result.headers()['cache-control'], /no-store/);
    assert.equal(await page.evaluate(secret => JSON.stringify([localStorage, sessionStorage, document.body.innerText,
        ...Array.from(document.querySelectorAll('textarea'), field => field.value)]).includes(secret), evidence), false);
}

async function propose(page, { kind, amount, returnId, delivery, expected = 201 }) {
    const evidence = 'Private synthetic receipt ' + randomUUID();
    await page.getByLabel('Record type').selectOption(kind);
    await page.getByLabel('Amount on evidence').fill(amount);
    await page.getByLabel('External reference').fill(randomUUID());
    if (returnId) {
        await page.getByLabel('Return ID', { exact: true }).fill(String(returnId));
        await page.getByLabel('Delivery included in refund').fill(delivery);
    }
    await page.getByLabel('Reason for proposal').fill('Confirmed receipt and order values');
    await page.getByLabel('Private evidence', { exact: true }).fill(evidence);
    await verifySubmission(page, 'Submit for approval', expected, evidence);
    if (expected === 201) await page.getByText('Awaiting independent approval', { exact: true }).waitFor();
    return evidence;
}

async function approve(page, evidence, expected = 200) {
    await page.getByLabel('Reason for approval').fill('Independent review of private receipt');
    await page.getByLabel('Private evidence', { exact: true }).fill(evidence);
    await verifySubmission(page, 'Approve record', expected, evidence);
    if (expected === 200) await page.getByText('Approved records', { exact: true }).waitFor();
}

module.exports = { openReview, propose, approve };
