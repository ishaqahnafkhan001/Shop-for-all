'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { windowRef, windowLabel } = require('@scaleup/storefront-theme/journeys');
const { addCheckoutProof, createProduct, createLaunchSafetyContext, makeCheckoutPayload, setShopPlan, Shop, Order, Product }
    = require('../helpers/launchSafetyHarness');

test('BOXLY reserves delivery at commit with tenant, date, cancellation and replay safety', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const day = new Date(Date.now()+7*86400000).toISOString().slice(0,10);
    const slot = { id:'am', date:day, start:'09:00', end:'11:00', boxes:1 };
    const expired = { ...slot, id:'old', date:'2020-01-01' };
    const foreign = { ...slot, id:'foreign', start:'10:00' };
    const pairs = [];
    const records = [];
    for (const id of ['paper','wood']) {
        const box = await createProduct({shop, title:id+' box',slug:id+'-box'});
        const gift = await createProduct({shop, title:id+' gift',slug:id+'-gift'});
        pairs.push({box,gift,id});
        records.push({ id,name:id,productId:String(box.product._id),capacity:1,
            items:[{productId:String(gift.product._id),units:1,limit:1}],wraps:[],cards:[] });
    }
    const save = windows => Shop.updateOne({_id:shop._id},{$set:{
        'theme.presentationVariant':'boxly','theme.studio.boxly':{records,windows}
    }});
    await save([slot,expired]);
    await Shop.updateOne({_id:ctx.data.shops.shopB._id},{$set:{
        'theme.presentationVariant':'boxly','theme.studio.boxly':{windows:[foreign]}
    }});
    const client = ctx.client();
    const endpoint = '/api/storefront/launchshopa';
    const check = items => client.unsafePost(endpoint+'/selections/check',{items});
    const list = async () => {
        const r = await client.get(endpoint+'/boxly/windows');
        assert.equal(r.status,200,r.text);
        return r.body.data;
    };
    const group = (pair,ref) => {
        const groupId = randomUUID();
        return ['box','gift'].map(role=>({
            productId:pair[role].product._id, variantId:pair[role].variant._id, quantity:1,
            selection:{kind:'boxly',recordId:pair.id,role,groupId,
                ...(ref&&role==='box'?{deliveryRef:ref,deliveryWindow:'forged'}:{})}
        }));
    };
    assert.deepEqual(await list(),[{ref:windowRef(slot),label:windowLabel(slot),remaining:1}]);
    const standard = await check(group(pairs[0]));
    assert.equal(standard.status,200,standard.text);
    assert.equal(standard.body.data[0].selection.deliveryWindow,undefined);
    for (const stale of [expired,foreign,{...slot,end:'12:00'}]) {
        assert.equal((await check(group(pairs[0],windowRef(stale)))).body.code,'BOX_WINDOW');
    }
    const double = await check(pairs.flatMap(p=>group(p,windowRef(slot))));
    assert.equal(double.body.code,'BOX_WINDOW');
    assert.equal(double.body.index,2);
    const bodies = [];
    for (const [i,pair] of pairs.entries()) {
        const payload = {...makeCheckoutPayload(pair.gift),items:group(pair,windowRef(slot)),idempotencyKey:randomUUID()};
        payload.shippingAddress.phone=payload.customer.phone='0171100000'+i;
        const body = await addCheckoutProof({shop,payload});
        assert.ok(body.checkoutQuote);
        bodies.push(body);
    }
    assert.equal((await list())[0].remaining,1,'quotes do not reserve places');
    // Distinct inventory and phone proofs. The shop checkout fence serializes
    // demand even when no stock document would otherwise conflict.
    const submit = body => ctx.client().unsafePost('/api/public/orders',body);
    const results = await Promise.all(bodies.map(submit));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409],results.map(r=>r.body.code).join(','));
    const winner = results.findIndex(r=>r.status===201);
    const accepted = results[winner].body;
    assert.equal(results[1-winner].body.code,'BOX_WINDOW');
    assert.equal(accepted.order.items[0].selection.deliveryWindow,windowLabel(slot));
    assert.equal((await submit(bodies[winner])).body.orderId,accepted.orderId);
    assert.equal((await list())[0].remaining,0);
    for (const [i,pair] of pairs.entries()) {
        for (const {product,variant} of [pair.box,pair.gift]) {
            const current = (await Product.findById(product._id)).variants.id(variant._id);
            assert.equal(current.stock,variant.stock-(i===winner?1:0));
        }
    }
    await save([{...slot,id:'replacement',start:'10:30',end:'12:00'}]);
    assert.equal((await list())[0].remaining,0,'editing a window preserves overlapping bookings');
    const old = await Order.findById(accepted.orderId).lean();
    assert.equal(old.items[0].selection.deliveryWindow,windowLabel(slot));
    const cancel = await ctx.vendorAClient().unsafePatch('/api/admin/orders/'+accepted.orderId+'/cancel',{reason:'Customer request'});
    assert.equal(cancel.status,200,cancel.text);
    assert.equal((await list())[0].remaining,1);
    await setShopPlan({shopId:shop._id,plan:ctx.data.plans.starter});
    assert.equal((await client.get(endpoint+'/boxly/windows')).status,403);
});
