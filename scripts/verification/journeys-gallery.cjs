'use strict';
// Package only complete, measured runs. Browser captures and summaries are
// copied alongside the generated HTML so the gallery works without a server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const sharp = require('../../ecommerce-storefront/node_modules/sharp');

const root = path.resolve(__dirname, '../../reports/journeys');
const {getPrebuiltThemes} = require('../../packages/storefront-theme/prebuilt.cjs');
const {definitions} = require('../../packages/storefront-theme/journeys.cjs');
const visible = getPrebuiltThemes();
const journeys = new Set(Object.keys(definitions));
const descriptions = {
    'modern-general': ['General','A split campaign leads into collections and a balanced everyday catalog.'],
    'minimal-general': ['General','A quiet header and generous spacing give the three-column catalog room to breathe.'],
    'editorial-fashion': ['Fashion','Asymmetric collection photography and serif headlines set up a lookbook-style shopping flow.'],
    'soft-beauty': ['Beauty','Circular category shortcuts and tall product photographs lead shoppers through a beauty routine.'],
    'modern-electronics': ['Electronics','A compact campaign and dense catalog place more models and prices within view.'],
    'fresh-grocery': ['Grocery','Browse familiar aisles from a centered promotion, with stock and prices on compact cards.'],
    'express-market': ['Grocery','Build a basket across aisles, switch between rows and shelves and adjust quantities in place.'],
    'nordic-living': ['Interiors','Explore a room, inspect the furnishings and return to the same scene.'],
    'brutalist-streetwear': ['Streetwear','Browse a drop through mixed-size tiles and choose a size directly from the campaign.'],
    'neon-gaming': ['Gaming','Compare hardware side by side with specification differences highlighted.'],
    'single-product': ['Product story','Explore a single product story while keeping the selected variant and quantity in reach.'],
    jora: ['Fashion','Build a coordinated look. Swap accessories, compare pieces and order the chosen sizes.'],
    pitstop: ['Automotive','Select a vehicle and filter the parts catalog by fit and assembly.'],
    boxly: ['Gifting','Pack two independent gifts and select a delivery window for just one of them.'],
    chapter: ['Books','Find a book by author or ISBN. Read an approved sample and pick the edition.'],
    forma: ['Custom print','Position artwork on both sides of a product and approve a proof before ordering.']
};
const views = ['home','collection','product','signature','cart','checkout','builder'];
const widths = [1440,390];
const hashes = new Set();

async function inspect(file, expectedWidth) {
    const bytes = fs.readFileSync(path.join(root,file));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert(!hashes.has(sha256), 'Duplicate capture ' + file);
    hashes.add(sha256);
    const { format, width, height } = await sharp(bytes).metadata();
    assert.equal(format, 'jpeg', file);
    assert.equal(width, expectedWidth, file);
    assert(height >= 800, file);
    return {imageWidth:width,imageHeight:height,sha256};
}

// The original five order journeys have additional evidence. Keep their strict
// verification separate from the screenshot contract used by every preset.
function verifyJourney({report,theme,width,checked,orders,engineResults}) {
    const order = report.orders?.find(r => r.width === width);
    assert(order?.merchantView && order.trackingVerified && order.verifiedStock, 'Missing order verification for '+theme);
    assert.equal(order.storedTotal, order.total);
    assert.equal(order.customerTotal, order.total);
    assert.equal(order.total, order.lines.reduce((sum,l) => sum + l.price*l.quantity, order.delivery));
    assert.equal(order.groupCount, ['boxly','forma'].includes(theme) ? 2 : 1);
    assert.equal(order.submitInput, width===390 ? 'touch' : 'keyboard');
    const units = new Map();
    for (const row of order.lines) units.set(row.sku,(units.get(row.sku)||0)+row.quantity);
    for (const entry of order.inventory) {
        assert.equal(entry.before-entry.after,entry.ordered);
        assert.equal(entry.ordered,units.get(entry.sku));
        units.delete(entry.sku);
    }
    assert.equal(units.size,0,'Missing stock evidence');
    orders.push({theme,...order});
    const engines = [];
    for (const engine of ['chromium','firefox','webkit']) {
        const file = path.join(root,engine,theme+'.json');
        if (engine !== 'chromium' && !fs.existsSync(file)) continue;
        const run = engine === 'chromium' ? report : JSON.parse(fs.readFileSync(file,'utf8'));
        const sample = run.orders?.find(o=>o.width===width);
        const evidence = theme+' / '+engine+' / '+width;
        assert(run.id===theme && run.engine===engine && !run.failure && !run.errors.length,evidence);
        assert(run.views.length===14 && run.layout.length===9 && run.routes.length===36,evidence);
        assert([...run.layout,...run.routes].every(r=>!r.overflow && r.edge.length===0),evidence);
        assert(run.checks.includes('Builder canvas '+width) && run.checks.includes('customize, save, switch and reload'),evidence);
        assert.deepEqual(sample,order,'Cross-browser order mismatch for '+evidence);
        engines.push(engine);
        engineResults.push({theme,engine,width,checks:run.checks.filter(label=>label.endsWith(' '+width)),order:sample,
            responsive:[...run.layout,...run.routes].filter(row=>width===1440?row.width>=768 && row.width!==844:row.width<768 || row.width===844)});
    }
    const audit = {};
    for (const route of views.filter(v => v!=='builder')) {
        const entries=report.audit?.[width+'-'+route];
        assert(Array.isArray(entries), 'Missing shopper scan for '+theme+' '+width+' '+route);
        audit[route]=entries.length;
    }
    const pass = value => value ? 'PASS' : 'NOT TESTED';
    return {
        signature: pass(checked('signature')),
        checkout: pass(checked('COD, shipping and inventory') && order?.verifiedStock),
        fulfillment: pass(order?.merchantView),
        preview: pass(checked('Builder canvas')),
        switching: pass(report.checks.includes('customize, save, switch and reload')),
        engines, audit, total: order.total, delivery: order.delivery,
        units: order.lines.reduce((sum,l)=>sum+l.quantity,0),
        groups: order.groupCount,
        metrics: report.performance?.[width],
    };
}

function resultsFor(args) {
    const {theme,report,checked,width}=args;
    if (journeys.has(theme)) return verifyJourney(args);
    const result = {preview:'PASS'};
    if (checked('signature')) result.signature='PASS';
    if (checked('COD, shipping and inventory')) result.checkout='PASS';
    if (report.checks.includes('customize, save, switch and reload')) result.switching='PASS';
    if (report.performance?.[width]?.lcp) result.metrics=report.performance[width];
    return result;
}

async function generate() {
    const manifest = [], comparisons = [], orders = [], data = [], engineResults = [];
    // Only use the normal merchant catalog. Never discover themes from prior files.
    assert.equal(visible.length,16);
    assert.equal(new Set(visible.map(t=>t.id)).size,visible.length);
    for (const {id:theme,name,status} of visible) {
        assert.equal(status,'active',theme);
        const [category,summary] = descriptions[theme];
        const report = JSON.parse(fs.readFileSync(path.join(root,theme+'.json'),'utf8'));
        assert.equal(report.id,theme);
        assert(!report.failure && report.errors.length === 0, 'Incomplete test run for ' + theme);
        const captures=[...report.views,...(report.signatureViews||[])];
        assert.equal(captures.length,views.length*widths.length,theme);
        assert.equal(report.manifest.length,captures.length,theme);
        const files = {}, results = {};
        for (const width of widths) {
            const checked = step => report.checks.includes(step+' '+width);
            assert(checked('Builder canvas'), 'Unverified canvas width ' + theme + ' ' + width);
            results[width] = resultsFor({report,theme,width,checked,orders,engineResults});
            for (const view of views) {
                const file = theme+'-'+width+'-'+view+'.jpg';
                const entry = report.manifest.find(m => m.file === file);
                assert(captures.includes(file) && entry, file);
                if (entry.theme !== undefined) assert.equal(entry.theme,theme,file);
                assert.equal(entry.width,width,file);
                assert.equal(entry.view,view,file);
                assert(typeof entry.state === 'string' && entry.state.trim(), 'Missing selected state for ' + file);
                assert(/^\/(?!\/)[^?#]*$/.test(entry.route), 'Expected local pathname for ' + file);
                const surround = view==='builder' ? (journeys.has(theme)?380:76) : 0;
                const image = await inspect(file, width+surround);
                const capture = {file,theme,view,width,route:entry.route,state:entry.state,...image};
                manifest.push(capture);
                files[width+view] = capture;
            }
        }
        const file = theme+'-structure.jpg';
        const structure = {file,theme,width:1440,view:'structure',route:'/',
            state:'Grayscale with merchant branding hidden',...await inspect(file,1440)};
        assert.equal(structure.imageHeight,900,file);
        comparisons.push(structure);
        data.push({id:theme,name,category,summary,files,results,structure});
    }
    data.sort((a,b)=>a.name.localeCompare(b.name,'en'));
    assert.equal(orders.length,journeys.size*widths.length);
    assert.equal(manifest.length,visible.length*widths.length*views.length);
    assert.equal(hashes.size,manifest.length+visible.length);
    const html = fs.readFileSync(path.join(__dirname,'journeys-gallery.html'),'utf8')
        .replace('/*EVIDENCE*/[]', () => JSON.stringify(data).replaceAll('<','\\u003c'));
    fs.writeFileSync(path.join(root,'engines.json'),JSON.stringify(engineResults,null,2)+'\n');
    fs.writeFileSync(path.join(root,'manifest.json'), JSON.stringify(manifest,null,2)+'\n');
    fs.writeFileSync(path.join(root,'orders.json'), JSON.stringify(orders,null,2)+'\n');
    fs.writeFileSync(path.join(root,'structure.json'), JSON.stringify(comparisons,null,2)+'\n');
    fs.writeFileSync(path.join(root,'index.html'), html);
    console.log('Verified',manifest.length,'storefront and Builder screenshots and',comparisons.length,'grayscale comparisons.');
}
generate().catch(error => { console.error(error); process.exitCode = 1; });
