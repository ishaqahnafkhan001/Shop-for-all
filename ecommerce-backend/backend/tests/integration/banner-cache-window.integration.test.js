const assert = require('node:assert/strict');
const test = require('node:test');
const Banner = require('../../models/Banner');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');

test('warm storefront cache respects exact campaign boundaries and tenant isolation', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const client = ctx.client();
    const start = Date.now();
    t.mock.timers.enable({ apis: ['Date'], now: start });
    const campaign = {
        shop_id: shopA._id,
        title: 'Private preview',
        startsAt: new Date(start + 10000),
        endsAt: new Date(start + 20000),
        images: ['/campaign.png'],
        isActive: true
    };
    await Banner.create([
        campaign,
        { ...campaign, shop_id: shopB._id, title: 'Other tenant' },
        { ...campaign, isActive: false, title: 'Disabled' }
    ]);
    const writes = t.mock.method(require('../../services/cacheService'), 'set');
    const countWrites = () => writes.mock.calls.filter(call => call.arguments[0].startsWith('storefront:bootstrap:')).length;
    const titles = async () => {
        const result = await client.get('/api/storefront/launchshopa/bootstrap');
        assert.equal(result.status, 200);
        return result.body.data.banners.map(b => b.title);
    };
    assert.deepEqual(await titles(), []);
    assert.deepEqual(await titles(), []);
    const warmCalls = countWrites();
    t.mock.timers.tick(9999);
    assert.deepEqual(await titles(), []);
    assert.equal(countWrites(), warmCalls, 'unexpired cache is reused');
    t.mock.timers.tick(1);
    assert.deepEqual(await titles(), ['Private preview']);
    assert.equal(countWrites(), warmCalls + 1);
    t.mock.timers.tick(9999);
    assert.deepEqual(await titles(), ['Private preview']);
    assert.deepEqual(await titles(), ['Private preview']);
    const activeCalls = countWrites();
    t.mock.timers.tick(1);
    assert.deepEqual(await titles(), []);
    assert.equal(countWrites(), activeCalls + 1);
});

