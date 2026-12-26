'use strict';
// Data definitions are shared by the Builder's record manager and the save boundary.
// Every referenced SKU is checked against the current shop by storeBuilderService.
const table = (label,fields,min=0,max=40) => ({label,fields,min,max});
const definitions = {
    forma:{
        options:{grid:true,featured:'',studioColor:'#2345be',defaultView:'front',proofInstructions:''},
        labels:{grid:'Alignment grid',featured:'Featured template name',studioColor:'Studio color',defaultView:'Default surface name',proofInstructions:'Proof instructions'},
        tables:{records:table('Print templates',{name:'text',productId:'product',variantIds:'variants',revision:'text',
            fonts:'fonts',colors:'colors',minDpi:[1,150,80,'integer'],maxKB:[1,500,500,'integer'],textOnly:'boolean',customOnly:'boolean',
            surfaces:table('Print surfaces',{name:'text',image:'photo',x:[0,1,.25],y:[0,1,.25],w:[.01,1,.5],h:[.01,1,.5],
                widthMM:[5,400,127],heightMM:[5,400,127],dpi:[72,300,300,'integer'],fee:[0,100000,0]},1,2)})}
    },
    chapter:{
        options:{compact:true,featured:'',order:'genre,author,language,publisher,series',paper:true},
        labels:{compact:'Compact covers',featured:'Featured author',order:'Shelf order (comma-separated genre, author, publisher, language, series)',paper:'Parchment reader'},
        tables:{records:table('Books',{productId:'product',author:'optional',profile:'optional',publisher:'optional',isbn:'optional',
            language:'optional',genre:'optional',series:'optional',position:[0,999,1,'integer'],sample:'sample',pages:'chapterPages',
            editions:table('Editions',{variantId:'variant',format:'text',edition:'text'},1,20)})}
    },
    boxly:{
        options:{questions:true,ribbon:true,opening:'',contentsLabel:'Fill the box'},
        labels:{questions:'Ask recipient and occasion',ribbon:'Ribbon on box preview',opening:'Opening question',contentsLabel:'Contents step label'},
        tables:{records:table('Gift boxes',{name:'text',productId:'product',variantId:'optionalVariant',capacity:[1,60,3,'integer'],
            items:table('Gift items',{productId:'product',units:[1,60,1,'integer'],limit:[1,60,1,'integer']},1),
            wraps:'optionalProducts',cards:'optionalProducts',messageLimit:[0,500,160,'integer']}),
            windows:table('Delivery windows',{date:'date',start:'time',end:'time',boxes:[1,500,10,'integer']})}
    },
    pitstop:{
        options:{compact:true,diagram:true,above:true,specs:true},
        labels:{compact:'Dense part rows',diagram:'Show assembly image',above:'Selector above diagram',specs:'Show key specifications'},
        tables:{vehicles:table('Garage vehicles',{make:'text',model:'text',year:'text',trim:'optional',alias:'optional'}),
            records:table('Parts',{productId:'product',number:'text',assembly:'text',x:[0,1,.5],y:[0,1,.5],universal:'boolean',
                fits:'vehicles',excludes:'vehicles',notes:'optional',related:'optionalProducts'})}
    },
    jora:{
        options:{portrait:true,featured:'',tray:true,comparison:true},
        labels:{portrait:'Portrait lookbook',featured:'Featured occasion',tray:'Expandable selection tray',comparison:'Compare pieces'},
        tables:{records:table('Looks',{name:'text',occasion:'text',photo:'photo',
            slots:table('Pieces in order',{name:'text',required:'boolean',productIds:'products',variantIds:'variants'},1,8)})}
    },
};
const key=v=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v);
const oid=v=>typeof v==='string' && /^[a-f0-9]{24}$/.test(v);
const list=(v,check)=>Array.isArray(v) && v.length<=48 && new Set(v).size===v.length && v.every(check);
// Bind the exact interval as well as its merchant ID. Editing a window in
// Builder must never silently change a delivery already chosen by a customer.
const windowRef = w => w.id+'@'+w.date+'/'+w.start+'-'+w.end;
const windowLabel = w => w.date+' · '+w.start+'–'+w.end+' (Dhaka)';
const windowStart = w => Date.parse(w.date+'T'+w.start+':00+06:00');
const overlaps = (a,b) => a.date===b.date && a.start<b.end && a.end>b.start;
function valid(field,v) {
    if(Array.isArray(field)) return typeof v==='number'&&Number.isFinite(v)&&v>=field[0]&&v<=field[1]&&
        (field[3]!=='integer'||Number.isInteger(v));
    switch(field) {
        case 'date':return typeof v==='string' && /^20\d{2}-\d{2}-\d{2}$/.test(v) &&
            Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
        case 'time':return typeof v==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
        case 'boolean': return typeof v==='boolean';
        case 'product':case 'variant':return oid(v);
        case 'optionalVariant':return !v || oid(v);
        case 'variants':return list(v,oid);
        case 'products':return list(v,oid) && v.length>0;
        case 'optionalProducts':return list(v,oid);
        case 'vehicles':return list(v,key);
        case 'fonts':return list(v,f=>['Noto Sans Bengali','Noto Serif Bengali'].includes(f))&&v.length>0;
        case 'colors':return list(v,f=>/^#[\da-f]{6}$/i.test(f))&&v.length>0;
        case 'photo':return !v || (typeof v==='string' && /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(v) && v.length<1000);
        case 'sample': return typeof v==='string' && v.length<=4500;
        case 'chapterPages':return v===undefined || (Array.isArray(v) && v.length<=4 &&
            new Set(v.map(p=>p?.id)).size===v.length && v.every(p=>oid(p?.id) &&
            Object.keys(p).length===2 && typeof p.alt==='string' && p.alt.trim() && p.alt.length<=1500));
        default:return typeof v==='string' && v.length<=350 && (field!=='text'||Boolean(v.trim()));
    }
}
function checkRecords(id,entry,errors){
    const def=definitions[id];
    const fail=(path,message='Check this record in the catalog manager.')=>errors.push({path:'studio.'+id+'.'+path,code:'INVALID_RECORD',message});
    function rows(t,data,path){
        if(!Array.isArray(data)||data.length<t.min||data.length>t.max) return fail(path);
        const ids=new Set();
        for (const [i,row] of data.entries()){
            const location=path+'.'+i;
            if(!key(row?.id)||ids.has(row.id)) { fail(location); continue; }
            ids.add(row.id);
            for(const name of Object.keys(row)) if(name!=='id'&&!Object.hasOwn(t.fields,name)) fail(location+'.'+name);
            for(const [name,type] of Object.entries(t.fields)){
                if(type.fields) rows(type,row[name],location+'.'+name);
                else if(!valid(type,row[name])) fail(location+'.'+name,'Check '+t.label+' / '+name+' in record '+(i+1)+'.');
            }
        }
    }
    for(const [k,t] of Object.entries(def.tables))rows(t,entry[k]??[],k);
    if(errors.length)return;
    const records=entry.records||[];
    if (id==='boxly') for (const [i,slot] of (entry.windows||[]).entries()) {
        if(slot.start>=slot.end || entry.windows.slice(0,i).some(w=>overlaps(w,slot)))
            fail('windows.'+i,'Use a later end time and keep delivery windows separate.');
    }
    if(id==='forma' && entry.studioColor!==undefined && !/^#[a-f0-9]{6}$/i.test(entry.studioColor))fail('studioColor');
    if(JSON.stringify(entry).length>120000)fail('records','Reduce the size of the selected records or samples.');
    for(const row of records) {
        if(id==='forma'){
            if(row.surfaces.some(s=>s.x+s.w>1.000001||s.y+s.h>1.000001||
                Math.round(s.widthMM*s.dpi/25.4)*Math.round(s.heightMM*s.dpi/25.4)>16000000||
                Math.abs(s.fee*100-Math.round(s.fee*100))>.00001))fail('surfaces','Fit the print area within the image, use at most 16 million pixels and set a fee in paisa increments.');
        }
        if(id==='chapter' && row.pages?.length && row.sample.trim())fail('pages','Use either a text excerpt or fixed pages for each book.');
        if(id==='chapter' && (records.filter(r=>r.productId===row.productId).length>1 ||
            new Set(row.editions.map(e=>e.variantId)).size!==row.editions.length))fail('editions','Use a single book record per title and a distinct variant for each edition.');
        if(id==='pitstop'){
            const ids=new Set((entry.vehicles||[]).map(v=>v.id));
            if([...row.fits,...row.excludes].some(v=>!ids.has(v))||row.fits.some(v=>row.excludes.includes(v))||
                (row.universal && (row.excludes.length||row.fits.length)))fail('vehicles','Check vehicle conflicts and universal rules.');
            if(records.filter(r=>r.productId===row.productId).length!==1)fail('records','Use one fitment record per part.');
        }
        if(id==='boxly'){
            if(new Set(row.items.map(i=>i.productId)).size!==row.items.length||!row.items.some(i=>i.units<=row.capacity))
                fail('items','Choose distinct gifts and check that at least one fits.');
        }
        if(id==='jora' && !row.slots[0].required)fail('slots','Make the first piece required.');
    }
}
function references(theme,all=false){
    const refs=[];
    for(const id of Object.keys(definitions)){
        if(!all && theme?.presentationVariant!==id)continue;
        for(const row of theme?.studio?.[id]?.records||[]){
            const add=(products,variants=[])=>refs.push({products,variants});
            if(row.productId)add([row.productId],[...(row.variantIds||[]),...(row.variantId?[row.variantId]:[]),...(row.editions||[]).map(e=>e.variantId)]);
            for(const s of row.slots||[])add(s.productIds,s.variantIds);
            for(const p of [...(row.items||[]).map(i=>i.productId),...(row.wraps||[]),...(row.cards||[]),...(row.related||[])])add([p]);
        }
    }
    return refs;
}
module.exports={definitions,checkRecords,references,windowRef,windowLabel,windowStart,overlaps};
