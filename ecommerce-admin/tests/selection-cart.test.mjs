import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSelection, checkSelection, requestLine, validateEdit, withoutCartEntry } from '../../ecommerce-storefront/src/context/selectionCart.mjs';
import { checkoutCartKey, checkoutOutcome } from '../../ecommerce-storefront/src/app/[subdomain]/checkout/checkoutRecovery.mjs';

const product = {_id:'p', title:'Bangle', variants:[{_id:'v', stock:9, pricing:{price:250}}]};
const ordinary = {_id:'p', title:'Bangle', variantId:'v', cartItemId:'p:v', quantity:1};
const leg = (groupId, role, extra={}) => ({
    product, variantId:'v', quantity:1, selection: {kind:'jora', recordId:'holud', groupId, role, ...extra},
});

test('selection identity survives reload and group replacement without affecting another copy of the SKU', () => {
    const initial = prepareSelection([ordinary], [leg('look-1','base'), leg('look-1','gift')], 'rev1');
    const all = prepareSelection(initial, [leg('look-2','base')], 'rev2');
    assert.equal(new Set(all.map(item => item.cartItemId)).size,4);
    const after = prepareSelection(JSON.parse(JSON.stringify(all)), [leg('look-1','base')], 'rev3');
    assert.deepEqual([after[0],after[2]], JSON.parse(JSON.stringify([ordinary, all[3]])));
    assert.equal(after[1].selectionRevision, 'rev3');
    assert.equal(after.length,3);
    assert.deepEqual(withoutCartEntry(all, all[1].cartItemId), [ordinary,all[3]]);
    assert.deepEqual(withoutCartEntry(all, ordinary.cartItemId), all.slice(1));
    assert.deepEqual(withoutCartEntry(all,'p'),all.slice(1));
    assert.throws(() => prepareSelection([], [leg('a','base'), leg('b','gift')], 'rev4'));
    assert.throws(() => prepareSelection([], [{...leg('a','base'), variantId:'wrong'}], 'rev4'));
});

test('a rejected or partial stock check preserves the previous selection and identifies the failing line', async () => {
    const rows = prepareSelection([ordinary], [leg('look','base')], 'revision');
    const before = structuredClone(rows);
    const stock = {post: async () => { throw {response:{data:{index:1,error:'Out of stock'}}}; }};
    await assert.rejects(checkSelection(stock, 'shop', rows), /Bangle.*Out of stock/);
    await assert.rejects(checkSelection({post:async () => ({data:{data:[]}})}, 'shop', rows), /every item/);
    assert.deepEqual(rows,before);
});

test('server prices replace the estimate and never replace private input with display metadata', async () => {
    const input = leg('box-1','box',{kind:'boxly',message:'শুভ জন্মদিন'});
    const rows = prepareSelection([ordinary],[input],'revision');
    const api = {post: async (url, {items}) => {
        assert.equal(url,'/storefront/first/selections/check');
        assert.deepEqual(items,[{productId:'p',variantId:'v',quantity:1}, {...requestLine(ordinary),selection:input.selection}]);
        return {data:{data:[{...items[0],price:225}, {...items[1],price:84.25,selection:{
            groupId:'box-1',kind:'boxly',role:'box',name:'Three slots'
        }}]}};
    }};
    const verified = await checkSelection(api, 'first', rows);
    assert.equal(verified[1].cartPrice,84.25);
    assert.equal(verified[1].selectionInfo.name,'Three slots');
    assert.deepEqual(requestLine(verified[1]).selection,input.selection);
    assert.equal(verified[0].cartPrice,225);
    assert.equal(checkoutCartKey(verified).includes(input.selection.message),false);
});

test('renewing one expired proof retains the other for repair and still checks the full cart at checkout', async () => {
    const custom = group => leg(group,'design',{kind:'forma'});
    const previous = prepareSelection(prepareSelection([], [custom('first')], '1'), [custom('second')], '2');
    const api = {post: async (_, {items}) => {
        const index = items.findIndex(row => row.selection.groupId === 'first');
        if (index >= 0) throw {response:{data:{index,code:'DESIGN_EXPIRED',error:'Review the design'}}};
        return {data:{data:items.map(row => ({...row,price:120}))}};
    }};
    const {next,warning} = await validateEdit(api,'shop',previous,[custom('second')],'3');
    assert.match(warning,/Review the design/);
    assert.deepEqual(next[0],previous[0]);
    assert.equal(next[1].selectionRevision,'3');
    await assert.rejects(checkSelection(api,'shop',next), /Review the design/);
    await assert.rejects(validateEdit(api,'shop',previous,[custom('first')],'3'), /Review the design/);
});

test('repairing one of two boxes with a withdrawn gift preserves its position and both private messages', async () => {
    const box = (id,text) => [leg(id,'box',{kind:'boxly',message:text}),leg(id,'gift',{kind:'boxly'})];
    const previous = prepareSelection(prepareSelection([ordinary], box('one','শুভ জন্মদিন'),'1'), box('two','With love'),'2');
    const api = {post: async (_, {items}) => {
        const index = items.findIndex(row => row.selection?.groupId === 'two' && row.selection.role === 'gift');
        if (index >= 0) throw {response:{data:{index,code:'INSUFFICIENT_STOCK',error:'Choose another gift'}}};
        return {data:{data:items.map(row=>({...row,price:99}))}};
    }};
    const replacement = box('one','শুভ জন্মদিন');
    replacement[1].product = {...product,_id:'alternative'};
    const {next,warning} = await validateEdit(api,'shop',previous,replacement,'3');
    assert.match(warning,/Choose another gift/);
    assert.deepEqual(next.filter(line=>line.selection?.role==='box').map(line=>line.selection.message),
        ['শুভ জন্মদিন','With love']);
    assert.equal(next[2]._id,'alternative');
    assert.deepEqual(next.slice(3),previous.slice(3));
    assert.deepEqual(next[0],ordinary);
    await assert.rejects(checkSelection(api,'shop',next),/Choose another gift/);
});

test('two custom designs stay distinct and recovery includes only a non-sensitive edit revision', () => {
    const design = id => ({...leg(id,'design',{kind:'forma',design:{text:'আমার ঢাকা'},proof:'private-token'}),
        previews:[{side:'front',src:'data:image/png;base64,AQ=='}]});
    const one = prepareSelection([], [design('a')], 'revision-1');
    const two = prepareSelection(one, [design('b')], 'revision-2');
    const next = prepareSelection(two, [design('a')], 'revision-3');
    assert.equal(two.length,2);
    assert.deepEqual(next[1],two[1]);
    assert.equal(next[0].selection.groupId,'a');
    assert.equal(next[0].selectionRevision,'revision-3');
    assert.notEqual(checkoutCartKey(next),checkoutCartKey(two));
    assert.doesNotMatch(checkoutCartKey(next),/private-token|আমার ঢাকা|image\/png/);
    assert.equal('previews' in requestLine(next[0]),false);
    assert.equal(checkoutOutcome({status:409,data:{code:'DESIGN_EXPIRED'}},false).state,'review');
    assert.equal(checkoutOutcome({status:409,data:{code:'DESIGN_EXPIRED'}},true).state,'pending');
    assert.equal(checkoutOutcome({status:403,data:{code:'SELECTION_RESTRICTED'}},false).state,'review');
});
