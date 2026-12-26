'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Product = require('../../models/Product');
const CatalogImport = require('../../models/CatalogImport');
const { sanitizePublicProduct } = require('../../services/publicProductSerializer');
const { classifyPublicMedia } = require('../../services/assets/publicMedia');

const managed = 'https://res.cloudinary.com/demo/image/upload/v42/shop_products/';
const visible = managed + 'visible.webp';
const restricted = managed + 'restricted.webp';
const foreign = managed + 'other-shop.webp';
function deniedMutationSnapshot(t) {
    const watches = ['upload', 'upload_stream', 'destroy'].map(method => t.mock.method(require('cloudinary').v2.uploader, method));
    watches.push(t.mock.method(require('../../services/mail/mailService'), 'sendMail'));
    const models = [Product, CatalogImport, ...['CatalogOperation', 'Category', 'InventoryMutation', 'InventoryLog',
        'Order', 'FinancialFact', 'FinanceEntry', 'Job', 'ProductSubmission', 'StoreBuilderAsset']
        .map(model => require('../../models/' + model))];
    return async () => ({
        state: await Promise.all(models.map(model => model.find({}).sort({ _id: 1 }).lean())),
        providerCalls: watches.map(watch => watch.mock.callCount())
    });
}
const privateSource = 'https://res.cloudinary.com/demo/image/authenticated/v1/identity.webp';

test('preview and commit share media ownership, reject signed and private sources, and roll back all rows', async t => {
    const ctx = await createLaunchSafetyContext(t), merchant = ctx.vendorAClient();
    const { productA, productB } = ctx.data.products;
    await Product.updateOne({ _id: productA.product._id }, { $set: { images: [visible, restricted],
        entitlementMedia: { restricted: true, visibleSources: [visible] } } });
    await Product.updateOne({ _id: productB.product._id }, { $set: { images: [foreign] } });
    const endpoint = '/api/admin/products/bulk-import';
    const row = image => ({ title: 'Imported public image', sellingPrice: '200', stock: '1', image });
    const submit = (body, dryRun) => merchant.unsafePost(endpoint, { ...body, dryRun });
    const snapshot = deniedMutationSnapshot(t);
    const unchanged = await snapshot();
    const before = await Product.countDocuments();
    const other = 'https://cdn.example.com/public.png';
    for (const image of [foreign, restricted, privateSource, managed + 'private/test.png', visible + '?token=secret',
        managed.replace('/upload/', '/upload/s--signature--/') + 'signed.png',
        managed + '%70rivate/test.png', 'https://example.invalid/api/private/assets/secret',
        'https://user@example.com/a.jpg', 'javascript:void(0)', ['https://example.com/array.png']]) {
        const body = { mode: 'create', operationId: randomUUID(), products: [row(other), row(image)] };
        for (const dryRun of [true, false]) {
            const failure = await submit(body, dryRun);
            assert.equal(failure.status, 400, JSON.stringify(failure.body));
            assert.equal(failure.body.errors[0].row, 3);
            assert.ok(!failure.text.includes('secret'));
            assert.deepEqual(await snapshot(), unchanged);
        }
    }
    assert.equal(await Product.countDocuments(), before);
    assert.equal(await CatalogImport.countDocuments(), 0);
    const request = { mode: 'create', operationId: randomUUID(), products: [row(visible), row(other)] };
    assert.equal((await submit(request, true)).status, 200);
    await Product.updateOne({ _id: productA.product._id }, { $set: { images: [] } });
    const afterRevocation = await snapshot();
    assert.equal((await submit(request, false)).status, 400);
    assert.deepEqual(await snapshot(), afterRevocation);
    assert.equal(await Product.countDocuments(), before);
    await Product.updateOne({ _id: productA.product._id }, { $set: { images: [visible] } });
    const result = await submit(request, false);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await submit(request, false)).body.replayed, true);
    assert.equal(await Product.countDocuments(), before + 2);
    assert.equal(await CatalogImport.countDocuments(), 1);
});

test('storefront and legacy product surfaces select approved images before dropping plan controls', async t => {
    const ctx = await createLaunchSafetyContext(t), browser = ctx.client();
    const id = ctx.data.products.productA.product._id;
    await Product.updateOne({ _id: id }, { $set: {
        images: [restricted, visible], coverMediaId: restricted, videos: [privateSource],
        'variants.0.image': restricted,
        entitlementMedia: { restricted: true, visibleSources: [visible], planKey: 'hidden-media-plan' }
    } });
    const category = ctx.data.products.productA.product.category;
    await require('../../models/Category').create({ shop_id: ctx.data.shops.shopA._id, name: category,
        normalizedName: category.toLowerCase(), coverImage: { url: restricted } });
    const cover = imageUrl => ctx.vendorAClient().unsafePost('/api/admin/categories/cover', {
        categoryName: category, sourceProductId: String(id), imageUrl
    });
    const snapshot = deniedMutationSnapshot(t);
    const unchanged = await snapshot();
    assert.equal((await cover(restricted)).status, 400);
    assert.deepEqual(await snapshot(), unchanged);
    for (const url of [
        '/api/storefront/launchshopa/products', '/api/storefront/launchshopa/products?stock=in',
        '/api/storefront/launchshopa/bootstrap', '/api/storefront/launchshopa/products/' + id,
        '/api/storefront/launchshopa/products/batch?ids=' + id,
        '/api/public/shop/launchshopa', '/api/public/products/' + id + '?subdomain=launchshopa'
    ]) {
        const result = await browser.get(url);
        assert.equal(result.status, 200, url + ' ' + JSON.stringify(result.body));
        assert.ok(result.text.includes(visible), url);
        for (const marker of [restricted, privateSource, 'hidden-media-plan', 'entitlementMedia', 'visibleSources']) {
            assert.ok(!result.text.includes(marker), url + ' must exclude ' + marker);
        }
    }
    assert.equal((await cover(visible)).status, 200);
    const listing = await browser.get('/api/storefront/launchshopa/products');
    assert.equal(listing.body.categoryDetails[0].coverImage.url, visible);
    const stored = await Product.findById(id);
    assert.equal(stored.entitlementMedia.restricted, true);
    assert.deepEqual([...stored.images], [restricted, visible]);
});

test('classification runs before retained-media or visibility exceptions', () => {
    for (const source of [privateSource, managed + 'vendor_verifications/proof.png',
        'https://cdn.example.com/image.png?signature=private', 'https://cdn.example.com/image.png#private',
        '//cdn.example.com/image.png', 'https://res.cloudinary.com./demo/image/upload/other.png']) {
        assert.equal(classifyPublicMedia(source), null);
        const view = sanitizePublicProduct({ images: [source], coverMediaId: source, videos: [source],
            variants: [{ image: source }], entitlementMedia: { restricted: true, visibleSources: [source] } });
        assert.ok(!JSON.stringify(view).includes(source));
    }
});

test('cleanup refuses committed or referenced product assets even when an old receipt says to delete', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const Submission = require('../../models/ProductSubmission');
    const { cleanupProductSubmissionAssets } = require('../../services/products/productSubmissionService');
    const destroyed = [];
    t.mock.method(require('cloudinary').v2.uploader, 'destroy', async id => { destroyed.push(id); return { result: 'ok' }; });
    const owner = randomUUID(), past = new Date(0);
    const fixture = { actor: ctx.data.identities.vendorA.user._id, shop_id: ctx.data.shops.shopA._id,
        fingerprint: 'synthetic', owner, leaseUntil: past, state: 'failed' };
    const entry = (publicId, keep = false) => ({ publicId, owner, resourceType: 'image', keep, cleanupAfter: past });
    await Submission.create({ ...fixture, key: randomUUID(), assets: [entry('shop_products/visible'),
        entry('shop_products/committed'), entry('shop_products/unreferenced')] });
    await Submission.create({ ...fixture, key: randomUUID(), state: 'completed', assets: [entry('shop_products/committed', true)] });
    await Product.updateOne({ _id: ctx.data.products.productA.product._id }, { $set: { images: [visible] } });
    await cleanupProductSubmissionAssets();
    assert.deepEqual(destroyed, ['shop_products/unreferenced']);
});
