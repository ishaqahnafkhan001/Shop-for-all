'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { assertSelectionTracking } = require('../helpers/selectionTracking.cjs');
const { addCheckoutProof, createProduct, createLaunchSafetyContext, makeCheckoutPayload, setShopPlan, InventoryLog, Order, Product, Shop }
    = require('../helpers/launchSafetyHarness');

test('specialized selection, exact pricing, tenant and plan fencing, stock recovery and receipt replay', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const foreign = ctx.data.products.productB;
    const client = ctx.client();
    const check = items => client.unsafePost('/api/storefront/launchshopa/selections/check', { items });
    const submit = body => client.unsafePost('/api/public/orders', body);
    const record = { id: 'occasion', name: 'Bangle set', occasion: 'Holud', slots: [
        { id: 'base', name: 'Jewellery', required: true, productIds: [String(product._id)], variantIds: [String(variant._id)] }
    ] };
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.studio.jora': { records: [record] } } });
    const selection = { kind: 'jora', groupId: randomUUID(), recordId: record.id, role: 'base', name: 'forged' };
    const items = [{ productId: product._id, variantId: variant._id, quantity: 1, selection }];
    const estimate = await check(items);
    assert.equal(estimate.status, 200, estimate.text);
    assert.equal(estimate.body.data[0].selection.name, record.name);
    assert.equal(estimate.body.data[0].price, 1200);
    assert.equal((await check([...items, ...items])).status, 409);
    assert.equal((await check([{ ...items[0], productId: foreign.product._id }])).status, 409);
    const body = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload({ product, variant, promotionCode: 'SAVEA' }), items, idempotencyKey: randomUUID()
    } });
    assert.ok(body.checkoutQuote);
    const stock = async active => Product.collection.updateOne({ _id: product._id }, { $set: { 'variants.0.isActive': active } });
    await stock(false);
    const denied = await check(items);
    assert.equal(denied.status, 409);
    assert.equal(denied.body.index, 0);
    assert.equal((await submit(body)).status, 409);
    await stock(true);
    await Product.collection.updateOne({ _id: product._id }, { $set: { 'variants.0.pricing.price': 1300 } });
    const stale = await submit(body);
    assert.equal(stale.body.code, 'QUOTE_CHANGED', stale.text);
    const reviewed = { ...body, checkoutQuote: stale.body.quote.token };
    const response = await submit(reviewed);
    assert.equal(response.status, 201, response.text);
    assert.equal(response.body.total, 1250);
    const id = response.body.orderId;
    assert.equal(response.body.order.items[0].selection.roleName, 'Jewellery');
    await assertSelectionTracking(ctx, id, 'jora');
    const replay = await submit(reviewed);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.orderId, id);
    assert.equal(await InventoryLog.countDocuments({ shop_id: shop._id, referenceId: id }), 1);
    assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock - 1);
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.studio.jora': { records: [] } } });
    assert.equal((await Order.findById(id)).items[0].selection.name, record.name);
    await assert.rejects(Order.updateOne({ _id: id }, { $set: { 'items.0.selection.name': 'changed' } }));
    assert.equal((await Order.updateOne({ _id: id }, { $set: { items: [] } })).matchedCount, 0);
    const merchant = await ctx.vendorAClient().get('/api/admin/orders');
    assert.match(merchant.headers.get('cache-control'), /no-store/);
    assert.equal(merchant.body.data.find(row => row._id === id).items[0].selection.groupId, selection.groupId);
    const neighbor = await ctx.vendorBClient().get('/api/admin/orders');
    assert.ok(!neighbor.body.data.some(row => row._id === id));
    await setShopPlan({ shopId: shop._id, plan: ctx.data.plans.starter });
    assert.equal((await check(items)).status, 403);
});

// Deliberately switch the live theme only in the owned fixture. A changed current
// selection must not relabel a vehicle already bound to the customer's line.
test('garage persistence is private and selected part retains its original vehicle', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const owner = ctx.customerAClient();
    const other = ctx.customerBClient();
    const library = '/api/storefront/launchshopa/library/pitstop';
    const pitstop = {
        vehicles: [
            { id: 'first', make: 'CFMOTO', model: '300NK', alias: 'NK300', year: '2025', trim: 'Standard' },
            { id: 'second', make: 'Fixture', model: 'R', year: '2024', trim: 'Sport' }
        ],
        records: [{ id: 'part', productId: String(product._id), number: 'TEST-118', assembly: 'Brakes',
            universal: false, fits: ['first'], excludes: ['second'] }]
    };
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.studio.pitstop': pitstop, 'theme.presentationVariant': 'pitstop' } });
    const garage = { vehicleIds: ['first', 'second'], activeVehicleId: 'first' };
    const saved = await owner.unsafePost(library, garage);
    assert.equal(saved.status, 200, saved.text);
    assert.deepEqual((await owner.get(library)).body.data, garage);
    const customerId = String(ctx.data.identities.customerA.user._id);
    const older = { vehicleIds: ['first'], activeVehicleId: 'first' };
    assert.equal((await owner.unsafePost(library, { ...older, expectedLibrary: { customerId, data: older } })).status, 409);
    assert.equal((await owner.unsafePost(library, { ...older, expectedLibrary: {
        customerId: String(ctx.data.identities.customerB.user._id), data: garage
    } })).status, 403);
    assert.deepEqual((await owner.get(library)).body.data, garage);
    assert.equal((await owner.unsafePost(library, { ...garage, expectedLibrary: { customerId, data: garage } })).status, 200);
    assert.ok([401, 403].includes((await other.get(library)).status));
    assert.ok([401, 403].includes((await ctx.client().get(library)).status));
    assert.equal((await owner.unsafePost(library, { activeVehicleId: 'foreign' })).status, 409);
    const item = {
        productId: product._id, variantId: variant._id, quantity: 1,
        selection: { kind: 'pitstop', groupId: randomUUID(), role: 'part', recordId: 'part', vehicleId: 'first' }
    };
    const wrong = { ...item, selection: { ...item.selection, vehicleId: 'second' } };
    const check = row => owner.unsafePost('/api/storefront/launchshopa/selections/check', { items: [row] });
    assert.equal((await check(item)).body.data[0].selection.status, 'confirmed');
    assert.equal((await check(wrong)).body.code, 'FIT_INCOMPATIBLE');
    assert.equal((await owner.unsafePost(library, { ...garage, activeVehicleId: 'second' })).status, 200);
    const input = makeCheckoutPayload({ product, variant });
    const body = await addCheckoutProof({ shop, payload: {
        items: [item], shipping: { address: { ...input.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: input.consent, idempotencyKey: randomUUID()
    } });
    const order = await owner.unsafePost('/api/storefront/launchshopa/orders', body);
    assert.equal(order.status, 201, order.text);
    const persisted = await Order.findById(order.body.orderId);
    assert.equal(persisted.items[0].selection.vehicle, 'CFMOTO 300NK 2025 Standard');
    assert.equal(persisted.items[0].selection.number, 'TEST-118');
    await assertSelectionTracking(ctx, order.body.orderId, 'pitstop');
    const history = await owner.get('/api/storefront/launchshopa/my-orders/' + order.body.orderId);
    assert.equal(history.status, 200, history.text);
    assert.equal(history.body.data.items[0].selection.vehicleId, 'first');
});

test('two boxes with the same SKUs preserve separate private packing lists and reconcile every unit', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const gift = ctx.data.products.productA;
    const box = await createProduct({ shop, title: 'Three slot', slug: 'three-slot', sellingPrice: 150, buyingPrice: 50 });
    const wrap = await createProduct({ shop, title: 'Ribbon', slug: 'ribbon', sellingPrice: 40, buyingPrice: 20 });
    const client = ctx.client();
    const check = items => client.unsafePost('/api/storefront/launchshopa/selections/check', { items });
    const record = { id: 'three', name: 'Three slot', productId: String(box.product._id), variantId: String(box.variant._id),
        capacity: 3, messageLimit: 60, items: [{ productId: String(gift.product._id), limit: 3, units: 1 }],
        wraps: [String(wrap.product._id)], cards: [] };
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.studio.boxly': { records: [record] } } });
    function group(message) {
        const groupId = randomUUID();
        const line = (role, { product, variant }, quantity) => ({
            productId: product._id, variantId: variant._id, quantity, price: 1,
            selection: { kind: 'boxly', recordId: record.id, groupId, role, ...(role === 'box' ? { message } : {}) }
        });
        return [line('box', box, 1), line('gift', gift, 3), line('wrap', wrap, 1)];
    }
    const messages = ['শুভ জন্মদিন', 'For your graduation'];
    const first = group(messages[0]);
    assert.equal((await check([...first, { ...first[1], quantity: 1 }])).body.code, 'BOX_CAPACITY');
    assert.equal((await check(first.slice(0, 2))).body.code, 'SELECTION_UNAVAILABLE');
    assert.equal((await check(group('x'.repeat(61)))).body.code, 'BOX_LIMIT');
    const items = [...first, ...group(messages[1])];
    const estimate = await check(items);
    assert.equal(estimate.status, 200, estimate.text);
    assert.equal(estimate.body.data[1].price, 1200);
    assert.doesNotMatch(estimate.text, /শুভ|graduation/);
    const body = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(gift), items, idempotencyKey: randomUUID()
    } });
    const stock = n => Product.collection.updateOne({ _id: gift.product._id },
        { $set: { 'variants.0.stock': n, 'variants.0.inventory.stock': n } });
    await stock(5);
    const short = await check(items);
    assert.equal(short.status, 409, short.text);
    assert.equal(short.body.index, 4);
    const submit = () => client.unsafePost('/api/public/orders', body);
    assert.equal((await submit()).status, 409);
    await stock(gift.variant.stock);
    const placed = await submit();
    assert.equal(placed.status, 201, placed.text);
    assert.equal(placed.body.total, 2 * (150 + 1200 * 3 + 40) + 80);
    assert.doesNotMatch(placed.text, /শুভ|graduation/);
    await assertSelectionTracking(ctx, placed.body.orderId, 'boxly');
    assert.equal((await submit()).body.orderId, placed.body.orderId);
    for (const [{ product, variant }, count] of [[box, 2], [gift, 6], [wrap, 2]]) {
        const row = (await Product.findById(product._id)).variants.id(variant._id);
        assert.equal(row.stock, variant.stock - count);
        assert.equal(row.inventory.stock, variant.inventory.stock - count);
    }
    const orders = (await ctx.vendorAClient().get('/api/admin/orders')).body.data;
    const lines = orders.find(order => order._id === placed.body.orderId).items;
    assert.equal(lines.length, 6);
    assert.equal(new Set(lines.map(line => line.selection.groupId)).size, 2);
    assert.deepEqual(lines.filter(line => line.selection.role === 'box').map(line => line.selection.message), messages);
});

test('reader bookmarks stay within published excerpts and physical hardcover pricing is variant-specific', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const owner = ctx.customerAClient();
    const library = '/api/storefront/launchshopa/library/chapter';
    const sample = 'রাতের শহর ঘুমিয়ে পড়ে।\n---\nনদীর ওপারে জোনাকিরা নাচে।';
    product.variants.push({
        sku: 'BOOK-HARD', attributes: [{ name: 'Format', value: 'Hardcover' }],
        pricing: { price: 1490, costPrice: 500 }, stock: 10, inventory: { stock: 10 }
    });
    await product.save();
    const hard = product.variants.at(-1);
    const records = [{
        id: 'night', productId: String(product._id), author: 'নীরা', isbn: '', sample,
        editions: [{ variantId: String(variant._id), format: 'Paperback', edition: 'First' },
            { variantId: String(hard._id), format: 'Hardcover', edition: 'Second' }]
    }];
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.studio.chapter': { records }, 'theme.presentationVariant': 'chapter' } });
    const saved = { bookIds: ['night'], bookmarks: { night: 1 } };
    assert.equal((await owner.unsafePost(library, saved)).status, 200);
    assert.deepEqual((await owner.get(library)).body.data, saved);
    const empty = { bookIds: [], bookmarks: {} };
    assert.equal((await owner.unsafePost(library, { ...empty, expectedLibrary: {
        customerId: String(ctx.data.identities.customerA.user._id), data: empty
    } })).status, 409);
    assert.deepEqual((await owner.get(library)).body.data, saved);
    assert.equal((await owner.unsafePost(library, { ...saved, bookmarks: { night: 2 } })).status, 409);
    assert.equal((await owner.unsafePost(library, { ...saved, bookIds: ['foreign'] })).status, 409);
    assert.ok([401, 403].includes((await ctx.customerBClient().get(library)).status));
    const input = makeCheckoutPayload({ product, variant });
    const selection = { kind: 'chapter', groupId: randomUUID(), role: 'book', recordId: 'night', format: 'forged' };
    const body = await addCheckoutProof({ shop, payload: {
        items: [{ productId: product._id, variantId: hard._id, selection, quantity: 1 }],
        shipping: { address: { ...input.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: input.consent, idempotencyKey: randomUUID()
    } });
    const order = await owner.unsafePost('/api/storefront/launchshopa/orders', body);
    assert.equal(order.status, 201, order.text);
    const line = (await Order.findById(order.body.orderId)).items[0];
    assert.equal(line.selection.edition, 'Second');
    assert.equal(line.selection.format, 'Hardcover');
    await assertSelectionTracking(ctx, order.body.orderId, 'chapter');
    assert.equal(line.selection.sample, undefined);
    assert.equal(line.price, 1490);
    const stock = await Product.findById(product._id);
    assert.equal(stock.variants.id(hard._id).stock, 9);
    assert.equal(stock.variants.id(variant._id).stock, variant.stock);
    await Product.updateOne({ _id: product._id }, { $set: { isActive: false } });
    assert.deepEqual((await owner.get(library)).body.data, { bookIds: [], bookmarks: {} });
});

test('a custom-only template cannot be bypassed with a plain SKU or unproved design', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const template = { id: 'tee', name: 'Shirt', productId: String(product._id), variantIds: [String(variant._id)], customOnly: true };
    await Shop.updateOne({ _id: shop._id }, { $set: {
        'theme.studio.forma': { records: [template] }, 'theme.presentationVariant': 'forma'
    } });
    const payload = makeCheckoutPayload({ product, variant });
    const client = ctx.client();
    const body = await addCheckoutProof({ shop, payload });
    const attempt = await client.unsafePost('/api/public/orders', body);
    assert.equal(attempt.body.code, 'DESIGN_REQUIRED', attempt.text);
    const selection = { kind: 'forma', groupId: randomUUID(), recordId: template.id, role: 'design', fee: -100 };
    const invalid = await client.unsafePost('/api/storefront/launchshopa/selections/check', {
        items: [{ ...payload.items[0], selection }]
    });
    assert.equal(invalid.status, 400, invalid.text);
    assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock);
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.studio.forma.records.0.customOnly': false } });
    const plain = await addCheckoutProof({ shop, payload });
    assert.ok(plain.checkoutQuote);
});

test('specialized search retains visibility, filters, tenant scoping, pagination and plan rules', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product } = ctx.data.products.productA;
    const foreign = ctx.data.products.productB.product;
    const client = ctx.client();
    const settings = {
        pitstop: { records: [{ id: 'part', productId: String(product._id), number: 'AX-8024' },
            { id: 'neighbor', productId: String(foreign._id), number: 'AX-8024' }] },
        chapter: { records: [{ id: 'book', productId: String(product._id), author: 'নীলা আক্তার', isbn: '978-02-777' }] }
    };
    const setTheme = kind => Shop.updateOne({ _id: shop._id }, { $set: {
        'theme.studio': settings, 'theme.presentationVariant': kind
    } });
    const search = async (term, extra = '') => {
        const res = await client.get('/api/storefront/launchshopa/products?search=' + encodeURIComponent(term) + extra);
        assert.equal(res.status, 200, res.text);
        return res.body.data.map(item => item._id);
    };
    await Product.collection.updateOne({ _id: product._id }, { $set: { 'variants.0.sku': 'LNR.55' } });
    const expected = [String(product._id)];
    const bootstrap = async term => {
        const res = await client.get('/api/storefront/launchshopa/bootstrap?search=' + encodeURIComponent(term));
        assert.equal(res.status, 200);
        return res.body.data.products.map(item => item._id);
    };
    await setTheme('pitstop');
    assert.deepEqual(await bootstrap('AX8024'), expected);
    assert.deepEqual(await search('AX8024'), expected);
    assert.deepEqual(await search('ax-8024', '&page=2&limit=1'), []);
    assert.deepEqual(await search('ax-8024', '&category=missing'), []);
    assert.deepEqual(await search('ax-8024', '&maxPrice=15'), []);
    assert.deepEqual(await search('lnr.55', '&stock=in'), expected);
    assert.deepEqual(await search('97802777'), []);
    assert.deepEqual(await search(product.title), expected);
    await Product.collection.updateOne({ _id: product._id }, { $set: { 'variants.0.isActive': false } });
    assert.deepEqual(await search('lnr.55'), []);
    await Product.collection.updateOne({ _id: product._id }, { $set: { 'variants.0.isActive': true } });
    await setTheme('chapter');
    assert.deepEqual(await search('97802777'), expected);
    assert.deepEqual(await search('নীলা'), expected);
    assert.deepEqual(await bootstrap('নীলা'), expected);
    assert.deepEqual(await search('ax8024'), []);
    assert.deepEqual(await search('LNR.55'), []);
    await Product.collection.updateOne({ _id: product._id }, { $set: { status: 'Draft' } });
    assert.deepEqual(await search('97802777'), []);
    await Product.collection.updateOne({ _id: product._id }, { $set: { status: 'Published' } });
    await setShopPlan({ shopId: shop._id, plan: ctx.data.plans.starter });
    assert.deepEqual(await search('97802777'), []);
});

test('Store Builder verifies changed look and print media against owned, visible sources', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { product, variant } = ctx.data.products.productA;
    const vendor = ctx.vendorAClient();
    const id = String(product._id);
    const variantId = String(variant._id);
    const media = name => 'https://res.cloudinary.com/demo/image/upload/v123/' + name + '.jpg';
    const hero = media('hero');
    const own = media('necklace');
    const swatch = media('charms');
    const hidden = media('archived');
    const foreign = media('neighbor');
    const builder = '/api/store-builder/admin';
    const Asset = require('../../models/StoreBuilderAsset');
    const upload = await Asset.create({ shop_id: shopA._id, target: 'hero', publicId: 'hero-A', url: hero });
    await Asset.create({ shop_id: shopB._id, target: 'hero', publicId: 'hero-B', url: media('not-ours') });
    await Product.collection.updateOne({ _id: ctx.data.products.productB.product._id }, { $set: { images: [foreign] } });
    await Product.collection.updateOne({ _id: product._id }, { $set: {
        images: [own, hidden], 'variants.0.image': swatch,
        entitlementMedia: { restricted: true, visibleSources: [own, swatch] }
    } });
    const configure = (photo, image, slide = '') => ({ theme: {
        ...(slide ? { hero: { bannerSlides: [{ id: 'launch', desktopImage: slide }] } } : {}),
        studio: {
            jora: { records: [{ id: 'look', name: 'Look one', occasion: 'Eid', photo, slots: [
                { id: 'chain', name: 'Chain', required: true, productIds: [id], variantIds: [variantId] }
            ] }] },
            forma: { records: [{ id: 'label', name: 'Label', revision: '1', productId: id, variantIds: [variantId],
                fonts: ['Noto Sans Bengali'], colors: ['#fff000'], minDpi: 80, maxKB: 500, textOnly: true, customOnly: false,
                surfaces: [{ id: 'front', name: 'Front', image, x: 0, y: 0, w: 1, h: 1,
                    widthMM: 127, heightMM: 127, dpi: 200, fee: 0 }]
            }] }
        }
    } });
    const valid = configure(own, swatch);
    for (const client of [ctx.staffAClient(), ctx.customerAClient()]) {
        assert.equal((await client.unsafePatch(builder, valid)).status, 403);
    }
    for (const bad of [configure(foreign, swatch), configure(own, foreign), configure(hidden, swatch),
        configure(own, media('not-ours'), media('not-ours')), configure(media('forged'), own, media('forged'))]) {
        const response = await vendor.unsafePatch(builder, bad);
        assert.equal(response.status, 403, response.text);
        assert.equal(response.body.code, 'ASSET_NOT_OWNED');
    }
    const invalidDraft = await vendor.unsafePut(builder + '/draft', { ...configure(foreign, swatch), basedOnRevision: 0 });
    assert.equal(invalidDraft.status, 403, invalidDraft.text);
    assert.equal((await Shop.findById(shopA._id)).themeRevision, 0);
    const saved = await vendor.unsafePatch(builder, valid);
    assert.equal(saved.status, 200, saved.body.error);
    assert.equal(saved.body.data.theme.studio.jora.records[0].photo, own);
    assert.equal(saved.body.data.theme.studio.forma.records[0].surfaces[0].image, swatch);
    const slide = await vendor.unsafePatch(builder, configure(hero, swatch, hero));
    assert.equal(slide.status, 200, slide.body.error);
    assert.equal((await Asset.findById(upload._id)).status, 'active');
    // The hero slide may later be removed without retiring a linked look image.
    await Product.collection.updateOne({ _id: product._id }, { $set: { status: 'Draft' } });
    const unchanged = configure(hero, swatch);
    unchanged.theme.studio.jora.records[0].name = 'Editorial';
    const next = await vendor.unsafePatch(builder, unchanged);
    assert.equal(next.status, 200, next.body.error);
    assert.equal((await Asset.findById(upload._id)).status, 'active');
    const denied = await vendor.unsafePatch(builder, valid);
    assert.equal(denied.status, 403, denied.body.error);
    await setShopPlan({ shopId: shopA._id, plan: ctx.data.plans.starter });
    unchanged.theme.studio.jora.records[0].name = 'After downgrade';
    assert.equal((await vendor.unsafePatch(builder, unchanged)).status, 403);
});

test('CHAPTER samples disappear from every public projection on withdrawal, including warm caches', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const product = ctx.data.products.productA.product;
    const other = ctx.data.products.productB.product;
    const client = ctx.client();
    const endpoints = ['/api/storefront/launchshopa/bootstrap', '/api/store-builder/storefront/launchshopa',
        '/api/storefront/launchshopa/info', '/api/public/shop/launchshopa'];
    const chapter = { records: [
        { id: 'book', productId: String(product._id), sample: 'SAMPLE_AUTHORIZED' },
        { id: 'other', productId: String(other._id), sample: 'SAMPLE_FOREIGN' }
    ] };
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.presentationVariant': 'chapter', 'theme.studio.chapter': chapter } });
    const verify = async available => {
        for (const endpoint of endpoints) {
            const result = await client.get(endpoint);
            assert.equal(result.status, 200, endpoint);
            assert.equal(result.text.includes('SAMPLE_AUTHORIZED'), available, endpoint);
            assert.equal(result.text.includes('SAMPLE_FOREIGN'), false, endpoint);
        }
    };
    await verify(true);
    await Product.collection.updateOne({ _id: product._id }, { $set: { status: 'Draft' } });
    await verify(false);
    await Product.collection.updateOne({ _id: product._id }, { $set: { status: 'Published', isActive: false } });
    await verify(false);
    await Product.collection.updateOne({ _id: product._id }, { $set: { isActive: true } });
    await verify(true);
    await setShopPlan({ shopId: shop._id, plan: ctx.data.plans.starter });
    await verify(false);
});
