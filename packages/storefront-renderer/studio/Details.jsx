"use client";
import React,{useState} from 'react';
import {Link} from '../presentation/Runtime';
import VariantSelector from '../presentation/VariantSelector';
import {Photo,Stepper,Facts,money} from './shop';
import {useStudio} from './context';
import {studios} from './registry';

export function StudioDetails({product,currentVariant,galleryImages,displayStock,baseOriginalPrice,displayFinalPrice,
    availableAttributes,selectedAttributes,handleVariantSelect,quantity,setQuantity,handleAddToCart,handleBuyNow,
    relatedContent,reviewContent,presentationVariant}) {
    const {settings} = useStudio(presentationVariant);
    const {Extra,Purchase,stacked,heading} = studios[presentationVariant];
    const [current,show]=useState(0);
    const images=galleryImages.filter(Boolean);
    const customOnly=presentationVariant==='forma' && settings.records?.some(template=>
        template.customOnly && template.productId===product._id &&
        (!template.variantIds?.length || template.variantIds.includes(currentVariant?._id)));
    const directPurchase=!customOnly && displayStock>0 && displayFinalPrice!=null;
    const buttons=Purchase?<Purchase {...{product,currentVariant,settings,quantity,handleBuyNow,handleAddToCart}}/>:<><button className="su-buy" onClick={handleAddToCart}>Add to cart</button><button onClick={handleBuyNow}>Buy now</button></>;
    return <article className="su-detail" data-sticky={settings.stickyDetails}>
        <nav><Link href="/">Shop</Link> / <Link href="/#products">Products</Link> / {product.title}</nav>
        <div className="su-detail-layout">
            <div className="su-gallery">
                {stacked && images.length?images.map((src,i)=><Photo key={i} src={src} alt={product.title+' '+(i+1)} priority={!i}/>):<>
                    <Photo src={images[current] || images[0]} alt={product.title} priority/>
                    {images.length>1 && <div className="su-thumbs">{images.map((src,i)=><button aria-label={'Image '+(i+1)} key={i}
                        aria-pressed={i===current} onClick={()=>show(i)}><Photo src={src} alt=""/></button>)}</div>}
                </>}
            </div>
            <aside><small>{product.category}</small><h1>{product.title}</h1>
                <div className="su-price">{money(displayFinalPrice)} {displayFinalPrice!=null && baseOriginalPrice>displayFinalPrice && <del>{money(baseOriginalPrice)}</del>}</div>
                <p role="status">{displayStock>0?displayStock+' in stock':'Out of stock'}</p>
                <VariantSelector availableAttributes={availableAttributes} selectedAttributes={selectedAttributes}
                    variants={product.variants} onSelect={(key,value)=>{show(0);handleVariantSelect(key,value);}}/>
                {Extra && <Extra {...{settings,product,currentVariant,selectedAttributes,quantity,customOnly}}/>}
                {directPurchase && <><Stepper quantity={quantity} max={displayStock} onChange={setQuantity}/><div className="su-actions">{buttons}</div></>}
                <details open><summary>{heading}</summary>
                    {product.description && <p>{product.description}</p>}
                    {product.features?.map((f,i)=><p key={i}><b>{f.point || f.title}</b> {f.reason || f.value}</p>)}
                    <Facts product={product}/>
                </details>
                <details><summary>Delivery</summary><p>Enter your delivery address at checkout to see shipping costs before ordering.</p></details>
            </aside>
        </div>
        {relatedContent}{reviewContent}
        {directPurchase && <div className="su-dock su-actions">{buttons}</div>}
    </article>;
}
