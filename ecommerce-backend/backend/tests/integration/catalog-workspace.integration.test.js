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
    assert.equal(result.body.preview[0].status, 'Draft');
    assert.equal(result.body.preview[0].publicationStatus, 'scheduled');
    assert.deepEqual(result.body.preview[0].changes, []);
    assert.match(result.body.preview[0].warnings.join(' '), /Scheduled publication/);
    assert.equal(result.body.count, 0);
    assert.equal(result.body.unchangedCount, 1);
    const scheduledVersion = (await Product.findById(own._id)).updatedAt;
    result = await client.unsafePatch('/api/admin/products/bulk', publish);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await Product.findById(own._id)).status, 'Draft');
    assert.deepEqual((await Product.findById(own._id)).updatedAt, scheduledVersion);
    assert.equal((await client.get('/api/admin/catalog/products?status=Scheduled')).body.data.length, 1);
    assert.equal((await client.get('/api/admin/catalog/products?status=Draft')).body.data.length, 0);
});

test('CSV previews show create defaults, preserve blanks on update and bind clear policy to safe retries', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const endpoint = '/api/admin/products/bulk-import';
    const id = String(ctx.data.products.productA.product._id);
    const draft = await client.unsafePost(endpoint, {
        mode: 'create', operationId: randomUUID(), products: [
            { title: 'Fresh CSV' },
            { title: 'Discounted CSV', sku: 'RED', buyingPrice: 85, sellingPrice: 100, discount: 20 }
        ], dryRun: true
    });
    assert.equal(draft.status, 200, JSON.stringify(draft.body));
    const [preview] = draft.body.previewRows;
    const defaults = Object.fromEntries(preview.changes.map(({ field, after }) => [field, after]));
    assert.equal(defaults.sellingPrice, 0);
    assert.equal(defaults.stock, 0);
    assert.equal(defaults.category, 'General');
    assert.equal(defaults.status, 'Draft');
    assert.equal(defaults.isActive, false);
    assert.match(preview.warnings.join(' '), /price is zero/);
    assert.equal(draft.body.pricePreview[1].row, 3);
    assert.equal(draft.body.pricePreview[1].variants[0].sku, 'RED');
    assert.equal(draft.body.pricePreview[1].variants[0].belowCost, true);
    assert.equal(draft.body.belowCostCount, 1);
    const payload = { mode: 'update', operationId: randomUUID(), products: [{ id, tags: '', category: ' ', seoTitle: '' }] };
    await Product.updateOne({ _id: id }, { $set: { 'seo.title': 'Keep me', 'seo.description': 'Not supplied' } });
    const before = await Product.findById(id).lean();
    const keep = await client.unsafePost(endpoint, { ...payload, dryRun: true });
    assert.equal(keep.body.unchangedCount, 1);
    assert.deepEqual(keep.body.previewRows[0].changes, []);
    const applied = await client.unsafePost(endpoint, { ...payload, expectedVersions: keep.body.versions });
    assert.equal(applied.body.count, 0);
    assert.deepEqual(await Product.findById(id).lean(), before);
    assert.equal((await client.unsafePost(endpoint, { ...payload, blankPolicy: 'clear' })).status, 409);
    const clear = { ...payload, blankPolicy: 'clear', operationId: randomUUID() };
    const validation = await client.unsafePost(endpoint, { ...clear, dryRun: true });
    assert.equal(validation.body.count, 1);
    assert.deepEqual(validation.body.previewRows[0].changes.map(change => change.field), ['category', 'tags', 'seoTitle']);
    assert.equal((await client.unsafePost(endpoint, { ...clear, expectedVersions: validation.body.versions })).status, 200);
    const saved = await Product.findById(id).lean();
    assert.deepEqual(saved.tags, []);
    assert.equal(saved.category, '');
    assert.equal(saved.seo.title, '');
    assert.equal(saved.seo.description, 'Not supplied');
});

test('catalog and CSV export agree on hidden, reserved and low-stock products, and cost-only edits warn', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const product = ctx.data.products.productA.product;
    product.variants[0].stock = 2;
    product.variants[0].inventory.reservedStock = 2;
    product.pricing.discount = 50;
    product.isActive = false;
    await product.save();
    const query = '?status=Hidden&stock=out';
    const list = await client.get('/api/admin/catalog/products' + query);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const [row] = list.body.data;
    assert.equal(row.totalStock, 2);
    assert.equal(row.availableStock, 0);
    assert.equal(row.lowStockVariants[0].sku, product.variants[0].sku);
    assert.equal(row.lowStockVariants[0].threshold, 2);
    assert.equal((await client.get('/api/admin/catalog/products?stock=in')).body.data.length, 0);
    const csv = await client.get('/api/admin/products/export.csv' + query);
    assert.equal(csv.status, 200, csv.text);
    assert.ok(csv.text.includes(String(product._id)));
    const payload = { productIds: [String(product._id)], updates: { buyingPricePercent: 30 }, dryRun: true };
    const preview = await client.unsafePatch('/api/admin/products/bulk', payload);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.belowCostCount, 1);
    assert.equal(preview.body.preview[0].variants[0].belowCost, true);
    assert.equal(preview.body.preview[0].availableStock, 0);
    assert.equal(preview.body.preview[0].variants[0].costAfter, 650);
    assert.equal(preview.body.preview[0].variants[0].payableAfter, 600);
    assert.match(preview.body.preview[0].warnings.join(' '), /below cost/);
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
