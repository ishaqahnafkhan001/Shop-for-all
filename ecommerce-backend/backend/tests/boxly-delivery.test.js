'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { checkRecords, windowLabel, windowRef, windowStart } = require('@scaleup/storefront-theme/journeys');
const { studioOptions, validateTheme, resolveEffectiveTheme } = require('@scaleup/storefront-theme');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');
const { availability, liveWindows, resolveDelivery } = require('../services/checkout/boxDelivery');

const window = {id:'lunch',date:'2032-02-29',start:'12:00',end:'14:00',boxes:3};
const invalid = windows => {
    const errors = [];
    checkRecords('boxly',{windows},errors);
    return errors.length>0;
};
test('optional delivery configuration persists through theme resolution and rejects malformed intervals', () => {
    assert.equal(invalid(undefined),false);
    const theme = resolvePrebuiltTheme({presetId:'boxly'});
    theme.studio = {boxly:studioOptions('boxly',{windows:[window]})};
    assert.equal(validateTheme(theme).valid,true);
    const actual=resolveEffectiveTheme(theme,{planAccess:{storeBuilderAccess:'full'}});
    assert.deepEqual(actual.studio.boxly.windows,[window]);
    for(const change of [{date:'2031-02-29'},{date:'2029-12-44'},{start:'12:60'},{end:'24:00'},
        {start:'14:00'},{start:'16:00'},{boxes:0},{boxes:1.1},{boxes:501}]) {
        assert.ok(invalid([{...window,...change}]),JSON.stringify(change));
    }
    assert.ok(invalid([window,{...window,id:'next',start:'13:59',end:'15:00'}]));
    assert.ok(!invalid([window,{...window,id:'next',start:'14:00',end:'15:00'}]));
});

test('the time boundary is the scheduled start in Dhaka, independent of host timezone', async () => {
    const cutoff = Date.parse('2032-02-29T06:00:00Z');
    assert.equal(windowStart(window),cutoff);
    assert.deepEqual(liveWindows([window],cutoff-1),[window]);
    assert.deepEqual(liveWindows([window],cutoff),[]);
    assert.deepEqual(liveWindows(undefined),[]);
    const old={...window,date:'2020-02-29'};
    await assert.rejects(resolveDelivery({windows:[old],requests:[{ref:windowRef(old),index:3,details:{}}]}),
        err=>err.code==='BOX_WINDOW'&&err.selectionIndex===3);
});

test('confirmed boxes occupy overlapping windows even after a schedule is recreated', () => {
    const bookings = [ { _id:{...window,id:'prior',start:'11:30',end:'12:10'}, boxes:2 },
        { _id:{...window,id:'before',start:'11:00',end:'12:00'}, boxes:9 },
        { _id:{...window,id:'other',date:'2032-02-28'}, boxes:9 } ];
    assert.deepEqual(availability([window],bookings),[{ref:windowRef(window),label:windowLabel(window),remaining:1}]);
    assert.equal(availability([{...window,boxes:1}],bookings)[0].remaining,0);
    assert.notEqual(windowRef(window),windowRef({...window,end:'15:00'}));
});
