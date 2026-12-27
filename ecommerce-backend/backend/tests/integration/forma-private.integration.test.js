'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');
const { assertSelectionTracking } = require('../helpers/selectionTracking.cjs');
const mongoose = require('mongoose');
const { addCheckoutProof, createLaunchSafetyContext, makeCheckoutPayload, setShopPlan, Order, Product, Shop }
    = require('../helpers/launchSafetyHarness');
const Asset = require('../../models/PrivateAsset');
const { verifyDesign } = require('../../services/assets/forma');

const path = '/api/storefront/launchshopa/forma/proof';
const builder = '/api/store-builder/admin';
async function createFixture(t) {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const productId = String(product._id), variantId = String(variant._id);
    const surface = {
        id: 'front', name: 'Front', x: .2, y: .25, w: .6, h: .48, widthMM: 127, heightMM: 101.6, dpi: 120, fee: 50
    };
    const template = {
        id: 'tee', name: 'Custom shirt', productId, variantIds: [variantId], revision: 'rev-1',
        fonts: ['Noto Sans Bengali'], colors: ['#102034'], minDpi: 60, maxKB: 500, textOnly: false,
        surfaces: [surface, { ...surface, id: 'back', name: 'Back', fee: 55 }]
    };
    const save = record => Shop.updateOne({ _id: shop._id }, { $set: {
        'theme.presentationVariant':'forma', 'theme.studio.forma': { records: [record] }
    } });
    await save(template);
    const original = await sharp({ create: { width: 250, height: 250, channels: 3, background: 'coral' } }).png().toBuffer();
    const layers = [
        { side: 'front', type: 'text', text: 'আমার ঢাকা', color: '#102034', font: template.fonts[0], x: .5, y: .45, w: .8, h: .2, rotation: 0 },
        { side: 'back', type: 'image', src: 'data:image/png;base64,' + original.toString('base64'), x: .5, y: .5, w: .4, h: .5, rotation: 15 }
    ];
    const body = { productId, variantId, recordId: template.id, groupId: randomUUID(), layers };
    const guest = ctx.client();
    const selection = (input, { design, proof }) => ({
        kind: 'forma', role: 'design', groupId: input.groupId, recordId: input.recordId, design, proof
    });
    return { ctx, shop, product, variant, body, guest, selection, save, template, original };
}

function printTheme(template) {
    const theme = resolvePrebuiltTheme({ presetId: 'forma' });
    theme.homepageSections = [];
    theme.studio = { forma: { records: [{ ...template, customOnly: true }] } };
    return theme;
}

test('manual home rows retain FORMA details and their own public product cards', async t => {
    const { ctx, guest, template } = await createFixture(t);
    const theme = printTheme(template);
    const vendor = ctx.vendorAClient();
    const publish = async expectedRevision => {
        const saved = await vendor.unsafePatch(builder, { theme, expectedRevision });
        assert.equal(saved.status, 200, saved.body.error);
        const response = await guest.get('/api/storefront/launchshopa/bootstrap');
        assert.equal(response.status, 200, response.body.error);
        return response.body.data.sectionProducts;
    };
    const before = await publish(0);
    assert.ok(before.__studio.some(p => p._id === template.productId));
    theme.homepageSections = [{
        id: 'picks', title: 'Our picks', type: 'FeaturedProducts', isEnabled: true,
        settings: { source: { type: 'manual', productIds: [template.productId] } }
    }];
    const after = await publish(1);
    assert.deepEqual(after.picks.map(p => p._id), [template.productId]);
    assert.equal(after.picks[0].variants, undefined);
    const product = after.__studio.find(p => p._id === template.productId);
    assert.equal(product.variants[0]._id, template.variantIds[0]);
    assert.equal(product.variants[0].pricing.costPrice, undefined);
    theme.homepageSections[0].id = '__studio';
    const manual = await publish(2);
    assert.equal(manual.__studio[0].variants[0]._id, template.variantIds[0]);
    theme.homepageSections[0].settings.source = { type: 'newest', limit: 1 };
    const automatic = await publish(3);
    assert.equal(automatic.__studio[0].variants[0]._id, template.variantIds[0]);
});

test('a hidden FORMA editor can be drafted but cannot be published or scheduled for design-only products', async t => {
    const { ctx, guest, shop, body, template } = await createFixture(t);
    const vendor = ctx.vendorAClient();
    const theme = printTheme(template);
    theme.hero.hidden = false;
    const visible = await vendor.unsafePatch(builder, { theme, expectedRevision: 0 });
    assert.equal(visible.status, 200, visible.body.error);
    theme.hero.hidden = true;
    const draft = await vendor.unsafePut(builder + '/draft', { theme, basedOnRevision: 1, expectedDraftUpdatedAt: null });
    assert.equal(draft.status, 200, draft.body.error);
    const fields = { expectedRevision: 1, expectedDraftUpdatedAt: draft.body.data.updatedAt, expectedShopId: String(shop._id) };
    const schedule = await vendor.unsafePost(builder + '/schedule', { ...fields, publishAt: new Date(Date.now() + 90000).toISOString() });
    const publish = await vendor.unsafePatch(builder, { ...fields, theme });
    for (const rejected of [schedule, publish]) {
        assert.equal(rejected.status, 400, rejected.body.error);
        assert.equal(rejected.body.code, 'FORMA_EDITOR_REQUIRED');
        assert.match(rejected.body.error, /Show the FORMA banner/);
    }
    assert.equal((await vendor.get(builder + '/schedule')).body.data, null);
    assert.equal((await Shop.findById(shop._id)).themeRevision, 1);
    assert.equal((await guest.unsafePost(path, body)).status, 200);
    theme.studio.forma.records[0].customOnly = false;
    const optional = await vendor.unsafePatch(builder, { ...fields, theme });
    assert.equal(optional.status, 200, optional.body.error);
    assert.equal(optional.body.data.theme.hero.hidden, true);
});

test('branding cannot hide a required inherited editor and preserves a visible Builder override', async t => {
    const { ctx, guest, body, template } = await createFixture(t);
    const vendor = ctx.vendorAClient();
    const theme = printTheme(template);
    theme.hero = {};
    const publish = expectedRevision => vendor.unsafePatch(builder, { theme, expectedRevision });
    const hide = () => vendor.unsafePatch('/api/admin/store-branding', { heroHidden: true, expectedVersion: 0 });
    const inherited = await publish(0);
    assert.equal(inherited.status, 200, inherited.body.error);
    const rejected = await hide();
    assert.equal(rejected.status, 400, rejected.body.message);
    assert.equal(rejected.body.code, 'FORMA_EDITOR_REQUIRED');
    theme.hero.hidden = false;
    assert.equal((await publish(1)).status, 200);
    const hidden = await hide();
    assert.equal(hidden.status, 200, hidden.body.message);
    assert.equal((await guest.unsafePost(path, body)).status, 200);
    delete theme.hero.hidden;
    const fallback = await publish(3);
    assert.equal(fallback.status, 400, fallback.body.error);
    assert.equal(fallback.body.code, 'FORMA_EDITOR_REQUIRED');
});

test('private print proofs require valid input, a matching product, shop, template, group and live plan', async t => {
    const { ctx, shop, body, guest, selection, template } = await createFixture(t);
    const post = overrides => guest.unsafePost(path, { ...body, ...overrides });
    const x = { ...body.layers[0], x: .05 };
    assert.equal((await post({ layers: [x] })).status, 400);
    const src = { ...body.layers[1], src: 'data:image/png;base64,AAAA' };
    assert.equal((await post({ layers: [src] })).status, 400);
    assert.equal((await post({ productId: String(ctx.data.products.productB.product._id) })).status, 400);
    await Shop.updateOne({_id:shop._id},{$set:{'theme.presentationVariant':'minimal-general'}});
    assert.equal((await post({})).status,400);
    await Shop.updateOne({_id:shop._id},{$set:{'theme.presentationVariant':'forma','theme.hero':{},'branding.heroHidden':true}});
    assert.equal((await post({})).status,400);
    await Shop.updateOne({_id:shop._id},{$set:{'branding.heroHidden':false}});
    assert.equal(await Asset.countDocuments({ shop_id: shop._id, purpose: 'artwork' }), 0);
    const result = await post({});
    assert.equal(result.status, 200, result.status !== 200 ? result.text : '');
    assert.equal(result.body.previews.length, 2);
    assert.equal(result.body.fee, 105);
    const line = selection(body, result.body);
    const check = overrides => mongoose.connection.transaction(session => verifyDesign({
        shopId: shop._id, session, productId: body.productId, variantId: body.variantId, selection: line, template, ...overrides
    }));
    assert.equal((await check({})).fee, 105);
    await assert.rejects(check({ shopId: ctx.data.shops.shopB._id }), { code: 'DESIGN_EXPIRED' });
    await assert.rejects(check({ template: { ...template, revision: 'rev-2' } }), { code: 'DESIGN_EXPIRED' });
    await assert.rejects(check({ selection: { ...line, groupId: randomUUID() } }), { code: 'DESIGN_EXPIRED' });
    await assert.rejects(check({ selection: { ...line, design: { ...line.design, fee: 0 } } }), { code: 'DESIGN_EXPIRED' });
    await require('../../services/assets/privateAssets').abandon([line.design.files[0].assetId]);
    await assert.rejects(check({}), { code: 'DESIGN_EXPIRED' });
    await setShopPlan({ shopId: shop._id, plan: ctx.data.plans.starter });
    assert.equal((await post({})).status, 403);
});

test('two printed designs keep original files after revisions, with scoped merchant grants, one COD order and no public artwork', async t => {
    const { ctx, shop, product, variant, body, guest, selection, save, template, original } = await createFixture(t);
    const other = { ...body, groupId: randomUUID(), layers: [{ ...body.layers[0], text: 'Launch' }] };
    const post = async request => {
        const result = await guest.unsafePost(path, request);
        assert.equal(result.status, 200, result.status !== 200 ? result.text : '');
        return { productId: body.productId, variantId: body.variantId, quantity: 1, selection: selection(request, result.body) };
    };
    const items = [await post(body), await post(other)];
    assert.notEqual(items[0].selection.design.resourceId, items[1].selection.design.resourceId);
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload({ product, variant }), items, idempotencyKey: randomUUID()
    } });
    const placed = await guest.unsafePost('/api/public/orders', payload);
    assert.equal(placed.status, 201, placed.status !== 201 ? placed.text : '');
    assert.ok(!/assetId|proof|resourceId|আমার ঢাকা|data:image/i.test(placed.text));
    const orderId = placed.body.orderId;
    await assertSelectionTracking(ctx, orderId, 'forma');
    const retry = await guest.unsafePost('/api/public/orders', payload);
    assert.equal(retry.status, 200);
    assert.equal(retry.body.orderId, orderId);
    assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock - 2);
    await save({ ...template, revision: 'rev-2', surfaces: [{ ...template.surfaces[0], fee: 999 }] });
    const persisted = await Order.findById(orderId);
    assert.equal(persisted.items.length, 2);
    assert.deepEqual(persisted.items.map(i => i.price), [1305, 1250]);
    assert.equal(persisted.pricing.subtotal, 2555);
    const owner = ctx.vendorAClient(), neighbor = ctx.vendorBClient();
    const list = await owner.get('/api/admin/orders');
    const approved = list.body.data.find(o => o._id === orderId);
    assert.equal(approved.items.length, 2);
    for (const [idx, item] of approved.items.entries()) {
        const { design } = item.selection;
        assert.deepEqual(design, items[idx].selection.design);
        assert.equal(design.revision, 'rev-1');
        assert.equal(design.files.length, idx === 0 ? 5 : 2);
        for (const file of design.files) {
            const endpoint = '/api/admin/orders/' + orderId + '/forma/' + file.assetId;
            const grant = await owner.get(endpoint);
            assert.equal(grant.status, 200);
            assert.equal((await neighbor.get(endpoint)).status, 404);
            assert.ok((await neighbor.get(grant.body.url)).status >= 400);
            assert.ok((await guest.get(grant.body.url)).status >= 400);
            const response = await fetch(ctx.baseUrl + grant.body.url, { headers: { cookie: 'token=' + owner.jar.token } });
            assert.equal(response.status, 200);
            assert.match(response.headers.get('cache-control'), /no-store/);
            const bytes = Buffer.from(await response.arrayBuffer());
            assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
            if (file.kind === 'original') assert.ok(bytes.equals(original));
            if (file.kind === 'production') {
                const meta = await sharp(bytes).metadata();
                assert.deepEqual([meta.width, meta.height, meta.density], [600, 480, 120]);
            }
        }
    }
});

test('an unreadable staged print aborts order, mutations and asset commits together', async t => {
    const { shop, guest, selection, body, product, variant } = await createFixture(t);
    const result = await guest.unsafePost(path, body);
    assert.equal(result.status, 200);
    const items = [{ productId: body.productId, variantId: body.variantId, quantity: 1, selection: selection(body, result.body) }];
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload({ product, variant }), items, idempotencyKey: randomUUID()
    } });
    const before = await Order.countDocuments({ shop_id: shop._id });
    // Simulate a media storage failure in the final export after quote.
    const lastAsset = result.body.design.files.filter(f => f.kind === 'production').at(-1);
    await Asset.updateOne({ _id: lastAsset.assetId, shop_id: shop._id, state: 'staged' }, { $set: { sealed: Buffer.alloc(40) } });
    const denied = await guest.unsafePost('/api/public/orders', payload);
    assert.equal(denied.status, 409);
    assert.equal(denied.body.code, 'DESIGN_EXPIRED');
    assert.equal(await Order.countDocuments({ shop_id: shop._id }), before);
    assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock);
    assert.equal(await Asset.countDocuments({ shop_id: shop._id, purpose: 'artwork', state: 'committed' }), 0);
});
