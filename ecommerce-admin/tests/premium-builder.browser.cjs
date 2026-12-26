'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {browserFixture,openBrowser}=require('./helpers/isolatedBrowser.cjs');
const {createLaunchSafetyContext,Shop,Order,createProduct}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {getPrebuiltTheme}=require('@scaleup/storefront-theme/prebuilt');
const {STUDIO_IDS}=require('@scaleup/storefront-theme');
const {definitions}=require('@scaleup/storefront-theme/journeys');

const originalControls={
    'express-market':'Category sidebar','nordic-living':'Show product hotspots',
    'brutalist-streetwear':'Campaign switcher','neon-gaming':'Accent lighting','single-product':'Persistent purchase bar'
};

async function fillRecord(manager,id,title,giftTitle) {
    const field=(key,selector='input')=>manager.locator('[data-record-field="' + key + '"] ' + selector);
    const fill=(key,value,index=0)=>field(key).nth(index).fill(value);
    const click=name=>manager.getByRole('button',{name,exact:true}).first().click();
    const add=()=>manager.getByRole('button',{name:/^Add /}).first().click();
    await add();
    if(id==='pitstop') {
        await fill('make','Test workshop');
        await fill('model','Demo 40');
        await fill('year','2024');
        await manager.getByRole('button',{name:/^Parts · /}).click();
        await add();
        await click(title);
        await fill('number','PT-100');
        await fill('assembly','Controls');
        await field('fits').first().check();
    }
    if(id==='jora') {
        await fill('name','Holud');
        await fill('occasion','Family');
        await fill('name','Garment',1);
        await click(title);
        await field('variantIds').first().check();
    }
    if(id==='boxly') {
        await fill('name','Personal box');
        await click(title);
        await manager.locator('[data-record-field="productId"]').last().getByRole('button',{name:giftTitle,exact:true}).click();
    }
    if(id==='chapter') {
        await click(title);
        await fill('author','Demo author');
        await field('sample','textarea').fill('A little seed sleeps under the soil.\n---\nফুল ফুটেছে।');
        await field('variantId','select').selectOption({index:1});
        await fill('format','Hardcover');
        await fill('edition','First printing');
    }
    if(id==='forma') {
        await click(title);
        await fill('name','Print edition');
        await fill('revision','v1');
        await fill('name','Front',1);
    }
    await click('Apply to draft');
    await manager.waitFor({state:'hidden'});
}

async function exerciseEditor(page,id,button) {
    const definition=definitions[id];
    const control=definition && Object.keys(definition.options).find(k=>definition.options[k]===true);
    const label=definition?definition.labels[control]:originalControls[id];
    assert.ok(label,'Expected a default-on Layout control for '+id);
    const input=page.getByLabel(label,{exact:true});
    assert.ok(await input.isChecked(),id+' preset');
    await input.uncheck();
    assert.equal(await input.isChecked(),false);
    await button('Reset these settings').click();
    assert.equal(await input.isChecked(),true);
    await input.uncheck();
    if(definition){
        const name='Manage '+definition.tables.records.label.toLowerCase();
        await button(name).click();
        const manager=page.getByRole('dialog',{name,exact:true});
        await manager.getByRole('button',{name:/^Add /}).first().click();
        await manager.getByRole('button',{name:'Apply to draft'}).click();
        await manager.getByRole('alert').waitFor();
        await manager.getByRole('button',{name:'Cancel',exact:true}).click();
        await manager.waitFor({state:'hidden'});
        assert.equal(await input.isChecked(),false,id+' cancel preserves layout change');
        await button(name).click();
        await fillRecord(manager,id,'Shop A Product','Gift fixture');
        await button('Reset these settings').click();
        assert.equal(await input.isChecked(),true);
        await input.uncheck();
    }
    return {control,input};
}

test('Store Builder can apply and edit each new theme and publish safely',{timeout:420000},async t=>{
    const fixture=await browserFixture(t);
    const ctx=await createLaunchSafetyContext(fixture);
    await createProduct({shop:ctx.data.shops.shopA,title:'Gift fixture',slug:'gift-fixture',stock:4});
    const browser=await openBrowser(fixture,ctx);
    const context=await browser.newContext({viewport:{width:1680,height:1000}});
    await context.addCookies([{name:'token',value:ctx.vendorAClient().jar.token,domain:'localhost',path:'/',httpOnly:true,sameSite:'Lax'}]);
    const page=await context.newPage();
    page.setDefaultTimeout(22000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    const shop=ctx.data.shops.shopA._id;
    const orders=await Order.countDocuments({shop_id:shop});
    await page.goto(fixture.origin+'/dashboard/store-builder');
    const button=name=>page.getByRole('button',{name,exact:typeof name==='string'}).first();
    const gallery=page.getByRole('dialog',{name:'Prebuilt themes'});
    let expected,available;
    try {
        for(const id of STUDIO_IDS) {
            const name=getPrebuiltTheme(id).name;
            expected=name;
            await button('Themes').click();
            await gallery.waitFor();
            available=await gallery.locator('article h3').allTextContents();
            assert.equal(available.length,16,'ordinary Builder inventory');
            assert.doesNotMatch(available.join(' / '),/Modern Fashion|Luxury Jewellery|Minimal Jewellery|Atelier Editorial/);
            await gallery.getByPlaceholder('Search by name, industry, or style').fill(name);
            const card=gallery.locator('article').filter({has:page.getByRole('heading',{name,exact:true})});
            await card.getByRole('button',{name:'Use theme'}).click();
            await button('Apply to draft').click();
            await page.getByRole('alertdialog').waitFor({state:'hidden'});
            await button(/^Layout/).click();
            await button('Reset these settings').waitFor();
            const {input,control}=await exerciseEditor(page,id,button);
            await button('Publish').click();
            const [saved]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/store-builder/admin')&&r.request().method()==='PATCH'),button('Publish to live store').click()]);
            assert.equal(saved.status(),200);
            const persisted=(await Shop.findById(shop).lean()).theme;
            assert.equal(persisted.presentationVariant,id);
            if(control) {
                assert.equal(persisted.studio[id][control],false,id+' saved control');
                assert.equal(persisted.studio[id].records.length,1,id+' retained records after resetting appearance');
            }
            await page.reload();
            await button(/^Layout/).click();
            assert.equal(await input.isChecked(),false);
            console.log('Verified Builder',id);
        }
        const final=(await Shop.findById(shop).lean()).theme;
        for(const [id,d] of Object.entries(definitions)){
            const key=Object.keys(d.options).find(k=>d.options[k]===true);
            assert.equal(final.studio[id][key],false,id+' retained while editing other themes');
            assert.equal(final.studio[id].records.length,1,id+' retained catalog');
        }
        assert.deepEqual(errors,[]);
        assert.equal(await Order.countDocuments({shop_id:shop}),orders);
    } catch(error) {
        console.log('GALLERY', {expected,available,visible:await gallery.isVisible(),
            shown:await gallery.locator('article h3').allTextContents(),
            state:(await gallery.allInnerTexts()).join(' ').slice(0,1100),
            alerts:await page.getByRole('alert').allTextContents()});
        console.log('BUILDER UI',errors,(await page.locator('body').innerText()).slice(0,1550));
        throw error;
    }
});
