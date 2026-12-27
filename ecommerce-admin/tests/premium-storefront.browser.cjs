'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {browserFixture,openBrowser,browserReportRoot}=require('./helpers/isolatedBrowser.cjs');
const {createLaunchSafetyContext,Product,Shop,Order}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Collection=require('../../ecommerce-backend/backend/models/Collection');
const Category=require('../../ecommerce-backend/backend/models/Category');
const {sms}=require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
const {resolvePrebuiltTheme}=require('@scaleup/storefront-theme/prebuilt');
const {studioOptions}=require('@scaleup/storefront-theme');
const output=path.join(browserReportRoot(),'premium');
fs.mkdirSync(output,{recursive:true});
const demos=[
  [
    "express-market",
    "Greenbasket",
    "Fresh from the market",
    "Stock the kitchen, one aisle at a time.",
    "Produce|Bakery|Dairy",
    "Vine tomatoes|Golden bananas|Broccoli crown|Country sourdough|Whole milk|Ripe mango|Brown eggs|Garden carrots",
    [
      95,
      85,
      110,
      270,
      120,
      195,
      140,
      65
    ],
    [
      "Pack",
      "Small",
      "Family"
    ]
  ],
  [
    "nordic-living",
    "Linden",
    "Room for quiet",
    "The living room, in linen and pale oak.",
    "Living room|Dining|Lighting",
    "Mora linen sofa|Ode oak table|Lys paper lamp|Clay vessel|Walnut dining chair|Vik wool rug|Reed lounge chair|Low stool",
    [
      54800,
      19500,
      7600,
      3200,
      12500,
      17100,
      25900,
      8700
    ],
    [
      "Finish",
      "Natural",
      "Walnut"
    ]
  ],
  [
    "brutalist-streetwear",
    "SPLICE",
    "Off grid",
    "Collection 04 / City uniform",
    "Outerwear|Bottoms|Objects",
    "Heavy hood 01|Cargo trouser|Graphic box tee|Panel cap|Loom overshirt|Pace runner|Wide leg denim|Crossbody bag",
    [
      3290,
      2750,
      1450,
      1150,
      2670,
      3950,
      2200,
      1820
    ],
    [
      "Size",
      "M",
      "L"
    ]
  ],
  [
    "neon-gaming",
    "VECTOR",
    "Signal series",
    "Build your setup around the way you play.",
    "Audio|Input|Components",
    "Arc headset|Orbit mechanical keyboard|Viper wireless mouse|Horizon display|Pulse graphics card|Vector controller|Prism tower|Stage microphone",
    [
      4850,
      6250,
      2490,
      39900,
      69900,
      4500,
      87500,
      5450
    ],
    [
      "Edition",
      "Core",
      "Pro"
    ]
  ],
  [
    "single-product",
    "Sonora",
    "Sound to go.",
    "Pocket-sized audio wrapped in woven mesh.",
    "Speakers|Accessories",
    "Loop Mini|Loop Mini Charcoal|Travel case|Charging cable|Desk dock|Carry strap",
    [
      5990,
      5990,
      1290,
      590,
      2190,
      740
    ],
    [
      "Color",
      "Sunset",
      "Graphite"
    ]
  ]
];

async function seed(ctx,[id,name,title,subtitle,group,names,prices,[attribute,first,second]]) {
    const {shopA:shop}=ctx.data.shops;
    const shop_id=shop._id;
    const media=i=>'https://res.cloudinary.com/demo/image/upload/v1710000001/premium/'+id+'/'+i+'.webp';
    const categories=group.split('|');
    const items=names.split('|');
    const single=id==='single-product', neon=id==='neon-gaming', nordic=id==='nordic-living';
    const groups=({
        'express-market':[0,0,0,1,2,0,2,0],'nordic-living':[0,0,2,1,1,0,0,1],
        'brutalist-streetwear':[0,1,0,2,0,2,1,2],'neon-gaming':[0,1,1,2,2,1,2,0],
        'single-product':[0,0,1,1,1,1]
    })[id];
    const options=studioOptions(id);
    const products=[];
    await Product.updateOne({_id:ctx.data.products.productA.product._id},{$set:{isActive:false}});
    for(const category of categories) await Category.create({shop_id,name:category,normalizedName:category.toLowerCase()});
    for(let i=items.length-1;i>=0;i--) {
        const sellingPrice=prices[i], slug='item-'+i;
        const stock=i===items.length-1?0:26+i;
        const pictures=single ? (i===0?[0,1,2,3]:[i===1?1:i+2]) : [i];
        const variants=(i===0?[first,second]:[null]).map((v,j)=>({
            sku:id+'-'+i+'-'+j,attributes:v?[{name:attribute,value:v}]:[],
            stock,inventory:{stock,lowStockThreshold:2,allowOversell:false,trackQuantity:true},
            pricing:{price:sellingPrice+j*Math.ceil(sellingPrice/4)},isActive:true,status:'active',
            ...(single && i===0?{image:media(j)}:{})
        }));
        const p=await Product.create({shop_id,title:items[i],slug,description:items[i]+' · '+categories[groups[i]]+' / '+name,
            category:categories[groups[i]],images:pictures.map(media),pricing:{sellingPrice,buyingPrice:10,discount:i===2?10:0},
            variants,status:'Published',isActive:true,isDeleted:false,averageRating:0,numReviews:0,
            specifications:neon?[{title:'Connection',value:['USB-C','USB-C','Wireless','HDMI','PCIe','Bluetooth','USB-C','XLR'][i]},
                {title:'Warranty',value:i%2?'12 months':'24 months'}]:single && !i?[{title:'Charging',value:'USB-C'},{title:'Diameter',value:'86 mm'}]:
                nordic && !i?[{title:'Width',value:'210 cm'},{title:'Care',value:'Dry clean the slipcovers'}]:[]});
        products.unshift(p);
    }
    const collection=await Collection.create({shop_id,title:title+' / Edit',slug:'edit',description:subtitle,productIds:products.map(p=>p._id),isActive:true});
    await Product.updateMany({shop_id,isActive:true},{$addToSet:{collections:collection._id}});
    if(nordic) Object.assign(options,{materials:'Natural grain, visible joints and linen with a soft, irregular weave.',
        points:[[.47,.58],[.64,.72],[.21,.39],[.73,.55]].map(([x,y],i)=>({x,y,slideId:'main',productId:String(products[i]._id)}))});
    if(single) Object.assign(options,{productId:String(products[0]._id),benefits:'Loop strap for carrying\nWoven shell\nRaised playback controls'});
    if(id==='brutalist-streetwear') Object.assign(options,{ticker:'COLLECTION 04    /    OFF GRID    /    CITY UNIFORM    /    SPLICE',sizeGuide:'Chest width — M 54 cm, L 58 cm'});
    const theme=resolvePrebuiltTheme({presetId:id});
    Object.assign(theme,{
        studio:{[id]:options},navigation:[{id:'edit',label:'Collection',url:'/collections/edit'},{id:'all',label:'Shop all',url:'/#products'}],
        hero:{...theme.hero,title,subtitle,bannerSlides:[{id:'main',title,subtitle,enabled:true,desktopImage:media('hero'),
            primaryCtaText:'View collection',primaryCtaLink:'/collections/edit',secondaryCtaText:'',secondaryCtaLink:''}]},
        homepageSections:theme.homepageSections.filter(s=>s.type==='CategoryList' && (neon||nordic)),
        allProducts:{...theme.allProducts,title:single?'Explore the range':id==='express-market'?'Shop groceries':id==='brutalist-streetwear'?'The drop':neon?'Hardware':'The collection',subtitle:''}
    });
    await Shop.updateOne({_id:shop_id},{$set:{shopName:name,theme}});
    return {shop_id,products,theme,categories,name};
}
async function save(ctx,theme,expectedRevision){
    const res=await ctx.vendorAClient().unsafePatch('/api/store-builder/admin',{theme,expectedRevision});
    assert.equal(res.status,200,JSON.stringify(res.body).slice(0,400));
    return res.body.data.themeRevision;
}

async function verifySignature(page,id,width,products,capture) {
    const key='shopforall_cart_launchshopa';
    const cart=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key);
    const cards=page.locator('#products .su-tile');
    const first=cards.first();
    const clickAdd=async element=>element.locator('.su-buy:visible').first().click();
    const until=async count=>page.waitForFunction(([k,n])=>JSON.parse(localStorage.getItem(k)||'[]').length===n,[key,count]);
    if(id==='express-market'){
        await page.getByLabel('List view').click();
        await page.getByLabel('Grid view').click();
        for(let i=0;i<3;i++){
            const card=cards.nth(i);
            await clickAdd(card);
            await card.getByLabel('Increase quantity').click();
        }
        await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'[]').reduce((n,p)=>n+p.quantity,0)===6,key);
        assert.deepEqual((await cart()).map(row=>row.quantity),[2,2,2]);
        assert.match(await page.locator('.market-basket a').innerText(),/558/);
        await first.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await page.getByText(/added to cart!/i).first().waitFor({state:'hidden'});
        await capture('Three groceries, two of each · ৳558 basket');
    }
    if(id==='nordic-living'){
        assert.equal(await page.locator('.nordic-dot').count(),4);
        const point=page.locator('.nordic-dot').first();
        const y=await point.evaluate(el=>el.getBoundingClientRect().top);
        await point.click();
        const modal=page.getByRole('dialog',{name:products[0].title});
        await modal.waitFor();
        await capture('Living room hotspot · Mora linen sofa');
        await page.keyboard.press('Escape');
        await modal.waitFor({state:'hidden'});
        assert.ok(Math.abs(y-await point.evaluate(el=>el.getBoundingClientRect().top))<2);
    }
    if(id==='brutalist-streetwear'){
        await first.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
        if(width===390) await first.locator('.street-select').click();
        const scope=width===390?page.getByRole('dialog'):first;
        await scope.getByRole('button',{name:'L',exact:true}).click();
        await capture('Heavy hood 01 · Size L selected');
        const y=await page.evaluate(()=>scrollY);
        await clickAdd(scope);
        await until(1);
        assert.equal((await cart())[0].variantId,String(products[0].variants[1]._id));
        assert.ok(Math.abs(y-await page.evaluate(()=>scrollY))<5);
    }
    if(id==='neon-gaming'){
        for (let i=0;i<3;i++) await cards.nth(i).locator('.neon-compare').click();
        assert.equal(await cards.nth(3).locator('.neon-compare').isDisabled(),true);
        await page.locator('.neon-tray .su-buy').click();
        assert.equal(await page.locator('.neon-table thead th').count(),4);
        assert.ok(await page.locator('.neon-table tr[data-different=true]').count()>=2);
        await capture('Three devices · specification differences highlighted');
        await page.keyboard.press('Escape');
    }
    if(id==='single-product'){
        await page.getByRole('button',{name:'Graphite',exact:true}).click();
        await page.locator('.single-copy').getByLabel('Increase quantity').click();
        await page.locator('.single-features').scrollIntoViewIfNeeded();
        const dock=page.locator('.single-dock');
        assert.match(await dock.innerText(),/Graphite × 2/);
        await page.locator('.single-features').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await capture('Exploring speaker features · Graphite × 2');
        await dock.getByText('Buy now',{exact:true}).click();
        await page.waitForURL('**/checkout');
        await until(1);
        const [line]=await cart();
        assert.equal(line.quantity,2);
        assert.equal(line.variantId,String(products[0].variants[1]._id));
        assert.equal(line.cartPrice,products[0].variants[1].pricing.price);
    }
    if((await cart()).length) {
        await page.goto(new URL('/cart',page.url()).href);
        await page.getByRole('button',{name:/Remove .* from cart/}).first().waitFor();
        for(let count=(await cart()).length;count;count--){
            await page.getByRole('button',{name:/Remove .* from cart/}).first().click();
            await until(count-1);
        }
    }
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
    await page.getByRole('dialog',{name:'Search products'}).waitFor();
    await page.keyboard.press('Escape');
    const search=page.getByLabel('Search catalog');
    await search.fill('missingproductzz');
    await page.locator('.su-empty').first().waitFor();
    await search.fill(products[2].title);
    await page.locator('.su-grid .su-tile').first().waitFor();
    await page.waitForFunction(()=>document.querySelectorAll('.su-grid .su-tile').length===1);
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

for(const demo of demos) test('premium / '+demo[0],{timeout:240000},async t=>{
    const [id]=demo;
    const fixture=await browserFixture(t,{admin:true,storefront:true});
    const ctx=await createLaunchSafetyContext(fixture);
    const {products,theme,name,shop_id,categories}=await seed(ctx,demo);
    const browser=await openBrowser(fixture,ctx);
    const origin=fixture.storefrontOrigin;
    const result={id,views:[],signatureViews:[],manifest:[],checks:[],errors:[]};
    const record=()=>fs.writeFileSync(path.join(output,id+'.json'),JSON.stringify(result,null,2));
    const mark=step=>{console.log(id,step);result.checks.push(step);record();};
    const captions={
        home:demo[2],collection:demo[2]+' / Edit',product:products[0].title+' · '+demo[7][2],
        cart:'Two units · '+demo[7][2],checkout:'Dhaka delivery · '+demo[7][2],builder:'Store Builder canvas · '+name
    };
    const saveImage=async(page,view,width,state=captions[view])=>{
        const file=id+'-'+width+'-'+view+'.jpg';
        await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(img=>{img.loading='eager';return img.decode().catch(()=>{});}));});
        await page.waitForTimeout(180);
        // A viewport capture preserves overlaid controls and native dialogs at
        // the actual scroll position. Keep the original twelve-view contract.
        await page.screenshot({path:path.join(output,file),fullPage:view!=='signature',animations:'disabled',type:'jpeg',quality:88});
        (view==='signature'?result.signatureViews:result.views).push(file);
        result.manifest.push({file,theme:id,view,width,route:view==='builder'?'/dashboard/store-builder':new URL(page.url()).pathname,state});
        record();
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
                const match=route.request().url().match(/premium\/([a-z-]+)\/(hero|\d)\.webp/);
                if(!match) return route.fulfill({status:404});
                return route.fulfill({path:path.join(__dirname,'fixtures/premium',match[1],match[2]+'.webp'),contentType:'image/webp'});
            });
            await context.addInitScript(observe);
            page=await context.newPage();
            page.setDefaultTimeout(20000);
            page.on('pageerror',error=>result.errors.push(error.message.slice(0,200)));
            page.on('response',res=>{if(res.status()>=400 && !res.url().includes('/auth/')) console.log('HTTP',res.status(),res.url().split('?')[0].slice(0,112));});
            await page.goto(origin);
            await page.locator('.su-home:visible').first().waitFor();
            const decline=page.getByRole('button',{name:'Decline',exact:true});
            await decline.click({timeout:3000}).catch(()=>{});
            await page.waitForTimeout(350);
            await page.locator('.su-grid .su-tile').first().waitFor();
            await saveImage(page,'home',width);
            if(width===1440){
                const strip=await page.addStyleTag({content:'.su-brand{visibility:hidden!important}html{filter:grayscale(1)}'});
                try{
                    result.structure=id+'-structure.jpg';
                    await page.screenshot({path:path.join(output,result.structure),animations:'disabled',type:'jpeg',quality:88});
                } finally {await strip.evaluate(el=>el.remove());}
            }
            mark('home '+width);
            const signature=async target=>target.locator('.su-home').first().evaluate(home=>({
                hero:home.querySelector('h1')?.textContent,
                links:Array.from(home.querySelectorAll('.su-grid .su-tile a'),a=>a.getAttribute('href')),
                columns:getComputedStyle(home.querySelector('.su-grid')).gridTemplateColumns.split(' ').length,
                typography:getComputedStyle(home.querySelector('h1')).fontFamily
            }));
            const liveSignature=await signature(page);
            result.performance ||= {};
            result.performance[width]=await page.evaluate(()=>window.metrics);
            const axe=path.resolve(__dirname,'../../runtime/node_modules/axe-core/axe.min.js');
            if(fs.existsSync(axe)){
                await page.evaluate(fs.readFileSync(axe,'utf8'));
                result.axe ||= {};
                result.axe[width]=await page.evaluate(async()=>{
                    const data=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
                    return data.violations.map(v=>({id:v.id,count:v.nodes.length,target:v.nodes[0].target}));
                });
            }
            await viewportAudit(page,result,width);
            mark('width audit '+width);
            assert.match(await page.locator('#products .su-tile').nth(2).innerText(),/৳/);
            assert.equal(await page.locator('#products .su-tile').nth(2).locator('del').count(),1);
            assert.match(await page.locator('#products .su-tile').last().textContent(),/Out of stock/i);
            await verifySignature(page,id,width,products,state=>saveImage(page,'signature',width,state));
            mark('signature '+width);
            await page.goto(origin);
            await page.locator('.su-home:visible').first().waitFor();
            await page.waitForTimeout(480);
            await discovery(page,products);
            mark('discovery '+width);
            const to=async (url,selector)=>{
                await page.goto(origin+url);
                await page.locator(selector).first().waitFor();
                await page.waitForTimeout(300);
            };
            await to('/collections/edit','.su-tile');
            await saveImage(page,'collection',width);
            await to('/categories/'+encodeURIComponent(categories[0]),'.su-tile');
            mark('collection and category '+width);
            await to('/products/item-0','.su-detail');
            const option=page.locator('.su-detail-layout aside').getByRole('button',{name:demo[7][2],exact:true});
            await option.click();
            await page.waitForFunction(el=>el.getAttribute('aria-pressed')==='true',await option.elementHandle());
            await saveImage(page,'product',width);
            await page.locator('.su-detail-layout .su-buy').click();
            const cartKey='shopforall_cart_launchshopa';
            const cart=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'[]'),cartKey);
            await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'[]').length===1,cartKey);
            assert.equal((await cart())[0].variantId,String(products[0].variants[1]._id));
            await to('/cart','[aria-label^="Increase quantity for"]');
            await page.locator('[aria-label^="Increase quantity for"]').first().click();
            await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))[0].quantity===2,cartKey);
            await saveImage(page,'cart',width);
            await page.locator('[aria-label^="Decrease quantity for"]').first().click();
            await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))[0].quantity===1,cartKey);
            if(['nordic-living','neon-gaming'].includes(id)){
                await page.locator('[aria-label^="Remove "][aria-label$=" from cart"]').first().click();
                await page.waitForFunction(k=>!JSON.parse(localStorage.getItem(k)||'[]').length,cartKey);
                await to('/products/item-0','.su-detail');
                await page.locator('.su-detail-layout aside').getByRole('button',{name:demo[7][2],exact:true}).click();
                await page.locator('.su-detail-layout .su-buy').click();
                await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'[]').length===1,cartKey);
            }
            mark('variant and cart persistence '+width);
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
            const click=name=>page.getByRole('button',{name,exact:true}).first().click();
            const before=await Product.findById(products[0]._id);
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
            assert.equal((await Product.findById(products[0]._id)).variants[1].stock,before.variants[1].stock-1);
            mark('COD, shipping and inventory '+width);
            const editor=await ctx.vendorAClient().get('/api/store-builder/admin/bootstrap');
            assert.equal(editor.status,200);
            const state=editor.body.bootstrap;
            const preview=await context.newPage();
            preview.setDefaultTimeout(15000);
            preview.on('pageerror',error=>console.log('Editor error',error.message.slice(0,200)));
            await preview.setViewportSize({width:width+76,height:width===390?938:1010});
            await preview.addInitScript(data=>{window.fixture=data;},{width,props:{
                theme:state.shop.theme,planAccess:state.planAccess,shopName:state.shop.shopName,branding:state.shop.previewBranding,
                previewCatalog:state.previewCatalog,availableProducts:state.products,availableCategories:state.categoryDetails
            }});
            await preview.goto(fixture.origin+'/tests/fixtures/premium-preview.html');
            const iframe=preview.frameLocator('iframe');
            await iframe.locator('.su-home').waitFor();
            assert.equal(await iframe.locator('.su-grid .su-tile').count(),products.length);
            assert.equal(await iframe.locator('.su-home h1').first().textContent().then(s=>s.toLowerCase()),demo[2].toLowerCase());
            const actual=await iframe.locator('body').evaluate(el=>el.ownerDocument.defaultView.innerWidth);
            assert.equal(actual,width);
            await iframe.locator('body').evaluate(async el=>{
                await el.ownerDocument.fonts.ready;
                await Promise.all(Array.from(el.ownerDocument.images).map(img=>img.decode().catch(()=>{})));
            });
            assert.deepEqual(await signature(iframe),liveSignature);
            await saveImage(preview,'builder',width);
            mark('Builder canvas '+actual);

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
        assert.equal(result.views.length,12);
        assert.equal(result.signatureViews.length,2);
        assert.equal(result.manifest.length,14);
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
