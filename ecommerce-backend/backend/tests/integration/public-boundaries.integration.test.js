'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Review = require('../../models/Review');
const { getEligibilitySnapshot } = require('../../services/badges/badgeEligibilityService');

test('CO-36 badge counts only visible reviews by a current buyer in the same shop', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { customerA, customerB, staffA } = ctx.data.identities;
    const { product } = ctx.data.products.productA;
    const route = '/api/storefront/launchshopa/products/' + product._id + '/reviews';
    const post = { rating: 4, comment: 'As described' };
    const staff = await ctx.staffAClient().unsafePost(route, post);
    assert.equal(staff.status, 403);
    assert.equal(await Review.countDocuments({ shop_id: shopA._id }), 0);
    assert.equal((await ctx.customerAClient().unsafePost(route, post)).status, 201);
    const buyer = await Review.findOne({ shop_id: shopA._id, user_id: customerA.user._id });
    const stats = async (count, rating) => {
        const { snapshot } = await getEligibilitySnapshot(shopA._id);
        assert.equal(snapshot.reviewCount, count);
        assert.equal(snapshot.averageRating, rating);
    };
    await stats(1, 4);
    const other = ctx.data.products.productB.product;
    const insert = (who, item, shop = shopA) => Review.create({
        shop_id: shop._id, user_id: who.user._id, product_id: item._id,
        name: 'Historical fixture', rating: 1, comment: 'Historical fixture'
    });
    await insert(staffA, product);
    await insert(customerB, product);
    await insert(customerA, other);
    await insert(customerB, other, shopB);
    await stats(1, 4);
    await Review.updateOne({ _id: buyer._id }, { $set: { isVisible: false } });
    await stats(0, 0);
    await Review.updateOne({ _id: buyer._id }, { $set: { isVisible: true, isDeleted: true } });
    await stats(0, 0);
    await Review.updateOne({ _id: buyer._id }, { $set: { isDeleted: false } });
    await stats(1, 4);
    await customerA.membership.constructor.updateOne({ _id: customerA.membership._id }, { $set: { role: 'VendorStaff' } });
    await stats(0, 0);
});

test('EA-28 one marketing request consumes only one public quota unit', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.customerAClient();
    const endpoint = '/api/public/marketing/unsubscribe';
    const first = await client.get(endpoint);
    const second = await client.get(endpoint);
    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(Number(first.headers.get('ratelimit-remaining')) - Number(second.headers.get('ratelimit-remaining')), 1);
});
