'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, createProduct, Order } = require('../helpers/launchSafetyHarness');
const Review = require('../../models/Review');
const ReturnRequest = require('../../models/ReturnRequest');
const { getBadgeEligibility } = require('../../services/badges/badgeEligibilityService');
const { scoreSnapshot } = require('../../services/badges/badgeAnalysisService');

test('badge review threshold uses the same unrounded average for eligibility and analysis', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { customerA } = ctx.data.identities;
    for (let i = 0; i < 20; i++) {
        const { product } = await createProduct({ shop: shopA, title: 'Rating ' + i, slug: 'rating-' + i });
        await Review.create({
            shop_id: shopA._id, user_id: customerA.user._id, product_id: product._id,
            name: 'Test buyer', rating: i === 1 ? 3 : 4, comment: 'Review fixture'
        });
    }
    const check = async (average, qualifies) => {
        const { snapshot, checklist } = await getBadgeEligibility(shopA._id);
        const item = checklist.find(row => row.key === 'averageRating');
        assert.equal(snapshot.reviewCount, 20);
        assert.equal(item.complete, qualifies);
        assert.equal(snapshot.averageRating, average);
        assert.ok(item.detail.startsWith(String(average)));
        assert.equal(scoreSnapshot(snapshot).risks.some(text => /rating is below/i.test(text)), !qualifies);
    };
    await check(3.95, false);
    await Review.updateOne({ shop_id: shopA._id, rating: 3 }, { $set: { rating: 4 } });
    await check(4, true);
});

test('badge analysis detects a return rate just above 15% and allows the exact boundary', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    let delivered = 133, returns = 20;
    t.mock.method(Order, 'countDocuments', async () => delivered);
    t.mock.method(ReturnRequest, 'countDocuments', async () => returns);
    const check = async expected => {
        const { snapshot } = await getBadgeEligibility(shopA._id);
        const flagged = scoreSnapshot(snapshot).risks.some(text => /return signal/i.test(text));
        assert.equal(flagged, expected);
    };
    await check(true); // 20 / 133 is about 15.04%.
    delivered = 140;
    returns = 21;
    await check(false);
});
