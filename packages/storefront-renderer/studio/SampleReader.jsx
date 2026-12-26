"use client";
import React,{useEffect,useState} from 'react';
import {getImageUrl} from '../reference/referenceCore';
import {Dialog,Photo,money} from './shop';
import {choices} from './journey';

import {useStudio} from './context';

function FixedPage({Control,page,zoom,number}) {
    const {readSamplePage}=useStudio('chapter');
    const [src,setSrc]=useState('');
    const [attempt,retry]=useState(0);
    useEffect(()=>{
        let active=true;
        Promise.resolve().then(()=>readSamplePage(page.id))
            .then(data=>{ if(active)setSrc(data); })
            .catch(()=>{ if(active)setSrc('error'); });
        return ()=>{active=false;};
    },[page.id,attempt,readSamplePage]);
    if (!src) return <p role="status">Loading page {number}…</p>;
    if (src==='error') return <div role="alert">
        <p>This page is unavailable or its permission has changed.</p>
        <Control onClick={()=>{setSrc('');retry(v=>v+1);}}>Try again</Control>
    </div>;
    return <img alt={page.alt} src={src} draggable="false" style={{width:zoom+'%',maxWidth:'none',height:'auto'}}
        onError={()=>setSrc('error')}/>;
}

export default function SampleReader({Control='button',book,product,initial=0,onMark,close,paper}) {
    const {title,description}=product;
    const variants=choices(product);
    const fixed=Boolean(book.pages?.length);
    const pages=fixed?book.pages:book.sample.split(/\r?\n---\r?\n/);
    const [index,go]=useState(Math.max(0,Math.min(pages.length-1,initial)));
    const [size,scale]=useState(22);
    const [zoom,magnify]=useState(100);
    const [marked,mark]=useState(null);
    return <Dialog Control={Control} title="Read sample" close={close}>
        <div className="ch-spread">
        <aside aria-label="About this book" tabIndex={0}>
            <Photo src={getImageUrl(product)} alt={title}/>
            <h2>{title}</h2>
            <p>{[book.author,book.publisher,book.language].filter(Boolean).join(' · ')}</p>
            <p>{description}</p>
            <dl>{book.editions.map(ed=>{
                const option=variants.find(v=>v.variantId===ed.variantId);
                return <div key={ed.id}><dt>{ed.format} · {ed.edition}</dt>
                    <dd>{option?.stock?money(option.price)+' · '+option.stock+' in stock':'Unavailable'}</dd></div>;
            })}</dl>
        </aside>
        <article className="ch-reader" data-paper={paper}>
            <header><small>AUTHORIZED SAMPLE　/　{index+1} OF {pages.length}</small>
                {fixed ? <div className="ch-zoom">
                    <Control aria-label="Zoom out" disabled={zoom<=100} onClick={()=>magnify(zoom-25)}>−</Control>
                    <Control aria-label="Fit page width" onClick={()=>magnify(100)}><output>{zoom}%</output></Control>
                    <Control aria-label="Zoom in" disabled={zoom>=300} onClick={()=>magnify(zoom+25)}>+</Control>
                </div> : <div><Control aria-label="Smaller type" disabled={size<=16} onClick={()=>scale(size-2)}>A−</Control>
                <Control aria-label="Larger type" disabled={size>=40} onClick={()=>scale(size+2)}>A+</Control></div>}</header>
            <h2>{title}</h2>
            <section key={index} tabIndex={0} aria-label={'Sample page '+(index+1)} aria-live="polite" style={{fontSize:size}}>
                {fixed ? <FixedPage Control={Control} page={pages[index]} number={index+1} zoom={zoom}/> : pages[index]}
            </section>
            <footer><Control disabled={!index} onClick={()=>go(index-1)}>← Previous</Control>
                <Control aria-pressed={marked===index} onClick={()=>{onMark(index);mark(index);}}>{marked===index?'Saved ✓':'Bookmark'}</Control>
                <Control disabled={index===pages.length-1} onClick={()=>go(index+1)}>Next →</Control></footer>
        </article>
        </div>
    </Dialog>;
}
