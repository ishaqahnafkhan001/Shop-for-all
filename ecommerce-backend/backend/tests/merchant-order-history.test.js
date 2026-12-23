const test = require('node:test');
const assert = require('node:assert/strict');
const { statusEvent, mergeStatusHistory, appendStatus } = require('../services/orders/orderStatusService');

test('merchant timeline retains only actual chronological changes plus existing events', () => {
    const log = (before, after, ms) => ({
        before:{status:before}, after:{status:after,customerNotified:true}, createdAt:new Date(ms),
        actor:{email:'secret@example.com'}, metadata:{private:true}
    });
    const stored = [{type:'order.cancelled', createdAt:new Date(25)}];
    const first=log('Pending','Confirmed',10);
    const rows=mergeStatusHistory(stored,[log('Confirmed','Processing',20), first, first,
        log('Confirmed','Confirmed',11),log('Pending','other',13),log('Confirmed','Processing',NaN)]);
    assert.deepEqual(rows.map(x=>x.createdAt.getTime()),[10,20,25]);
    assert.equal(rows[0].message,'Pending → Confirmed');
    assert.deepEqual(Object.keys(rows[0]).sort(),['actorType','createdAt','message','type']);
    assert.equal(stored.length,1);
    assert.deepEqual(mergeStatusHistory([],[]),[]);
});
test('atomic event and activity record of the same transition do not duplicate or hide older changes', () => {
    assert.equal(appendStatus('Processing','Processing'),undefined);
    const at=new Date(30);
    const stored=statusEvent('Processing','Shipped',at);
    const records=[{before:{status:'Processing'},after:{status:'Shipped'},createdAt:new Date(45)},
        {before:{status:'Confirmed'},after:{status:'Processing'},createdAt:new Date(20)}];
    assert.deepEqual(mergeStatusHistory([stored],records).map(x=>x.createdAt.getTime()),[20,30]);
    assert.deepEqual(appendStatus('Processing','Shipped').$concatArrays[0],{$ifNull:['$timeline',[]]});
});
