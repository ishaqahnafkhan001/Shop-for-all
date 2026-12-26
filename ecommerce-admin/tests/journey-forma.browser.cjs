'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');

const {createLaunchSafetyContext}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {openBrowser}=require('./helpers/isolatedBrowser.cjs');
require('./journeyHarness.cjs')({
    async open(fixture){
        const ctx=await createLaunchSafetyContext(fixture);
        const browser=await openBrowser(fixture,ctx);
        return {ctx,browser};
    },
    id: 'forma', name: 'Imprint', title: 'Make your mark.', subtitle: 'Personalize both sides of your print.',
    catalog: 'Start with a blank',
    group: 'Wearables|Home|Stationery',
    names: 'Classic white tee|Heavyweight white tee|Cotton tote|Studio mug|Circuit cap|Black crew tee|Loop sweatshirt|Wire notebook',
    groups: [0,0,0,1,0,0,0,2], prices: [1200,1450,600,380,750,1200,1700,320],
    pictures: { 0:[0,1], 1:[1,0] },
    variants: { 0:['Size','M','L'] },
    specs: { 0:[{title:'Fabric',value:'Cotton jersey'},{title:'Finish',value:'Screen print'}] },
    setup(ids, products, media) {
        const surface = { id:'front', name:'Front', image:media(0), x:.30, y:.24, w:.4, h:.32, widthMM:127, heightMM:101.6, dpi:240, fee:100 };
        const template = { id:'tee', name:'Classic tee', productId:ids[0], variantIds:products[0].variants.map(v=>String(v._id)),
            revision:'01', fonts:['Noto Sans Bengali','Noto Serif Bengali'], colors:['#2442bc','#15192c','#d0332d','#17844f'],
            minDpi:80, maxKB:500, textOnly:false, customOnly:false,
            surfaces:[surface, {...surface,id:'back',name:'Back',image:media(1),fee:80}] };
        return { featured:'tee', proofInstructions:'Check the text and placement on every printed side before ordering.',
            records:[template, {...template,id:'tote',name:'Cotton tote',productId:ids[2],variantIds:[],textOnly:true,customOnly:true,
                surfaces:[{...surface,image:media(2),y:.50,fee:60}]}] };
    },
    action: 'Bengali lettering on the front and an uploaded image on the back',
    async interact({page,reload,cart,snap,to,assert,activate}) {
        const button = name=>page.getByRole('button',{name,exact:true}).first();
        const panel = page.locator('.fm-inspector');
        const enter = async text=>{
            await button('Add text').click();
            await page.getByLabel('Your text',{exact:true}).fill(text);
        };
        const submit = async editing=>{
            await button('Review proof →').click();
            await page.getByRole('dialog',{name:'Review print proof'}).waitFor();
            await activate(button(editing ? 'Approve and update design' : 'Approve and add to cart'));
            await panel.locator('.journey-saved').waitFor();
        };
        await enter('আমার ঢাকা');
        await button('Position').click();
        const x = panel.getByLabel('X %',{exact:true});
        await x.fill('1');
        await panel.getByText(/must fit inside/).waitFor();
        assert.ok(await button('Review proof →').isDisabled());
        await button('Center').click();
        await button('Undo').click();
        assert.ok(await button('Review proof →').isDisabled());
        await button('Redo').click();
        await button('Back').click();
        await button('Image').click();
        const file = panel.locator('input[type=file]');
        await file.setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
        await panel.getByText(/Cannot read this image/).waitFor();
        await file.setInputFiles(path.join(__dirname,'fixtures','journeys','forma','4.webp'));
        await page.locator('.fm-layer img').waitFor();
        await page.waitForTimeout(150);
        await reload();
        await page.locator('.fm-layer img').waitFor();
        await submit(false);
        const [first] = await cart();
        assert.equal(first.cartPrice,1380);
        assert.equal(first.previews.length,2);
        await button('Create another design').click();
        await enter('North');
        await submit(false);
        const before = await cart();
        assert.equal(before.length,2);
        assert.equal(before[1].cartPrice,1300);
        assert.equal(before[0].variantId,before[1].variantId);
        await to('/cart','[data-selection="forma"]');
        await page.getByRole('link',{name:'Edit design',exact:true}).first().click();
        await button('Front').click();
        const text = panel.getByLabel('Your text',{exact:true});
        await text.waitFor();
        assert.equal(await text.inputValue(),'আমার ঢাকা');
        await button('Ink #d0332d').click();
        await page.evaluate(()=>window.scrollTo(0,0));
        await snap();
        await submit(true);
        const after = await cart();
        const edited = after.find(l=>l.selection.groupId===first.selection.groupId);
        assert.equal(after.length,2);
        assert.equal(edited.selection.design.layers[0].color,'#d0332d');
        assert.notEqual(edited.previews[0].src,first.previews[0].src);
        assert.equal(edited.cartPrice,1380);
        assert.deepEqual(after.find(l=>l.selection.groupId===before[1].selection.groupId).selection,before[1].selection);
    },
    async verify({merchant,assert,desk,ctx,Shop,shop_id,theme}) {
        assert.equal(merchant.items.length,2);
        const printed = merchant.items.find(item=>item.selection.design.surfaces.length===2);
        const design = printed.selection.design;
        assert.equal(design.layers[0].text,'আমার ঢাকা');
        assert.equal(design.layers[0].color,'#d0332d');
        assert.equal(design.layers[1].type,'image');
        assert.equal(design.files.length,5);
        assert.equal(design.revision,'01');
        assert.equal(merchant.pricing.subtotal,2680);
        const current = theme.studio.forma.records;
        const update = records=>Shop.updateOne({_id:shop_id},{$set:{'theme.studio.forma.records':records}});
        await update([{...current[0],revision:'02',surfaces:[{...current[0].surfaces[0],widthMM:177}]},current[1]]);
        try {
            await desk.reload();
            await desk.getByRole('button',{name:'View order '+merchant._id.slice(-6).toUpperCase()}).first().click({timeout:18000});
            const areas = desk.getByRole('region',{name:'Production artwork'});
            await areas.nth(1).waitFor();
            assert.equal(await areas.count(),2);
            const panel=areas.filter({hasText:'আমার ঢাকা'});
            await panel.getByText(/Template revision 01/).waitFor();
            await panel.locator('img[alt="Back proof"]').waitFor();
            assert.equal(await areas.locator('img[alt="Front proof"]').count(),2);
            const [download] = await Promise.all([desk.waitForEvent('download'),
                panel.getByRole('button',{name:'Download front production PNG'}).click()]);
            const stream=await download.createReadStream();
            const chunks=[];
            for await (const chunk of stream) chunks.push(chunk);
            const bytes=Buffer.concat(chunks);
            const meta=await sharp(bytes).metadata();
            assert.deepEqual([meta.width,meta.height,meta.density],[1200,960,240]);
            const asset=design.files.find(f=>f.kind==='production'&&f.side==='front');
            assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
            assert.equal((await ctx.vendorBClient().get('/api/admin/orders/'+merchant._id+'/forma/'+asset.assetId)).status,404);
        } finally { await update(current); }
    }
});
