"use client";
import React,{useState,useRef,Suspense} from 'react';
import {Link} from '../presentation/Runtime';
import {getImageUrl,LinkSlot} from '../reference/referenceCore';
import {Photo,Price,TileLink,productUrl,Stepper,usePurchase,money} from './shop';
import {Opening,Result,SelectionActions,useGroup,useLibrary,useSaved,choices} from './journey';
import {useStudio} from './context';

import { Reader } from '#studio-tools';
const empty={bookIds:[],bookmarks:{}};
const sortBy=['author','genre','language','publisher','series'];
export function Nav({brand,menu,cart,search,Link}){
    return <div className="su-head">{menu}<Link href="/#studio">Shelves</Link>{brand}{search}{cart}</div>;
}
function Sample({book,product,library,save,notice,paper}){
    const [open,show]=useState(false);
    const {readerButton:Control='button'}=useStudio('chapter');
    const button=useRef(null);
    const close=()=>{show(false);requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));};
    if(!book.sample?.trim() && !book.pages?.length)return null;
    return <><Control className="ch-sample" ref={button} onClick={()=>show(true)}>Read sample ↗</Control>
        {open&&<Suspense fallback={<p role="status">Opening sample…</p>}><Reader Control={Control} book={book} product={product} paper={paper}
            notice={notice} initial={library.bookmarks?.[book.id]}
            onMark={save && (index=>save({...library,bookmarks:{...library.bookmarks,[book.id]:index}}))}
            close={close}/></Suspense>}</>;
}
function Title({row,library,save,notice,settings,LinkComponent}){
    const {product,book}=row;
    const [id,set]=useState('');
    const [quantity,count]=useState(1);
    const group=useGroup('chapter');
    const vs=choices(product);
    const option=vs.find(v=>v.variantId===id);
    const listed=library.bookIds.includes(book.id);
    return <section className="ch-feature">
        <div className="ch-jacket"><Photo src={getImageUrl(product)} priority alt={product.title}/></div>
        <div>
            <small>{[book.language,book.genre,book.series].filter(Boolean).join('　 /　 ')}</small>
            <h1>{product.title}</h1>
            {book.profile?<details><summary>{book.author||'Author profile'}</summary><p>{book.profile}</p></details>:<p>{book.author}</p>}
            <p>{product.description}</p>
            <div className="ch-tools"><Sample book={book} product={product} {...{library,save,notice,paper:settings.paper}}/>
                <button disabled={!save} aria-pressed={listed} onClick={()=>save({...library,bookIds:listed?library.bookIds.filter(b=>b!==book.id):[...library.bookIds,book.id]})}>
                    {listed?'On reading list ✓':'+ Reading list'}</button>
                <LinkSlot href={productUrl(product)} LinkComponent={LinkComponent}>Book details ↗</LinkSlot></div>
            <fieldset><legend>Choose a physical edition</legend>
                {book.editions.map(ed=>{
                    const sale=vs.find(v=>v.variantId===ed.variantId);
                    return <button key={ed.id} disabled={!sale?.stock} aria-pressed={ed.variantId===id} onClick={()=>{set(ed.variantId);count(1);}}>
                        {ed.format} · {ed.edition} <b>{sale?.stock?money(sale.price):'Unavailable'}</b></button>;
                })}
            </fieldset>
            {option&&<div className="ch-tools"><Stepper max={option.stock} quantity={quantity} onChange={count}/>
                <button className="su-buy" disabled={!option.stock||group.busy} onClick={()=>group.commit(book.id,[{...option,quantity,role:'book'}])}>Add edition · {money(option.price*quantity)}</button></div>}
            <Result group={group}/>
        </div>
    </section>;
}
export function Hero(props) {
    const {settings,details,LinkComponent}=props;
    const [library,save,notice]=useLibrary('chapter',empty);
    const [state,set]=useSaved('shelf',{book:'',by:'',value:''},true);
    const [list,view]=useState(false);
    const strip=useRef(null);
    const rows=settings.records.map(book=>({book,product:details.find(p=>p._id===book.productId)})).filter(r=>r.product);
    const by=settings.order.split(',').map(k=>k.trim().toLowerCase()).filter(k=>sortBy.includes(k)&&rows.some(r=>r.book[k]));
    const filtered=rows.filter(({book:b})=>state.by==='list'?library.bookIds.includes(b.id):!state.value||b[state.by]===state.value);
    if(state.by==='series')filtered.sort((a,b)=>a.book.position-b.book.position);
    const active=filtered.find(r=>r.book.id===state.book)||filtered.find(r=>settings.featured&&r.book.author===settings.featured)||filtered[0];
    if(!rows.length)return <Opening {...props}/>;
    const change=n=>{const next=filtered[(filtered.indexOf(active)+n+filtered.length)%filtered.length];
        if(next){set({...state,book:next.book.id});strip.current?.querySelector('[data-key="'+next.book.id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});}};
    return <div id="studio" className="ch-opening">
        <nav aria-label="Shelves"><button onClick={()=>set({book:'',by:'',value:''})}>Bookseller’s shelf</button>
            {by.map(k=><select key={k} value={state.by===k?state.value:''} aria-label={'Browse by '+k} onChange={e=>set({by:k,value:e.target.value,book:''})}>
                <option value="">{k[0].toUpperCase()+k.slice(1)}</option>
                {[...new Set(rows.map(r=>r.book[k]).filter(Boolean))].map(v=><option value={v} key={v}>{v}</option>)}</select>)}
            <button onClick={()=>set({by:'list',value:'',book:''})}>Reading list ({library.bookIds.length})</button>
        </nav>
        {notice}
        {active?<Title key={active.book.id} row={active} {...{library,save,notice,settings,LinkComponent}}/>:<h1 className="su-empty">This shelf is empty. Choose another shelf.</h1>}
        <div className="ch-next"><h2>{state.value||'On the shelf'}</h2>
            <button onClick={()=>view(!list)}>{list?'Covers':'List view'}</button>
            <button aria-label="Previous book" disabled={!active} onClick={()=>change(-1)}>←</button>
            <button aria-label="Next book" disabled={!active} onClick={()=>change(1)}>→</button></div>
        <div className="ch-shelf" data-small={settings.compact} data-list={list} ref={strip}>{filtered.map(({book,product})=>
            <button key={book.id} data-key={book.id} onClick={()=>set({...state,book:book.id})} aria-pressed={book.id===active?.book.id}>
                <Photo src={getImageUrl(product)} alt=""/><strong>{product.title}</strong><small>{book.author}</small></button>)}</div>
    </div>;
}
export function Purchase(props){
    const record=props.settings.records.find(r=>r.productId===props.product._id && r.editions.some(e=>e.variantId===props.currentVariant?._id));
    return <SelectionActions {...props} kind="chapter" role="book" record={record}/>;
}
export function Extra({product,settings}){
    const book=settings.records.find(r=>r.productId===product._id);
    const [library,save,notice]=useLibrary('chapter',empty);
    return book&&<div className="ch-info"><p>{[book.author,book.language,book.publisher].filter(Boolean).join(' · ')}</p>
        {book.isbn&&<p>ISBN {book.isbn}</p>}
        {book.editions.map(e=><p key={e.id}>{e.format} · {e.edition}</p>)}
        {notice}
        <Sample book={book} product={product} library={library} save={save} notice={notice} paper={settings.paper}/>
        <Link href="/#studio">← Return to shelf</Link></div>;
}
export function Card({product,LinkComponent}){
    const sale=usePurchase(product);
    const {settings}=useStudio('chapter');
    const book=settings.records.find(r=>r.productId===product._id);
    return <article className="su-tile"><TileLink {...{sale,LinkComponent}}><Photo alt={product.title} src={getImageUrl(product)}/>
        <div><h3>{product.title}</h3><p>{book?.author}</p></div><Price sale={sale}/></TileLink></article>;
}
export function Workspace({Catalog,...props}){return <Catalog {...props}/>;}
