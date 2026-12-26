'use strict';
const {createLaunchSafetyContext}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {openBrowser}=require('./helpers/isolatedBrowser.cjs');
require('./journeyHarness.cjs')({
    async open(fixture){
        const ctx=await createLaunchSafetyContext(fixture);
        const browser=await openBrowser(fixture,ctx);
        return {ctx,browser};
    },
    id:'pitstop', name:'APEX / PARTS',title:'Find your parts',subtitle:'Choose a vehicle', catalog:'Parts index',
    group:'Brakes|Engine|Body|Drive',names:'Brake rotor|Brake pads|Oil filter|Mirror kit|Spark plug|Drive chain|Rear shock|Sport tire',
    groups:[0,0,1,2,1,3,3,3],prices:[3200,850,650,990,450,2400,4200,5800],
    variants:{0:['Finish','Black','Silver']},specs:{0:[{title:'Diameter',value:'260 mm'}]},
    setup:ids=>({vehicles:[
        {id:'nk',make:'CFMOTO',model:'300NK',year:'2024',trim:'Standard',alias:'NK300'},
        {id:'rs',make:'City',model:'R150',year:'2025',trim:'Sport',alias:''},
        {id:'prev',make:'CFMOTO',model:'300NK',year:'2023',trim:'Tour',alias:'NK300'}],
        records:ids.map((productId,i)=>({
            id:'part'+i,productId,number:'AP-'+(2004+i),assembly:['Brakes','Brakes','Engine','Body','Engine','Drive','Drive','Drive'][i],
            x:[.67,.67,.48,.61,.48,.32,.32,.32][i],y:[.68,.68,.54,.18,.54,.67,.67,.67][i],related:i?[]:[ids[1]],
            fits:i<2?['nk']:[],excludes:i===2?['nk']:i<2?['prev']:[],universal:i===3,notes:'Demo fitment only'
        })).filter((_,i)=>i!==4)}),
    action:'2024 300NK · Brakes assembly',
    async interact({page,cart,snap,assert,to,activate}){
        const b=name=>page.getByRole('button',{name,exact:true}).first();
        await b('Choose vehicle ＋').click();
        await page.getByPlaceholder('Find a vehicle').fill('NK300');
        await b('+ CFMOTO 300NK 2024 Standard').click();
        await b('Confirmed fit · 2').waitFor();
        await b('Incompatible · 1').waitFor();
        await b('Unverified · 4').waitFor();
        await b('Universal · 1').waitFor();
        await b('Show Brakes').click();
        await b('Incompatible · 0').waitFor();
        const [filtered]=await Promise.all([
            page.waitForResponse(res=>{
                const url=new URL(res.url());
                return url.pathname.endsWith('/products') && url.searchParams.get('fit')==='confirmed'
                    && url.searchParams.get('vehicleId')==='nk' && url.searchParams.get('assembly')==='Brakes';
            }),
            b('Confirmed fit · 2').click()
        ]);
        assert.equal(filtered.status(),200);
        assert.equal((await filtered.json()).pagination.totalItems,2);
        await b('Confirmed fit · 2').waitFor();
        assert.equal(await page.locator('#products .ps-row').count(),2);
        assert.equal(await page.getByLabel('Search catalog').count(),1);
        await page.getByLabel('Find part or SKU').fill('AP-2004');
        await b('Confirmed fit · 1').waitFor();
        assert.equal(await page.locator('#products .ps-row').count(),1);
        await page.locator('.ps-row select').selectOption({label:'Silver'});
        await activate(b('Add part'));
        await page.locator('.journey-saved').waitFor();
        await snap();
        await b('Change vehicle ＋').click();
        await b('+ City R150 2025 Sport').click();
        await page.getByText(/Earlier parts/).waitFor();
        assert.equal((await cart())[0].selection.vehicleId,'nk');
        await to('/products/item-4','.su-detail');
        await b('Add to cart').waitFor();
        await b('City R150 2025 Sport ▾').click();
        await b('+ CFMOTO 300NK 2023 Tour').click();
        await to('/products/item-0','.su-detail');
        await b('CFMOTO 300NK 2023 Tour ▾').waitFor();
        assert.ok(await b('Incompatible').isDisabled());
        await b('CFMOTO 300NK 2023 Tour ▾').click();
        await b('City R150 2025 Sport').click();
        await b('City R150 2025 Sport ▾').waitFor();
        assert.equal((await cart())[0].selection.vehicleId,'nk');
    },
    verify({merchant,assert}){assert.equal(merchant.items[0].selection.status,'confirmed');assert.equal(merchant.items[0].selection.vehicleId,'nk');}
});
