'use strict';
const {createLaunchSafetyContext}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {openBrowser}=require('./helpers/isolatedBrowser.cjs');
const {windowRef,windowLabel}=require('@scaleup/storefront-theme/journeys');
const delivery={id:'afternoon',date:new Date(Date.now()+7*86400000).toISOString().slice(0,10),start:'14:00',end:'17:00',boxes:8};
require('./journeyHarness.cjs')({
    async open(fixture){
        const ctx=await createLaunchSafetyContext(fixture);
        const browser=await openBrowser(fixture,ctx);
        return {ctx,browser};
    },
    id:'boxly',name:'Petal Post',title:'Who’s it for?',subtitle:'Build a box',catalog:'Gifts and little extras',
    group:'Gift sets|Treats|Finishing touches',names:'Peach box|Chocolate truffles|Lavender candle|Rose posy|Pistachio macarons|Lilac ribbon|Apricot ribbon|Note card',
    groups:[0,1,2,2,1,2,2,2],prices:[250,360,400,290,320,60,80,40],
    variants:{0:['Size','Trio','Family']},
    setup:(ids,products)=>({records:[{id:'trio',name:'Peach trio',productId:ids[0],variantId:String(products[0].variants[0]._id),
        capacity:3,messageLimit:180,items:[1,2,3,4].map(i=>({id:'gift'+i,productId:ids[i],limit:1,units:1})),
        wraps:[ids[5],ids[6]],cards:[ids[7]]}],windows:[delivery]}),
    action:'Three gifts and apricot ribbon',
    async interact({page,reload,cart,snap,assert,Product,products,activate}){
        const btn=name=>page.getByRole('button',{name,exact:true}).first();
        const windowSelect=page.locator('.bx-delivery select');
        const loaded=()=>page.getByText(/A place is reserved when you order/).waitFor();
        const choose=async (message,scheduled=false)=>{
            await page.getByPlaceholder('Who is it for?').fill('A friend');
            await page.getByPlaceholder('Birthday, thank you…').fill('Birthday');
            await page.getByLabel(/Budget in BDT/).fill('1200');
            await btn('Build a box →').click();
            for(const gift of ['Chocolate truffles','Lavender candle','Rose posy'])await btn('Add '+gift).click();
            assert.equal(await btn('Box full Pistachio macarons').isDisabled(),true);
            if(await page.locator('.bx-mini').isVisible())await page.locator('.bx-mini').click();
            await page.getByRole('button',{name:'Remove Rose posy',exact:true}).filter({visible:true}).last().click();
            await page.keyboard.press('Escape');
            await btn('Add Pistachio macarons').click();
            await page.getByText('Over budget',{exact:false}).waitFor();
            await btn('Continue →').click();
            await page.locator('.bx-wrap button').filter({hasText:'Apricot ribbon'}).click();
            await btn('Continue →').click();
            await page.locator('.bx-tools textarea').fill(message);
            await loaded();
            assert.equal(await windowSelect.inputValue(),'');
            if(scheduled)await windowSelect.selectOption(windowRef(delivery));
            await btn('Continue →').click();
            await loaded();
        };
        await choose('শুভ জন্মদিন',true);
        await reload();await page.waitForTimeout(700);
        await page.locator('.bx-tools blockquote').getByText('শুভ জন্মদিন').waitFor();
        await loaded();
        assert.equal(await windowSelect.inputValue(),windowRef(delivery));
        const submit=()=>activate(page.getByRole('button',{name:/^Add box ·/}));
        // Restore a stale saved variant. It must never be substituted with a
        // different in-stock option, even when the product is still for sale.
        const draftKey='scaleup:launchshopa:gift-draft';
        const original=await page.evaluate(key=>sessionStorage.getItem(key),draftKey);
        await page.evaluate(key=>{
            const draft=JSON.parse(sessionStorage.getItem(key));
            draft.items[0].variantId='000000000000000000000000';
            sessionStorage.setItem(key,JSON.stringify(draft));
        },draftKey);
        await reload();
        await page.getByText(/Chocolate truffles · option unavailable/).waitFor();
        assert.ok(await page.getByRole('button',{name:/^Add box ·/}).isDisabled());
        await page.evaluate(([key,data])=>sessionStorage.setItem(key,data),[draftKey,original]);
        await reload();
        await page.locator('.bx-tools blockquote').getByText('শুভ জন্মদিন').waitFor();
        await loaded();
        await submit();
        await page.locator('.journey-saved').waitFor();
        await choose('With love');
        const active=enabled=>Product.collection.updateOne({_id:products[1]._id},{$set:{'variants.0.isActive':enabled}});
        await active(false);
        await submit();
        await page.locator('.journey-error').waitFor();
        assert.equal((await cart()).length,5);
        await active(true);
        await reload();await page.waitForTimeout(700);
        await page.locator('.bx-tools blockquote').getByText('With love').waitFor();
        await loaded();
        await snap();
        await submit();
        await page.locator('.journey-saved').waitFor();
        await reload();await page.waitForTimeout(700);
        await page.locator('.bx-build').waitFor();
        assert.equal(new Set((await cart()).map(l=>l.selection.groupId)).size,2);
        assert.deepEqual((await cart()).filter(l=>l.selection.role==='box').map(l=>l.selectionInfo.deliveryWindow),[windowLabel(delivery),undefined]);
    },
    verify({merchant,assert}){
        assert.equal(merchant.items.length,10);
        assert.deepEqual(merchant.items.filter(l=>l.selection.role==='box').map(l=>l.selection.deliveryWindow),[windowLabel(delivery),undefined]);
        assert.deepEqual(merchant.items.filter(l=>l.selection.role==='box').map(l=>l.selection.message),['শুভ জন্মদিন','With love']);
    }
});
