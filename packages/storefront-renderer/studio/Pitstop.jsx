"use client";
import React,{useState,useEffect} from 'react';
import {getImageUrl} from '../reference/referenceCore';
import {Link} from '../presentation/Runtime';
import {Photo,Price,Options,Dialog,TileLink,usePurchase,facts} from './shop';
import {useStudio} from './context';
import {Opening,Result,SelectionActions,useGroup,useLibrary} from './journey';

const describe=v=>v?[v.make,v.model,v.year,v.trim].filter(Boolean).join(' '):'All vehicles';
const labels={confirmed:'Confirmed fit',universal:'Universal',unverified:'Unverified',incompatible:'Incompatible'};
const fitOf=(r,id)=>id&&r?.excludes?.includes(id)?'incompatible':r?.universal===true?'universal':
    id&&r?.fits?.includes(id)?'confirmed':'unverified';
const status=(record,id)=>labels[fitOf(record,id)];
export function Nav({menu,brand,search,cart,settings}){
    const {journey,setJourney}=useStudio();
    const [garage,save,notice]=useLibrary('pitstop',{vehicleIds:[],activeVehicleId:''});
    const vehicle=settings.vehicles.find(v=>v.id===garage.activeVehicleId);
    const key=vehicle?.id;
    // The navbar stays mounted on direct product, search and category visits too.
    useEffect(()=>{setJourney?.(prev=>prev.vehicle?.id===key?prev:{vehicle,assembly:'',fit:''});},[key,vehicle,setJourney]);
    const toggle=garageOpen=>setJourney?.(prev=>({...prev,garageOpen}));
    return <><div className="su-head">{brand}{menu}{search}
        {!!settings.vehicles.length && <button className="ps-chip" onClick={()=>toggle(true)}>{describe(vehicle)} ▾</button>}{cart}</div>
        {!journey.garageOpen && notice}
        {journey.garageOpen && <Garage {...{vehicle,garage,save,notice,vehicles:settings.vehicles}} close={()=>toggle(false)}/>}
    </>;
}
function Garage({vehicles,garage,save,notice,close,vehicle}){
    const [query,type]=useState('');
    const choose=id=>{save({vehicleIds:[...new Set([...garage.vehicleIds,id])],activeVehicleId:id});close();};
    return <Dialog title="My garage" close={close}><div className="ps-garage">
        <h2>My garage</h2>
        {notice}
        {vehicles.filter(v=>garage.vehicleIds.includes(v.id)).map(v=><div key={v.id}>
            <button disabled={!save} aria-pressed={vehicle?.id===v.id} onClick={()=>choose(v.id)}>{describe(v)}</button>
            <button disabled={!save} aria-label={'Remove '+v.model} onClick={()=>save({...garage,vehicleIds:garage.vehicleIds.filter(id=>id!==v.id),
                activeVehicleId:vehicle?.id===v.id?'':garage.activeVehicleId})}>Remove</button></div>)}
        <label>Make, model, year or trim<input value={query} onChange={e=>type(e.target.value)} placeholder="Find a vehicle"/></label>
        {vehicles.filter(v=>(describe(v)+' '+v.alias).toLowerCase().includes(query.trim().toLowerCase())).map(v=>
            <button key={v.id} disabled={!save} onClick={()=>choose(v.id)}>+ {describe(v)}</button>)}
        <button disabled={!save} onClick={()=>{save({...garage,activeVehicleId:''});close();}}>Browse all parts</button>
    </div></Dialog>;
}
export function Hero(props){
    const {settings,slide,details}=props;
    const {journey,setJourney,cart}=useStudio();
    const {vehicle}=journey;
    const key=vehicle?.id;
    const toggle=garageOpen=>setJourney?.(prev=>({...prev,garageOpen}));
    const groups=[...new Map(settings.records.filter(r=>details.some(p=>p._id===r.productId)).map(r=>[r.assembly,r])).values()];
    const select=assembly=>setJourney?.(prev=>({...prev,assembly}));
    const counts=props.pagination?.pitstop?.assemblies;
    const clear=()=>{
        setJourney?.({vehicle});
        props.onClearFilters?.();
        props.onFitmentChange?.(key||'','','');
    };
    const src=slide?.desktopImage||slide?.mobileImage;
    if(!settings.vehicles.length&&!settings.records.length)return <Opening {...props}/>;
    return <section className="ps-intro" data-above={settings.above} id="studio">
        <div className="ps-select">
            <div><small>01　/　MY GARAGE</small><h1>{vehicle?describe(vehicle):slide?.title||'Find your parts'}</h1></div>
            {!!settings.vehicles.length && <button className="su-buy" onClick={()=>toggle(true)}>{vehicle?'Change vehicle':'Choose vehicle'}　＋</button>}
            <a href="#products" onClick={clear}>Browse all parts ↘</a>
        </div>
        {cart.some(l=>l.selection?.kind==='pitstop' && l.selection.vehicleId!==(key||'')) &&
            <p role="status">Review your cart. Earlier parts keep their original vehicle.</p>}
        <div className="ps-assembly">
            {settings.diagram&&src&&<div className="ps-diagram">
                <Photo src={src} alt={slide.title||'Vehicle assemblies'} priority wide/>
                {groups.map((r,i)=><button key={r.id} style={{left:r.x*100+'%',top:r.y*100+'%'}}
                    aria-label={'Show '+r.assembly} aria-pressed={journey.assembly===r.assembly} onClick={()=>select(r.assembly)}>{i+1}</button>)}
            </div>}
            <nav aria-label="Part groups"><strong>02　/　ASSEMBLIES</strong>
                {groups.map((r,i)=><button key={r.id} onClick={()=>select(r.assembly)} aria-pressed={journey.assembly===r.assembly}>
                    <small>{String(i+1).padStart(2,'0')}</small>{r.assembly}<span>{counts?counts.find(a=>a.name===r.assembly)?.count||0:'↘'}</span></button>)}
                <button onClick={()=>select('')}>All assemblies</button></nav>
        </div>
    </section>;
}
export function Card({product,LinkComponent}){
    const sale=usePurchase(product);
    const group=useGroup('pitstop');
    const {settings,journey}=useStudio('pitstop');
    const rule=settings.records.find(r=>r.productId===product._id);
    const vehicleId=journey.vehicle?.id||'';
    const fit=status(rule,vehicleId);
    return <article className="su-tile ps-row" data-compact={settings.compact}>
        <TileLink {...{sale,LinkComponent}}><Photo src={getImageUrl(product)} alt={product.title}/>
            <div><small>{rule?.number||sale.selected?.sku||product.category}</small><h3>{product.title}</h3>
                {settings.specs && facts(sale.product).slice(0,2).map(s=><p key={s.title}>{s.title} · {s.value}</p>)}</div></TileLink>
        <div><b data-fit={fit}>{fit}</b><p>{sale.stock>0?sale.stock+' in stock':'Out of stock'}</p></div>
        <div><Price sale={sale}/><Options sale={sale}/></div>
        <div>{sale.selected?<button className="su-buy" disabled={fit==='Incompatible'||sale.disabled||group.busy}
            onClick={()=>group.commit(rule?.id||'',[{product:sale.product,variantId:sale.selected._id,role:'part'}],{vehicleId})}>Add part</button>:
            <TileLink {...{sale,LinkComponent}}>View part ↗</TileLink>}<Result group={group}/></div>
    </article>;
}
export function Purchase(props){
    const {settings,product}=props;
    const {journey}=useStudio();
    const vehicleId=journey.vehicle?.id||'';
    const record=settings.records.find(r=>r.productId===product._id)||{id:''};
    return <SelectionActions {...props} kind="pitstop" role="part" record={settings.records.length||vehicleId?record:null}
        fields={{vehicleId}} blocked={status(record,vehicleId)==='Incompatible'}/>;
}
export function Extra({settings,product}){
    const r=settings.records.find(p=>p.productId===product._id);
    const {journey,inventory,products}=useStudio();
    return <div><h2>{r?.number}</h2><p>{r?.notes}</p>
        {settings.vehicles.map(v=><p key={v.id}>{describe(v)} · {status(r,v.id)}</p>)}
        <Link href="/#studio">My garage · {describe(journey.vehicle)} ↗</Link>
        {r?.related.map(id=>{const p=inventory?.[id]||products?.find(p=>p._id===id);return <p key={id}><Link href={'/products/'+(p?.slug||id)}>{p?.title||'Maintenance item'} ↗</Link></p>;})}
    </div>;
}
// Builder previews have a sandbox catalog and no public shopping callbacks.
// Published stores always use the server's complete result, even for an empty page.
function previewParts(catalog, settings, vehicleId, assembly, fit, search) {
    const term = search.trim().toLowerCase();
    const rows = catalog.flatMap(product => {
        const record = settings.records.find(row => row.productId === product._id);
        if (assembly && record?.assembly !== assembly) return [];
        if (term && ![product.title, record?.number, ...(product.variants || []).map(v => v.sku)]
            .join(' ').toLowerCase().includes(term)) return [];
        return [{ product, status: fitOf(record, vehicleId) }];
    });
    return {
        all: rows.length,
        counts: Object.fromEntries(Object.keys(labels).map(key => [key, rows.filter(row => row.status === key).length])),
        products: rows.filter(row => !fit || row.status === fit).map(row => row.product)
    };
}

export function Workspace({Catalog,...props}){
    const {journey,setJourney}=useStudio();
    const {settings,catalog,pagination,onFitmentChange}=props;
    const {vehicle,assembly='',fit=''}=journey;
    const vehicleId=vehicle?.id||'';
    const [sampleSearch,setSearch]=useState('');
    useEffect(()=>{
        onFitmentChange?.(vehicleId,assembly,fit);
    },[onFitmentChange,vehicleId,assembly,fit]);

    // Without fitment rules every part is unverified. Avoid presenting
    // compatibility filters that cannot distinguish any products.
    if (!settings.records.length) return <Catalog {...props} searchHint="SKU or keyword"/>;
    const sample=!onFitmentChange && previewParts(catalog,settings,vehicleId,assembly,fit,sampleSearch);
    const facets=sample || pagination?.pitstop;
    const pending=onFitmentChange && (props.loading || (facets &&
        (facets.vehicleId!==vehicleId || facets.assembly!==assembly || facets.fit!==fit)));
    const count=id=>pending || !facets?'…':id?facets.counts[id]:facets.all;
    const clear=()=>{
        setSearch('');
        setJourney?.({vehicle});
        props.onClearFilters?.();
        onFitmentChange?.(vehicleId,'','');
    };
    const previewSearch=sample && !props.onCatalogSearchChange ? {
        catalogSearch:sampleSearch,onCatalogSearchChange:e=>setSearch(e.target.value)
    } : {};
    return <><div className="ps-refine" role="group" aria-label="Compatibility" aria-busy={Boolean(pending)}>
        {assembly && <button className="ps-reset" onClick={()=>setJourney?.(prev=>({...prev,assembly:''}))}>{assembly} ×</button>}
        {Object.entries({'':'All',...labels}).map(([id,label])=>
            <button key={id} aria-pressed={fit===id} onClick={()=>setJourney?.(prev=>({...prev,fit:id}))}>{label} · {count(id)}</button>)}
    </div>
        {onFitmentChange && !props.loading && !facets && <p className="ps-alert" role="alert">
            Compatibility filters are unavailable. Refresh to load current store settings.</p>}
        <Catalog {...props} {...previewSearch} onClearFilters={clear} catalog={sample?sample.products:catalog}
            searchLabel="Search catalog · Find part or SKU" searchHint="Part number, SKU or keyword"/>
    </>;
}
