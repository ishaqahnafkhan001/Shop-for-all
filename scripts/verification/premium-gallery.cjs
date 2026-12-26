'use strict';
// Package evidence only after a successful run. No network, browser, or DB access.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {getPrebuiltTheme}=require('../../packages/storefront-theme/prebuilt.cjs');
const {STUDIO_IDS}=require('../../packages/storefront-theme/index.cjs');
const sharp=require('../../ecommerce-storefront/node_modules/sharp');
const root=path.resolve(__dirname,'../../reports/premium');
const pages=['home','collection','product','cart','checkout','builder'];
const summaries=[
    'Fill a basket across aisles. Compare unit prices where merchants supply them, switch between rows and shelves, and adjust quantities without leaving the catalog.',
    'Explore a room. Inspect a piece in place, return to the same scene, and browse the collection in a two-column gallery.',
    'Browse a drop in mixed-size tiles. Pick an available size directly on desktop or open a size sheet on a phone.',
    'Inspect technical details and compare up to three products. The table flags different values and identifies missing specifications.',
    'Pick a variant, change quantity and explore the product story. The fixed purchase bar carries that choice through to checkout.'
];

async function generate(){
    const unique=new Set();
    const entries=[];
    for(const [index,id] of STUDIO_IDS.entries()){
        const report=JSON.parse(fs.readFileSync(path.join(root,id+'.json'),'utf8'));
        assert.ok(!report.failure && !report.errors.length && report.checks.includes('customize, save, switch and reload'),id);
        assert.equal(report.views.length,12);
        const files={};
        for(const width of [1440,390]){
            assert.ok(report.checks.includes('Builder canvas '+width));
            for(const view of pages){
                const file=id+'-'+width+'-'+view+'.jpg';
                assert.ok(report.views.includes(file));
                const input=fs.readFileSync(path.join(root,file));
                const hash=createHash('sha256').update(input).digest('hex');
                assert.ok(!unique.has(hash),'Duplicate capture '+file);
                unique.add(hash);
                const info=await sharp(input).metadata();
                const actual=view==='builder'?width+76:width;
                assert.equal(info.width,actual,file);
                assert.ok(info.height>=800,file);
                files[width+view]={file,width:info.width,height:info.height,hash};
            }
        }
        entries.push({...report,files,name:getPrebuiltTheme(id).name,summary:summaries[index]});
    }
    const html=fs.readFileSync(path.join(__dirname,'premium-gallery.html'),'utf8')
        .replace('/*EVIDENCE*/[]',()=>JSON.stringify(entries).replaceAll('<','\\u003c'));
    fs.writeFileSync(path.join(root,'index.html'),html);
    console.log(unique.size+' distinct browser captures, widths verified.');
}
generate().catch(e=>{console.error(e);process.exitCode=1;});
