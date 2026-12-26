"use client";
import React,{useState} from 'react';
import {getImageUrl,LinkSlot} from '../reference/referenceCore';
import {getCartSubtotal} from '../normalizeProduct';
import {Categories} from './registry';
import {useStudio} from './context';
import {Buy,Campaign,Inspect,Options,Photo,Price,Stepper,TileLink,money,usePurchase,label,facts} from './shop';

export function Nav({menu,brand,search,cart,navigation}) {
    return <div className="su-head">{menu}{brand}{search}{navigation}{cart}</div>;
}
export function Hero({slide,switcher,settings,LinkComponent,shopName}) {
    return settings.promotions && slide ? <div className="market-deal"><Campaign {...{slide,LinkComponent}}/>{switcher}</div> : <h1 className="sr-only">{shopName}</h1>;
}
export function Card({product,LinkComponent}) {
    const {settings,change}=useStudio('express-market');
    const sale=usePurchase(product);
    const [open,inspect]=useState(false);
    const unit=facts(sale.product).find(f=>/unit price|per kg|per litre/i.test(f.title));
    return <article className="su-tile">
        <button className="market-photo" aria-label={'Preview '+product.title} onClick={()=>inspect(true)}>
            <Photo src={sale.selected?.image || getImageUrl(product)} alt={product.title}/>
            {sale.price!=null && sale.original>sale.price && <b>−{Math.round(100*(1-sale.price/sale.original))}%</b>}
        </button>
        <div><TileLink {...{sale,LinkComponent}}>{product.title}</TileLink>
        <small>{unit && unit.title+' '+unit.value+' · '}{sale.stock>0?sale.stock+' in stock':'Out of stock'}</small>
        <Price sale={sale}/></div>
        <div className="market-add"><Options sale={sale}/>
        {!settings.quickAdd?<button className="su-buy" onClick={()=>inspect(true)}>Preview</button>:sale.line?
            <Stepper min={0} quantity={sale.line.quantity} max={sale.stock} onChange={n=>change(sale.line.cartItemId,n)}/>:
            <Buy sale={sale}>+ Add</Buy>}</div>
        {open && <Inspect sale={sale} LinkComponent={LinkComponent} close={()=>inspect(false)}/>}
    </article>;
}
function Basket({LinkComponent}) {
    const {cart,change}=useStudio();
    const total=money(getCartSubtotal(cart));
    return <aside className="market-basket"><h3>Basket</h3>
        {!cart.length && <p>Your basket is empty</p>}
        {cart.map(item=><div key={item.cartItemId}><strong>{item.title}</strong> {label(item.selectedVariant)}
            <Stepper quantity={item.quantity} min={0} max={item.stock} onChange={n=>change(item.cartItemId,n)}/></div>)}
        <LinkSlot LinkComponent={LinkComponent} className="su-buy" href="/cart">Basket · {total}</LinkSlot>
    </aside>;
}
export function Workspace(props) {
    const {Catalog,settings,LinkComponent}=props;
    const [list,setList]=useState(false);
    return <div data-density={settings.dense?'compact':'relaxed'}><Catalog {...props} {...{list,setList}}
        rail={settings.aisles && <Categories {...props}/>} aside={settings.basket && <Basket LinkComponent={LinkComponent}/>}/></div>;
}
