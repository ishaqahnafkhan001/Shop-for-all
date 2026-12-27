"use client";
import React,{useState,useEffect} from 'react';
import {getImageUrl} from '../reference/referenceCore';
import {Link} from '../presentation/Runtime';
import {Photo,Price,TileLink,usePurchase,money,Dialog} from './shop';
import {useStudio} from './context';
import {Opening,Result,pick,choices,useSaved,useGroup} from './journey';
import * as JourneyData from '@scaleup/storefront-theme/journeys';

const {windowLabel,windowRef,windowStart}=JourneyData.default||JourneyData;

export function Nav({brand,search,menu,cart,Link}){
    return <div className="su-head">{brand}<Link href="/#studio">Build a box</Link><nav><Link href="/#products">Gift shop</Link></nav>{search}{cart}{menu}</div>;
}
const blank={step:0,items:[],recordId:'',budget:'',recipient:'',occasion:'',message:'',wrap:'',card:'',deliveryRef:''};

function useDelivery({settings,draft,group,edit}) {
    const {deliveryWindows,cart}=useStudio();
    const [request,refresh]=useState(0);
    const [snapshot,save]=useState(null);
    const active=draft.step>=3 && !!(settings.windows?.length || draft.deliveryRef);
    const key=active ? [group.subdomain,draft.step,request,group.error].join('/') : '';
    useEffect(()=>{
        if(!key || !deliveryWindows)return;
        const controller=new AbortController();
        deliveryWindows(controller.signal).then(data=>{
            if(!controller.signal.aborted)save({key,rows:data});
        }).catch(()=>{if(!controller.signal.aborted)save({key,failed:true});});
        return ()=>controller.abort();
    },[key,deliveryWindows]);
    if(!active)return {};
    const pending=!!deliveryWindows && snapshot?.key!==key;
    const failed=!pending && snapshot?.failed;
    const preview=(settings.windows||[]).filter(w=>windowStart(w)>Date.now()).map(w=>({
        ref:windowRef(w),label:windowLabel(w),remaining:w.boxes
    }));
    const slots=(deliveryWindows ? (pending ? [] : snapshot?.rows||[]) : preview).map(row=>{
        const used=cart.filter(l=>l.selection?.kind==='boxly' && l.selection.deliveryRef===row.ref &&
            l.selection.groupId!==group.editing).length;
        return {...row,full:row.remaining<=used};
    });
    const selected=slots.find(s=>s.ref===draft.deliveryRef);
    const blocked=!!draft.deliveryRef && (!selected||selected.full);
    const text=pending?'Checking delivery windows…':failed?'Could not check windows. Standard delivery is still available.':
        blocked?'Choose another window or standard delivery.':!deliveryWindows?'Preview only. Availability is checked in the store.':
        slots.some(s=>!s.full)?'Times are in Dhaka. A place is reserved when you order. Shipping is calculated at checkout.':
        'No windows are open. Standard delivery is available.';
    const control=<div className="bx-delivery">
        <label>Delivery window (optional)
            <select value={draft.deliveryRef||''} onChange={e=>edit({deliveryRef:e.target.value})}>
                <option value="">Standard delivery</option>
                {!!draft.deliveryRef&&!selected&&<option value={draft.deliveryRef} disabled>{pending?'Checking…':'Previous window unavailable'}</option>}
                {slots.map(row=><option key={row.ref} disabled={row.full} value={row.ref}>{row.label}{row.full?' · Full':''}</option>)}
            </select>
        </label>
        <p role="status">{text}</p>
        {deliveryWindows&&<button type="button" disabled={pending} onClick={()=>refresh(v=>v+1)}>Refresh windows</button>}
    </div>;
    return {control,blocked};
}
function fromGroup(lines){
    const container=lines.find(l=>l.selection.role==='box');
    const base=container?.selection;
    const packaging=Object.fromEntries(lines.filter(l=>l.selection.role!=='gift').map(l=>[l.selection.role,l.variantId]));
    return {...blank,...base,packaging,step:1,items:lines.filter(l=>l.selection.role==='gift').map(l=>({id:l._id,variantId:l.variantId,count:l.quantity})),
        wrap:lines.find(l=>l.selection.role==='wrap')?._id||'',card:lines.find(l=>l.selection.role==='card')?._id||''};
}
function Gift({rule,p,add,room,count}){
    const [id,choose]=useState('');
    const sale=pick(p,id);
    if(!sale)return null;
    const reason=!sale.stock?'Sold out':count>=rule.limit?'Limit reached':rule.units>room?'Box full':'';
    return <article>
        <Photo src={getImageUrl(p)} alt={p.title}/><strong>{p.title}</strong>
        <p>{money(sale.price)} · {rule.units} slot{rule.units>1?'s':''}</p>
        {choices(p).length>1&&<select aria-label={p.title+' option'} value={sale.variantId} onChange={e=>choose(e.target.value)}>
            {choices(p).map(v=><option key={v.variantId} value={v.variantId} disabled={!v.stock}>{v.label}</option>)}</select>}
        <button disabled={!!reason} aria-label={(reason||'Add')+' '+p.title} onClick={()=>add(sale.variantId)}>{reason||'+ Add'}</button>
    </article>;
}
export function Hero(props){
    const {settings,details,slide}=props;
    const {setJourney}=useStudio();
    const group=useGroup('boxly');
    const [draft,set,ready]=useSaved('gift-draft',blank,true);
    const [peek,show]=useState(false);
    const [loaded,mark]=useState('');
    const [notice,notify]=useState('');
    const item=id=>details.find(p=>p._id===id);
    const boxes=settings.records.filter(r=>item(r.productId)&&r.items.some(i=>item(i.productId)));
    const box=boxes.find(b=>b.id===draft.recordId)||boxes[0];
    const edit=(patch)=>{notify('');set(prev=>({...prev,recordId:prev.recordId||box?.id||'',...patch}));};
    const delivery=useDelivery({settings,draft,group,edit});
    useEffect(()=>{
        if(!ready||!box)return;
        if(group.previous.length && loaded!==group.editing){set(fromGroup(group.previous));mark(group.editing);return;}
        // Switching sizes, restoring a draft or reopening an older cart can
        // leave a note for a box that no longer has a message field.
        if(!box.messageLimit && draft.message && (!draft.recordId || draft.recordId===box.id)){
            set({...draft,message:''});
            notify('This box does not accept messages. Your gift message was removed.');
            return;
        }
        const url=new URL(window.location.href);
        const gift=url.searchParams.get('gift');
        if(gift && !group.editing && !url.searchParams.has('editSelection')){
            const rule=box.items.find(i=>i.productId===gift);
            const used=draft.items.reduce((n,i)=>n+(box.items.find(t=>i.id===t.productId)?.units||0)*i.count,0);
            const count=draft.items.filter(i=>i.id===gift).reduce((n,i)=>n+i.count,0);
            const chosen=pick(details.find(p=>p._id===gift),url.searchParams.get('v'));
            if(rule&&chosen?.stock&&count<rule.limit&&used+rule.units<=box.capacity){
                const found=draft.items.find(i=>i.id===gift&&i.variantId===chosen.variantId);
                set({...draft,recordId:box.id,step:1,items:found?draft.items.map(i=>i===found?{...i,count:i.count+1}:i):[...draft.items,{id:gift,variantId:chosen.variantId,count:1}]});
            }else notify('Check remaining space, quantity limits and availability for this gift.');
            window.history.replaceState(window.history.state,'',window.location.pathname+'#studio');
        }
    },[ready,box,draft,group.editing,group.previous,loaded,set,details]);
    useEffect(()=>{setJourney?.({box});},[box?.id,setJourney]);
    if(!box)return <Opening {...props}/>;
    const line=(id,role,variantId,quantity=1)=>{
        const choice=pick(item(id),variantId||draft.packaging?.[role]);
        return {...choice,missing:!choice && (item(id)?.title||'Unavailable '+role),role,quantity};
    };
    const pack=line(box.productId,'box',draft.packaging?.box||box.variantId);
    const rules=id=>box.items.find(i=>i.productId===id);
    const content=draft.items.map(i=>({...line(i.id,'gift',i.variantId,i.count),units:rules(i.id)?.units||0}));
    const used=content.reduce((n,r)=>n+r.units*r.quantity,0);
    const wrap=draft.wrap||box.wraps[0];
    const packaging=[pack,...(wrap?[line(wrap,'wrap')]:[]),...(draft.card?[line(draft.card,'card')]:[])];
    const total=rows=>rows.reduce((n,r)=>n+(r.price||0)*r.quantity,0);
    const charge=total(packaging),subtotal=total(content),sum=charge+subtotal;
    const diff=Number(draft.budget)-sum;
    const over=Number(draft.budget)>0&&diff<0;
    const rows=[...packaging,...content];
    const differentBox=draft.recordId&&draft.recordId!==box.id;
    const messageTooLong=draft.message.length>box.messageLimit;
    const invalid=differentBox||(box.variantId&&pack.variantId!==box.variantId)||(wrap&&!box.wraps.includes(wrap))||(draft.card&&!box.cards.includes(draft.card))||used>box.capacity||rows.some(r=>!r.stock||r.quantity>r.stock)||content.some(r=>!r.units)||messageTooLong;
    const adjust=(id,variantId,delta)=>{
        const found=draft.items.find(i=>i.id===id&&i.variantId===variantId);
        edit({items:found?draft.items.map(i=>i===found?{...i,count:i.count+delta}:i).filter(i=>i.count>0):[...draft.items,{id,variantId,count:1}]});
    };
    const steps=['Box',settings.contentsLabel||'Contents','Wrap','Message','Review'];
    const go=step=>{edit({step});document.getElementById('studio')?.scrollIntoView({block:'start'});};
    const submit=async()=>{
        if(await group.commit(box.id,rows.map(row=>row.role==='box'?{...row,fields:{
            message:draft.message,recipient:draft.recipient,occasion:draft.occasion,
            ...(draft.deliveryRef?{deliveryRef:draft.deliveryRef}:{})}}:row))){
            set({...blank,recordId:box.id});mark('');notify('Your gift is packed. Start another box or review your cart.');
        }
    };
    const list=<div className="bx-list">{content.map((l,i)=><div key={i}>
        <span>{l.quantity} × {l.product?.title||'Unavailable'} · {money((l.price||0)*l.quantity)}</span>
        <button aria-label={'Remove '+(l.product?.title||'unavailable gift')} onClick={()=>adjust(draft.items[i].id,draft.items[i].variantId,-1)}>−</button></div>)}</div>;
    const options=(ids,role,active)=><div className="bx-wrap">{ids.map(id=>{
        const p=item(id);return <button key={id} disabled={!pick(p)?.stock} aria-pressed={active===id} onClick={()=>edit({[role]:id,packaging:{...draft.packaging,[role]:''}})}>
            {p&&<Photo alt="" src={getImageUrl(p)}/>}{p?.title||'Unavailable'} · {money(pick(p)?.price)}</button>;
    })}</div>;
    return <section id="studio" className="bx-build" data-step={draft.step}>
        <div className="bx-scene">
            {!draft.step&&slide?.desktopImage?<Photo src={slide.desktopImage} alt={slide.title} wide priority/>:<div className="bx-package" data-ribbon={settings.ribbon}>
                {content.flatMap((r,i)=>Array.from({length:Math.min(r.quantity,box.capacity)},(_,j)=>
                    <Photo key={i+'-'+j} alt={r.product?.title||'Unavailable'} src={getImageUrl(r.product||{})}/>))}
                {used===0&&<span>Choose a gift</span>}</div>}
            <button className="bx-mini" onClick={()=>show(true)}>View box · {used}/{box.capacity} slots · {money(sum)}</button>
            <div className="bx-tally"><small>Illustrative preview · {used} of {box.capacity} slots</small>
                {list}
                <p>Gifts <b>{money(subtotal)}</b></p><p>Box, wrap & card <b>{money(charge)}</b></p>
                <strong aria-live="polite">Subtotal <b>{money(sum)}</b></strong></div>
        </div>
        <div className="bx-tools">
            <nav aria-label="Build a box">{steps.map((s,i)=><button key={i} aria-current={i===draft.step?'step':undefined}
                onClick={()=>go(i)}>{i+1} · {s}</button>)}</nav>
            <h1>{draft.step===0?(settings.opening||slide?.title||'Build a gift box'):steps[draft.step]}</h1>
            {draft.step===0&&<>
                {settings.questions&&<><label>Recipient<input placeholder="Who is it for?" maxLength={120} value={draft.recipient} onChange={e=>edit({recipient:e.target.value})}/></label>
                <label>Occasion<input placeholder="Birthday, thank you…" maxLength={120} value={draft.occasion} onChange={e=>edit({occasion:e.target.value})}/></label></>}
                <label>Budget in BDT (optional)<input type="number" min="0" value={draft.budget} onChange={e=>edit({budget:e.target.value})}/></label>
                <label>Box size<select value={box.id} onChange={e=>edit({recordId:e.target.value,wrap:'',card:'',items:[],packaging:{}})}>
                    {boxes.map(b=><option key={b.id} value={b.id}>{b.name} · {b.capacity} slots · {money(pick(item(b.productId),b.variantId)?.price)}</option>)}</select></label>
                {boxes.length>1&&draft.items.length>0&&<small>Changing box size clears the contents and wrapping.</small>}
            </>}
            {draft.step===1&&<div className="bx-shelf">{box.items.map(rule=><Gift key={rule.id} rule={rule} p={item(rule.productId)}
                add={v=>adjust(rule.productId,v,1)} room={box.capacity-used} count={draft.items.filter(i=>i.id===rule.productId).reduce((n,i)=>n+i.count,0)}/>)}</div>}
            {draft.step===2&&<>{box.wraps.length?options(box.wraps,'wrap',wrap):<p>Standard packaging included.</p>}
                {!!box.cards.length&&<><h2>Optional card</h2>{options(box.cards,'card',draft.card)}
                    {draft.card&&<button onClick={()=>edit({card:''})}>Remove card</button>}</>}</>}
            {draft.step===3&&(box.messageLimit?<label>Gift message<textarea value={draft.message} rows="5" maxLength={box.messageLimit} onChange={e=>edit({message:e.target.value})}/>
                {draft.message.length}/{box.messageLimit}</label>:<p>Messages are unavailable for this box.</p>)}
            {draft.step===4&&<div>{rows.map((r,i)=><p key={i}>{r.quantity} × {r.product?.title||'Unavailable'} · {money((r.price||0)*r.quantity)}</p>)}
                <p>{draft.recipient}　{draft.occasion}</p><blockquote>{draft.message}</blockquote></div>}
            {delivery.control}
            <div role="status">{draft.budget>0&&<p>{over?'Over budget by ':'Remaining budget '}{money(Math.abs(diff))}</p>}
                {differentBox&&<p>Your original box is unavailable. <button onClick={()=>edit({recordId:box.id,wrap:'',card:'',packaging:{}})}>Review these gifts in {box.name}</button></p>}
                {rows.map((row,i)=>row.missing?<p key={i}>{row.missing} · option unavailable. Choose a replacement.</p>:null)}
                {messageTooLong && box.messageLimit>0 ? <p>Shorten your gift message to {box.messageLimit} characters or fewer.</p> :
                    invalid&&<p>Review unavailable items, wrapping and capacity.</p>}
                {!used && draft.step===4&&<p>Add at least one gift.</p>}{notice}</div>
            <Result group={group}/>
            <div className="bx-action">
                {draft.step>0&&<button onClick={()=>go(draft.step-1)}>Back</button>}
                {draft.step===4?<button className="su-buy" disabled={!used||invalid||delivery.blocked||group.busy} onClick={submit}>{group.editing?'Update box':'Add box'} · {money(sum)}</button>:
                    <button className="su-buy" onClick={()=>go(draft.step+1)}>{draft.step?'Continue':'Build a box'} →</button>}
            </div>
            <a href="#products">Shop individual gifts & sets ↘</a>
        </div>
        {peek&&<Dialog title="Box contents" close={()=>show(false)}><h2>{box.name}</h2>{list}
            <p>Gifts {money(subtotal)} · Packaging {money(charge)}</p><b>Subtotal {money(sum)}</b></Dialog>}
    </section>;
}
export function Extra({settings,product,currentVariant}){
    return settings.records.some(b=>b.items.some(i=>i.productId===product._id))?
        <Link href={'/?gift='+product._id+'&v='+(currentVariant?._id||'')+'#studio'}>Add to my box ↗</Link>:null;
}
export function Card({product,LinkComponent}){
    const sale=usePurchase(product);
    return <article className="su-tile"><TileLink {...{sale,LinkComponent}}><Photo alt={product.title} src={getImageUrl(product)}/>
        <h3>{product.title}</h3><Price sale={sale}/></TileLink></article>;
}
export function Workspace({Catalog,...props}){return <Catalog {...props}/>;}
