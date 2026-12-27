'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { Writable } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const { mongo } = require('mongoose');
const sharp = require('sharp');
const { createLaunchSafetyContext, Product, setShopPlan } = require('../helpers/launchSafetyHarness');
const Photo = require('../../models/ProductDraftPhoto');
const Subscription = require('../../models/Subscription');
const { cloudinary } = require('../../config/cloudinary');
const { cleanupDraftPhotos } = require('../../services/products/productDraftPhotos');

const expectStatus = (response, status) => assert.equal(response.status, status, response.text);
const scope = user => ({ 'X-Product-Shop': String(user.shop_id), 'X-Product-Actor': String(user._id) });
const productUrl = product => '/api/admin/products/' + product._id;
function form(fields, rawImage) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        body.append(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
    if (rawImage) body.append('images', rawImage, 'direct.png');
    return body;
}

async function fixture(t) {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const product = ctx.data.products.productA.product;
    const headers = scope(ctx.data.identities.vendorA.user);
    const draft = '/api/admin/product-drafts/' + randomUUID() + '/photos';
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#203050' } }).png().toBuffer();
    const image = new Blob([png], { type: 'image/png' });
    const uploaded = [], destroyed = [];
    t.mock.method(cloudinary.uploader, 'destroy', async id => { destroyed.push(id); return { result: 'ok' }; });
    t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => new Writable({
        write(_chunk, _encoding, done) { done(); },
        final(done) {
            const publicId = options.folder + '/' + (options.public_id || randomUUID());
            const url = 'https://res.cloudinary.com/demo/image/upload/v1710000001/' + publicId + '.webp';
            uploaded.push({ publicId, url });
            callback(null, { public_id: publicId, secure_url: url, resource_type: 'image' });
            done();
        }
    }));
    const stage = async () => {
        const body = new FormData();
        body.append('photo', image, 'staged.png');
        const result = await client.unsafePost(draft + '/' + randomBytes(32).toString('hex'), body, { headers });
        expectStatus(result, 201);
        return { id: result.body.data.id, ...uploaded.at(-1) };
    };
    const patch = (fields, rawImage) => client.unsafePatch(productUrl(product), form(fields, rawImage), { headers });
    const load = () => Product.findById(product._id).lean();
    const revision = async () => (await Subscription.findOne({ shopId: product.shop_id }).lean()).capacityRevision;
    return { ctx, client, product, headers, image, stage, patch, load, revision, uploaded, destroyed };
}

test('product edit consumes ordered staged photos once and preserves retained, cover and variant references', async t => {
    const { product, stage, patch, load, uploaded, destroyed } = await fixture(t);
    const keep = product.images[0], remove = 'https://example.com/remove.webp';
    await Product.updateOne({ _id: product._id }, { $set: { images: [remove, keep], coverMediaId: remove } });
    const front = await stage(), back = await stage(), abandoned = await stage();
    const edit = {
        existingImages: [remove, keep], removedImages: [remove],
        draftPhotoIds: [back.id, front.id], coverImageIndex: 2,
        variants: [{ _id: String(product.variants[0]._id), image: 'product-image:1' }]
    };
    expectStatus(await patch(edit), 200);
    const saved = await load();
    assert.deepEqual(saved.images, [keep, back.url, front.url]);
    assert.equal(saved.coverMediaId, front.url);
    assert.equal(saved.variants[0].image, back.url);
    assert.equal(saved.variants[0].stock, product.variants[0].stock);
    assert.equal(await Photo.countDocuments({ _id: { $in: edit.draftPhotoIds } }), 0);
    expectStatus(await patch(edit), 409);
    assert.deepEqual(await load(), saved);
    await Photo.updateOne({ _id: abandoned.id }, { expiresAt: new Date(0) });
    await cleanupDraftPhotos();
    assert.deepEqual(destroyed, [abandoned.publicId]);
    assert.equal(uploaded.length, 3);
});

test('product edit rejects missing or switched scope, foreign, expired, duplicate and mixed photo inputs', async t => {
    const { ctx, product, client, headers, stage, patch, image, load, destroyed, uploaded } = await fixture(t);
    const ready = await stage(), expired = await stage();
    await Photo.updateOne({ _id: expired.id }, { expiresAt: new Date(0) });
    const before = await load();
    const edit = { draftPhotoIds: [ready.id] };
    const staff = scope(ctx.data.identities.staffA.user);
    const foreign = scope(ctx.data.identities.vendorB.user);
    for (const sent of [{}, staff, { ...headers, 'X-Product-Shop': foreign['X-Product-Shop'] }]) {
        const result = await client.unsafePatch(productUrl(product), form(edit), { headers: sent });
        expectStatus(result, 403);
        assert.equal(result.body.code, 'PRODUCT_SCOPE_CHANGED');
    }
    expectStatus(await ctx.staffAClient().unsafePatch(productUrl(product), form(edit), { headers: staff }), 409);
    const other = ctx.data.products.productB.product;
    expectStatus(await ctx.vendorBClient().unsafePatch(productUrl(other), form(edit), { headers: foreign }), 409);
    expectStatus(await patch({ draftPhotoIds: [ready.id, expired.id] }), 409);
    expectStatus(await patch({ draftPhotoIds: [ready.id, ready.id] }), 400);
    expectStatus(await patch({ ...edit, images: [ready.url] }), 400);
    expectStatus(await patch(edit, image), 400);
    assert.deepEqual(await load(), before);
    assert.equal(await Photo.countDocuments({ _id: ready.id, state: 'ready' }), 1);
    assert.equal(uploaded.length, 3);
    assert.deepEqual(destroyed, [uploaded[2].publicId]);
});

test('product edit counts distinct staged, gallery and variant sources and rolls back an over-limit edit', async t => {
    const { ctx, product, stage, patch, load, revision, destroyed } = await fixture(t);
    await setShopPlan({ shopId: product.shop_id, plan: ctx.data.plans.beginner });
    const images = [product.images[0], 'https://example.com/second.webp'];
    await Product.updateOne({ _id: product._id }, { $set: {
        images, coverMediaId: images[0], 'variants.0.image': 'https://example.com/variant.webp'
    } });
    const photo = await stage();
    const before = await load(), initialRevision = await revision();
    const edit = { draftPhotoIds: [photo.id], coverImageIndex: 2 };
    const rejected = await patch(edit);
    expectStatus(rejected, 403);
    assert.equal(rejected.body.limitKey, 'imagesPerProduct');
    assert.equal(rejected.body.usage.used, 4);
    assert.equal(rejected.body.usage.limit, 3);
    assert.deepEqual(await load(), before);
    assert.equal(await revision(), initialRevision);
    assert.equal(await Photo.countDocuments({ _id: photo.id, state: 'ready' }), 1);
    expectStatus(await patch({ ...edit, variants: [{ _id: String(product.variants[0]._id), image: 'product-image:2' }] }), 200);
    const saved = await load();
    assert.deepEqual(saved.images, [...images, photo.url]);
    assert.equal(saved.variants[0].image, photo.url);
    assert.equal(saved.coverMediaId, photo.url);
    assert.equal(await revision(), initialRevision + 1);
    assert.equal(await Photo.countDocuments({ _id: photo.id }), 0);
    assert.deepEqual(destroyed, []);
});

test('interrupted multipart and failed product edits leave staged photos available for a corrected retry', async t => {
    const { ctx, client, headers, product, stage, patch, load, destroyed } = await fixture(t);
    const photo = await stage();
    const before = await load(), edit = { draftPhotoIds: [photo.id] };
    const boundary = 'partial-edit';
    const partial = '--' + boundary + '\r\nContent-Disposition: form-data; name="draftPhotoIds"\r\n\r\n' +
        JSON.stringify(edit.draftPhotoIds) + '\r\n--' + boundary + '\r\nContent-Disposition: form-data; name="title"\r\n\r\nUnfinished';
    const csrf = await client.get('/api/auth/csrf-token');
    const cookie = Object.entries(csrf.cookies).map(([name, value]) => name + '=' + value).join('; ');
    const interrupted = await fetch(ctx.baseUrl + productUrl(product), {
        method: 'PATCH', body: partial,
        headers: { ...headers, cookie, 'X-CSRF-Token': csrf.body.csrfToken, 'content-type': 'multipart/form-data; boundary=' + boundary }
    });
    assert.equal(interrupted.status, 400);
    assert.equal((await interrupted.json()).code, 'PRODUCT_UPLOAD_INTERRUPTED');
    expectStatus(await patch({ ...edit, title: 'x' }), 400);
    expectStatus(await patch({ ...edit, coverImageIndex: 9 }), 400);
    assert.deepEqual(await load(), before);
    assert.equal(await Photo.countDocuments({ _id: photo.id, state: 'ready' }), 1);
    expectStatus(await patch(edit), 200);
    assert.deepEqual((await load()).images, [...before.images, photo.url]);
    assert.deepEqual(destroyed, []);
});

test('an unresolved product edit retries only the commit and never destroys a possibly committed upload', async t => {
    const { patch, image, uploaded, destroyed, load, revision } = await fixture(t);
    const initialRevision = await revision();
    const commit = mongo.ClientSession.prototype.commitTransaction;
    const sessions = new Set();
    const lost = t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        sessions.add(this);
        // The server accepted the transaction, but every acknowledgement is lost.
        await commit.apply(this, args);
        const error = new mongo.MongoNetworkError('Synthetic missing edit acknowledgement');
        error.addErrorLabel('UnknownTransactionCommitResult');
        throw error;
    });
    const result = await patch({ title: 'Committed edit with no acknowledgement' }, image);
    expectStatus(result, 503);
    assert.equal(result.body.code, 'PRODUCT_UPDATE_UNCERTAIN');
    assert.equal(lost.mock.callCount(), 3);
    assert.equal(sessions.size, 1);
    assert.equal(uploaded.length, 1);
    assert.equal(await revision(), initialRevision + 1);
    assert.equal((await load()).images.at(-1), uploaded[0].url);
    assert.deepEqual(destroyed, []);
});

test('a postcommit history failure preserves the edit and its direct upload, while a rejected edit cleans its upload', async t => {
    const { image, patch, load, uploaded, destroyed } = await fixture(t);
    const history = require('../../services/ai/aiContentHistoryService');
    const confirmation = t.mock.method(history, 'confirmProductSave', async () => { throw new Error('Synthetic history outage'); });
    expectStatus(await patch({ title: 'Persisted despite a history outage' }, image), 200);
    assert.equal(confirmation.mock.callCount(), 1);
    const saved = await load();
    assert.equal(saved.images.at(-1), uploaded[0].url);
    expectStatus(await patch({ title: 'x' }, image), 400);
    for (let attempt = 0; !destroyed.length && attempt < 50; attempt++) await delay(10);
    assert.deepEqual(destroyed, [uploaded[1].publicId]);
    assert.deepEqual(await load(), saved);
});
