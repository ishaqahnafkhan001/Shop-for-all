'use strict';
const {createLaunchSafetyContext}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {openBrowser}=require('./helpers/isolatedBrowser.cjs');
require('./journeyHarness.cjs')({
    async open(fixture){
        const ctx=await createLaunchSafetyContext(fixture);
        const browser=await openBrowser(fixture,ctx);
        return {ctx,browser};
    },
    id:'chapter',name:'Folio House',title:'নদীর ওপারে',subtitle:'New writing in translation',catalog:'Browse all books',
    group:'Novels|Travel|Nature',names:'নদীর ওপারে|After the Sun|Garden Letters|The Dune Road|Snow Line|The Green Almanac|North of Midnight|Red Rooftops',
    groups:[0,0,2,1,1,2,0,1],prices:[480,590,710,690,650,790,510,450],
    variants:{0:['Format','Paperback','Hardcover']},
    setup:(ids,products)=>({records:ids.map((productId,i)=>({id:'book'+i,productId,
        author:['মীরা বসু','Lina Ali','Samir Ray'][i%3],profile:i?'':'নদী ও মানুষের গল্প লেখেন মীরা।',genre:i%2?'Travel':'Fiction',
        publisher:'Folio House',isbn:i?'':'9780000000002',language:i?'English':'বাংলা',series:i%2?'Field Notes':'',position:i+1,
        sample:i===0?'চাঁদের আলোয় নদীর বুকে এক সরু আলপনা। নৌকার ছই থেকে মাথা বের করে মীরা দেখল, ওপারের ঘাটে একা একটি বাতি জ্বলছে।\n---\nনতুন ভোরের আগে শেষ নৌকা ছাড়বে। ছোট্ট ব্যাগের ভেতর হাত ঢুকিয়ে সে আবার চিঠিটা খুঁজল। তারাদের আলো তখনও জলের ওপর দুলছে।':
            i===1?'A copper sun rose above the brick kilns. By noon we would arrive at the bend in the river.':'',
        editions:products[i].variants.map((v,j)=>({id:'e'+j,variantId:String(v._id),format:j?'Hardcover':'Paperback',edition:'First edition'}))
    }))}),
    action:'Bangla sample · page two and bookmark',
    async interact({page,reload,cart,assert,snap,products,activate,width}){
        const b=name=>page.getByRole('button',{name,exact:true}).first();
        await b('Next book').click();
        await b('Next book').click();
        assert.equal(await page.locator('.ch-sample:visible').count(),0);
        await b('Previous book').click();
        await b('Previous book').click();
        await b('+ Reading list').click();
        await b('Read sample ↗').focus();
        await page.keyboard.press('Enter');
        const side=page.getByRole('complementary',{name:'About this book'});
        if(width===1440){
            await side.getByText('Hardcover · First edition').waitFor();
            assert.match(await side.innerText(),/in stock/);
        }else assert.equal(await side.isVisible(),false);
        await b('Larger type').click();
        await b('Next →').click();
        await b('Bookmark').click();
        await snap();
        await page.keyboard.press('Escape');
        await page.waitForFunction(()=>document.activeElement.classList.contains('ch-sample'));
        await reload();
        await b('On reading list ✓').waitFor();
        await b('Read sample ↗').click();
        await page.getByText(/নতুন ভোরের আগে/).waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.ch-feature fieldset button').filter({hasText:'Hardcover'}).click();
        await activate(page.locator('.ch-feature .su-buy'));
        await page.locator('.journey-saved').waitFor();
        assert.equal((await cart())[0].variantId,String(products[0].variants[1]._id));
        assert.equal((await cart())[0].cartPrice,600);
    },
    verify({merchant,assert}){assert.equal(merchant.items[0].selection.format,'Hardcover');}
});
