'use strict';
// Run after journeys-gallery.cjs. This test opens the portable output directly
// and permits only files in that directory. No application server is needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath, pathToFileURL} = require('node:url');
const {chromium} = require(process.env.SFA_TEST_PLAYWRIGHT_MODULE || './browser/node_modules/playwright');

async function review() {
    const root = path.resolve(process.argv[2] || path.join(__dirname, '../../reports/journeys'));
    const registry=require('../../packages/storefront-theme/prebuilt.cjs').getPrebuiltThemes();
    const ids=registry.map(t=>t.id).sort();
    const names=registry.map(t=>t.name).sort();
    const files=new Set(), hashes=new Set();
    const {createHash}=require('node:crypto');
    assert.equal(ids.length,16);
    const pages={home:'Homepage',collection:'Collection',product:'Product',signature:'Signature',
        cart:'Cart',checkout:'Checkout',builder:'Store Builder'};
    for (const [name,size] of [['manifest',224],['structure',16]]) {
        const rows=JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8'));
        assert.equal(rows.length,size);
        assert.deepEqual([...new Set(rows.map(r=>r.theme))].sort(),ids);
        for(const row of rows){
            assert.equal(path.basename(row.file),row.file);
            const hash=createHash('sha256').update(fs.readFileSync(path.join(root,row.file))).digest('hex');
            assert.equal(hash,row.sha256,row.file);
            hashes.add(hash);files.add(row.file);
        }
    }
    assert.equal(files.size,240);
    assert.equal(hashes.size,240);
    const url=pathToFileURL(path.join(root,'index.html')).href;
    assert.doesNotMatch(fs.readFileSync(path.join(root,'index.html'),'utf8'),/Atelier[- ]Editorial|Modern[- ]Fashion|(?:Minimal|Luxury)[- ]Jewellery/i);
    const browser = await chromium.launch({
        headless:true,
        ...(process.env.SFA_TEST_CHROME ? {executablePath:process.env.SFA_TEST_CHROME} : {channel:'chrome'})
    });
    try {
        const page = await browser.newPage({viewport:{width:1440,height:970},serviceWorkers:'block'});
        const errors = [];
        page.setDefaultTimeout(8000);
        page.on('pageerror',e=>errors.push(e.message));
        await page.route('**/*',route=>{
            const url = new URL(route.request().url());
            if (url.protocol === 'file:' && !url.host && path.dirname(fileURLToPath(url)) === root) {
                return route.continue();
            }
            errors.push('Non-local gallery asset');
            return route.abort();
        });
        await page.goto(url);
        const click=name=>page.getByRole('button',{name,exact:true}).click();
        const panels=page.locator('#panels article');
        const displayed=()=>panels.evaluateAll(list=>list.map(a=>a.dataset.theme));
        const decoded=new Set();
        async function inspect(count,view,width) {
            assert.equal(await panels.count(),count);
            // Visit every row so offscreen images use the normal lazy loader.
            for(let i=0;i<count;i+=2)await panels.nth(i).locator('img').scrollIntoViewIfNeeded();
            const loaded=await panels.evaluateAll((list,{view,width})=>Promise.all(list.map(async a=>{
                const img=a.querySelector('img');
                await img.decode();
                const expected=a.dataset.theme+'-'+(view==='structure'?'structure':width+'-'+view)+'.jpg';
                if (img.getAttribute('src')!==expected || img.naturalWidth!==+img.getAttribute('width') ||
                    img.naturalHeight!==+img.getAttribute('height'))throw Error(img.src);
                return expected;
            })),{view,width});
            loaded.forEach(name=>decoded.add(name));
        }
        const fit=async()=>{
            const issues=await page.evaluate(()=>{
                const nodes=[...document.querySelectorAll('article,header,#bar,#options')];
                return [document.documentElement.scrollWidth-innerWidth,...nodes.map(n=>n.scrollWidth-n.clientWidth)].filter(n=>n>1);
            });
            assert.deepEqual(issues,[]);
        };
        const sideBySide=async()=>{
            const [a,b]=await page.locator('.screen').evaluateAll(nodes=>nodes.slice(0,2).map(n=>n.getBoundingClientRect().toJSON()));
            assert(a.right<=b.left && Math.abs(a.y-b.y)<1 && a.width>0 && b.width>0,'Screens must sit next to each other');
        };
        assert.deepEqual((await displayed()).sort(),ids);
        assert.deepEqual((await page.locator('article h2').allTextContents()).sort(),names);
        for(const [device,width] of [['Desktop · 1440',1440],['Mobile · 390',390]]){
            await click(device);
            for(const [view,title] of Object.entries(pages)){
                await click(title);
                await inspect(ids.length,view,width);
                await fit();
            }
        }
        assert.equal(decoded.size,224);
        await click('Structure review');
        await inspect(16,'structure',1440);
        assert.deepEqual(decoded,files);
        await click('Homepage');
        await click('Select JORA for comparison');
        await click('Select PITSTOP for comparison');
        await click('Compare');
        await inspect(2,'home',390);
        await sideBySide();
        assert.deepEqual(await displayed(),['jora','pitstop']);
        for(const label of ['Left theme','Right theme']){
            assert.deepEqual((await page.getByLabel(label).locator('option').allTextContents()).sort(),names);
        }
        for (const [index,top] of [[0,730],[1,1220]]){
            await page.locator('.screen').nth(index).evaluate((el,y)=>{el.scrollTop=y;},top);
            await page.waitForFunction(()=>{
                const [a,b]=[...document.querySelectorAll('.screen')].map(el=>el.scrollTop/(el.scrollHeight-el.clientHeight));
                return a>0&&Math.abs(a-b)<.002;
            });
        }
        await click('Sync scrolling');
        const offset=()=>page.locator('.screen').last().evaluate(n=>n.scrollTop);
        const before=await offset();
        await page.locator('.screen').first().evaluate(n=>{n.scrollTop=0;});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(await offset(),before);
        await click('Sync scrolling');
        await click('View full size · JORA');
        assert.equal(await page.locator('#original').getAttribute('href'),'jora-390-home.jpg');
        await click('Zoom in');
        assert.equal(await page.locator('#level').innerText(),'125%');
        await click('100%');
        assert.equal(await page.locator('#level').innerText(),'100%');
        await click('Next theme');
        assert.equal(await page.locator('#original').getAttribute('href'),'pitstop-390-home.jpg');
        await click('Previous theme');
        await click('Fit width');
        await page.keyboard.press('Escape');
        await page.locator('#zoom').waitFor({state:'hidden'});
        await page.locator('article details summary').first().click();
        assert.match(await page.locator('article details').first().innerText(),/including ৳80 delivery/);
        await click('Swap');
        assert.deepEqual(await displayed(),['pitstop','jora']);
        await page.getByLabel('Add theme to comparison').selectOption('soft-beauty');
        assert.deepEqual(await displayed(),['pitstop','jora','soft-beauty']);
        await click('Remove PITSTOP from comparison');
        await click('Product');
        await page.reload();
        await inspect(2,'product',390);
        assert.deepEqual(await displayed(),['jora','soft-beauty']);
        // Verify both selectors across the whole registry, including changes
        // made with the same device and shopping step still selected.
        for(let i=0;i<ids.length;i+=2){
            await page.getByLabel('Left theme').selectOption(ids[i]);
            await page.getByLabel('Right theme').selectOption(ids[i+1]);
            assert.deepEqual(await displayed(),[ids[i],ids[i+1]]);
            for(const [title,width] of [['Mobile · 390',390],['Desktop · 1440',1440]]){
                await click(title);
                await inspect(2,'product',width);
            }
        }
        await click('Single');
        await page.getByLabel('Theme',{exact:true}).selectOption('modern-general');
        await inspect(1,'product',1440);
        assert.deepEqual(await displayed(),['modern-general']);
        await click('All 16');
        await click('Clear');
        await click('Select Brutalist Streetwear for comparison');
        await click('Select Modern Electronics for comparison');
        for(const width of [1920,1440,1024,768,430,390,375,320]){
            await page.setViewportSize({width,height:844});
            await click('Compare');
            for(const title of ['Desktop · 1440','Mobile · 390']){
                await click(title);await fit();await sideBySide();
            }
            await click('All 16');
            await fit();await sideBySide();
        }
        await click('Compare');
        await click('Store Builder');
        await inspect(2,'builder',390);
        await click('View full size · Brutalist Streetwear');
        await click('Fit width');
        assert.equal(await page.locator('#viewer').evaluate(n=>n.scrollWidth-n.clientWidth),0);
        await click('Close viewer');
        await click('Structure review');
        await inspect(2,'structure',1440);
        await fit();
        assert.deepEqual(errors,[]);
        console.log('PASS · 16 visible themes, 224 desktop/mobile views, 16 grayscale studies, 240 unique hashes and browser decodes, side-by-side at 8 widths, selection, sync, zoom, keyboard dismissal and reload.');
    } finally {
        await browser.close();
    }
}
review().catch(error=>{ console.error(error); process.exitCode=1; });
