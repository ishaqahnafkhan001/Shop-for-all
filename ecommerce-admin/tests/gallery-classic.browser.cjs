'use strict';

// In-repository photography and disposable merchant data only. Run through
// runIsolatedMongo.cjs --browser, with the storefront built in the fixture.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {browserFixture,openBrowser,browserReportRoot} = require('./helpers/isolatedBrowser.cjs');
const {createLaunchSafetyContext,Product,Shop,Order} = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Collection = require('../../ecommerce-backend/backend/models/Collection');
const Category = require('../../ecommerce-backend/backend/models/Category');
const {getPrebuiltThemes,resolvePrebuiltTheme} = require('@scaleup/storefront-theme/prebuilt');
const output = path.join(browserReportRoot(),'classic');
const demos = [
    {
        id:'modern-general', name:'Daypack', title:'Sound for the road', subtitle:'Take the music with you, from morning walks to weekend trips.',
        media:'premium/single-product', indices:[0,1,4,5,6,7], categories:['Speakers','Cases','Accessories'],
        names:['Loop speaker in poppy','Loop speaker in charcoal','Travel case','USB charging cable','Charging dock','Woven carry strap'],
        prices:[5490,5490,1390,590,1850,490], groups:[0,0,1,2,2,2], options:['Edition','Mini','Plus'], details:'A poppy woven speaker with a black loop for carrying by hand.',
        search:'speaker', collection:'Portable sound', catalog:'Travel essentials'
    },
    {
        id:'minimal-general', name:'Plain Objects', title:'Forms for home', subtitle:'Soft linen, warm wood and simple forms for the everyday.',
        media:'premium/nordic-living', indices:[0,1,2,3,4,5,6,7], categories:['Seating','Tables','Interiors'],
        names:['Linen sofa','Round oak table','Paper lamp','Stoneware vessel','Walnut chair','Wool rug','Olive lounge chair','Low stool'],
        prices:[58000,16800,7300,2700,12200,18300,24100,4100], groups:[0,1,2,2,0,2,0,0], options:['Width','180 cm','210 cm'],
        details:'A relaxed sofa with a low profile and deep linen cushions. Choose the width that suits your room.',
        search:'chair', collection:'The living room', catalog:'All objects'
    },
    {
        id:'editorial-fashion', name:'Nokshi', title:'Woven in gold', subtitle:'A celebration of silk, heirloom details and marigold light.',
        media:'journeys/jora', indices:[0,1,2,3,4,5,6,7], categories:['Sarees','Jewellery','Florals'],
        names:['Marigold silk saree','Jhumka earrings','Narrow rose bangle','Wide rose bangle','Lotus necklace','Garnet silk saree','Jasmine garland','Floral ring'],
        prices:[6980,1490,2350,3160,4390,7490,650,1700], groups:[0,1,1,1,1,0,2,1], options:['Length','5 m','6 m'],
        details:'Golden marigold silk, a woven floral border and a deep red edge for a wedding celebration.',
        search:'saree', collection:'The wedding edit', catalog:'The full edit'
    },
    {
        id:'soft-beauty', name:'Bloom & Wick', title:'A moment of calm', subtitle:'Set the mood with lavender, garden roses and thoughtful gifts.',
        media:'journeys/boxly', indices:[2,3,4,1,0,5,6,7], categories:['Fragrance','Flowers','Gifts'],
        names:['Lavender candle','Garden rose posy','Pistachio macarons','Cocoa truffles','Peach gift box','Lilac gift ribbon','Apricot gift ribbon','Gift card'],
        prices:[740,1290,550,620,290,100,100,80], groups:[0,1,2,2,2,2,2,2], options:['Size','90 g','160 g'],
        details:'A lavender-scented candle poured into a lilac glass vessel. Choose a small or large jar.',
        search:'gift', collection:'The gifting edit', catalog:'Fragrance & gifts'
    },
    {
        id:'modern-electronics', name:'BitLab', title:'Upgrade your setup', subtitle:'Headsets, displays and the gear that brings your desk together.',
        media:'premium/neon-gaming', indices:[0,1,2,3,4,5,6,7], categories:['Audio','Peripherals','Components'],
        names:['Arc studio headset','Orbit keyboard','Glide wireless mouse','Horizon display','Pulse graphics card','Vector controller','Prism tower','Stage studio microphone'],
        prices:[4680,6750,2920,39800,65500,4600,84900,5590], groups:[0,1,1,1,2,1,2,0], options:['Connection','Wired','Wireless'],
        details:'An over-ear headset with padded ear cushions and light rings. Select your connection before ordering.',
        search:'studio', collection:'Desk essentials', catalog:'All hardware'
    },
    {
        id:'fresh-grocery', name:'Daily Greens', title:'Fresh picks today', subtitle:'Fill your basket with fruit, vegetables and a little something from the bakery.',
        media:'premium/express-market', indices:[0,1,2,3,4,5,6,7], categories:['Produce','Bakery','Dairy & eggs'],
        names:['Garden tomatoes','Golden bananas','Broccoli crown','Country sourdough','Whole milk','Ripe mango','Brown eggs','Garden carrots'],
        prices:[90,80,120,270,115,195,140,65], groups:[0,0,0,1,2,0,2,0], options:['Pack','500 g','1 kg'],
        details:'Ripe tomatoes on the vine, ready to slice for a salad or simmer in a sauce.',
        search:'garden', collection:'Market basket', catalog:'All groceries'
    }
];

async function seed(ctx,demo) {
    const {id,name,title,subtitle,categories,names,prices,groups,indices,options} = demo;
    const shop_id = ctx.data.shops.shopA._id;
    const media = i=>'https://res.cloudinary.com/demo/image/upload/v1710000001/classic/'+id+'/'+i+'.webp';
    await Product.updateOne({_id:ctx.data.products.productA.product._id},{$set:{isActive:false}});
    for (const category of categories) await Category.create({shop_id,name:category,normalizedName:category.toLowerCase()});
    const products = [];
    for (let i=names.length-1;i>=0;i--) {
        const sellingPrice=prices[i], stock=25+i;
        const variants=(i===0?options.slice(1):[null]).map((value,j)=>({
            sku:id+'-'+i+'-'+j,attributes:value?[{name:options[0],value}]:[],stock,
            inventory:{stock,lowStockThreshold:2,allowOversell:false,trackQuantity:true},
            pricing:{price:sellingPrice+j*Math.ceil(sellingPrice/4)},isActive:true,status:'active'
        }));
        const category=categories[groups[i]];
        products.unshift(await Product.create({
            shop_id,title:names[i],slug:'item-'+i,description:i?names[i]+' · '+category+' / '+name:demo.details,category,
            images:[media(indices[i])],pricing:{sellingPrice,buyingPrice:10,discount:i===2?10:0},
            variants,status:'Published',isActive:true,isDeleted:false,averageRating:0,numReviews:0
        }));
    }
    const edit=await Collection.create({shop_id,title:demo.collection,slug:'edit',description:subtitle,productIds:products.map(p=>p._id),isActive:true});
    await Product.updateMany({shop_id,isActive:true},{$addToSet:{collections:edit._id}});
    const theme=resolvePrebuiltTheme({presetId:id});
    theme.navigation=[{id:'edit',label:'Collection',url:'/collections/edit'},{id:'all',label:'Shop all',url:'/#products'}];
    theme.hero={...theme.hero,title,subtitle,bannerSlides:[{id:'main',title,subtitle,enabled:true,desktopImage:media('hero'),
        primaryCtaText:'View collection',primaryCtaLink:'/collections/edit',secondaryCtaText:'',secondaryCtaLink:''}]};
    theme.homepageSections=theme.homepageSections.filter(s=>s.isEnabled && s.type==='CategoryList').map(s=>({...s,title:'Shop by category'}));
    theme.allProducts={...theme.allProducts,title:demo.catalog,subtitle:''};
    await Shop.updateOne({_id:shop_id},{$set:{shopName:name,theme}});
    return shop_id;
}

async function ready(root) {
    await root.locator('body').evaluate(async el=>{
        const doc=el.ownerDocument;
        await doc.fonts.ready;
        await Promise.all(Array.from(doc.images,img=>{
            img.loading='eager';
            return img.decode().catch(()=>{});
        }));
    });
}

fs.mkdirSync(output,{recursive:true});
assert.deepEqual(new Set(demos.map(d=>d.id)),new Set(getPrebuiltThemes().filter(p=>!p.presentation.presentationVariant).map(p=>p.id)));
for (const demo of demos) test('classic gallery / '+demo.id,{timeout:165000},async t=>{
    const {id,name,title,names,search,options}=demo;
    const fixture=await browserFixture(t,{admin:true,storefront:true});
    const ctx=await createLaunchSafetyContext(fixture);
    const shop_id=await seed(ctx,demo);
    const before=await Order.countDocuments({shop_id});
    const browser=await openBrowser(fixture,ctx);
    const origin=fixture.storefrontOrigin;
    const result={id,views:[],checks:[],errors:[],manifest:[]};
    const mark=step=>{result.checks.push(step);console.log('classic',id,step);};
    const editor=await ctx.vendorAClient().get('/api/store-builder/admin/bootstrap');
    assert.equal(editor.status,200);
    const state=editor.body.bootstrap;
    for(const width of [1440,390]){
        const context=await browser.newContext({viewport:{width,height:width===390?844:900},hasTouch:width===390});
        await context.route('https://res.cloudinary.com/**',route=>{
            const match=route.request().url().match(/classic\/([a-z-]+)\/(hero|\d)\.webp/);
            if (!match || match[1]!==id) return route.fulfill({status:404});
            return route.fulfill({path:path.join(__dirname,'fixtures',demo.media,match[2]+'.webp'),contentType:'image/webp'});
        });
        const page=await context.newPage();
        page.setDefaultTimeout(16000);
        context.on('weberror',e=>result.errors.push(e.error().message.slice(0,180)));
        const button=(name)=>page.getByRole('button',{name,exact:true}).filter({visible:true}).first();
        const snap=async(view,state,target=page)=>{
            await ready(target);
            await target.waitForTimeout(300);
            const file=id+'-'+width+'-'+view+'.jpg';
            await target.screenshot({path:path.join(output,file),fullPage:view!=='signature',type:'jpeg',quality:88,animations:'disabled'});
            result.views.push(file);
            result.manifest.push({file,theme:id,width,route:view==='builder'?'/dashboard/store-builder':new URL(target.url()).pathname,view,state});
            console.log('capture',id,width,view);
        };
        const visit=async(route,wait)=>{
            const response=await page.goto(origin+route);
            assert.equal(response.status(),200);
            await wait.waitFor();
        };
        try{
            await visit('/',page.locator('#products').first());
            await button('Decline').click();
            await page.getByText(names[0],{exact:true}).first().waitFor();
            await snap('home',title);
            if(width===1440){
                const style=await page.addStyleTag({content:'header a[href="/"]{visibility:hidden!important}html{filter:grayscale(1)}'});
                await page.screenshot({path:path.join(output,id+'-structure.jpg'),quality:88,type:'jpeg',animations:'disabled'});
                await style.evaluate(el=>el.remove());
            }
            await button('Search products').click();
            const dialog=page.getByRole('dialog',{name:'Search products'});
            await dialog.getByRole('textbox').fill(search);
            await dialog.getByRole('link').filter({hasText:new RegExp(search,'i')}).nth(1).waitFor();
            await snap('signature','Search results for “'+search+'”');
            await page.keyboard.press('Escape');
            await dialog.waitFor({state:'hidden'});
            mark('discovery '+width);
            await visit('/collections/edit',page.getByText(names[0],{exact:true}).first());
            await snap('collection',demo.collection);
            await visit('/products/item-0',button(options[2]));
            await button(options[2]).click();
            await page.waitForFunction(button=>button.getAttribute('aria-pressed')==='true',await button(options[2]).elementHandle());
            await page.evaluate(()=>window.scrollTo(0,0));
            await snap('product',names[0]+' · '+options[2]);
            await button(width===390?'Add '+names[0]+' to cart':'Add to Cart').click();
            await page.waitForFunction(()=>JSON.parse(localStorage.getItem('shopforall_cart_launchshopa')||'[]').length===1);
            await visit('/cart',button('Increase quantity for '+names[0]));
            await snap('cart',names[0]+' · '+options[2]);
            mark('variant and cart persistence '+width);
            await visit('/checkout',page.locator('#checkout-full-name'));
            await page.locator('#checkout-full-name').fill('Demo Buyer');
            await page.locator('#checkout-email').fill('buyer@example.invalid');
            await page.locator('#checkout-phone').fill('01712345678');
            await page.locator('#checkout-address').fill('12 Fixture Street');
            await page.locator('#checkout-city').selectOption('Dhaka');
            await page.locator('#checkout-policy-consent').check();
            await page.evaluate(()=>window.scrollTo(0,0));
            await snap('checkout','Dhaka · cash on delivery review');
            mark('checkout review '+width);
            const preview=await context.newPage();
            await preview.setViewportSize({width:width+76,height:width===390?938:1010});
            await preview.addInitScript(data=>{window.fixture=data;},{width,props:{
                theme:state.shop.theme,planAccess:state.planAccess,shopName:name,branding:state.shop.previewBranding,
                previewCatalog:state.previewCatalog,availableProducts:state.products,availableCategories:state.categoryDetails
            }});
            await preview.goto(fixture.origin+'/tests/fixtures/premium-preview.html');
            const iframe=preview.frameLocator('iframe');
            await iframe.locator('#products').first().waitFor({timeout:18000});
            await iframe.getByText(names[0],{exact:true}).first().waitFor({timeout:15000});
            const actual=await iframe.locator('body').evaluate(el=>el.ownerDocument.defaultView.innerWidth);
            assert.equal(actual,width);
            await ready(iframe);
            await snap('builder','Store Builder · '+width+' px preview',preview);
            mark('Builder canvas '+actual);
        }catch(error){
            console.log('classic',id,'FAIL',width,(await page.locator('body').innerText()).slice(0,380));
            await page.screenshot({path:path.join(output,id+'-debug.jpg')}).catch(()=>{});
            throw error;
        }finally{await context.close();}
    }
    assert.equal(await Order.countDocuments({shop_id}),before);
    assert.deepEqual(result.errors,[]);
    assert.equal(result.views.length,14);
    fs.writeFileSync(path.join(output,id+'.json'),JSON.stringify(result,null,2)+'\n');
});
