"use client";
import React, { Suspense, useEffect, useState } from 'react';
import { ArrowUpRight, Crop, PencilRuler } from 'lucide-react';
import { getImageUrl, LinkSlot } from '../reference/referenceCore';
import { Link } from '../presentation/Runtime';
import { useStudio } from './context';
import { Opening } from './journey';
import { Photo, Price, TileLink, usePurchase } from './shop';

import { PrintEditor } from '#studio-tools';

function accent(settings) {
    const color = /^#[a-f0-9]{6}$/i.test(settings.studioColor) ? settings.studioColor : '#254ccb';
    const [r,g,b] = color.match(/\w\w/g).map(v => {
        const n = parseInt(v, 16) / 255;
        return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
    });
    return { '--fm': color, '--fm-contrast': r*.2126 + g*.7152 + b*.0722 > .179 ? '#000' : '#fff' };
}

export function Nav({ brand, menu, cart, search, navigation, settings, Link }) {
    return <div className="su-head" style={accent(settings)}>
        {brand}
        <Link className="fm-nav" href="/#studio"><Crop size={18}/>Studio</Link>
        {navigation}{search}{cart}{menu}
    </div>;
}

function identify() {
    const q = new URLSearchParams(window.location.search);
    return { id:q.get('make'), variant:q.get('variant'), edit:q.get('editSelection'),
        qty:Math.min(Math.max(+q.get('units') || 1,1),100) };
}

function makeLink(record, variantId, quantity = 1) {
    return '/?make=' + encodeURIComponent(record.id) +
        (variantId ? '&variant=' + encodeURIComponent(variantId) + '&units=' + quantity : '') + '#studio';
}

function match(record, product, variant) {
    return record.productId === product._id && !!record.surfaces?.length &&
        (!record.variantIds?.length || !variant || record.variantIds.includes(variant._id));
}

export function Hero(props) {
    const { settings, details, slide } = props;
    const { cart, subdomain } = useStudio('forma');
    const [intent, route] = useState({});
    const [revision, next] = useState(0);
    useEffect(() => {
        if (!subdomain) return;
        const load = () => route(identify());
        load();
        window.addEventListener('popstate', load);
        return () => window.removeEventListener('popstate', load);
    }, [subdomain]);
    const templates = settings.records.filter(r => r.surfaces?.length && details.some(p => r.productId === p._id));
    const item = intent.edit && cart.find(c => c.selection?.kind === 'forma' && c.selection.groupId === intent.edit);
    const chosen = templates.find(t => t.id === (item?.selection.recordId || intent.id));
    const template = chosen || templates.find(t => t.id===settings.featured || t.name===settings.featured) || templates[0];
    const product = template && details.find(p => p._id === template.productId);

    const choose = id => {
        if (subdomain) window.history.replaceState(window.history.state, '', makeLink({id}));
        next(n=>n+1);
        route({ id });
    };
    if (!template) return <div id="studio" className="fm-fallback"><Opening {...props}/></div>;
    return <section id="studio" className="fm-studio" style={accent(settings)}>
        <div className="fm-top">
            <div>
                <h1>{slide?.title || 'Print studio'}</h1>
                {slide?.subtitle && <p>{slide.subtitle}</p>}
            </div>
            <label><PencilRuler size={19} aria-hidden="true"/>Base product
                <select value={template.id} disabled={!!intent.edit || templates.length<2}
                    onChange={e=>choose(e.target.value)}>{templates.map(t=>
                    <option value={t.id} key={t.id}>{t.name}</option>)}</select>
            </label>
        </div>
        {intent.edit && !chosen ? <div className="su-empty">
            <p>This design or print area is unavailable. Your cart has not changed.</p>
            <Link href="/cart">Return to cart →</Link>
        </div> : <Suspense fallback={<div role="status" className="fm-wait">Preparing the print area…</div>}>
            <PrintEditor key={[template.id,item?.selection?.groupId,intent.variant,revision].join('/')}
                {...{ template, product, settings, item }} initialVariant={intent.variant} initialQty={intent.qty}
                reset={()=>choose(template.id)}/>
        </Suspense>}
    </section>;
}

export function Card({ product, LinkComponent }) {
    const sale = usePurchase(product);
    const { settings, theme } = useStudio('forma');
    const record = !theme.hero?.hidden && settings.records.find(r => match(r, product));
    return <article className="su-tile">
        <TileLink {...{sale, LinkComponent}}>
            <Photo src={getImageUrl(product)} alt={product.title}/>
            <small>{product.category}</small>
            <h3>{product.title}</h3>
            <Price sale={sale}/>
        </TileLink>
        {!sale.stock ? <span>Out of stock</span> : record &&
            <LinkSlot className="fm-custom" LinkComponent={LinkComponent} href={makeLink(record)}>
                Customize <ArrowUpRight size={17} aria-hidden="true"/>
            </LinkSlot>}
    </article>;
}

export function Extra({ settings, product, currentVariant, quantity, customOnly }) {
    const { theme } = useStudio('forma');
    const template = !theme.hero?.hidden && settings.records.find(r => match(r, product, currentVariant));
    if (!template) return customOnly ? <p>Printing is currently unavailable for this option.</p> : null;
    if (!currentVariant || currentVariant.stock<=0) return null;
    return <div className="fm-extra" style={accent(settings)}>
        {customOnly && <p>This option requires an approved design.</p>}
        <Link className="fm-custom" href={makeLink(template,currentVariant._id,quantity)}>
            Customize this option <ArrowUpRight size={19}/>
        </Link>
    </div>;
}

export function Workspace({ Catalog, ...props }) { return <Catalog {...props}/>; }
