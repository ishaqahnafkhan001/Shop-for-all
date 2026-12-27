'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {browserFixture,browserReportRoot}=require('./helpers/isolatedBrowser.cjs');
const {Product,Shop,Order}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Collection=require('../../ecommerce-backend/backend/models/Collection');
const Category=require('../../ecommerce-backend/backend/models/Category');
const {sms}=require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
const {resolvePrebuiltTheme}=require('@scaleup/storefront-theme/prebuilt');
const {studioOptions}=require('@scaleup/storefront-theme');
const engine=process.env.SFA_TEST_ENGINE||'chromium';
const output=path.join(browserReportRoot(),'journeys',engine==='chromium'?'.':engine);
fs.mkdirSync(output,{recursive:true});

async function seed(ctx,demo) {
    const {id,name,title,subtitle,group,names,prices,groups}=demo;
    const {shopA:shop}=ctx.data.shops;
    const shop_id=shop._id;
    const media=i=>'https://res.cloudinary.com/demo/image/upload/v1710000001/journeys/'+id+'/'+i+'.webp';
    const categories=group.split('|');
    const items=names.split('|');
    const options=studioOptions(id);
    const products=[];
    await Product.updateOne({_id:ctx.data.products.productA.product._id},{$set:{isActive:false}});
    for(const category of categories) await Category.create({shop_id,name:category,normalizedName:category.toLowerCase()});
    for(let i=items.length-1;i>=0;i--) {
        const sellingPrice=prices[i], slug='item-'+i;
        const stock=i===items.length-1?0:26+i;

        const pictures=demo.pictures?.[i]||[i];
        const [attribute,...labels]=demo.variants?.[i]||['Stock',null];
        const variants=labels.map((v,j)=>({
            sku:id+'-'+i+'-'+j,attributes:v?[{name:attribute,value:v}]:[],
            stock,inventory:{stock,lowStockThreshold:2,allowOversell:false,trackQuantity:true},
            pricing:{price:sellingPrice+j*Math.ceil(sellingPrice/4)},isActive:true,status:'active',
        }));
        const p=await Product.create({shop_id,title:items[i],slug,description:items[i]+' · '+categories[groups[i]]+' / '+name,
            category:categories[groups[i]],images:pictures.map(media),pricing:{sellingPrice,buyingPrice:10,discount:i===2?10:0},
            variants,status:'Published',isActive:true,isDeleted:false,averageRating:0,numReviews:0,
            specifications:demo.specs?.[i]||[]});
        products.unshift(p);
    }
    const collection=await Collection.create({shop_id,title:title+' / Edit',slug:'edit',description:subtitle,productIds:products.map(p=>p._id),isActive:true});
    await Product.updateMany({shop_id,isActive:true},{$addToSet:{collections:collection._id}});
    Object.assign(options,demo.setup(products.map(p=>String(p._id)),products,media));
    const theme=resolvePrebuiltTheme({presetId:id});
    Object.assign(theme,{
        studio:{[id]:options},navigation:[{id:'edit',label:'Collection',url:'/collections/edit'},{id:'all',label:'Shop all',url:'/#products'}],
        hero:{...theme.hero,title,subtitle,bannerSlides:[{id:'main',title,subtitle,enabled:true,desktopImage:media('hero'),
            primaryCtaText:'View collection',primaryCtaLink:'/collections/edit',secondaryCtaText:'',secondaryCtaLink:''}]},
        homepageSections:[],
        allProducts:{...theme.allProducts,title:demo.catalog,subtitle:''}
    });
    await Shop.updateOne({_id:shop_id},{$set:{shopName:name,theme}});
    return {shop_id,products,theme,categories,name};
}
async function save(ctx,theme,expectedRevision){
    const res=await ctx.vendorAClient().unsafePatch('/api/store-builder/admin',{theme,expectedRevision});
    assert.equal(res.status,200,JSON.stringify(res.body).slice(0,400));
    return res.body.data.themeRevision;
}

function observe() {
    const values={lcp:0,cls:0,maxEvent:0};
    window.metrics=values;
    for(const type of ['largest-contentful-paint','layout-shift','event']){
        if(!PerformanceObserver.supportedEntryTypes.includes(type))continue;
        new PerformanceObserver(list=>{
            for(const e of list.getEntries()){
                if(type==='largest-contentful-paint')values.lcp=Math.round(e.startTime);
                if(type==='layout-shift' && !e.hadRecentInput)values.cls+=e.value;
                if(type==='event' && e.interactionId)values.maxEvent=Math.max(e.duration,values.maxEvent);
            }
        }).observe({type,buffered:true,durationThreshold:16});
    }
}

async function viewportAudit(page,result,width) {
    result.layout ||= [];
    const initial=page.viewportSize();
    for(const w of width===1440?[1920,1440,1024,768]:[320,375,430,390,844]){
        await page.setViewportSize({width:w,height:w===844?390:initial.height});
        await page.waitForTimeout(75);
        const sample=await page.evaluate(()=>{
            const el=document.documentElement;
            const grid=document.querySelector('.su-grid');
            const edge=[...document.querySelectorAll('.su-head,.su-grid,.su-grid>.su-tile,.su-controls,.su-dock,.su-campaign,.su-headline')].filter(node=>{
                const r=node.getBoundingClientRect();
                return r.width>0 && (r.x< -1 || r.right>innerWidth+1);
            }).map(node=>node.className);
            return {width:innerWidth,height:innerHeight,overflow:el.scrollWidth-el.clientWidth,edge,
                columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length};
        });
        result.layout.push(sample);
    }
    await page.setViewportSize(initial);
}

async function discovery(page,products) {
    await page.locator('.su-menu').click();
    await page.getByRole('dialog',{name:'Navigation'}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.su-search').click();
    const finder=page.getByRole('dialog',{name:'Search products'});
    await finder.waitFor();
    const field=finder.getByRole('searchbox');
    await field.fill('missingproductzz');
    await finder.getByText('No products found').waitFor();
    await field.fill(products[1].title);
    await finder.getByRole('link').filter({hasText:products[1].title}).first().waitFor();
    await page.keyboard.press('Escape');
    await finder.waitFor({state:'hidden'});
    const search=page.getByLabel('Search catalog');
    await search.fill('missingproductzz');
    await page.locator('.su-empty').first().waitFor();
    await search.fill(products[1].title);
    await page.locator('.su-grid .su-tile').first().waitFor();
    await page.waitForFunction(title=>Array.from(document.querySelectorAll('.su-grid .su-tile')).some(tile=>tile.textContent.includes(title)),products[1].title);
    await search.fill('');
    await page.waitForFunction(count=>document.querySelectorAll('.su-grid .su-tile').length===count,products.length);
    const [sorted]=await Promise.all([page.waitForResponse(r=>r.url().includes('/products?') && r.url().includes('priceAsc')),page.getByLabel('Sort products').selectOption('priceAsc')]);
    assert.equal(sorted.status(),200);
    const first=(await sorted.json()).data[0];
    await page.locator('.su-grid .su-tile').first().getByText(new RegExp(first.title,'i')).first().waitFor();
    await page.getByRole('button',{name:'Filters',exact:true}).click();
    await page.getByLabel('In stock',{exact:true}).check();
    await page.getByRole('button',{name:'Show products'}).click();
    await page.waitForFunction(count=>document.querySelectorAll('.su-grid .su-tile').length===count,products.length-1);
}


module.exports=function journey(demo){
 const {id}=demo;
 test('journey / '+id,{timeout:245000},async t=>{
    const fixture=await browserFixture(t,{admin:true,storefront:true});
    const {ctx,browser}=await demo.open(fixture);
    const {products,theme,name,shop_id,categories}=await seed(ctx,demo);
    const origin=fixture.storefrontOrigin;
    const result={id,engine,views:[],checks:[],errors:[]};
    const record=()=>fs.writeFileSync(path.join(output,id+'.json'),JSON.stringify(result,null,2));
    const mark=step=>{console.log(id,step);result.checks.push(step);record();};

    result.manifest=[];
    const captions={home:demo.title,collection:'Curated collection',product:demo.variants[0][2],cart:'Selected items and options',signature:demo.action,checkout:'Dhaka COD review',builder:'Saved shopping settings'};
    const saveImage=async(page,view,width)=>{
        if (view!=='builder' && engine==='chromium') {
            await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getComputedTiming().endTime<500).map(a=>a.finished.catch(()=>{})));});
            const axe=path.resolve(__dirname,'../../runtime/node_modules/axe-core/axe.min.js');
            if(fs.existsSync(axe)){
                await page.evaluate(fs.readFileSync(axe,'utf8'));
                const violations=await page.evaluate(async()=>{
                    const data=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
                    return data.violations.map(v=>({id:v.id,count:v.nodes.length,target:v.nodes[0].target,affected:v.nodes.map(n=>n.target),detail:v.nodes[0].failureSummary.slice(0,250)}));
                });
                (result.audit||={})[width+'-'+view]=violations;
                if(view==='home')(result.axe||={})[width]=violations;
            }
        }
        const file=id+'-'+width+'-'+view+'.jpg';
        await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(img=>{img.loading='eager';return img.decode().catch(()=>{});}));});
        await page.waitForTimeout(180);
        // A full-page capture can put a native modal or a fixed tray far below
        // the visible page. Record the actual viewport for these interactions.
        const overlay=view==='signature' && (id==='chapter'||(id==='jora' && width===390));
        if(view==='signature' && id==='jora'){
            if(width===390)await page.locator('.jo-compose').evaluate(el=>el.scrollIntoView({block:'start'}));
            await page.getByText('Cart updated',{exact:true}).first().waitFor({state:'hidden'});
        }
        await page.screenshot({path:path.join(output,file),fullPage:!overlay,animations:'disabled',type:'jpeg',quality:88});
        result.manifest.push({file,theme:id,width,route:view==='builder'?'/dashboard/store-builder':new URL(page.url()).pathname,state:captions[view],view});result.views.push(file);record();
        if(['collection','product','cart','checkout'].includes(view)){
            const initial=page.viewportSize();
            result.routes ||= [];
            for(const w of width===1440?[1920,1440,1024,768]:[320,375,430,390,844]){
                await page.setViewportSize({width:w,height:w===844?390:initial.height});
                await page.waitForTimeout(45);
                const sample=await page.evaluate(()=>{
                    const root=document.documentElement;
                    const edge=[...document.querySelectorAll('.su-head, .su-detail-layout, .su-detail aside, .su-order, .su-tile, [data-su-cart], #checkout-full-name, .sf-checkout-submit')].filter(el=>{
                        if(el.closest('.su-related, .su-slides')) return false;
                        const r=el.getBoundingClientRect();
                        return r.width>0 && (r.x< -1 || r.right>innerWidth+1);
                    }).map(el=>el.className);
                    return {width:innerWidth,height:innerHeight,overflow:root.scrollWidth-root.clientWidth,edge};
                });
                result.routes.push({view,...sample});
            }
            await page.setViewportSize(initial);
        }
    };
    let page;
    try {
        mark('seed');
        for (const width of [1440,390]) {
            const context=await browser.newContext({viewport:{width,height:width===390?844:900},hasTouch:width===390});
            await context.route('https://res.cloudinary.com/**',route=>{
                const match=route.request().url().match(/journeys\/([a-z-]+)\/(hero|\d)\.webp/);
                if(!match) return route.fulfill({status:404});
                return route.fulfill({path:path.join(__dirname,'fixtures/journeys',match[1],match[2]+'.webp'),contentType:'image/webp'});
            });
            await context.addInitScript(observe);
            page=await context.newPage();
            page.setDefaultTimeout(20000);
            // Hard navigations can interrupt prefetches. Let the actual route settle
            // before tearing it down, and retain all WebKit page errors.
            const pending=new Set();
            let activity=Date.now(), sessionChecked=false;
            if(engine==='webkit'){
                page.on('request',request=>{
                    if(request.isNavigationRequest() && request.resourceType()==='document')sessionChecked=false;
                    pending.add(request);activity=Date.now();
                });
                const complete=request=>{
                    if(new URL(request.url()).pathname==='/api/auth/me' && !request.failure())sessionChecked=true;
                    pending.delete(request);activity=Date.now();
                };
                page.on('requestfinished',complete);
                page.on('requestfailed',complete);
            }
            const settle=async()=>{
                if(engine!=='webkit')return;
                // A previously reached load state does not account for subsequent
                // debounced filter requests and session refreshes.
                const start=Date.now();
                while(!sessionChecked || pending.size || Date.now()-Math.max(start,activity)<550) {
                    if(Date.now()-start>15000)throw Error('Storefront still loading before navigation. Session checked '+sessionChecked+', outstanding '+pending.size);
                    await page.waitForTimeout(80);
                }
            };
            page.on('pageerror',error=>result.errors.push(error.message.slice(0,200)));
            page.on('response',res=>{if(res.status()>=400 && !res.url().includes('/auth/')) console.log('HTTP',res.status(),res.url().split('?')[0].slice(0,112));});
            await page.goto(origin);
            await page.locator('.su-home:visible').first().waitFor();
            const decline=page.getByRole('button',{name:'Decline',exact:true});
            await decline.click({timeout:3000}).catch(()=>{});
            await page.waitForTimeout(350);
            await page.locator('.su-grid .su-tile').first().waitFor();
            if(id==='forma')await page.locator('.fm-inspector').first().waitFor();
            await saveImage(page,'home',width);
            if(width===1440){
                const strip=await page.addStyleTag({content:'.su-brand{visibility:hidden!important}html{filter:grayscale(1)}'});
                await page.screenshot({path:path.join(output,id+'-structure.jpg')});
                await strip.evaluate(el=>el.remove());
            }
            mark('home '+width);
            const signature=async target=>target.locator('.su-home').first().evaluate(home=>({
                hero:home.querySelector('h1')?.textContent,
                links:Array.from(home.querySelectorAll('.su-grid .su-tile a'),a=>a.getAttribute('href')),
                columns:getComputedStyle(home.querySelector('.su-grid')).gridTemplateColumns.split(' ').length,
                typography:getComputedStyle(home.querySelector('h1')).fontFamily
            }));
            const liveSignature=await signature(page);
            const sizes=await page.evaluate(()=>{const resources=performance.getEntriesByType('resource');return {resources:resources.length,
                jsBytes:resources.filter(r=>r.name.includes('.js')).reduce((n,r)=>n+r.decodedBodySize,0)};});
            result.network ||= {};result.network[width]=sizes;
            result.performance ||= {};
            result.performance[width]=await page.evaluate(()=>window.metrics);
             await viewportAudit(page,result,width);
            mark('width audit '+width);
            assert.match(await page.locator('#products .su-tile').nth(2).innerText(),/৳/);
            assert.equal(await page.locator('#products .su-tile').nth(2).locator('del').count(),1);


            const cartKey='shopforall_cart_launchshopa';
            const cart=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),cartKey);
            const to=async (url,selector)=>{
                await settle();
                await page.goto(origin+url);
                await page.locator(selector).first().waitFor();
                await page.waitForTimeout(350);
            };
            const snap=async()=>{await page.waitForTimeout(550);await saveImage(page,'signature',width);};
            const activate=async control=>{
                await control.waitFor({state:'visible'});
                if(width===390)return control.tap();
                await control.focus();
                await control.press('Enter');
            };
            const reload=async()=>{await settle();await page.reload();};
            await demo.interact({page,products,width,cart,snap,to,Product,assert,ctx,fixture,activate,reload});
            const lines=await cart();
            assert.ok(lines.length&&lines.every(l=>l.selection?.kind===id));
            mark('signature '+width);
            await to('/cart','[data-selection="'+id+'"]');
            await settle();
            await page.reload();
            await page.locator('[data-selection="'+id+'"]').first().waitFor();
            await page.waitForTimeout(1150);
            await page.locator('[data-selection="'+id+'"]').first().waitFor();
            await page.locator('.su-order').first().waitFor();
            await saveImage(page,'cart',width);
            assert.ok(await page.locator('.su-order').first().isVisible());
            assert.equal((await cart()).length,lines.length);
            mark('cart persistence '+width);
            await to('/checkout','#checkout-full-name');
            assert.ok(await page.getByRole('button',{name:'Place Order',exact:true}).first().isDisabled());
            assert.ok(await page.locator('#checkout-full-name').evaluate(el=>!el.validity.valid));
            assert.equal(await page.locator('#checkout-modal-otp').count(),0);
            await page.locator('.su-order nav button').nth(1).click();
            assert.equal(await page.evaluate(()=>document.activeElement.id),'checkout-address');
            const fill=(id,value)=>page.locator('#checkout-'+id).fill(value);
            await fill('full-name','Demo Buyer');
            await fill('email','buyer@example.invalid');
            await fill('phone',width===390?'01712345679':'01712345678');
            await fill('address','12 Fixture Street');
            await page.locator('#checkout-city').selectOption('Dhaka');
            await page.locator('#checkout-policy-consent').check();
            await page.evaluate(()=>window.scrollTo(0,0));
            await saveImage(page,'checkout',width);
            const click=async name=>{
                const control=page.getByRole('button',{name,exact:true}).filter({visible:true}).first();
                await control.waitFor();
                await page.waitForFunction(button=>!button.disabled,await control.elementHandle());
                return activate(control);
            };

            const before=await Product.find({shop_id}).lean();
            const orders=await Order.countDocuments({shop_id});
            await click('Place Order');
            await click('Send Code');
            await page.locator('#checkout-modal-otp').waitFor();
            assert.match(sms.lastCode,/^\d{6}$/);
            await fill('modal-otp',sms.lastCode);
            const [review]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/checkout/quote') && r.request().method()==='POST'),click('Verify & review total')]);
            const quote=(await review.json()).quote;
            assert.equal(quote.shippingPaisa,8000);
            const [response]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/public/orders') && r.request().method()==='POST'),click('Confirm cash on delivery')]);
            assert.equal(response.status(),201,(await response.text()).slice(0,165));
            await page.getByRole('heading',{name:'Order Confirmed'}).waitFor();
            assert.equal(await Order.countDocuments({shop_id}),orders+1);
            const payload=await response.json();
            const order=await Order.findById(payload.orderId).lean();
            const after=await Product.find({shop_id}).lean();
            const total=lines.reduce((n,l)=>n+l.quantity*l.cartPrice,0)+80;
            assert.equal(payload.total,total);
            assert.equal(order.pricing.total,total);
            assert.equal(order.items.length,lines.length);
            const inventory=[];
            for(const p of before) for(const v of p.variants){
                const qty=lines.filter(l=>l.variantId===String(v._id)).reduce((n,l)=>n+l.quantity,0);
                const remaining=after.find(row=>String(p._id)===String(row._id)).variants.find(row=>String(v._id)===String(row._id));
                assert.equal(remaining.stock,v.stock-qty);
                if(qty)inventory.push({sku:v.sku,before:v.stock,after:remaining.stock,ordered:qty});
            }
            const merchant=(await ctx.vendorAClient().get('/api/admin/orders')).body.data.find(row=>row._id===payload.orderId);
            assert.equal(merchant.items.length,lines.length);
            assert.equal((await ctx.vendorBClient().get('/api/admin/orders')).body.data.some(row=>row._id===payload.orderId),false);
            for(const l of lines)assert.ok(merchant.items.some(m=>m.selection?.groupId===l.selection.groupId&&m.variantId===l.variantId&&m.quantity===l.quantity));
            const admin=await browser.newContext({viewport:{width:1440,height:940}});
            await admin.addCookies([{name:'token',value:ctx.vendorAClient().jar.token,domain:'localhost',path:'/',httpOnly:true,sameSite:'Lax'}]);
            const desk=await admin.newPage();
            await desk.goto(fixture.origin+'/dashboard/orders');
            await desk.getByRole('button',{name:'View order '+payload.orderId.slice(-6).toUpperCase()}).first().click({timeout:18000});
            await desk.locator('[data-selection-group]').first().waitFor({timeout:9000});
            if(demo.verify)await demo.verify({merchant,desk,assert,ctx,products,Shop,shop_id,theme});
            await admin.close();
            const {assertSelectionTracking}=require('../../ecommerce-backend/backend/tests/helpers/selectionTracking.cjs');
            await assertSelectionTracking(ctx,payload.orderId,id);
            mark('OTP order tracking '+width);
            (result.orders||=[]).push({width,total,delivery:80,verifiedStock:true,merchantView:true,inventory,
                storedTotal:order.pricing.total,customerTotal:payload.total,trackingVerified:true,
                groupCount:new Set(merchant.items.map(l=>l.selection.groupId)).size,
                submitInput:width===390?'touch':'keyboard',
                lines:lines.map(l=>({sku:l.selectedVariant.sku,role:l.selection.role,price:l.cartPrice,quantity:l.quantity}))});
            mark('COD, shipping and inventory '+width);
            await to('/','.su-home');
            await discovery(page,products);
            mark('discovery '+width);
            await to('/collections/edit','.su-tile');
            await saveImage(page,'collection',width);
            await to('/categories/'+encodeURIComponent(categories[0]),'.su-tile');
            mark('collection and category '+width);
            await to('/products/item-0','.su-detail');

            const variant=page.locator('.su-detail-layout aside').getByRole('button',{name:demo.variants[0][2],exact:true});
            await variant.click();
            await page.waitForFunction(button=>button.getAttribute('aria-pressed')==='true',await variant.elementHandle());
            await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
            await saveImage(page,'product',width);
            await page.locator('.su-detail-layout .su-buy').click();
            await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'[]').length===1,cartKey);
            await to('/cart','[aria-label^="Increase quantity for"]');
            await page.locator('[aria-label^="Increase quantity for"]').first().click();
            await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))[0].quantity===2,cartKey);
            await page.locator('[aria-label^="Remove "][aria-label$=" from cart"]').first().click();
            await page.waitForFunction(k=>!JSON.parse(localStorage.getItem(k)||'[]').length,cartKey);
            mark('product page cart operations '+width);
            const editor=await ctx.vendorAClient().get('/api/store-builder/admin/bootstrap');
            assert.equal(editor.status,200);
            const state=editor.body.bootstrap;
            const preview=await context.newPage();
            preview.setDefaultTimeout(15000);
            preview.on('pageerror',error=>console.log('Editor error',error.message.slice(0,200)));
            await preview.setViewportSize({width:width+380,height:width===390?938:1010});
            await preview.addInitScript(data=>{window.fixture=data;},{width,props:{
                theme:state.shop.theme,planAccess:state.planAccess,shopName:state.shop.shopName,branding:state.shop.previewBranding,
                previewCatalog:state.previewCatalog,availableProducts:state.products,availableCategories:state.categoryDetails
            }});
            await preview.goto(fixture.origin+'/tests/fixtures/journeys-preview.html');
            const iframe=preview.frameLocator('iframe');
            await iframe.locator('.su-home').waitFor();
            assert.equal(await iframe.locator('.su-grid .su-tile').count(),products.length);
            assert.equal(await iframe.locator('.su-home h1').first().textContent().then(s=>s.toLowerCase()),liveSignature.hero.toLowerCase());
            const actual=await iframe.locator('body').evaluate(el=>el.ownerDocument.defaultView.innerWidth);
            assert.equal(actual,width);
            await iframe.locator('body').evaluate(async el=>{
                await el.ownerDocument.fonts.ready;
                await Promise.all(Array.from(el.ownerDocument.images).map(img=>img.decode().catch(()=>{})));
            });
            assert.deepEqual(await signature(iframe),liveSignature);
            if(id==='forma')await iframe.locator('.fm-inspector').first().waitFor();
            await preview.getByRole('button',{name:/Manage /}).first().waitFor();
            await saveImage(preview,'builder',width);
            mark('Builder canvas '+actual);

            await settle();
            await context.close();
        }
        const forged=structuredClone(theme);
        forged.studio['single-product']={productId:String(ctx.data.products.productB.product._id)};
        const foreign=await ctx.vendorAClient().unsafePatch('/api/store-builder/admin',{theme:forged,expectedRevision:0});
        assert.equal(foreign.status,400);
        assert.equal(foreign.body.code,'INVALID_STUDIO_PRODUCT');
        mark('tenant reference rejected');
        const customized={...theme,typography:{...theme.typography,headingWeight:'600'}};
        let revision=await save(ctx,customized,0);
        const read=async()=>(await ctx.vendorAClient().get('/api/store-builder/admin/bootstrap')).body.bootstrap.shop.theme;
        const live=await read();
        const other=resolvePrebuiltTheme({presetId:'minimal-general',currentTheme:live});
        revision=await save(ctx,other,revision);
        const back=resolvePrebuiltTheme({presetId:id,currentTheme:await read()});
        await save(ctx,back,revision);
        const restored=await read();
        assert.equal(restored.presentationVariant,id);
        assert.equal(restored.typography.headingWeight,'600');
        assert.deepEqual(restored.studio[id],back.studio[id]);
        mark('customize, save, switch and reload');
        assert.deepEqual(result.errors,[]);
        assert.ok(result.layout.every(r=>!r.overflow && !r.edge.length));
        assert.equal(result.views.length,14);
        assert.equal(result.routes.length,36);
        assert.ok(result.routes.every(r=>!r.overflow && !r.edge.length),JSON.stringify(result.routes.filter(r=>r.overflow||r.edge.length)).slice(0,240));
    }catch(error){
        if(page && !page.isClosed()){
            console.log(id,'FAIL',page.url(),(await page.locator('body').innerText()).slice(0,410),result.errors.slice(0,2));
            await page.screenshot({path:path.join(output,id+'-error.jpg')}).catch(()=>{});
        }
        result.failure=error.message.slice(0,400);record();throw error;
    }
});


};
