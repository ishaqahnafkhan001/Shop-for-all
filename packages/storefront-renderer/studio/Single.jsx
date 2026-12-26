"use client";
import React,{useState} from 'react';
import {getImageUrl,LinkSlot} from '../reference/referenceCore';
import {Photo,Price,Buy,Options,Stepper,Facts,Inspect,TileLink,money,usePurchase,productUrl,facts} from './shop';

export function Nav({menu,brand,cart,search,theme,Link}) {
    return <div className="su-head">{brand}<nav>
        {!theme.hero.hidden && <Link href="/#introduction">Overview</Link>}
        {theme.allProducts?.isEnabled!==false && <Link href="/#products">Catalog</Link>}</nav>
        {search}{cart}{menu}</div>;
}
function Story({product,settings,slide,LinkComponent,switcher}) {
    const sale=usePurchase(product);
    const [sheet,set]=useState(false);
    const [split,drag]=useState(50);
    const images=product.images || [];
    const benefits=[...settings.benefits.split('\n').filter(Boolean).map(point=>({point})),...(product.features||[])];
    const [feature,explore]=useState(0);
    const media=product.videos?.find(src=>typeof src==='string' && /^https:\/\//i.test(src));
    const controls=<><Options sale={sale} buttons/><Stepper quantity={sale.quantity} max={sale.max} onChange={sale.setCount}/></>;
    const actions=<div className="su-actions"><Buy sale={sale}/><Buy sale={sale} buy/></div>;
    return <div className="single-story" id="introduction">
        <div className="single-intro">
            <Photo src={slide?.desktopImage || sale.selected?.image || getImageUrl(product)} alt={product.title} wide priority>
                {slide?.mobileImage && <source media="(max-width:767px)" srcSet={slide.mobileImage}/>}
            </Photo>
            <div className="single-copy">
                <small>{slide?.badgeText || product.category} {slide?.discountText}</small>
                <h1>{slide?.title || product.title}</h1><p>{slide?.subtitle}</p>
                <LinkSlot LinkComponent={LinkComponent} href={productUrl(product)}>{product.title} ↗</LinkSlot>
                <Price sale={sale}/>{controls}{actions}
                {!sale.stock && <a href="#products">Browse other products</a>}
            </div>
        </div>
        {switcher}
        {settings.story && <>
            {(benefits.length>0 || product.description) && <section className="single-features">
                <div><h2>{product.title}</h2><p>{product.description}</p>
                    <div>{benefits.map((f,i)=><button key={i} aria-pressed={feature===i} onClick={()=>explore(i)}>
                        {f.point || f.title}{feature===i && <span>{f.reason || f.value}</span>}</button>)}</div>
                </div>
                <Photo src={images[feature+1] || sale.selected?.image || getImageUrl(product)} alt={product.title}/>
            </section>}
            {settings.video && media && <video controls preload="none" src={media} aria-label={product.title}/>}
            {settings.comparison && images.length>=2 && <section className="single-compare">
                <Photo src={images[0]} alt="Before"/><div style={{clipPath:'inset(0 '+(100-split)+'% 0 0)'}}><Photo src={images[1]} alt="After"/></div>
                <input aria-label="Before and after" type="range" value={split} onChange={e=>drag(+e.target.value)}/>
            </section>}
            {facts(product).length>0 && <div className="single-spec"><h2>Specifications</h2><Facts product={product}/></div>}
        </>}
        {settings.sticky && <aside className="su-dock single-dock">
            <button className="single-config" onClick={()=>set(true)}><strong>{product.title}</strong>
                <span>{sale.selected?.attributes?.map(a=>a.value).join(' / ')} × {sale.quantity} · {money(sale.price==null?null:sale.price*sale.quantity)} ⌃</span></button>
            <Buy sale={sale}/><Buy sale={sale} buy/>
        </aside>}
        {sheet && <Inspect sale={sale} LinkComponent={LinkComponent} close={()=>set(false)}/>}
    </div>;
}
export function Hero(props) {
    const {settings,details,catalog}=props;
    const product=settings.productId?details.find(d=>d._id===settings.productId):details[0] || catalog[0];
    return product?<Story {...props} key={product._id} product={product}/>:<div className="su-empty"><h1>Featured product unavailable</h1>
        <a href="#products">Browse catalog</a></div>;
}
export function Card({product,LinkComponent}) {
    const sale=usePurchase(product);
    return <article className="su-tile"><TileLink {...{sale,LinkComponent}}>
        <Photo src={getImageUrl(product)} alt={product.title}/><h3>{product.title} ↗</h3><Price sale={sale}/></TileLink></article>;
}
export function Workspace({Catalog,...props}) {return <Catalog {...props}/>;}
