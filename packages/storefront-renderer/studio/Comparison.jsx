"use client";
import React from 'react';
import {Dialog,facts,money,Photo,productUrl} from './shop';
import {getImageUrl,LinkSlot} from '../reference/referenceCore';

export default function Comparison({items,close,LinkComponent}) {
    const rows=new Map();
    items.forEach((p,i)=>{
        const values=[{title:'Price',value:money(p.finalPrice)},{title:'Stock',value:p.stock>0?'In stock':'Out of stock'},
            {title:'Category',value:p.category},...facts(p)];
        for(const {title,value} of values){
            const key=title.trim().toLowerCase();
            if(!rows.has(key)) rows.set(key,{title,values:Array(items.length).fill(null)});
            rows.get(key).values[i]=value;
        }
    });
    return <Dialog title="Compare products" close={close}><h2>Compare products</h2>
        <div className="neon-table" tabIndex={0}><table><thead><tr><th scope="col">Hardware</th>
            {items.map(p=><th key={p._id} scope="col"><LinkSlot LinkComponent={LinkComponent} href={productUrl(p)}>
                <Photo src={getImageUrl(p)} alt=""/>{p.title}</LinkSlot></th>)}
        </tr></thead><tbody>{Array.from(rows.values()).map(({title,values})=>
            <tr key={title} data-different={new Set(values.filter(Boolean)).size>1}>
                <th scope="row">{title}</th>{values.map((v,i)=><td key={i}>{v || 'Not provided'}</td>)}
            </tr>)}</tbody></table></div></Dialog>;
}
