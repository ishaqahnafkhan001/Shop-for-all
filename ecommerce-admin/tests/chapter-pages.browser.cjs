'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button, setup, waitFor, base } = require('./helpers/builderWorkflow.cjs');

// Original two-page PDF. The red page and its private text must stay on-device.
// The approved blue page is distinguishable even without a text extractor.
function originalPdf() {
    const stream=(color,text)=>{
        const ops=color+' rg 80 90 240 360 re f BT /F1 26 Tf 50 490 Td ('+text+') Tj ET';
        return '<< /Length '+ops.length+' >>\nstream\n'+ops+'\nendstream';
    };
    const page=n=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 560] /Resources << /Font << /F1 7 0 R >> >> /Contents '+n+' 0 R >>';
    const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
        page(5),page(6),stream('1 0 0','PRIVATE_RED_LEAF'),stream('0 0 1','The blue garden'),
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    let bytes='%PDF-1.4\n',refs='';
    objects.forEach((object,i)=>{
        refs+=String(bytes.length).padStart(10,'0')+' 00000 n \n';
        bytes+=(i+1)+' 0 obj\n'+object+'\nendobj\n';
    });
    return Buffer.from(bytes+'xref\n0 8\n0000000000 65535 f \n'+refs+'trailer\n<< /Root 1 0 R /Size 8 >>\nstartxref\n'+bytes.length+'\n%%EOF');
}

test('CHAPTER PDF page approval, zoom, draft preview, publication and withdrawal',{timeout:125000},async t=>{
    const fixture=await browserFixture(t);
    const ctx=await createLaunchSafetyContext(fixture);
    const {product,variant}=ctx.data.products.productA;
    const theme=resolvePrebuiltTheme({presetId:'chapter'});
    theme.studio={chapter:{records:[{
        id:'blue',productId:String(product._id),author:'Mina',profile:'',publisher:'',isbn:'',language:'English',
        genre:'',series:'',position:1,sample:'',editions:[{id:'p1',variantId:String(variant._id),format:'Paperback',edition:'First'}]
    }]}};
    await Shop.updateOne({_id:ctx.data.shops.shopA._id},{$set:{theme}});
    const browser=await openBrowser(fixture,ctx);
    const {page}=await setup(t,fixture,ctx,browser);
    page.setDefaultTimeout(14000);
    const posts=[];
    page.on('request',request=>{
        if(request.method()==='POST'||request.method()==='PATCH'||request.method()==='PUT')posts.push(request.postData()||'');
    });
    const manager=page.getByRole('dialog',{name:'Manage books'});
    const edit=async()=>{
        await page.getByRole('button',{name:/^Layout/}).first().click();
        await button(page,'Manage books').click();
        await manager.waitFor();
    };
    const apply=async()=>{
        await button(manager,'Apply to draft').click();
        await manager.waitFor({state:'hidden'});
    };
    const publish=async()=>{
        await button(page,'Publish').click();
        const [saved]=await Promise.all([waitFor(page,'PATCH',base),button(page,'Publish to live store').click()]);
        assert.equal(saved.status(),200);
    };
    try{
        await edit();
        const file=manager.getByLabel('Local PDF');
        await file.setInputFiles({name:'garden.pdf',mimeType:'application/pdf',buffer:originalPdf()});
        await manager.getByLabel('PDF page number').fill('2');
        await button(manager,'Preview PDF page').click();
        await manager.getByRole('img',{name:'Local preview of PDF page 2'}).waitFor();
        const transcript=manager.getByLabel('Accessible transcript or description');
        assert.match(await transcript.inputValue(),/The blue garden/);
        assert.ok(await button(manager,'Upload approved page').isDisabled());
        assert.equal(posts.filter(data=>data.includes('image/webp;base64')).length,0);
        await manager.getByLabel(/I checked this image/).check();
        const [added]=await Promise.all([waitFor(page,'POST',base+'/chapter-pages'),button(manager,'Upload approved page').click()]);
        assert.equal(added.status(),201);
        const {id}=await added.json();
        await manager.getByRole('img',{name:'The blue garden'}).waitFor();
        const publicUrl='/api/storefront/launchshopa/chapter-pages/'+id;
        assert.equal((await ctx.client().get(publicUrl)).status,404);
        await apply();
        const panel=page.locator('#builder-workspace-preview');
        const frame=panel.frameLocator('iframe');
        await button(panel,'Try as shopper').click();
        for(const phone of [false,true]){
            if(phone)await button(panel,'Preview Phone').click();
            await button(frame,'Read sample ↗').click();
            const image=frame.getByRole('img',{name:'The blue garden'});
            await image.waitFor();
            const width=await image.evaluate(node=>node.clientWidth);
            await button(frame,'Zoom in').click();
            assert.ok(await image.evaluate(node=>node.clientWidth)>width*1.2);
            await button(frame,'Fit page width').click();
            assert.equal(await image.evaluate(node=>node.clientWidth),width);
            await page.keyboard.press('Escape');
            await image.waitFor({state:'hidden'});
            // Reopening by keyboard must work after native dialog dismissal
            // even when the preview sandbox suppresses the JS cancel event.
            await button(frame,'Read sample ↗').press('Enter');
            await image.waitFor();
            await button(frame,'Close').click();
            await image.waitFor({state:'hidden'});
        }
        await button(panel,'Edit').click();
        await publish();
        const published=await ctx.client().get(publicUrl);
        assert.equal(published.status,200);
        const bytes=Buffer.from(published.body.src.split(',')[1],'base64');
        const pixel=await sharp(bytes).extract({left:640,top:900,width:1,height:1}).raw().toBuffer();
        assert.ok(pixel[2]>245 && pixel[0]<10);
        assert.ok(!posts.some(data=>/PRIVATE_RED_LEAF|JVBERi0|%PDF-/.test(data)));
        await page.reload();
        await edit();
        await button(manager,'Withdraw page 1 on publish').click();
        await apply();
        await publish();
        assert.equal((await ctx.client().get(publicUrl)).status,404);
    }catch(e){
        console.log('Chapter manager', (await manager.allInnerTexts()).join(' ').slice(-700));
        console.log('Chapter reader', await page.locator('#builder-workspace-preview').frameLocator('iframe').locator('body').innerText({timeout:1800}).then(s=>s.slice(0,300)).catch(()=>''));
        throw e;
    }
});
