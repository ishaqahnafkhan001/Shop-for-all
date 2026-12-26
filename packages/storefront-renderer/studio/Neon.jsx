"use client";
import React,{useState} from 'react';
import {getImageUrl,LinkSlot} from '../reference/referenceCore';
import {normalizeProduct} from '../normalizeProduct';
import {useStudio} from './context';
import {Campaign,Photo,Buy,Options,Price,TileLink,facts,usePurchase} from './shop';
import Comparison from './Comparison';

export function Nav({menu,brand,cart,search,categories,Link,settings}) {
    return <div className="su-head" data-light={settings.lighting}>{menu}{brand}
        {!!categories.length && <details><summary>Hardware</summary><div>{categories.filter(c=>c!=='All').map(c=>
            <Link key={c} href={'/categories/'+encodeURIComponent(c)}>{c}</Link>)}</div></details>}
        {search}{cart}</div>;
}
export function Hero({slide,shopName,LinkComponent,switcher}) {
    return slide?<><Campaign {...{slide,LinkComponent}}/>{switcher}</>:<h1>{shopName}</h1>;
}
export function Merchandise({settings,categoryDetails=[],categories=[],catalog,LinkComponent}) {
    if(!settings.panels) return null;
    const rows=categoryDetails.length?categoryDetails:categories.map(name=>({name}));
    return <nav className="neon-panels">{rows.map((c,i)=><LinkSlot key={c.name} LinkComponent={LinkComponent}
        href={'/categories/'+encodeURIComponent(c.slug || c.name)}>
        <small>0{i+1} /</small><strong>{c.name} ↗</strong>
        {catalog.find(p=>p.category===c.name) && <Photo src={getImageUrl(catalog.find(p=>p.category===c.name))} alt=""/>}
    </LinkSlot>)}</nav>;
}
export function Extra({product}) {
    const {compare,setCompare,settings,load}=useStudio('neon-gaming');
    const checked=compare.some(p=>p._id===product._id);
    const [failed,setFailed]=useState(false);
    const toggle=async()=>{
        setFailed(false);
        try {
            const p=!checked && load && !product.variants?.length ? (await load([product._id]))[0] : product;
            if(!p) throw new Error();
            setCompare?.(prev=>prev.some(row=>row._id===p._id)?prev.filter(row=>row._id!==p._id):
                prev.length<3?[...prev,normalizeProduct(p)]:prev);
        } catch { setFailed(true); }
    };
    return settings.compare && <><button className="neon-compare" aria-pressed={checked} onClick={toggle}
        disabled={!checked && compare.length>=3}>{checked?'✓ Selected':'+ Compare'}</button>
        {failed && <span role="alert">Could not load this product. Try again.</span>}</>;
}
export function Tray({LinkComponent}) {
    const {compare,setCompare,settings}=useStudio('neon-gaming');
    const [open,set]=useState(false);
    if(!settings.compare || !compare.length) return null;
    return <aside className="su-dock neon-tray"><div>{compare.map(p=>
        <button key={p._id} aria-label={'Remove '+p.title} onClick={()=>setCompare(compare.filter(i=>i._id!==p._id))}>{p.title} ×</button>)}</div>
        <button className="su-buy" disabled={compare.length<2} onClick={()=>set(true)}>Compare ({compare.length}/3)</button>
        {open && <Comparison items={compare} LinkComponent={LinkComponent} close={()=>set(false)}/>}
    </aside>;
}
export function Card({product,LinkComponent}) {
    const sale=usePurchase(product);
    const {settings}=useStudio('neon-gaming');
    return <article className="su-tile">
        <TileLink {...{sale,LinkComponent}}><Photo src={getImageUrl(product)} alt={product.title}/>
            <small>{product.category}</small><h3>{product.title}</h3></TileLink>
        {settings.specifications && <div className="neon-spec" tabIndex={0} role="group" aria-label="Key specifications">{facts(sale.product).slice(0,3).map((f,i)=>
            <span key={i}>{f.title} <b>{f.value}</b></span>)}</div>}
        <Price sale={sale}/><Options sale={sale}/><Buy sale={sale}/><Extra product={sale.product}/>
    </article>;
}
export function Workspace({Catalog,...props}) {
    const {settings,catalog,onClearFilters}=props;
    const [list,setList]=useState(settings.layout==='list');
    const [filter,select]=useState({});
    const fields=new Map();
    if(settings.specifications) for(const p of catalog) for(const f of facts(p)){
        if(!fields.has(f.title))fields.set(f.title,new Set());
        fields.get(f.title).add(f.value);
    }
    const extra=fields.size>0 && <fieldset><legend>Specifications on this page</legend>
        {[...fields].map(([key,values])=><label key={key}>{key}<select value={filter[key]||''}
            onChange={e=>select({...filter,[key]:e.target.value})}><option value="">Any</option>
            {[...values].map(v=><option key={v}>{v}</option>)}</select></label>)}</fieldset>;
    const matches=catalog.filter(p=>[...fields.keys()].every(k=>!filter[k] || facts(p).some(f=>f.title===k && f.value===filter[k])));
    return <Catalog {...props} {...{extra,list,setList}} catalog={matches} onClearFilters={()=>{select({});onClearFilters?.();}}/>;
}
