"use client";
import React, {useState,useEffect,useRef} from 'react';
import {Minus,Plus,X} from 'lucide-react';
import {formatPrice, getImageUrl, optimizeCloudinaryImage, getResponsiveImageSrcSet, LinkSlot} from '../reference/referenceCore';
import {normalizeProduct, getProductPresentation,getCardInventory} from '../normalizeProduct';
import {useStudio} from './context';

export const money = value => value == null ? 'Price unavailable' : formatPrice(value);
export const productUrl = item => '/products/' + (item.slug || item._id);
export function Photo({src,alt,priority=false,wide=false,children}) {
    const [failed,setFailed] = useState('');
    if(!src || failed === src) return <div className="su-missing">{alt || 'Image unavailable'}</div>;
    return <picture>{children}<img alt={alt || ''} width={wide?1600:720} height={wide?800:720} src={optimizeCloudinaryImage(src,{width:wide?1600:720})}
        srcSet={getResponsiveImageSrcSet(src,wide?[640,960,1440,1920]:[240,480,720,960])}
        sizes={wide?'100vw':'(max-width:767px) 80vw, 40vw'} loading={priority?'eager':'lazy'}
        fetchPriority={priority?'high':undefined} onError={()=>setFailed(src)}/></picture>;
}
export function Dialog({children,title,close,Control='button'}) {
    const dialog = useRef(null);
    useEffect(()=>{
        const el = dialog.current;
        el.showModal();
        return ()=>el.close();
    },[]);
    return <dialog className="su-dialog" ref={dialog} aria-label={title} onCancel={close}
        onClick={e=>{if(e.target===dialog.current)close();}}>
        <div><Control type="button" className="su-close" data-dialog-close="" aria-label="Close" onClick={close}><X/></Control>{children}</div>
    </dialog>;
}
export function Stepper({quantity,max,onChange,min=1}) {
    return <div className="su-step">
        <button type="button" aria-label="Decrease quantity" disabled={quantity<=min} onClick={()=>onChange(quantity-1)}><Minus size={16}/></button>
        <output>{quantity}</output>
        <button type="button" aria-label="Increase quantity" disabled={quantity>=max} onClick={()=>onChange(quantity+1)}><Plus size={16}/></button>
    </div>;
}
export const label = v => (v?.attributes || []).map(a=>a.value).join(' / ');
export const facts = p => [...(p.specifications || []),...(p.comments || [])].filter(f=>f.title && f.value);
export function Facts({product}) {
    return <dl className="su-facts">{facts(product).map(({title,value},i)=><div key={i}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>;
}
export function usePurchase(raw) {
    const {order,cart,inventory,products} = useStudio();
    const product = normalizeProduct(products?.find(p=>p._id===raw._id) || inventory?.[raw._id] || raw);
    const [id,choose] = useState('');
    const [count,setCount] = useState(1);
    const [added,setAdded] = useState('');
    const variants = product.variants.filter(v=>v.isActive!==false && v.status!=='archived');
    const selected = variants.find(v=>v._id===id) || variants.find(v=>v.stock>0 && !v.pricingHold) || variants[0];
    const attrs = Object.fromEntries((selected?.attributes||[]).map(a=>[a.name,a.value]));
    const view = getProductPresentation({...product, variants:selected?[selected]:[]},attrs);
    const price = selected ? view.displayFinalPrice : product.finalPrice;
    const original = selected ? view.baseOriginalPrice : product.compareAtPrice || product.sellingPrice;
    const stock = selected ? view.displayStock : getCardInventory(product).stock;
    const line = cart.find(p=>p._id===product._id && (p.variantId || p.selectedVariant?._id)===selected?._id);
    const max = Math.max(0,stock-(line?.quantity || 0));
    const quantity = Math.max(1,Math.min(count,max));
    const disabled = !max || price == null;
    async function add(buy=false) {
        if(disabled || !order) return;
        const success = await order(product,{selectedVariant:selected,quantity},buy);
        if(success) setAdded(product._id);
        return success;
    }
    const select = value=>{choose(value);setAdded('');setCount(1);};
    return {product,variants,selected,select,line,price,original,stock,quantity,max,setCount,disabled,add,added:added===product._id};
}
export function Price({sale}) {
    return <div className="su-price"><p>{money(sale.price)}</p>{sale.price!=null && sale.original>sale.price && <del>{money(sale.original)}</del>}<small className="sr-only">{sale.stock>0?sale.stock+' in stock':'Out of stock'}</small></div>;
}
export function Options({sale,buttons=false}) {
    const {variants,selected,select} = sale;
    const title = (selected?.attributes||[]).map(a=>a.name).join(' / ') || 'Options';
    if(variants.length<2) return label(selected)?<small>{label(selected)}</small>:null;
    if(buttons) return <fieldset className="su-options"><legend>{title}</legend>{variants.map((v,i)=>
        <button key={v._id} disabled={!v.stock || v.pricingHold} aria-pressed={selected?._id===v._id}
            onClick={()=>select(v._id)}>{label(v)||'Option '+(i+1)}</button>)}</fieldset>;
    return <select aria-label={title} value={selected?._id || ''} onChange={e=>select(e.target.value)}>
        {variants.map((v,i)=><option key={v._id} value={v._id} disabled={!v.stock || v.pricingHold}>{label(v)||'Option '+(i+1)}{!v.stock?' · Sold out':''}</option>)}
    </select>;
}
export function Buy({sale,buy=false,after,children}) {
    return <button className="su-buy" disabled={sale.disabled} onClick={async()=>{if(await sale.add(buy)) after?.();}}>
        {!sale.stock?'Out of stock':sale.disabled?'Unavailable':children || (buy?'Buy now':sale.added?'Added ✓':'Add to cart')}</button>;
}
export function Inspect({sale,close,LinkComponent,extra}) {
    const p = sale.product;
    return <Dialog title={p.title} close={close}><div className="su-inspect">
        <Photo src={sale.selected?.image || getImageUrl(p)} alt={p.title}/>
        <div><h2>{p.title}</h2><Price sale={sale}/><Options sale={sale} buttons/>{extra}
        <Stepper quantity={sale.quantity} max={sale.max} onChange={sale.setCount}/>
        <Buy sale={sale} after={close}/><LinkSlot LinkComponent={LinkComponent} href={productUrl(p)}>View full details →</LinkSlot></div>
    </div></Dialog>;
}
export function TileLink({sale,LinkComponent,children,className}) {
    return <LinkSlot LinkComponent={LinkComponent} className={className} href={productUrl(sale.product)}>{children}</LinkSlot>;
}
export function Campaign({slide,LinkComponent,children,scene=false}) {
    const src = slide.desktopImage || slide.mobileImage;
    return <section className="su-campaign" data-photo={!!src} style={{
        '--scene-x':(slide.desktopFocalPoint?.x??50)+'%', '--scene-y':(slide.desktopFocalPoint?.y??50)+'%',
        '--phone-x':(slide.mobileFocalPoint?.x??50)+'%', '--phone-y':(slide.mobileFocalPoint?.y??50)+'%'
    }}>
        <div className="su-scene">{src && <Photo src={src} alt={slide.title} wide priority>
            {!scene && slide.mobileImage && <source media="(max-width: 767px)" srcSet={slide.mobileImage}/>}
        </Photo>}{children}</div>
        <div className="su-headline">{slide.badgeText && <small>{slide.badgeText}</small>}{slide.discountText && <small>{slide.discountText}</small>}
            <h1>{slide.title}</h1>{slide.subtitle && <p>{slide.subtitle}</p>}
            {['primary','secondary'].map(key=>slide[key+'CtaText'] && slide[key+'CtaLink'] && (key==='primary' || slide.secondaryCtaLink!==slide.primaryCtaLink) &&
                <LinkSlot key={key} LinkComponent={LinkComponent} href={slide[key+'CtaLink']}>{slide[key+'CtaText']} ↗</LinkSlot>)}
        </div>
    </section>;
}
