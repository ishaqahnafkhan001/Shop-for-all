'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const Page = require('../../models/ChapterPage');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');
const { createLaunchSafetyContext, setShopPlan, Product } = require('../helpers/launchSafetyHarness');

const base = '/api/store-builder/admin/chapter-pages';
const storefront = '/api/storefront/launchshopa/chapter-pages/';
const library = '/api/storefront/launchshopa/library/chapter';
const dataUri = bytes => 'data:image/webp;base64,' + bytes.toString('base64');
async function fixture(t) {
    const ctx = await createLaunchSafetyContext(t);
    const { product, variant } = ctx.data.products.productA;
    const productId = String(product._id);
    const merchant = ctx.vendorAClient(), customer = ctx.customerAClient();
    const image = await sharp({create:{width:640,height:900,channels:3,background:'#fdeedf'}})
        .withExif({IFD0:{Artist:'PRIVATE_METADATA'}}).webp().toBuffer();
    const params = {src:dataUri(image),approved:true,recordId:'night',productId};
    const upload = edits => merchant.unsafePost(base,{...params,...edits});
    const makeTheme = (pages, overrides = {}) => {
        const theme = resolvePrebuiltTheme({presetId:'chapter'});
        const book = {id:'night', productId,author:'Author',profile:'',publisher:'',isbn:'',language:'English',
            genre:'',series:'',position:1,sample:'',pages,editions:[{id:'e1',variantId:String(variant._id),format:'Paperback',edition:'First'}],
            ...overrides};
        theme.studio={chapter:{records:[book]}};
        return theme;
    };
    const publish = (pages, expectedRevision = 0, overrides = {}) =>
        merchant.unsafePatch('/api/store-builder/admin', { theme: makeTheme(pages, overrides), expectedRevision });
    return {ctx, merchant, customer, params, upload, publish, makeTheme};
}

test('a scheduled CHAPTER draft must have every staged page available after its publication time', async t => {
    const { ctx, merchant, upload, makeTheme, publish } = await fixture(t);
    const builder = '/api/store-builder/admin';
    const save = async (pages, expectedDraftUpdatedAt = null) => {
        const draft = await merchant.unsafePut(builder + '/draft', {
            theme: makeTheme(pages), basedOnRevision: 1, expectedDraftUpdatedAt
        });
        assert.equal(draft.status, 200, draft.body.error);
        return publishAt => merchant.unsafePost(builder + '/schedule', {
            expectedShopId: String(ctx.data.shops.shopA._id), expectedRevision: 1,
            expectedDraftUpdatedAt: draft.body.data.updatedAt, publishAt: publishAt.toISOString()
        });
    };
    const live = { id: (await upload({})).body.id, alt: 'One' };
    assert.equal((await publish([live])).status, 200);
    const later = new Date(Date.now() + 8 * 86400000);
    const scheduleLive = await save([live]);
    const retained = await scheduleLive(later);
    assert.equal(retained.status, 200, retained.body.error);
    assert.equal((await merchant.unsafeDelete(builder + '/schedule/' + retained.body.data.id)).status, 200);

    // An older upload can expire well before seven days from the draft save.
    const staged = { id: (await upload({})).body.id, alt: 'Two' };
    const expiresAt = new Date(Date.now() + 3600000);
    await Page.updateOne({ _id: staged.id }, { $set: { expiresAt } });
    const schedule = await save([live, staged], retained.body.data.expectedDraftUpdatedAt);
    for (const target of [expiresAt, later]) {
        const rejected = await schedule(target);
        assert.equal(rejected.status, 400, rejected.body.error);
        assert.equal(rejected.body.code, 'CHAPTER_PAGE_UNAVAILABLE_AT_PUBLICATION');
        assert.match(rejected.body.error, /earlier publication/);
        assert.equal((await merchant.get(builder + '/schedule')).body.data.status, 'cancelled');
    }
    const earlier = await schedule(new Date(+expiresAt - 60000));
    assert.equal(earlier.status, 200, earlier.body.error);
    assert.equal(earlier.body.data.status, 'scheduled');
    assert.equal(+(await Page.findById(staged.id)).expiresAt, +expiresAt);
});

test('merchant approval, static images only, product validation and plan restrictions', async t => {
    const {ctx,upload,params}=await fixture(t);
    assert.notEqual((await ctx.client().unsafePost(base,params)).status,201);
    assert.equal((await upload({approved:false})).status,400);
    assert.equal((await upload({src:dataUri(Buffer.from('%PDF-1.6'))})).status,400);
    assert.equal((await upload({src:dataUri(Buffer.from('<svg/>'))})).status,400);
    assert.equal((await upload({productId:String(ctx.data.products.productB.product._id)})).status,400);
    const wide=await sharp({create:{width:1801,height:500,channels:3,background:'red'}}).webp().toBuffer();
    assert.equal((await upload({src:dataUri(wide)})).status,400);
    await setShopPlan({shopId:ctx.data.shops.shopA._id,plan:ctx.data.plans.starter});
    assert.equal((await upload({})).status,403);
});

test('only the current approved sample can be read, bookmarked or restored',async t=>{
    const {ctx,merchant,customer,upload,publish,params}=await fixture(t);
    const guest = ctx.client();
    const first=await upload({});
    assert.equal(first.status,201,first.text);
    const page={id:first.body.id,alt:'Original art on page one'};
    const previewPath=base+'/'+page.id;
    assert.equal((await ctx.vendorBClient().get(previewPath)).status,404);
    const preview=await merchant.get(previewPath);
    assert.equal(preview.status,200,preview.text);
    assert.equal((await guest.get(storefront+page.id)).status,404);
    assert.notEqual(preview.body.src,params.src);
    const meta=await sharp(Buffer.from(preview.body.src.split(',')[1],'base64')).metadata();
    assert.deepEqual([meta.width,meta.height,meta.format,meta.exif],[640,900,'webp',undefined]);
    assert.equal((await publish([page],0,{id:'borrowed'})).status,400);
    assert.equal((await publish([page],0,{sample:'cannot mix'})).status,400);
    assert.equal((await publish([{...page,alt:''}])).status,400);
    const second=await upload({});
    const pages=[page,{id:second.body.id,alt:'Original art on page two'}];
    const published=await publish(pages);
    assert.equal(published.status,200,published.text.slice(0,300));
    const path=storefront+page.id;
    const publicPage=await guest.get(path);
    assert.equal(publicPage.status,200,publicPage.text.slice(0,120));
    assert.match(publicPage.headers.get('cache-control'),/no-store/);
    assert.deepEqual(publicPage.body,preview.body);
    assert.equal((await guest.get(path.replace('launchshopa','launchshopb'))).status,404);
    const bookmarks={bookIds:['night'],bookmarks:{night:1}};
    assert.equal((await customer.unsafePost(library,bookmarks)).status,200);
    assert.deepEqual((await customer.get(library)).body.data,bookmarks);
    assert.equal((await customer.unsafePost(library,{...bookmarks,bookmarks:{night:2}})).status,409);
    await Product.updateOne({_id:params.productId},{$set:{isActive:false}});
    assert.equal((await guest.get(path)).status,404);
    await Product.updateOne({_id:params.productId},{$set:{isActive:true}});
    assert.equal((await publish([],1)).status,200);
    assert.equal((await guest.get(path)).status,404);
    assert.equal((await merchant.get(previewPath)).status,404);
    assert.equal((await publish(pages,2)).status,400);
    assert.deepEqual((await customer.get(library)).body.data.bookmarks,{});
});
