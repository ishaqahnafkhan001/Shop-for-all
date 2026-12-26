"use client";
import React,{useState} from 'react';
import {getImageUrl,LinkSlot} from '../reference/referenceCore';
import {Campaign,Inspect,Price,TileLink,usePurchase,Photo,productUrl} from './shop';

export function Nav({brand,menu,cart,search,navigation}) {
    return <div className="su-head">{menu}{navigation}{brand}{search}{cart}</div>;
}
function SceneProduct({product,LinkComponent,close}) {
    const sale=usePurchase(product);
    return <Inspect {...{sale,LinkComponent,close}}/>;
}
export function Hero({slide,slides,switcher,settings,details,catalog,LinkComponent,shopName}) {
    const [selected,inspect]=useState(null);
    const points=settings.points.filter(p=>p.slideId===slide?.id).map(p=>({...p,product:details.find(d=>d._id===p.productId)})).filter(p=>p.product);
    const interactive=settings.hotspots && points.length>0 && (slide?.desktopImage || slide?.mobileImage);
    const products=points.length ? [...new Map(points.map(p=>[p.productId,p.product])).values()] : catalog.slice(0,3);
    if(!slide) return <h1 className="sr-only">{shopName}</h1>;
    return <div className="nordic-room">
        <Campaign slide={slide} scene LinkComponent={LinkComponent}>
            {interactive && points.map(({x,y,product},i)=><button key={i} className="nordic-dot"
                aria-label={'Inspect '+product.title} style={{left:x*100+'%',top:y*100+'%'}} onClick={()=>inspect(product)}>+</button>)}
        </Campaign>
        {settings.rooms && slides.length>1 && switcher}
        {!interactive && <div className="nordic-links">{products.map(p=><LinkSlot LinkComponent={LinkComponent} key={p._id} href={productUrl(p)}>{p.title} ↗</LinkSlot>)}</div>}
        {selected && <SceneProduct product={selected} LinkComponent={LinkComponent} close={()=>inspect(null)}/>}
    </div>;
}
export function Merchandise({categoryDetails=[],categories=[],section,settings,LinkComponent}) {
    if(!settings.rooms) return null;
    const rooms=categoryDetails.length?categoryDetails:categories.map(name=>({name}));
    if(!rooms.length) return null;
    return <nav className="nordic-links"><h2>{section.settings?.title || 'Shop by room'}</h2>
        {rooms.map(room=><LinkSlot key={room.name} LinkComponent={LinkComponent} href={'/categories/'+encodeURIComponent(room.slug || room.name)}>{room.name} ↗</LinkSlot>)}</nav>;
}
export function Card({product,LinkComponent}) {
    const sale=usePurchase(product);
    const [open,set]=useState(false);
    return <article className="su-tile">
        <TileLink {...{sale,LinkComponent}}><Photo src={getImageUrl(product)} alt={product.title}/>
            <div><h3>{product.title}</h3><Price sale={sale}/></div></TileLink>
        <button className="nordic-peek" onClick={()=>set(true)} aria-label={'Inspect '+product.title}>+</button>
        {open && <Inspect {...{sale,LinkComponent}} close={()=>set(false)}/>}
    </article>;
}
export function Workspace({Catalog,...props}) {
    return <div data-gallery={props.settings.gallery}>
        {props.settings.materials && <blockquote>{props.settings.materials}</blockquote>}<Catalog {...props}/>
    </div>;
}
