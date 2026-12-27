'use strict';
const test=require('node:test');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {browserFixture,openBrowser,browserReportRoot}=require('./helpers/isolatedBrowser.cjs');
const {createLaunchSafetyContext,Shop}=require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const {resolvePrebuiltTheme}=require('@scaleup/storefront-theme/prebuilt');
function observe() {
    const values={lcp:0,cls:0,maxEvent:0};
    window.metrics=values;
    for(const type of ['largest-contentful-paint','layout-shift','event']){
        if(!PerformanceObserver.supportedEntryTypes.includes(type))continue;
        new PerformanceObserver(list=>{
            for(const e of list.getEntries()){
                if(type==='largest-contentful-paint')values.lcp=Math.round(e.startTime);
                if(type==='layout-shift' && !e.hadRecentInput){
                    values.cls+=e.value;
                    if(e.value>.01) values.shift={time:Math.round(e.startTime),sources:(e.sources||[]).map(source=>({
                        node:source.node?.tagName, classes:source.node?.className?.toString().slice(0,130),
                        before:[source.previousRect.y,source.previousRect.height],after:[source.currentRect.y,source.currentRect.height]
                    }))};
                }
                if(type==='event' && e.interactionId)values.maxEvent=Math.max(e.duration,values.maxEvent);
            }
        }).observe({type,buffered:true,durationThreshold:16});
    }
}


// Run against each built checkout with identical synthetic inputs and an empty browser cache.
test('ordinary storefront resource control',async t=>{
    const fixture=await browserFixture(t,{admin:false,storefront:true});
    const ctx=await createLaunchSafetyContext(fixture);
    const shop=ctx.data.shops.shopA;
    const theme=resolvePrebuiltTheme({presetId:'modern-general'});
    theme.hero.title='Studio control';
    theme.homepageSections=[];
    await Shop.updateOne({_id:shop._id},{$set:{theme}});
    const browser=await openBrowser(fixture,ctx);
    const runs=[];
    for (const width of [390,1440]) for(let repeat=0;repeat<3;repeat++){
        const context=await browser.newContext({viewport:{width,height:width===390?844:900}});
        await context.addInitScript(observe);
        const page=await context.newPage();
        const scripts=[];
        page.on('response',r=>{if(r.request().resourceType()==='script')scripts.push(r);});
        await page.goto(fixture.storefrontOrigin);
        await page.locator('#products').first().waitFor();
        await page.waitForTimeout(1400);
        const sample=await page.evaluate(()=>({width:innerWidth,...window.metrics,resources:performance.getEntriesByType('resource').length}));
        sample.jsBytes=0;
        sample.editorFetched=false;
        for(const script of scripts) {
            const data=await script.body();
            sample.jsBytes+=data.length;
            if(data.includes('Approve and update design')||data.includes('fm-inspector'))sample.editorFetched=true;
        }
        runs.push(sample);
        assert.equal(sample.editorFetched,false);
        await context.close();
    }
    const output=path.join(browserReportRoot(),'journeys');
    fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(output,'control.json'),JSON.stringify(runs,null,2));
});
