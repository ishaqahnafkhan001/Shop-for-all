'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomBytes } = require('node:crypto');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Campaign = require('../../ecommerce-backend/backend/models/CustomerEmailCampaign');
const Recipient = require('../../ecommerce-backend/backend/models/CustomerEmailRecipient');
const User = require('../../ecommerce-backend/backend/models/User');
const Job = require('../../ecommerce-backend/backend/models/Job');

test('CO-42 lost campaign acknowledgement and reload preserve one shop, author, operation and queued job',
    { timeout: 120000 }, async t => {
        const fixture = await browserFixture(t);
        const ctx = await createLaunchSafetyContext(fixture);
        const { vendorA, customerA } = ctx.data.identities;
        const shopId = ctx.data.shops.shopA._id;
        await User.updateOne({ _id: customerA.user._id, shop_id: shopId },
            { $set: { 'marketingEmail.consentedAt': new Date() } });
        process.env.ADMIN_EMAIL_USER = 'mail@campaign.invalid';
        process.env.ADMIN_EMAIL_PASS = randomBytes(32).toString('hex');
        process.env.MARKETING_UNSUBSCRIBE_SECRET = randomBytes(32).toString('hex');
        const browser = await openBrowser(fixture, ctx);
        const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
        const page = await context.newPage();
        await page.goto(fixture.origin + '/login');
        await page.locator('#email').fill(vendorA.email);
        await page.locator('#password').fill(vendorA.password);
        await page.locator('button[type="submit"]').click();
        await page.waitForURL(fixture.origin + '/dashboard');
        const endpoint = ctx.baseUrl.replace('127.0.0.1', 'localhost') + '/api/admin/customers/email-campaigns';
        const posts = [];
        let acknowledged;
        await page.route(endpoint, async route => {
            if (route.request().method() !== 'POST') return route.fallback();
            posts.push(route.request().postDataJSON());
            if (posts.length !== 1) return route.fallback();
            // Lose only the response, after the real local API has committed.
            const response = await route.fetch({ maxRedirects: 0 });
            acknowledged = response.status();
            await route.abort('connectionclosed');
        });
        const compose = async () => {
            await page.getByRole('button', { name: /Email subscribers/ }).click();
            await page.getByLabel('Subject', { exact: true }).fill('Synthetic announcement');
            await page.getByLabel('Message', { exact: true }).fill('Fixture content only');
            await page.getByRole('button', { name: 'Queue for 1 subscriber', exact: true }).click();
        };
        await page.goto(fixture.origin + '/dashboard/customers');
        await compose();
        await page.getByText(/Check campaign history\. Retry/).first().waitFor();
        assert.equal(acknowledged, 202);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].expectedShopId, String(shopId));
        assert.equal(posts[0].expectedUserId, String(vendorA.user._id));
        await page.reload();
        const replay = page.waitForResponse(response => response.url() === endpoint && response.request().method() === 'POST');
        await compose();
        assert.equal((await replay).status(), 202);
        assert.equal(posts.length, 2);
        assert.deepEqual(posts[1], posts[0]);
        assert.equal(await Campaign.countDocuments({ shopId }), 1);
        assert.equal(await Recipient.countDocuments({ shopId, status: 'queued', attempts: 0 }), 1);
        assert.equal(await Job.countDocuments({ queue: 'customer-email', shop_id: shopId, status: 'queued' }), 1);
    });
