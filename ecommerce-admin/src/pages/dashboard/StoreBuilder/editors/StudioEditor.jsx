import {useState} from 'react';
import * as JourneyData from '@scaleup/storefront-theme/journeys';
import RecordManager from './RecordManager';
const catalog=(JourneyData.default||JourneyData).definitions;
import {studioOptions} from '@scaleup/storefront-theme';
import {getPrebuiltTheme} from '@scaleup/storefront-theme/prebuilt';
import {searchLinkProducts} from '../searchLinkProducts';

const fields = {
    phone:'Phone catalog layout', stickyDetails:'Sticky purchase controls on phones',tileFit:'Product image fit',
    aisles:'Category sidebar',dense:'Compact shelves',basket:'Persistent basket',quickAdd:'Quick add',promotions:'Promotional banners',
    rooms:'Room navigation',hotspots:'Show product hotspots',gallery:'Gallery',materials:'Materials and craftsmanship',
    ticker:'Announcement',pattern:'Grid pattern',scale:'Campaign text',sizeGuide:'Size guide',campaigns:'Campaign switcher',
    lighting:'Accent lighting',specifications:'Show specifications and filters',compare:'Enable comparison',panels:'Hardware panels',
    layout:'Product layout',productId:'Featured product',benefits:'Benefits, one per line',video:'Use product video',
    comparison:'Compare the first two images',sticky:'Persistent purchase bar',story:'Show product story'
};
const choices={phone:['standard','expanded'],tileFit:['cover','contain'],gallery:['paired','alternating'],pattern:['mixed','uniform'],scale:['oversize','regular'],layout:['grid','list']};
const input='w-full min-w-0 rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900';
function ProductSelect({products,onProducts,value,onChange}) {
    const [query,set]=useState('');
    const [message,notify]=useState('');
    const search=async()=>{
        notify('Searching…');
        try {
            const result=await searchLinkProducts({query,page:1});
            onProducts(result.products);
            notify(result.products.length?'Matches added to the list.':'No published products matched.');
        } catch {notify('Search failed. Try again.');}
    };
    return <div className="grid gap-2">
        <div className="flex gap-1"><input className={input} aria-label="Find published product" value={query} onChange={e=>set(e.target.value)}/>
            <button type="button" onClick={search}>Find</button></div>
        {message && <span role="status">{message}</span>}
        <select className={input} aria-label="Select product" value={value} onChange={e=>onChange(e.target.value)}>
            <option value="">Choose a product</option>
            {value && !products.some(p=>p._id===value) && <option value={value}>Unavailable</option>}
            {products.map(p=><option key={p._id} value={p._id}>{p.title}</option>)}
        </select>
    </div>;
}
function SceneEditor({slides,points,update,...props}) {
    const [id,select]=useState('');
    const [productId,set]=useState('');
    const slide=slides.find(s=>s.id===id)||slides[0];
    const src=slide?.desktopImage||slide?.mobileImage;
    const add=(x,y)=>{
        if(productId && points.length<20 && slide?.id) update([...points,{slideId:slide.id,productId,x,y}]);
    };
    return <div className="grid gap-3"><strong>Room photographs</strong>
        <p>Use Hero to add or change room photographs. Pick a product, then click the photograph or place it in the center and adjust the percentages.</p>
        <select aria-label="Room" className={input} value={slide?.id||''} onChange={e=>select(e.target.value)}>
            {slides.map((s,i)=><option key={s.id} value={s.id}>{s.title || 'Scene '+(i+1)}</option>)}
        </select>
        <ProductSelect {...props} value={productId} onChange={set}/>
        {src && <><button type="button" disabled={!productId || points.length>=20} className="relative cursor-crosshair"
            onClick={e=>{const r=e.currentTarget.getBoundingClientRect();if(!e.detail)add(.5,.5);
                else add((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);}}>
            <img className="block w-full" src={src} alt="Place hotspot"/>
            {points.map((p,i)=>p.slideId===slide.id && <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-black px-1 text-white"
                style={{top:p.y*100+'%',left:p.x*100+'%'}}>{i+1}</span>)}
        </button><button type="button" disabled={!productId || points.length>=20} onClick={()=>add(.5,.5)}>Place in center</button></>}
        {points.map((p,i)=><div className="grid grid-cols-2 gap-1" key={i}>
            <strong className="col-span-2">{i+1}. {props.products.find(item=>item._id===p.productId)?.title||'Unavailable'} · {slides.find(s=>s.id===p.slideId)?.title||'Missing room'}</strong>
            {['x','y'].map(axis=><label key={axis}>{axis.toUpperCase()} %
                <input type="number" className={input} min="0" max="100" step="0.1" value={Math.round(p[axis]*1000)/10}
                    onChange={e=>update(points.map((item,j)=>j===i?{...item,[axis]:Math.max(0,Math.min(100,Number(e.target.value)))/100}:item))}/>
            </label>)}
            <button type="button" onClick={()=>update(points.filter((_,j)=>i!==j))}>Remove</button>
        </div>)}
    </div>;
}
export default function StudioEditor({theme,setTheme,group,...props}) {
    const id=theme.presentationVariant;
    const definition=getPrebuiltTheme(id);
    const journey=catalog[id];
    const options={...studioOptions(id),...theme.studio?.[id]};
    const update=(key,value)=>setTheme(prev=>({...prev,studio:{...prev.studio,[id]:{...prev.studio?.[id],[key]:value}}}));
    const visible=key=>journey?.tables[key]?false:['phone','stickyDetails'].includes(key)?group==='mobile':
        key==='tileFit'?group==='products':group==='layout';
    return <section className="grid gap-4 text-sm text-slate-800"><h3 className="text-lg font-bold">{definition.name}</h3>
        <p>{definition.description}</p>
        {journey && group==='layout' && <>
            {!options.records?.length && <p>Start by linking published items in the catalog manager. Your regular catalog stays open while you set up.</p>}
            <RecordManager {...props} definition={journey} options={options} theme={theme} onSave={tables=>setTheme(prev=>({...prev,
                studio:{...prev.studio,[id]:{...prev.studio?.[id],...tables}}}))}/>
        </>}
        {Object.keys(studioOptions(id)).filter(visible).map(key=>{
            const value=options[key];
            if(key==='points') return <SceneEditor key={key} {...props} slides={theme.hero.bannerSlides||[]} points={value} update={v=>update(key,v)}/>;
            if(key==='productId') return <div key={key}>{fields[key]}<ProductSelect {...props} value={value} onChange={v=>update(key,v)}/></div>;
            return <label key={key} className="grid gap-2 font-semibold">{journey?.labels?.[key] || fields[key]}
                {key==='studioColor'?<input type="color" value={value} onChange={e=>update(key,e.target.value)}/>:choices[key]?<select className={input} value={value} onChange={e=>update(key,e.target.value)}>{choices[key].map(v=><option key={v}>{v}</option>)}</select>:
                    typeof value==='boolean'?<input className="h-5 w-5" type="checkbox" checked={value} onChange={e=>update(key,e.target.checked)}/>:
                        <textarea className={input} rows={4} maxLength={key==='ticker'?180:1800} value={value} onChange={e=>update(key,e.target.value)}/>}
            </label>;
        })}
        <p>{group==='mobile'?'Expanded gives products a full row and larger controls on phones.':group==='products'?'Contain keeps the entire photograph in view. Use Layout for shopping settings.':'Use Hero for imagery and Sections for FAQs, reviews and featured collections.'}</p>
        <button type="button" className={input} onClick={()=>setTheme(prev=>({...prev,studio:{...prev.studio,[id]:{...prev.studio?.[id],...Object.fromEntries(Object.entries(studioOptions(id)).filter(([key])=>visible(key)))}}}))}>Reset these settings</button>
    </section>;
}
