"use client";

import React, {useState} from 'react';
import {ArrowRight, Search, X} from 'lucide-react';
import {getImageUrl} from '../reference/referenceCore';
import {Photo,money} from '../studio/shop';

const layouts = {
    jora: {title:'The boutique', hint:'Search garments and jewellery', browse:'Latest pieces',
        meta: (p, records) => records.filter(row=>row.slots.some(slot=>slot.productIds.includes(p._id)))
            .map(row=>row.occasion).slice(0,2).join(' · ')},
    pitstop: {title:'Parts lookup', hint:'Part number, SKU or keyword', browse:'Parts index',
        meta: (p, records) => {
            const rule=records.find(row=>row.productId===p._id);
            return rule && [rule.number,rule.assembly].filter(Boolean).join(' / ');
        }},
    boxly: {title:'Find a gift', hint:'Search gifts and sets', browse:'From the gift shop',
        meta: (p, records) => records.find(row=>row.items.some(item=>item.productId===p._id))?.name},
    chapter: {title:'Book finder', hint:'Title, author or ISBN', browse:'New on the shelf',
        meta: (p, records) => {
            const book=records.find(row=>row.productId===p._id);
            return book && [book.author,book.publisher].filter(Boolean).join(' · ');
        }},
    forma: {title:'Pick a base', hint:'Search blank products', browse:'Product library',
        meta: (p, records) => records.find(row=>row.productId===p._id)?.surfaces.map(side=>side.name).join(' + ')}
};
export const hasJourneySearch = id => Object.hasOwn(layouts,id);

// Presentation only. Live requests use the existing catalog search and pagination.
// The Builder supplies a read-only catalog and retains local draft metadata.
export function JourneySearch({theme,dialogRef,query,change,result,retry,close,page,changePage,Link,preview}) {
    const id=theme.presentationVariant;
    const layout=layouts[id];
    const records=theme.studio?.[id]?.records||[];
    const active=query.trim();
    return <div className="js-finder" ref={dialogRef} role={preview?'region':'dialog'}
        aria-modal={preview?undefined:true} aria-label="Search products" data-preview={preview}
        onClick={event=>{if(event.target===event.currentTarget)close();}}>
        <section>
            <header><h2>{layout.title}</h2><button aria-label="Close search" onClick={close}><X/></button></header>
            <label><Search size={20}/><input type="search" aria-label="Search products" value={query}
                placeholder={layout.hint} onChange={event=>change(event.target.value)}/></label>
            <div key={page} className="js-results">
                {!result && <p role="status">Searching products…</p>}
                {result?.error && <p role="alert">Products could not load. <button onClick={retry}>Retry search</button></p>}
                {result && !result.error && <>
                    <p role="status">{!result.total?'No products found':active?result.total+(result.total===1?' result':' results'):layout.browse}</p>
                    <div>{result.products.map(p=><Link key={p._id} href={'/products/'+(p.slug||p._id)} onClick={preview?undefined:close}>
                        <Photo src={getImageUrl(p)} alt={p.title}/>
                        <div><small>{layout.meta(p,records)||p.category}</small><h3>{p.title}</h3>
                            <b>{p.pricingHold?'Price unavailable':money(p.finalPrice??p.pricing?.sellingPrice)}</b></div>
                        <ArrowRight size={18}/>
                    </Link>)}</div>
                    {active && result.pages>1 && <nav aria-label="Search results">
                        <button disabled={page===1} onClick={()=>changePage(page-1)}>Previous</button>
                        <span>{page} / {result.pages}</span>
                        <button disabled={page>=result.pages} onClick={()=>changePage(page+1)}>Next</button>
                    </nav>}
                </>}
            </div>
        </section>
    </div>;
}

export function PreviewSearch({theme,products,Link,close,catalog}) {
    const [localQuery,change]=useState('');
    const [page,go]=useState(1);
    const query=catalog?.actions.catalogSearch ?? localQuery;
    const needle=query.trim().toLowerCase();
    const records=theme.studio?.[theme.presentationVariant]?.records||[];
    const draftText=item=>[item?.number,item?.author,item?.isbn].join(' ');
    const productText=p=>[p.description,...(p.variants||[]).map(v=>v.sku)].join(' ');
    const matching=products.filter(p=>[p.title,productText(p),draftText(records.find(row=>row.productId===p._id))]
        .join(' ').toLowerCase().includes(needle));
    const result={total:matching.length,pages:Math.ceil(matching.length/12),
        products:matching.slice((page-1)*12,needle?page*12:4)};
    // Merge draft-only identifiers with catalog title matches before paging.
    // The server still checks each product against the shop and visibility rules.
    const controls=catalog?.actions;
    const remote=controls && needle;
    const search=text=>{
        go(1);
        if(!controls) return change(text);
        const term=text.trim().slice(0,80).toLowerCase();
        const ids=term ? [...new Set([
            ...records.filter(row=>draftText(row).toLowerCase().includes(term)).map(row=>row.productId),
            ...products.filter(p=>productText(p).toLowerCase().includes(term)).map(p=>p._id)
        ])].filter(Boolean).slice(0,100) : [];
        controls.onCatalogSearchChange({target:{value:text}},ids.length ? ids.join(',') : undefined);
    };
    const output=remote ? (controls.loading ? null : catalog.failed ? {error:true} :
        {...controls.pagination,products:catalog.products}) : result;
    return <JourneySearch {...{theme,query,Link,close}} preview result={output} retry={catalog?.retry}
        page={remote?controls.pagination.page:page} changePage={remote?controls.onPageChange:go}
        change={search}/>;
}
