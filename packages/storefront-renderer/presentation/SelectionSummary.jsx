"use client";
import React from 'react';

const labels = {
    jora: 'Look', pitstop: 'Part', boxly: 'Gift box', chapter: 'Edition', forma: 'Design',
};
const fits = {
    confirmed: 'Confirmed fit', universal: 'Universal', unverified: 'Unverified fit', incompatible: 'Incompatible',
};

export const fixedComponents = item => ['jora', 'boxly'].includes(item.selection?.kind);
export const unitLabel = item => labels[item.selection?.kind] || 'Selection';
const info = item => item.selectionInfo || item.selection;
const join = values => values.filter(v => typeof v === 'string' && v.trim()).join(' · ');
const attributes = item => join((item.attributes || item.selectedVariant?.attributes || [])
    .filter(a => a.name !== 'default').map(a => a.value));

export function selectionPosition(item, items) {
    const grouped = items.filter(row => row.selection?.kind === item.selection?.kind);
    const ids = [...new Set(grouped.map(row => row.selection.groupId))];
    const group = item.selection.groupId;
    return { number: ids.indexOf(group) + 1, first: grouped.find(row => row.selection.groupId === group) === item };
}

function SelectionFacts({ item, privateDetails }) {
    const record = info(item);
    const { vehicle, number, status, author, isbn, format, edition, fee } = record;
    if (record.kind === 'pitstop') return <>
        <div>{join([number, vehicle])}</div>
        <div>{fits[status] || 'Unverified fit'}</div>
    </>;
    if (record.kind === 'chapter') return <>
        <div>{join([edition, format, author])}</div>
        {isbn && <div>ISBN {isbn}</div>}
    </>;
    if (record.kind === 'forma') return <>
        {Number.isFinite(fee) && <div>Includes ৳ {fee} customization per item</div>}
        {privateDetails && Array.isArray(item.previews) && <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
            {item.previews.filter(p => typeof p.src === 'string' && p.src.startsWith('data:image/png;base64,')).map(p =>
                <figure key={p.side}><img width="84" height="84" src={p.src} alt={p.side + ' proof'}
                    style={{maxWidth:'100%',height:84,objectFit:'contain'}}/><figcaption>{p.side}</figcaption></figure>)}
        </div>}
    </>;
    if (record.kind === 'boxly' && record.role === 'box') {
        const {recipient, occasion, message} = item.selection;
        return <>
            {record.deliveryWindow && <div>Delivery · {record.deliveryWindow}</div>}
            {privateDetails && <div>{join([recipient, occasion])}</div>}
            {privateDetails && message && <blockquote dir="auto" style={{whiteSpace:'pre-wrap',margin:'4px 0'}}>“{message}”</blockquote>}
        </>;
    }
    return null;
}

// Used in cart, checkout, order history and tracking. Never render private text
// or design data on the public lookup page, even if a caller includes it.
export function SelectionLine({item, items, privateDetails = false}) {
    if (!item.selection) return null;
    const record = info(item);
    const {number} = selectionPosition(item, items);
    return <div data-selection={record.kind}
        style={{fontSize:13, lineHeight:1.5, overflowWrap:'anywhere', marginBlock:'6px'}}>
        <strong>{unitLabel(item)} {number} · {join([record.name, record.roleName])}</strong>
        <SelectionFacts item={item} privateDetails={privateDetails}/>
    </div>;
}

// Fulfillment is grouped by instance, never by SKU or template. The order table
// below this list retains the immutable per-line prices, totals and discounts.
export function SelectionGroups({ items = [], merchant = false, renderDesign }) {
    const grouped = new Map();
    for (const item of items) {
        const id = item.selection?.groupId;
        if (!id) continue;
        if (!grouped.has(id)) grouped.set(id, []);
        grouped.get(id).push(item);
    }
    if (!grouped.size) return null;
    return <div data-selection-groups="" style={{textAlign:'left',marginBlock:14,minWidth:0}}>
        {[...grouped].map(([id, rows]) => {
            const head = rows.find(row => row.selection.role === 'box') || rows[0];
            const record = info(head);
            const {number} = selectionPosition(head, items);
            const title = merchant && record.kind === 'boxly' ? 'Packing list' : unitLabel(head);
            return <section key={id} data-selection-group={id} aria-label={title + ' ' + number}
                style={{padding:'12px 16px',border:'1px solid #d8dce3',background:'#fff',color:'#172136',
                    marginBottom:10,overflowWrap:'anywhere',fontSize:14,lineHeight:1.55}}>
                <strong>{title} {number} · {record.name}</strong>
                <SelectionFacts item={head} privateDetails={merchant}/>
                <ul style={{padding:0,marginTop:6}}>{rows.map((row,i) =>
                    <li key={i} style={{borderTop:'1px solid #e5e7eb',paddingBlock:4}}>
                        {info(row).roleName && <span>{info(row).roleName} · </span>}
                        <b>{row.quantity} × {row.title}</b>
                        {attributes(row) && <span> · {attributes(row)}</span>}
                        {merchant && row.sku && <span> · {row.sku}</span>}
                    </li>)}</ul>
                {record.kind === 'forma' && renderDesign?.(head)}
            </section>;
        })}
    </div>;
}
