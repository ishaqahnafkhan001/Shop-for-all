"use client";
import React,{useState} from 'react';
import {LinkSlot,getImageUrl} from '../reference/referenceCore';
import {Link} from '../presentation/Runtime';
import {Photo,Price,Stepper,Facts,Dialog,money,TileLink,productUrl,usePurchase} from './shop';
import {Opening,Result,useGroup,choices,pick} from './journey';
import {Categories} from './registry';

export function Nav({menu,brand,cart,search,navigation}){
    return <div className="su-head">{menu}{brand}{navigation}{search}{cart}</div>;
}
function Piece({slot,row,options,update,link,compare}){
    const current=row?.product;
    const variants=choices(current,slot.variantIds);
    return <section className="jo-piece" aria-label={slot.name}>
        <div className="jo-line"><h3>{slot.name}</h3>
            {compare && options.length>1 && <button onClick={compare}>Compare two ↗</button>}
            {!slot.required && row && <button onClick={()=>update(null)}>Remove</button>}
        </div>
        <div className="jo-strip">{options.map(p=><button key={p._id} aria-pressed={current?._id===p._id}
            onClick={()=>update({...pick(p,null,slot.variantIds),quantity:1})}>
            <Photo alt="" src={getImageUrl(p)}/><span>{p.title}<b>{money(pick(p,null,slot.variantIds)?.price)}</b></span>
        </button>)}</div>
        {row?.missing?<p role="alert">{row.missing} is unavailable. Choose another piece{slot.required?'':' or remove it'}.</p>:
            !options.length && <p>Currently unavailable</p>}
        {current && <div className="jo-line">
            <LinkSlot LinkComponent={link} href={productUrl(current)}>Details ↗</LinkSlot>
            {variants.length>1 && <select aria-label={slot.name+' option'} value={row.variantId}
                onChange={e=>update({...variants.find(v=>v.variantId===e.target.value),quantity:1})}>
                {variants.map(v=><option key={v.variantId} disabled={!v.stock} value={v.variantId}>{v.label}{!v.stock?' · sold out':''}</option>)}
            </select>}
            {row.stock?<Stepper quantity={row.quantity} onChange={quantity=>update({...row,quantity})} max={row.stock}/>:<span>Unavailable</span>}
        </div>}
    </section>;
}
function Look({look,details,slide,LinkComponent,settings,group}) {
    const slots=look.slots.map(slot=>({...slot,options:slot.productIds.map(id=>details.find(p=>p._id===id)).filter(p=>choices(p,slot.variantIds).length)}));
    const [selected,set]=useState(()=>Object.fromEntries(slots.map(s=>{
        const prior=group.previous.find(l=>l.selection.role===s.id);
        const p=prior?s.options.find(p=>p._id===prior._id):s.options[0];
        const choice=pick(p,prior?.variantId,s.variantIds);
        if(prior&&!choice)return [s.id,{missing:prior.title,price:0,stock:0,quantity:prior.quantity}];
        return [s.id,choice && (prior||!group.editing)?{...choice,quantity:prior?.quantity||1}:null];
    })));
    const [compare,show]=useState(null);
    const [expanded,expand]=useState(false);
    const rows=slots.flatMap(s=>selected[s.id]?[{...selected[s.id],role:s.id}]:[]);
    const total=rows.reduce((sum,r)=>sum+r.price*r.quantity,0);
    const unavailable=slots.some(s=>s.required&&!selected[s.id])||rows.some(r=>!r.stock);
    return <div className="jo-look" data-portrait={settings.portrait}>
        <div className="jo-portrait"><Photo src={look.photo||slide?.desktopImage||getImageUrl(slots[0].options[0]||{})} alt={look.name} priority wide/>
            <div><small>THE OCCASION EDIT　 /　{look.occasion}</small><h1>{look.name}</h1></div>
        </div>
        <div className="jo-compose">
            <header><span>Style your look</span><small>{rows.length} OF {slots.length} PIECES</small></header>
            {slots.map(slot=><Piece key={slot.id} slot={slot} row={selected[slot.id]} options={slot.options}
                update={row=>set(prev=>({...prev,[slot.id]:row}))} link={LinkComponent}
                compare={settings.comparison?()=>show(slot.options.slice(0,2)):null}/>)}
            <div className="jo-total" data-tray={settings.tray}>
                {expanded && <div>{rows.map(row=><p key={row.role}>{row.quantity} × {row.product?.title||row.missing} · {row.label||'Unavailable'}</p>)}</div>}
                <div className="jo-line"><button aria-expanded={expanded} onClick={()=>expand(!expanded)}>
                    {rows.length} pieces {expanded?'−':'+'}<strong aria-live="polite">{money(total)}</strong></button>
                    <button className="su-buy" disabled={unavailable||group.busy} onClick={()=>group.commit(look.id,rows)}>
                        {group.editing?'Update look':'Add look'} →</button></div>
                <Result group={group}/>
            </div>
        </div>
        {compare && <Dialog title="Compare pieces" close={()=>show(null)}><div className="jo-compare">
            {compare.map(p=><div key={p._id}><Photo alt={p.title} src={getImageUrl(p)}/><h3>{p.title}</h3>
                <p>{money(pick(p)?.price)}</p><Facts product={p}/></div>)}
        </div></Dialog>}
    </div>;
}
export function Hero(props){
    const {details,settings}=props;
    const group=useGroup('jora');
    const [active,set]=useState('');
    const looks=settings.records.filter(l=>l.slots?.[0]?.productIds.some(id=>details.some(p=>p._id===id)));
    const look=looks.find(l=>l.id===(group.previous[0]?.selection.recordId||active))||looks.find(l=>l.occasion===settings.featured)||looks[0];
    if(!look)return <Opening {...props}/>;
    if(group.previous.length&&look.id!==group.previous[0].selection.recordId)return <p id="studio" className="su-empty">
        This look is no longer available. <Link href="/cart">Return to cart →</Link></p>;
    return <div id="studio"><nav className="jo-occasions">{looks.map(l=><button key={l.id} aria-pressed={l.id===look.id}
        onClick={()=>set(l.id)} disabled={!!group.editing}>{l.occasion}</button>)}</nav>
        <Look key={look.id+group.previous.length} {...props} group={group} look={look}/></div>;
}
export function Card({product,LinkComponent}){
    const sale=usePurchase(product);
    return <article className="su-tile"><TileLink {...{sale,LinkComponent}}><Photo alt={product.title} src={getImageUrl(product)}/>
        <small>{product.category}</small><h3>{product.title}</h3><Price sale={sale}/></TileLink></article>;
}
export function Extra({settings,product}){
    return settings.records.some(r=>r.slots.some(s=>s.productIds.includes(product._id)))?<Link href="/#studio">← Style with the look</Link>:null;
}
export function Workspace({Catalog,...props}){return <Catalog {...props} rail={<Categories {...props}/>}/>;}
