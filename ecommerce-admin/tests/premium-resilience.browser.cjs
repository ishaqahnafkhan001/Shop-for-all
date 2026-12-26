'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {browserFixture,openBrowser}=require('./helpers/isolatedBrowser.cjs');
const {createLaunchSafetyContext,Product,createProduct,setShopPlan}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {resolvePrebuiltTheme,getPrebuiltThemes}=require('@scaleup/storefront-theme/prebuilt');
const {isStudio,studioOptions}=require('@scaleup/storefront-theme');

test('Published legacy regression, tablet preview and missing data at all target widths',{timeout:480000},async t=>{
    const fixture=await browserFixture(t,{admin:true,storefront:true});
    const ctx=await createLaunchSafetyContext(fixture);
    const merchant=ctx.vendorAClient();
    const base='/api/store-builder/admin';
    const shop=ctx.data.shops.shopA;
    const errors=[];
    const browser=await openBrowser(fixture,ctx);
    const context=await browser.newContext({viewport:{width:768,height:920},reducedMotion:'reduce'});
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    page.on('pageerror',error=>errors.push(error.message));
    const title='হাতে তৈরি নকশা — Artisan collection '+('Woven cotton '.repeat(7)).trim();
    const {_id}=ctx.data.products.productA.product;
    await Product.updateOne({_id},{$set:{title,images:[],coverMediaId:'',averageRating:0,numReviews:0,
        'pricing.sellingPrice':9876543,'variants.0.pricing.price':9876543}});
    const admin=async()=>(await merchant.get(base+'/bootstrap')).body.bootstrap;
    let revision=0;
    const publish=async theme=>{
        const saved=await merchant.unsafePatch(base,{theme,expectedRevision:revision});
        assert.equal(saved.status,200,JSON.stringify(saved.body).slice(0,200));
        revision=saved.body.data.themeRevision;
    };
    const initial=await admin();
    assert.equal(initial.themeAvailability['atelier-editorial'].available,false);
    const all=getPrebuiltThemes({includeHidden:true});
    assert.equal(all.length,getPrebuiltThemes().length+1);
    assert.equal(new Set(all.map(p=>p.id)).size,all.length);
    assert.ok(!getPrebuiltThemes().some(p=>p.id==='atelier-editorial'));
    for(const preset of all) {
        const id=preset.id;
        if(id==='atelier-editorial'){
            // Only this disposable launch fixture is admitted to the existing internal rollout.
            process.env.ATELIER_EDITORIAL_ROLLOUT='allowlist';
            process.env.ATELIER_EDITORIAL_TEST_SHOP_IDS=String(shop._id);
            assert.equal((await admin()).themeAvailability[id].available,true);
        }
        const theme=resolvePrebuiltTheme({presetId:id});
        theme.homepageSections=[];
        theme.hero={...theme.hero,title:'Mixed catalog',bannerSlides:[{id:'room',title:'Mixed catalog',enabled:true}]};
        if(isStudio(id)) theme.studio={[id]:studioOptions(id,id==='single-product'?{productId:String(_id)}:{})};
        await publish(theme);
        if(id==='atelier-editorial'){
            delete process.env.ATELIER_EDITORIAL_ROLLOUT;
            delete process.env.ATELIER_EDITORIAL_TEST_SHOP_IDS;
        }
        const res=await page.goto(fixture.storefrontOrigin);
        assert.equal(res.status(),200);
        await page.locator('#products').first().waitFor();
        await page.getByRole('button',{name:'Decline',exact:true}).click({timeout:550}).catch(()=>{});
        await page.waitForTimeout(220);
        assert.ok((await page.locator('#products').first().textContent()).includes('হাতে তৈরি'),id);
        assert.equal(await page.locator('.sf-presentation').last().getAttribute('data-sf-presentation'),preset.presentation.presentationVariant || null);
        if(isStudio(id)){
            const state=await admin();
            const preview=await context.newPage();
            preview.setDefaultTimeout(16000);
            preview.on('pageerror',error=>errors.push(error.message));
            await preview.addInitScript(data=>{window.fixture=data;},{width:768,props:{theme:state.shop.theme,
                planAccess:state.planAccess,shopName:shop.shopName,previewCatalog:state.previewCatalog,availableProducts:state.products,
                availableCategories:state.categoryDetails,branding:state.shop.previewBranding}});
            await preview.goto(fixture.origin+'/tests/fixtures/premium-preview.html');
            const frame=preview.frameLocator('iframe');
            const signature=el=>({width:el.ownerDocument.defaultView.innerWidth,hero:el.querySelector('h1')?.textContent,
                links:Array.from(el.querySelectorAll('.su-tile a'),a=>a.getAttribute('href')),
                columns:getComputedStyle(el.querySelector('.su-grid')).gridTemplateColumns});
            await frame.locator('.su-tile').first().waitFor();
            await page.evaluate(()=>document.fonts.ready);
            await frame.locator('body').evaluate(el=>el.ownerDocument.fonts.ready);
            assert.deepEqual(await frame.locator('.su-home').evaluate(signature),await page.locator('.su-home').evaluate(signature));
            await preview.close();
            assert.ok(await page.locator('.su-missing').count()>0);
            for(const w of [320,375,390,430,768,1024,1440,1920]){
                await page.setViewportSize({width:w,height:920});
                const issues=await page.locator('.su-grid .su-tile').first().evaluate(el=>({
                    pageOverflow:document.documentElement.scrollWidth-innerWidth,
                    tileOverflow:el.scrollWidth-el.clientWidth
                }));
                assert.ok(issues.tileOverflow<=1 && issues.pageOverflow<=1,id+' '+w+' '+JSON.stringify(issues));
            }
            await page.setViewportSize({width:768,height:920});
            await page.route('**/api/storefront/*/products?*',route=>route.fulfill({status:503,json:{error:'Catalog offline'}}));
            await page.getByLabel('Search catalog').fill('temporary interruption');
            await page.getByText('Catalog offline',{exact:true}).waitFor();
            await page.unroute('**/api/storefront/*/products?*');
        }
        console.log('Verified storefront',id);
    }
    const other=await createProduct({shop,title:'Catalog alternative',slug:'alternate',stock:4});
    const selected=resolvePrebuiltTheme({presetId:'single-product'});
    selected.studio={'single-product':studioOptions('single-product',{productId:String(_id)})};
    await publish(selected);
    await Product.updateOne({_id},{$set:{isActive:false}});
    await publish({...selected,allProducts:{...selected.allProducts,title:'Browse alternatives'}});
    await page.goto(fixture.storefrontOrigin);
    await page.getByRole('heading',{name:'Featured product unavailable'}).waitFor();
    await page.locator('#products a[href="/products/alternate"]').first().waitFor();
    assert.equal(await page.locator('.single-dock').count(),0);
    await Product.updateOne({_id:other.product._id},{$set:{isActive:false}});
    await publish({...selected,allProducts:{...selected.allProducts,title:'Empty catalog'}});
    await page.reload();
    await page.locator('#products .su-empty:visible').first().waitFor();
    console.log('Verified withdrawn product and empty catalog');
    await setShopPlan({shopId:shop._id,plan:ctx.data.plans.starter});
    const advanced=getPrebuiltThemes().filter(p=>isStudio(p.id));
    for(const preset of advanced) {
        const incoming=resolvePrebuiltTheme({presetId:preset.id});
        incoming.studio={[preset.id]:studioOptions(preset.id,{phone:'expanded'})};
        const denied=await merchant.unsafePatch(base,{theme:incoming,expectedRevision:revision});
        assert.equal(denied.status,403,preset.id+' '+denied.body.code);
    }
    console.log('All '+advanced.length+' advanced layouts rejected for limited plan');
    assert.deepEqual(errors,[]);
});
