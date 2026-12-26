'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Shop = require('../models/Shop');
const { STUDIO_IDS, studioOptions, normalizeTheme, validateTheme, resolveEffectiveTheme,
    assertStoreBuilderUpdateAllowed, studioProductIds } = require('@scaleup/storefront-theme');
const { resolvePrebuiltTheme, getPrebuiltThemes } = require('@scaleup/storefront-theme/prebuilt');

const persisted = theme => JSON.parse(JSON.stringify(Shop.hydrate({ theme }).theme));
const productId = 'a12345678901234567890123';
const options = {
    forma:{grid:false}, chapter:{compact:false}, boxly:{questions:false}, pitstop:{diagram:false}, jora:{tray:false},
    'express-market': { aisles:false, quickAdd:false },
    'nordic-living': { points:[{ slideId:'room',x:0,y:1,productId }], materials:'Linen' },
    'brutalist-streetwear': { ticker:'Campaign',sizeGuide:'M / L' },
    'neon-gaming': { layout:'list',compare:false },
    'single-product': { productId,benefits:'Portability' }
};

test('studio inventory survives preset retirement and Atelier remains hidden', () => {
    assert.equal(getPrebuiltThemes().length,16);
    assert.equal(getPrebuiltThemes({includeHidden:true}).length,17);
    assert.deepEqual(getPrebuiltThemes().filter(t=>t.presentation.presentationVariant).map(t=>t.id),Object.keys(options));
});
for (const [index,id] of STUDIO_IDS.entries()) {
    test(id+' preserves its design and shopping settings across persistence and isolates public output', () => {
        const current=resolvePrebuiltTheme({presetId:id});
        current.studio={ [id]:studioOptions(id,{...options[id],phone:'expanded'}) };
        current.typography.headingWeight='600';
        current.colors.brand.primary='#644128';
        const target=STUDIO_IDS[(index+1)%STUDIO_IDS.length];
        const next=resolvePrebuiltTheme({presetId:target,currentTheme:persisted(current)});
        const publicNext=resolveEffectiveTheme(next,{planAccess:{storeBuilderAccess:'full'}});
        assert.deepEqual(Object.keys(publicNext.studio),[target]);
        assert.equal(publicNext.studio[target].design,undefined);
        assert.notEqual(next.colors.brand.primary,current.colors.brand.primary);
        const restored=persisted(resolvePrebuiltTheme({presetId:id,currentTheme:persisted(next)}));
        assert.equal(restored.typography.headingWeight,'600');
        assert.equal(restored.colors.brand.primary,'#644128');
        assert.deepEqual(resolveEffectiveTheme(restored).studio[id],current.studio[id]);
        for (const access of ['limited','none']) {
            const planAccess={storeBuilderAccess:access};
            assert.throws(()=>assertStoreBuilderUpdateAllowed({currentTheme:{},incomingTheme:current,planAccess}),e=>e.statusCode===403);
            assert.throws(()=>assertStoreBuilderUpdateAllowed({currentTheme:current,incomingTheme:{studio:{}},planAccess}),e=>e.statusCode===403);
            const projected=resolveEffectiveTheme(restored,{planAccess});
            assert.equal(projected.presentationVariant,undefined);
            assert.equal(projected.studio,undefined);
        }
    });
}
test('room hotspot and featured product references are bounded and normalized',()=>{
    const good=options['nordic-living'].points[0];
    for(const point of [{x:-1},{y:1.01},{x:'1'},{x:NaN},{slideId:''},{productId:'x'}]){
        const input={studio:{'nordic-living':{points:[{...good,...point}]}}};
        assert.equal(validateTheme(input).valid,false);
        assert.deepEqual(normalizeTheme(input).studio['nordic-living'].points,[]);
    }
    assert.equal(validateTheme({studio:{'nordic-living':{points:Array(21).fill(good)}}}).valid,false);
    assert.equal(validateTheme({studio:{'single-product':{productId:'invalid'}}}).valid,false);
    assert.equal(validateTheme({studio:{'neon-gaming':{compare:'true'}}}).valid,false);
    assert.equal(validateTheme({studio:{'express-market':{phone:'broken'}}}).valid,false);
    assert.deepEqual(studioProductIds({studio:options,presentationVariant:'express-market'}),[]);
    assert.deepEqual(studioProductIds({studio:options,presentationVariant:'single-product'}),[productId]);
    assert.deepEqual(studioProductIds({studio:options},true),[productId]);
});
