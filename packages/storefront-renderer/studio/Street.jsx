"use client";
import React,{useState} from 'react';
import {getImageUrl} from '../reference/referenceCore';
import {useStudio} from './context';
import {Buy,Campaign,Inspect,Options,Price,Photo,TileLink,usePurchase} from './shop';

export function Nav({settings,brand,menu,cart,search,navigation}) {
    const [pause,toggle]=useState(false);
    return <>{settings.ticker && <button className="street-ticker" aria-label={pause?'Play announcement':'Pause announcement'} onClick={()=>toggle(!pause)}>
        <span style={{animationPlayState:pause?'paused':'running'}}>{settings.ticker}</span></button>}
        <div className="su-head">{brand}{navigation}{search}{menu}{cart}</div></>;
}
export function Hero({settings,slide,LinkComponent,switcher,shopName}) {
    return slide?<div data-scale={settings.scale}><Campaign {...{slide,LinkComponent}}/>{settings.campaigns && switcher}</div>:<h1>{shopName}</h1>;
}
export function Extra({settings}) {
    return settings.sizeGuide?<details><summary>Size guide</summary><p style={{whiteSpace:'pre-line'}}>{settings.sizeGuide}</p></details>:null;
}
export function Card({product,index,LinkComponent}) {
    const sale=usePurchase(product);
    const {settings}=useStudio('brutalist-streetwear');
    const [open,set]=useState(false);
    const alt=product.images?.find(src=>src!==getImageUrl(product));
    return <article className="su-tile">
        <TileLink {...{sale,LinkComponent}}><div><Photo src={getImageUrl(product)} alt={product.title}/>{alt && <Photo src={alt} alt={product.title}/>}</div>
            <strong>{String(index+1).padStart(2,'0')} / {product.title}</strong><Price sale={sale}/></TileLink>
        <div className="street-options"><Options sale={sale} buttons/></div>
        {sale.variants.length>1 && <button className="street-select" onClick={()=>set(true)}>Select {sale.selected?.attributes.map(a=>a.name).join(' / ') || 'options'} ↗</button>}
        <Buy sale={sale}/>
        {open && <Inspect {...{sale,LinkComponent}} extra={<Extra settings={settings}/>} close={()=>set(false)}/>}
    </article>;
}
export function Workspace({Catalog,...props}) {
    return <div data-pattern={props.settings.pattern}><Catalog {...props}/></div>;
}
