'use strict';
const {createLaunchSafetyContext}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {openBrowser}=require('./helpers/isolatedBrowser.cjs');
require('./journeyHarness.cjs')({
    async open(fixture){
        const ctx=await createLaunchSafetyContext(fixture);
        const browser=await openBrowser(fixture,ctx);
        return {ctx,browser};
    },
    id:'jora', name:'রূপকথা',title:'Marigold silk',subtitle:'Golden threads for Holud', catalog:'The boutique',
    group:'Sarees|Jewellery|Flowers',names:'Marigold saree|Jhumka drops|Chikon Golap Bala|Mota Golap Bala|Lotus necklace|Garnet silk|Jasmine garland|Gold ring',
    groups:[0,1,1,1,1,0,2,1],prices:[4200,850,1500,2100,3100,5900,400,2800],
    variants:{0:['Length','5 m','6 m'],2:['Size','2.4','2.6'],3:['Size','2.4','2.6']},
    specs:{2:[{title:'Band',value:'5 mm'},{title:'Finish',value:'Polished'}],3:[{title:'Band',value:'12 mm'},{title:'Finish',value:'Etched'}]},
    setup:ids=>({records:['Holud','Wedding','Eid','Anniversary'].map((occasion,i)=>({id:'look'+i,name:['Marigold silk','Garnet & gold','Silk and jasmine','Lotus gold'][i],occasion,photo:'',
        slots:['Saree','Earrings','Bangles'].map((name,j)=>({id:'piece'+j,name,required:j===0,productIds:j===2?[ids[2],ids[3]]:[ids[j|| (i%2?5:0)]],variantIds:[]}))}))}),
    action:'Saree and selected bangle, earrings removed',
    async interact({page,products,cart,snap,Product,assert,activate}){
        const slot=page.locator('[aria-label="Bangles"]');
        await slot.getByText('Compare two',{exact:false}).click();
        await page.getByText('12 mm').waitFor();
        await page.keyboard.press('Escape');
        await slot.getByText('Mota Golap Bala').click();
        await slot.locator('select').selectOption({label:'2.6'});
        await page.locator('[aria-label="Earrings"]').getByText('Remove').click();
        await page.locator('.jo-total strong').getByText(/6,?825/).waitFor();
        const active=status=>Product.collection.updateOne({_id:products[3]._id},{$set:{'variants.1.isActive':status}});
        await active(false);
        await activate(page.locator('.jo-total .su-buy'));
        await page.locator('.journey-error').waitFor();
        assert.equal((await cart()).length,0);
        await active(true);
        await activate(page.locator('.jo-total .su-buy'));
        await page.locator('.journey-saved').waitFor();
        await page.locator('.jo-total [aria-expanded]').click();
        await snap();
        assert.equal((await cart())[1].variantId,String(products[3].variants[1]._id));
    },
    verify({merchant,assert}){assert.equal(merchant.items.length,2);assert.equal(merchant.items[1].selection.roleName,'Bangles');}
});
