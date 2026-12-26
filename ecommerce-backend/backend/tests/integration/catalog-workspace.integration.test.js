const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createLaunchSafetyContext, Product, setShopPlan } = require('../helpers/launchSafetyHarness');

test('CSV creation previews remaining plan capacity and rejects an oversized import', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    const plan = ctx.data.plans.growth;
    await setShopPlan({ shopId, plan });
    const counted = { shop_id: shopId, isDeleted: { $ne: true }, status: { $ne: 'Archived' } };
    const used = await Product.countDocuments(counted);
    const fixtures = Array.from({ length: plan.limits.productCount - used - 1 }, (_, i) => ({
        shop_id: shopId, title: 'Existing ' + i, slug: 'existing-' + i, isDeleted: false, status: 'Draft'
    }));
    await Product.collection.insertMany(fixtures);
    const client = ctx.vendorAClient();
    const body = { mode: 'create', operationId: randomUUID(), products: [{ title: 'Last slot', sellingPrice: 10 }] };
    const preview = await client.unsafePost('/api/admin/products/bulk-import', { ...body, dryRun: true });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.remaining, 1);
    body.products.push({ title: 'Over capacity', sellingPrice: 10 });
    const oversized = await client.unsafePost('/api/admin/products/bulk-import', { ...body, dryRun: true });
    assert.equal(oversized.status, 403, JSON.stringify(oversized.body));
    assert.equal(oversized.body.remaining, 1);
    const apply = await client.unsafePost('/api/admin/products/bulk-import', body);
    assert.equal(apply.status, 403, JSON.stringify(apply.body));
    assert.equal(await Product.countDocuments(counted), plan.limits.productCount - 1);
});

test('catalog import validates atomically, updates by owned ID, preserves variants and safely replays', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const own = ctx.data.products.productA.product;
    const foreign = ctx.data.products.productB.product;
    const before = await Product.findById(own._id).lean();
    const request = { mode: 'update', operationId: randomUUID(), products: [{ id: String(own._id), title: 'Updated CSV title', sellingPrice: '1500', lowStockThreshold: '0' }] };
    let result = await client.unsafePost('/api/admin/products/bulk-import', { ...request, dryRun: true });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await Product.findById(own._id)).title, before.title);
    result = await client.unsafePost('/api/admin/products/bulk-import', request);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const after = await Product.findById(own._id).lean();
    assert.equal(after.title, 'Updated CSV title');
    assert.equal(after.lowStockThreshold, 0);
    assert.deepEqual(after.variants, before.variants);
    result = await client.unsafePost('/api/admin/products/bulk-import', request);
    assert.equal(result.body.replayed, true);
    result = await client.unsafePost('/api/admin/products/bulk-import', { ...request, operationId: randomUUID(), products: [{ id: String(own._id), title: 'Must not save' }, { id: String(foreign._id), title: 'Foreign' }] });
    assert.equal(result.status, 400);
    assert.equal(result.body.errors[0].row, 3);
    assert.equal((await Product.findById(own._id)).title, 'Updated CSV title');
    const create = { mode: 'create', operationId: randomUUID(), products: [{ title: 'New CSV', sellingPrice: '100', buyingPrice: '50', stock: '2', lowStockThreshold: '0' }] };
    result = await client.unsafePost('/api/admin/products/bulk-import', create);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    result = await client.unsafePost('/api/admin/products/bulk-import', create);
    assert.equal(result.body.replayed, true);
    assert.equal(await Product.countDocuments({ shop_id: own.shop_id, title: 'New CSV' }), 1);
});

test('catalog paginates and searches SKU; bulk preview has no writes and undo rejects intervening edits', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const own = ctx.data.products.productA.product;
    const before = await Product.findById(own._id).lean();
    const list = await client.get(`/api/admin/catalog/products?search=${encodeURIComponent(before.variants[0].sku)}`);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.summary.total, 1);
    const payload = { productIds: [String(own._id)], updates: { sellingPricePercent: 10 } };
    let result = await client.unsafePatch('/api/admin/products/bulk', { ...payload, dryRun: true });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.preview.length, 1);
    assert.equal((await Product.findById(own._id)).pricing.sellingPrice, before.pricing.sellingPrice);
    result = await client.unsafePatch('/api/admin/products/bulk', payload);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    let history = await client.get('/api/admin/catalog/activity');
    result = await client.unsafePost(`/api/admin/catalog/activity/${history.body.data[0]._id}/undo`, {});
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await Product.findById(own._id)).pricing.sellingPrice, before.pricing.sellingPrice);
    await client.unsafePatch('/api/admin/products/bulk', payload);
    history = await client.get('/api/admin/catalog/activity');
    await Product.updateOne({ _id: own._id }, { $set: { title: 'Later edit' } });
    result = await client.unsafePost(`/api/admin/catalog/activity/${history.body.data[0]._id}/undo`, {});
    assert.equal(result.status, 409, JSON.stringify(result.body));
    assert.equal((await Product.findById(own._id)).title, 'Later edit');

    await Product.updateOne({ _id: own._id }, { $set: { publicationStatus: 'scheduled', status: 'Draft', publishAt: new Date(Date.now() + 86400000) } });
    const publish = { productIds: [String(own._id)], updates: { status: 'Published' } };
    result = await client.unsafePatch('/api/admin/products/bulk', { ...publish, dryRun: true });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.preview[0].changes.find(change => change.field === 'status').after, 'Draft');
    result = await client.unsafePatch('/api/admin/products/bulk', publish);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await Product.findById(own._id)).status, 'Draft');
});

test('catalog access is independent of product permission and failed collection writes roll back', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const StaffPermission = require('../../models/StaffPermission');
    const Collection = require('../../models/Collection');
    await StaffPermission.updateMany({ shop_id: ctx.data.shops.shopA._id }, { $set: { 'permissions.catalogTools': true, 'permissions.products': false } });
    const { email, password } = ctx.data.identities.staffA;
    assert.equal((await ctx.staffAClient().get('/api/admin/products')).status, 401);
    const staff = ctx.client();
    assert.equal((await staff.post('/api/auth/login', { email, password, audience: 'admin' })).status, 200);
    assert.equal((await staff.get('/api/admin/catalog/products')).status, 200);
    assert.equal((await staff.get('/api/admin/products')).status, 403);
    const own = ctx.data.products.productA.product;
    const collection = await Collection.create({ shop_id: own.shop_id, title: 'Atomic collection', slug: 'atomic-collection', productIds: [own._id] });
    const original = Product.updateMany;
    Product.updateMany = () => { throw new Error('Simulated backlink failure'); };
    let result;
    try { result = await ctx.vendorAClient().unsafePatch(`/api/admin/collections/${collection._id}`, { title: 'Should roll back', productIds: [] }); }
    finally { Product.updateMany = original; }
    assert.equal(result.status, 400);
    const unchanged = await Collection.findById(collection._id);
    assert.equal(unchanged.title, 'Atomic collection');
    assert.equal(unchanged.productIds.length, 1);
});

test('CSV preview and apply agree on legacy prices, alert scope and intervening edits', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const product = ctx.data.products.productA.product;
    product.variants = [{ attributes: [{ name: 'default', value: 'default' }], pricing: { price: 100 }, stock: 3, inventory: { lowStockThreshold: 5 } }];
    product.pricing = { buyingPrice: 50, sellingPrice: 100, discount: 10 };
    await product.save();
    const body = { operationId: randomUUID(), mode: 'update', thresholdScope: 'all', products: [{ id: String(product._id), sellingPrice: 150, lowStockThreshold: 10 }] };
    const preview = await client.unsafePost('/api/admin/products/bulk-import', { ...body, dryRun: true });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    const variant = preview.body.pricePreview[0].variants[0];
    assert.deepEqual([variant.before, variant.after, variant.payableAfter, variant.alertAfter], [100, 150, 135, 10]);
    const commit = await client.unsafePost('/api/admin/products/bulk-import', { ...body, expectedVersions: preview.body.versions });
    assert.equal(commit.status, 200, JSON.stringify(commit.body));
    const saved = await Product.findById(product._id);
    assert.equal(saved.variants[0].pricing.price, 150);
    assert.equal(saved.variants[0].inventory.lowStockThreshold, 10);
    assert.equal(saved.variants[0].stock, 3);
    const stale = await client.unsafePost('/api/admin/products/bulk-import', { ...body, operationId: randomUUID(), expectedVersions: preview.body.versions });
    assert.equal(stale.status, 400);
    assert.match(stale.body.errors[0].error, /changed after validation/);
});
