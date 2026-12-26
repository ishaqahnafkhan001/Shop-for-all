import { lazy, Suspense, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, Check, Plus, Search, Trash2, X } from 'lucide-react';
import * as JourneyData from '@scaleup/storefront-theme/journeys';
import { searchLinkProducts } from '../searchLinkProducts';
const ChapterPages = lazy(() => import('./ChapterPages'));

const { checkRecords } = JourneyData.default || JourneyData;
const field = 'block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-950';
const action = 'inline-flex shrink-0 whitespace-nowrap min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50';
const caption = 'text-xs font-medium leading-5 text-slate-600';
const typefaces = ['Noto Sans Bengali', 'Noto Serif Bengali'];
const titles = {
    date: 'Delivery date', start: 'From (Dhaka time)', end: 'Until (Dhaka time)', boxes: 'Box limit for this window',
    customOnly: 'Require a design for this product', textOnly: 'Text only', minDpi: 'Minimum image resolution (DPI)',
    widthMM: 'Print width (mm)', heightMM: 'Print height (mm)', fee: 'Fee per printed side (৳)', w: 'Area width', h: 'Area height',
    units: 'Capacity units per gift', limit: 'Maximum quantity', messageLimit: 'Gift message limit', profile: 'Author profile', position: 'Series position',
    fits: 'Confirmed fit', excludes: 'Confirmed incompatible', universal: 'Universal part',
    x: 'Horizontal position', y: 'Vertical position', related: 'Related products',
    productId: 'Product', productIds: 'Eligible products', variantId: 'Variant', variantIds: 'Eligible variants',
    dpi: 'Print resolution (DPI)', maxKB: 'Maximum image size (KB)', image: 'Surface photograph', revision: 'Template revision',
    isbn: 'ISBN', sample: 'Authorized excerpt', number: 'Part number', photo: 'Featured photograph',
    fonts: 'Approved typefaces', colors: 'Approved colors',
};
const nameOf = key => titles[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
const singular = table => table.label.toLowerCase().replace('pieces in order','piece').replace('boxes','box').replace(/ies$/, 'y').replace(/s$/, '');
const heading = (row, products) => row.name || row.title || [row.date,row.start,row.end].filter(Boolean).join(' ')
    || [row.make,row.model,row.year,row.trim].filter(Boolean).join(' ')
    || products.find(p => p._id === row.productId)?.title || row.format || row.number || '';
const id = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const setAt = (rows, at, value) => rows.map((row,i) => at === i ? value : row);
const toggle = (rows, v) => rows.includes(v) ? rows.filter(x => x !== v) : [...rows,v];
const move = (rows, at, to) => {
    const next = [...rows];
    next.splice(to,0,...next.splice(at,1));
    return next;
};

function blank(type) {
    if (type === 'chapterPages') return [];
    if (type.fields) return Array.from({length:type.min}, () => newRecord(type));
    if (Array.isArray(type)) return type[2] ?? type[0];
    if (type === 'boolean') return false;
    if (type === 'fonts') return [...typefaces];
    if (type === 'colors') return ['#182844','#ffffff'];
    if (['products','optionalProducts','variants','vehicles'].includes(type)) return [];
    return '';
}
function newRecord(table) {
    const row = {id:id(), ...Object.fromEntries(Object.entries(table.fields).map(([key,type]) => [key,blank(type)]))};
    if (row.slots?.length) row.slots[0].required = true;
    return row;
}

function Choices({ label, options, value, set, hint }) {
    const orphaned = value.filter(v => !options.some(o => o.id === v));
    return <fieldset className="min-w-0 space-y-1">
        <legend className="mb-1 font-semibold">{label}</legend>
        {hint && <p className={caption}>{hint}</p>}
        <div className="max-h-52 divide-y divide-slate-100 overflow-auto">
            {[...options, ...orphaned.map(v => ({id:v,label:'Unavailable · remove this choice'}))].map(o =>
                <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 font-normal">
                    <input type="checkbox" checked={value.includes(o.id)} className="size-4 shrink-0 accent-indigo-700"
                        disabled={!value.includes(o.id) && value.length >= 48} onChange={() => set(toggle(value, o.id))}/>
                    <span>{o.label}</span>
                </label>)}
        </div>
    </fieldset>;
}

function ProductPicker({products,onProducts,label,multiple,value,set,required}) {
    const [query, search] = useState('');
    const [results, show] = useState(null);
    const [busy, wait] = useState(false);
    const [error, warn] = useState(false);
    const ids = multiple ? value : value ? [value] : [];
    const find = async page => {
        wait(true);
        warn(false);
        try {
            const found = await searchLinkProducts({page,query});
            onProducts(found.products);
            show({...found,page});
        } catch { warn(true); }
        finally { wait(false); }
    };
    const choices = (results?.products || products).filter(p => p.isActive !== false && (!p.status || p.status === 'Published'));
    return <fieldset className="min-w-0 space-y-2">
        <legend className="mb-1 font-semibold">{label}{required && ' *'}</legend>
        {!!ids.length && <div className="flex flex-wrap gap-1">{ids.map(v => {
            const title = products.find(p => p._id === v)?.title || 'Unavailable product';
            return <button type="button" key={v} onClick={() => set(multiple ? toggle(ids,v) : '')}
                className="flex min-h-10 max-w-full items-center gap-2 rounded-md bg-indigo-50 px-3 text-left font-semibold text-indigo-900"
                aria-label={'Remove ' + title}><span>{title}</span><X size={15} className="shrink-0"/></button>;
        })}</div>}
        <div className="flex gap-2">
            <input type="search" className={field} value={query} placeholder="Search published products"
                aria-label={'Find ' + label.toLowerCase()} disabled={busy} onChange={e => {search(e.target.value);show(null);}}
                onKeyDown={e => {if (e.key === 'Enter') { e.preventDefault();find(1); }}}/>
            <button type="button" className={action} disabled={busy} onClick={() => find(1)}><Search size={16}/>Find</button>
        </div>
        {error && <p role="alert">Could not load products. Try searching again.</p>}
        {busy ? <p role="status">Searching…</p> : <div className="max-h-44 overflow-auto rounded-md border border-slate-200">
            {choices.map(p => <button type="button" key={p._id} aria-pressed={ids.includes(p._id)}
                disabled={multiple && !ids.includes(p._id) && ids.length >= 48}
                onClick={() => { if (multiple || value !== p._id) set(multiple ? toggle(ids,p._id) : p._id); }}
                className="flex min-h-11 w-full items-center gap-3 border-b border-slate-100 p-2 text-left hover:bg-slate-50 aria-pressed:bg-indigo-50">
                {p.images?.[0] && <img src={p.images[0]} alt="" className="size-10 shrink-0 rounded object-cover"/>}
                <span className="flex-1">{p.title}</span>{ids.includes(p._id) && <Check className="shrink-0 text-indigo-700" size={18}/>}
            </button>)}
            {!choices.length && <p className="p-3 text-slate-600">No published products found.</p>}
        </div>}
        {results?.pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={action} disabled={busy || results.page === 1} onClick={() => find(results.page-1)}>Previous</button>
            <span>{results.page} / {results.pages}</span>
            <button type="button" className={action} disabled={busy || results.page >= results.pages} onClick={() => find(results.page+1)}>Next</button>
        </div>}
    </fieldset>;
}

function Photos({label, value, set, products, theme}) {
    const media = new Map();
    const add = (url, title) => {
        if (typeof url === 'string' && /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(url) && url.length < 1000) media.set(url,title);
    };
    for (const slide of theme.hero?.bannerSlides || []) {
        add(slide.desktopImage, slide.title || 'Hero');
        add(slide.mobileImage, slide.title || 'Mobile hero');
    }
    for (const product of products) {
        for (const image of product.images || []) add(image,product.title);
        for (const variant of product.variants || []) add(variant.image,product.title);
    }
    return <fieldset className="min-w-0">
        <legend className="font-semibold">{label}</legend>
        <p className={caption}>Choose a hero or product image. Add photographs in Hero or Products.</p>
        <div className="mt-2 flex min-w-0 gap-2 overflow-auto pb-1">
            <button type="button" className={action + ' shrink-0 aria-pressed:border-indigo-700'} aria-pressed={!value} onClick={() => set('')}>None</button>
            {Array.from(media, ([url,title]) => <button key={url} type="button" onClick={() => set(url)} aria-pressed={value === url}
                className="w-24 shrink-0 rounded-lg border-2 border-transparent p-1 aria-pressed:border-indigo-700">
                <img src={url} alt={title} loading="lazy" className="h-16 w-full rounded object-cover"/>
                <span className="block truncate text-xs">{title}</span>
            </button>)}
        </div>
        {value && !media.has(value) && <p role="status">The previous image is outside the loaded catalog. Choose another image or clear it.</p>}
    </fieldset>;
}

function VariantPicker({label, type, value, set, products, ids}) {
    const options = products.filter(p => ids.includes(p._id)).flatMap(p => (p.variants || [])
        .filter(v => v.isActive !== false && (!v.status || v.status === 'active'))
        .map((v,i) => ({id:v._id, label:p.title + ' · ' + ((v.attributes || []).map(a => a.name + ' ' + a.value).join(' / ') || v.sku || 'Option ' + (i+1))})));
    if (type === 'variants') return <Choices {...{label,options,value,set}}
        hint={options.length ? 'Leave all unchecked to allow every active variant.' : 'Select an eligible product to see variants.'}/>;
    return <label className="grid min-w-0 gap-1 font-semibold">{label}{type === 'variant' && ' *'}
        <select className={field} value={value} onChange={e => set(e.target.value)}>
            <option value="">{type === 'variant' ? 'Choose a variant' : 'Any active variant'}</option>
            {value && !options.some(o => o.id === value) && <option value={value}>Unavailable variant</option>}
            {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
    </label>;
}

// Numeric values and the pointer control write the same normalized coordinates.
function Placement({context, row, set, parent}) {
    const surface = 'w' in row && 'h' in row;
    const product = context.products.find(p => p._id === parent?.productId);
    const slide = context.theme.hero?.bannerSlides?.find(s => s.enabled !== false);
    const src = surface ? row.image || product?.images?.[0] : slide?.desktopImage || slide?.mobileImage;
    const moveTo = event => {
        const box = event.currentTarget.getBoundingClientRect();
        const w = surface ? Number(row.w) : 0, h = surface ? Number(row.h) : 0;
        const at = (ratio, size) => Math.round(Math.max(0,Math.min(1-size,ratio-size/2))*1000)/1000;
        const x = event.detail ? (event.clientX-box.left)/box.width : 0.5;
        const y = event.detail ? (event.clientY-box.top)/box.height : 0.5;
        set({...row, x:at(x,w), y:at(y,h)});
    };
    if (!src) return <p className={caption}>{surface ? 'Select a mockup for placement.' : 'Add an assembly photograph in Hero to place parts visually.'}</p>;
    return <div className="grid gap-2">
        <p className={caption}>Select a point to reposition {surface ? 'the printable area' : 'the assembly marker'}. Use the number fields for precision.</p>
        <button type="button" className="relative mx-auto block w-full max-w-sm cursor-crosshair overflow-hidden rounded-lg border border-slate-300"
            onClick={moveTo} aria-label={surface ? 'Place print area' : 'Place assembly marker'}>
            <img alt="" src={src} className="block w-full"/>
            <span className={surface ? 'absolute border-2 border-dashed border-blue-700 bg-blue-100/50' :
                'absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-red-700 text-white'}
                style={{left:row.x*100+'%',top:row.y*100+'%',...(surface ? {width:row.w*100+'%',height:row.h*100+'%'} : {})}}>
                {!surface && '+'}
            </span>
        </button>
        {surface && row.widthMM && row.heightMM && row.dpi &&
            <p className={caption}>Production output · {Math.round(row.widthMM*row.dpi/25.4)} × {Math.round(row.heightMM*row.dpi/25.4)} px</p>}
    </div>;
}

function Excerpt({label,value,set}) {
    const [error, warn] = useState('');
    const upload = async e => {
        const file = e.target.files[0];
        if (!file) return;
        e.target.value = '';
        try {
            if (!/\.txt$/i.test(file.name) || file.size > 18000) throw new Error();
            const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()).replaceAll('\r\n','\n');
            if (text.length > 4500 || /\p{C}/u.test(text.replace(/[\n\t\u200c\u200d]/g,''))) throw new Error();
            warn('');
            set(text);
        } catch {warn('Select a UTF-8 plain text excerpt with up to 4,500 characters.');}
    };
    return <div className="grid min-w-0 gap-2">
        <label className="grid gap-1 font-semibold">{label}
            <span className={caption}>Enter only pages you have permission to publish. Separate pages with --- on its own line. Leave empty to hide the reader.</span>
            <textarea className={field} rows={6} value={value} maxLength={4500} onChange={e => {warn('');set(e.target.value);}}/>
        </label>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
            <label className={caption}>Load excerpt from text file
                <input type="file" accept=".txt,text/plain" onChange={upload} className="block w-full max-w-60 py-1 file:mr-2 file:min-h-11 file:cursor-pointer file:rounded-lg file:bg-slate-100 file:px-3"/>
            </label>
            <span className={caption}>{value.length} / 4,500 characters</span>
        </div>
        {error && <p role="alert" className="text-rose-800">{error}</p>}
    </div>;
}

function RecordField({name,type,row,value,set,base,context,parent}) {
    const label = nameOf(name);
    if (type === 'date' || type === 'time') return <label className="grid gap-1 font-semibold">{label} *
        <input type={type} className={field} value={value} onChange={e => set(e.target.value)}/>
    </label>;
    if (Array.isArray(type)) return <label className="grid gap-1 font-semibold">{label} *
        <input type="number" className={field} value={value} min={type[0]} max={type[1]} step={type[3] === 'integer' ? 1 : 'any'}
            onChange={e => set(e.target.value === '' ? '' : e.target.valueAsNumber)}/>
        <span className={caption}>{type[0]} – {type[1]}{type[0] === 0 && type[1] === 1 && ' · Fraction of the image'}</span>
    </label>;
    if (type === 'boolean') return <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" className="size-4 accent-indigo-700" checked={value}
            disabled={base && name === 'required'} onChange={e => set(e.target.checked)}/>
        {base && name === 'required' ? 'Required · base piece' : label}
    </label>;
    if (type === 'photo') return <Photos {...context} {...{label,value,set}}/>;
    if (['product','products','optionalProducts'].includes(type))
        return <ProductPicker {...context} {...{label,value,set}} required={type !== 'optionalProducts'} multiple={type !== 'product'}/>;
    if (['variant','optionalVariant','variants'].includes(type))
        return <VariantPicker {...context} {...{label,type,value,set}} ids={row.productIds || [row.productId ?? parent?.productId]}/>;
    if (type === 'vehicles') return <Choices {...{label,value,set}}
        options={(context.data.vehicles || []).map(v => ({id:v.id,label:heading(v,[])}))}
        hint="Manage models, years and trims in Garage vehicles. Unlisted vehicles remain unverified." />;
    if (type === 'fonts') return <Choices {...{label,value,set}} options={typefaces.map(id => ({id,label:id}))} hint="Choose at least one font."/>;
    if (type === 'colors') return <fieldset>
        <legend className="font-semibold">{label}</legend>
        <div className="mt-2 flex flex-wrap gap-2">{value.map((v,i) =>
            <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2">
                <input type="color" value={v} aria-label={'Color ' + (i+1)} className="size-9 cursor-pointer"
                    onChange={e => set(setAt(value,i,e.target.value))}/>
                <span className="font-mono text-xs">{v}</span>
                <button type="button" className="grid size-11 place-items-center disabled:opacity-40"
                    aria-label={'Remove color ' + (i+1)} disabled={value.length <= 1} onClick={() => set(value.filter((_,j) => j !== i))}>
                    <X size={16}/></button>
            </div>)}
            <button className={action} type="button" disabled={value.length >= 48}
                onClick={() => set([...value, '#' + (value.length+1).toString(16).padStart(6,'0')])}>Add color</button>
        </div>
    </fieldset>;
    if (type === 'chapterPages') return <Suspense fallback={<p role="status">Preparing sample tools…</p>}>
        <ChapterPages key={row.productId} {...{row,value,set}}/>
    </Suspense>;
    if (type === 'sample') return row.pages?.length ? <p>Withdraw the fixed pages to use a text excerpt.</p> : <Excerpt {...{label,value,set}}/>;
    return <label className="grid gap-1 font-semibold">{label}{type === 'text' && ' *'}
        <input type="text" className={field} maxLength={350} value={value} onChange={e => set(e.target.value)}/>
    </label>;
}

function RowTools({at,rows,table,update}) {
    const noun = singular(table) + ' ' + (at+1);
    return <div className="flex gap-1">
        <button type="button" className={action} disabled={!at} aria-label={'Move ' + noun + ' up'}
            onClick={() => update(move(rows,at,at-1),rows[at].id)}><ArrowUp size={16}/></button>
        <button type="button" className={action} disabled={at === rows.length-1} aria-label={'Move ' + noun + ' down'}
            onClick={() => update(move(rows,at,at+1),rows[at].id)}><ArrowDown size={16}/></button>
        <button type="button" className={action + ' text-rose-700'} disabled={rows.length <= table.min}
            aria-label={'Remove ' + noun} onClick={() => update(rows.filter((_,i) => i !== at),rows[at+1]?.id || rows[at-1]?.id)}>
            <Trash2 size={16}/></button>
    </div>;
}

function RecordFields({context,table,row,set,parent,base = false}) {
    const change = (key,value) => {
        const next = {...row,[key]:value};
        if (key === 'universal' && value && row.fits) {
            next.fits = [];
            next.excludes = [];
        }
        if (key === 'fits') next.excludes = row.excludes.filter(v => !value.includes(v));
        if (key === 'excludes') next.fits = row.fits.filter(v => !value.includes(v));
        if (key === 'productIds' || key === 'productId') {
            const ids = key === 'productId' ? [value] : value;
            const variants = context.products.filter(p => ids.includes(p._id)).flatMap(p => (p.variants || []).map(v => v._id));
            if (row.variantIds) next.variantIds = row.variantIds.filter(v => variants.includes(v));
            if (row.variantId && !variants.includes(row.variantId)) next.variantId = '';
            if (row.editions) next.editions = row.editions.map(e => ({...e,variantId:''}));
        }
        set(next);
    };
    return <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        {Object.entries(table.fields).map(([key,type]) => {
            if (row.universal && type === 'vehicles') return null;
            const value = row[key] ?? blank(type);
            if (!type.fields) {
                const wide = !Array.isArray(type) && !['text','optional','boolean','date','time'].includes(type);
                return <div key={key} data-record-field={key} className={wide ? 'col-span-full min-w-0' : 'min-w-0'}>
                    <RecordField {...{context,row,base,parent,type,value}} name={key} set={v => change(key,v)}/>
                </div>;
            }
            const update = rows => change(key, key === 'slots' && rows.length
                ? setAt(rows,0,{...rows[0],required:true}) : rows);
            return <section key={key} className="col-span-full flex min-w-0 flex-col gap-3 border-t border-slate-200 pt-4" aria-label={type.label}>
                <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold">{type.label}</h4><p className={caption}>{value.length} / {type.max}</p>
                </div>
                {value.map((child,i) => <div key={child.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <strong>{key === 'slots' && !i ? 'Base piece' : nameOf(singular(type)) + ' ' + (i+1)}</strong>
                        <RowTools at={i} rows={value} table={type} update={update}/>
                    </div>
                    <RecordFields table={type} row={child} base={key === 'slots' && !i} parent={row} context={context} set={r => update(setAt(value,i,r))}/>
                </div>)}
                <button type="button" className={action} disabled={value.length >= type.max}
                    onClick={() => update([...value,newRecord(type)])}><Plus size={16}/>Add {singular(type)}</button>
            </section>;
        })}
        {'x' in row && 'y' in row && <div className="col-span-full min-w-0"><Placement {...{context,row,set,parent}}/></div>}
    </div>;
}

function CatalogDialog({definition, options, theme, products, onProducts, onSave, close, title}) {
    const {tables} = definition;
    const [data, edit] = useState(() => Object.fromEntries(Object.keys(tables).map(k => [k,options[k] || []])));
    const [blocked, explain] = useState('');
    const [active, select] = useState(Object.keys(tables)[0]);
    const [selectedId, choose] = useState('');
    const dialog = useRef(null);
    const body = useRef(null);
    const titleId = useId();
    const table = tables[active];
    const rows = data[active];
    const row = rows.find(r => r.id === selectedId) || rows[0];
    const at = rows.indexOf(row);
    const context = {theme,data,products,onProducts};

    useLayoutEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);
    const focusRow = rowId => {
        choose(rowId || '');
        body.current?.scrollTo(0,0);
    };
    const update = (next,nextId) => {
        edit({...data,[active]:next});
        explain('');
        if (nextId !== undefined) focusRow(nextId);
    };
    const apply = () => {
        const errors = [];
        checkRecords(theme.presentationVariant, {...options,...data}, errors);
        if (errors.length) {
            const {path,message} = errors[0];
            const [, , key, index] = path.split('.');
            if (tables[key]) {
                select(key);
                focusRow(data[key][index]?.id);
            }
            explain(message);
            return;
        }
        onSave(data);
        close();
    };

    return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => {event.preventDefault();close();}}
        className="fixed inset-0 m-auto flex h-[min(92dvh,860px)] max-h-none w-[min(96vw,1040px)] max-w-none flex-col overflow-hidden rounded-2xl bg-white text-sm text-slate-900 shadow-2xl backdrop:bg-slate-950/50 [@media(max-height:540px)]:h-dvh">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 [@media(max-height:540px)]:py-1">
            <div><h2 id={titleId} className="text-lg font-bold">{title}</h2>
                <p className={caption + ' [@media(max-height:540px)]:hidden'}>Catalog setup · Changes are saved to your draft.</p></div>
            <button type="button" aria-label="Close catalog manager" className={action} onClick={close}><X size={18}/></button>
        </header>
        {Object.keys(tables).length > 1 && <nav aria-label="Catalog tables" className="flex shrink-0 gap-5 overflow-auto border-b border-slate-200 px-4 sm:px-6">
            {Object.entries(tables).map(([key,t]) => <button type="button" key={key} aria-pressed={active === key}
                className="min-h-11 shrink-0 border-b-2 border-transparent font-semibold aria-pressed:border-indigo-700 aria-pressed:text-indigo-800"
                onClick={() => {select(key);focusRow('');}}>{t.label} · {data[key].length}</button>)}
        </nav>}
        <div className="grid min-h-0 flex-1 grid-rows-[auto_1fr] overflow-auto md:grid-cols-[16rem_1fr] md:grid-rows-1 [@media(max-height:540px)]:block">
            <div className="flex min-w-0 flex-col gap-2 border-b border-slate-200 bg-slate-50 p-3 md:border-r md:border-b-0 md:p-4">
                <button className={primary} type="button" disabled={rows.length >= table.max} onClick={() => {
                    const fresh = newRecord(table);
                    update([...rows,fresh],fresh.id);
                }}><Plus size={16}/>Add {singular(table)}</button>
                {!!rows.length && <div className="flex gap-1 overflow-auto md:flex-col">
                    {rows.map((entry,i) => <button type="button" key={entry.id} aria-pressed={entry.id === row.id}
                        className="flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-lg border border-transparent p-2 text-left hover:bg-white aria-pressed:border-indigo-200 aria-pressed:bg-white aria-pressed:text-indigo-800"
                        onClick={() => focusRow(entry.id)}>
                        <span className="text-xs tabular-nums text-slate-500">{String(i+1).padStart(2,'0')}</span>
                        <span className="truncate font-semibold">{heading(entry,products) || 'Untitled ' + singular(table)}</span>
                    </button>)}
                </div>}
            </div>
            <div ref={body} className="min-w-0 overflow-auto overscroll-contain p-4 [overflow-wrap:anywhere] sm:p-6">
                {active === 'windows' && <p className={caption + ' mb-4'}>
                    Delivery windows are optional and shared by all boxes. Each ordered box uses one place.
                    Windows close at their start time in Dhaka. Standard delivery and shipping rates stay available.
                    Editing a window keeps existing bookings at their original times.
                </p>}
                {row ? <>
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-base font-bold">{table.label} · {at+1} / {rows.length}</h3>
                        <RowTools {...{at,rows,table,update}}/>
                    </div>
                    <RecordFields key={row.id} {...{context,table,row}} set={v => update(setAt(rows,at,v))}/>
                </> : <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                    <BookOpen size={36} className="text-indigo-700"/>
                    <h3 className="text-xl font-bold">No {table.label.toLowerCase()} yet</h3>
                    <p className="max-w-sm text-slate-600">Start with “Add {singular(table)}”. You can reorder or remove entries before applying your changes.</p>
                </div>}
            </div>
        </div>
        <footer className="flex max-h-[35dvh] shrink-0 flex-wrap items-center justify-end gap-2 overflow-auto border-t border-slate-200 bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6">
            {blocked && <p role="alert" className="mr-auto min-w-32 flex-1 font-medium text-rose-800">{blocked}</p>}
            <button type="button" className={action} onClick={close}>Cancel</button>
            <button type="button" className={primary} onClick={apply}><Check size={16}/>Apply to draft</button>
        </footer>
    </dialog>;
}

// Closing the dialog without applying discards only this editing session.
// Stable row IDs survive reordering, keeping product and vehicle links intact.
export default function RecordManager(props) {
    const [open,setOpen] = useState(false);
    const title = 'Manage ' + props.definition.tables.records.label.toLowerCase();
    return <>
        <button type="button" className={primary} aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <BookOpen size={17}/>{title}
        </button>
        {open && <CatalogDialog {...props} title={title} close={() => setOpen(false)}/>}
    </>;
}
