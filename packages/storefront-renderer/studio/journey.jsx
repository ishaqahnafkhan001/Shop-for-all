"use client";
import React,{useEffect,useState,useRef} from 'react';
import {normalizeProduct,getProductPresentation} from '../normalizeProduct';
import {useStudio} from './context';
import {Campaign,label} from './shop';

export function Opening({slide,shopName,LinkComponent}) {
    return slide?<Campaign {...{slide,LinkComponent}}/>:<h1>{shopName}</h1>;
}
export const newId=()=>globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
export function choices(product,allowed=[]) {
    if(!product)return [];
    const p=normalizeProduct(product);
    return p.variants.filter(v=>v.isActive!==false && v.status!=='archived' && (!allowed.length||allowed.includes(v._id))).map(v=>{
        const data=getProductPresentation({...p,variants:[v]},Object.fromEntries((v.attributes||[]).map(a=>[a.name,a.value])));
        return {product:p,variantId:v._id,label:label(v)||v.sku||'Standard',price:data.displayFinalPrice,
            stock:v.pricingHold||data.displayFinalPrice==null?0:data.displayStock};
    });
}
export function pick(product,variantId,allowed) {
    const vs=choices(product,allowed);
    // Never replace an explicit or restored variant with a different SKU.
    if(variantId)return vs.find(v=>v.variantId===variantId);
    return vs.find(v=>v.stock>0)||vs[0];
}
export function useGroup(kind) {
    const {addSelection,cart,subdomain}=useStudio();
    const [state,update]=useState({});
    const [editing,setEditing]=useState('');
    const pending=useRef(false);
    useEffect(()=>{const q=new URLSearchParams(window.location.search);
        if(q.has('editSelection'))setEditing(q.get('editSelection'));
    },[]);
    const previous=editing?cart.filter(l=>l.selection?.kind===kind&&l.selection.groupId===editing):[];
    const commit=async(recordId,rows,extra={})=>{
        if(!addSelection){update({error:'Preview only. Shopping is disabled here.'});return false;}
        if(pending.current)return false;
        pending.current=true;update({busy:true});
        try{
            if(editing && !previous.length)throw new Error('This selection is no longer in your cart. Return to your cart and start again.');
            const groupId=editing||newId();
            if(!rows.length||rows.some(r=>!r?.variantId||!r.product))throw new Error('Choose available options for each piece.');
            await addSelection(rows.map(({product,variantId,quantity=1,role,previews,fields})=>({product,variantId,quantity,previews,
                selection:{kind,groupId,recordId,role,...extra,...fields}})));
            if(editing) window.history.replaceState(window.history.state,'',window.location.pathname+'#studio');
            setEditing('');update({added:groupId});return true;
        }catch(error){update({error:error?.response?.data?.message||error.message||'Unable to add this selection. Try again.'});return false;}
        finally{pending.current=false;}
    };
    return {commit,previous,editing,subdomain,...state};
}
// Detail routes for a mapped edition or part must carry the same fulfillment
// context as the corresponding catalog action, including on a direct visit.
export function SelectionActions({kind,record,role,product,currentVariant,quantity,fields={},blocked,handleAddToCart,handleBuyNow}) {
    const group=useGroup(kind);
    const {addSelection}=useStudio();
    if(!record||!currentVariant||!addSelection)return <><button className="su-buy" onClick={handleAddToCart}>Add to cart</button><button onClick={handleBuyNow}>Buy now</button></>;
    const add=async buy=>{
        if(await group.commit(record.id,[{product,variantId:currentVariant._id,role,quantity}],fields)&&buy)
            window.location.assign('/checkout');
    };
    return <>
        <button className="su-buy" disabled={blocked||group.busy} onClick={()=>add(false)}>{blocked?'Incompatible':group.added?'Added ✓':'Add to cart'}</button>
        <button disabled={blocked||group.busy} onClick={()=>add(true)}>Buy now</button>
        {group.error&&<span role="alert">{group.error}</span>}
    </>;
}
export function Result({group}){
    if(group.error)return <p className="journey-error" role="alert">{group.error}</p>;
    return group.added?<p className="journey-saved" role="status">Added · <a href="/cart">Review cart →</a></p>:null;
}
// Saved lists are account-owned when signed in. Anonymous storage stays within this shop.
export function useLibrary(kind,initial) {
    const {library,subdomain}=useStudio();
    const [local,setLocal]=useSaved(kind,initial);
    const [remote,set]=useState(null);
    const [error,warn]=useState('');
    const queue=useRef(Promise.resolve());
    useEffect(()=>{
        if(!library)return;
        let active=true;
        library.read(kind).then(data=>{if(active)set({owner:library.id,data});})
            .catch(()=>{if(active)warn('Saved list unavailable. Try reloading.');});
        return ()=>{active=false;};
    },[kind,library,subdomain]);
    if(!library)return [local,setLocal,''];
    function save(data){
        set({owner:library.id,data});
        queue.current=queue.current.then(()=>library.save(kind,data)).then(()=>warn(''))
            .catch(()=>warn('Could not save changes to your account.'));
    }
    return [remote?.owner===library.id?remote.data:initial,save,error];
}
export function useSaved(name,initial,session=false){
    const {subdomain}=useStudio();
    const key=subdomain?'scaleup:'+subdomain+':'+name:'';
    const [value,set]=useState(initial);
    const [loaded,ready]=useState(null);
    useEffect(()=>{
        try{if(key){const saved=(session?sessionStorage:localStorage).getItem(key);if(saved)set(JSON.parse(saved));}}catch{/* private browser */}
        ready(key);
    },[key,session]);
    useEffect(()=>{if(loaded===key && key)try{(session?sessionStorage:localStorage).setItem(key,JSON.stringify(value));}catch{/* in-memory fallback */}},[loaded,key,value,session]);
    return [value,set,loaded===key];
}
