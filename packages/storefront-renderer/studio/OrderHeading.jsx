"use client";
import React from 'react';
import {Link} from '../presentation/Runtime';
import {getCartSubtotal} from '../normalizeProduct';
import {money,Photo} from './shop';
import {getImageUrl} from '../reference/referenceCore';

const headings={
    forma:['Your designs','Approve & order'],
    chapter:['Book bag','Delivery & order'],
    boxly:['Your gift boxes','Send your gifts'],
    pitstop:['Parts cart','Review parts & delivery'],
    jora:['Your pieces','Complete your look'],
    'express-market': ['Basket','Delivery details'],
    'nordic-living': ['Your selection','Arrange delivery'],
    'brutalist-streetwear': ['Your bag','Checkout'],
    'neon-gaming': ['Your setup','Confirm your build'],
    'single-product': ['Your order','Place your order']
};

// Presentation only. The existing quote and consent controls still determine the payable total.
export function OrderHeading({id,items,checkout=false}) {
    const count=items.reduce((total,item)=>total+item.quantity,0);
    const [cart,order]=headings[id];
    const focus=key=>()=>{
        const field=document.getElementById('checkout-'+key);
        field?.focus({preventScroll:true});
        field?.scrollIntoView({block:'center'});
    };
    return <header className="su-order">
        <div><Link href={checkout?'/cart':'/'}>← {checkout?'Back to Cart':'Continue shopping'}</Link>
            <h1 className="sf-heading">{!checkout && <span className="sr-only">Your Cart · </span>}{checkout?order:cart}</h1>
        </div>
        {id==='single-product' && items.length===1 && <div className="su-recap">
            <Photo src={items[0].selectedVariant?.image || getImageUrl(items[0])} alt=""/><strong>{items[0].title}</strong></div>}
        <div className="su-total">{count} {count===1?'item':'items'} · Subtotal <b>{money(getCartSubtotal(items))}</b></div>
        {checkout && <nav aria-label="Checkout sections">
            <button type="button" onClick={focus('full-name')}>Customer</button>
            <button type="button" onClick={focus('address')}>Delivery</button>
            <button type="button" onClick={focus('policy-consent')}>Review</button>
        </nav>}
    </header>;
}
