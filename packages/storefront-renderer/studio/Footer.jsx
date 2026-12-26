"use client";
import React from 'react';
import {studioLink} from './journeyLinks';
import {LinkSlot} from '../reference/referenceCore';

const formats={
    forma:['Blank products','Print support'],
    chapter:['Bookshop','Reader services'],
    boxly:['Gift shop','Delivery & gifting'],
    pitstop:['Parts index','Service desk'],
    jora:['Boutique','At your service'],
    'express-market':['Aisles & orders','Customer care'],
    'nordic-living':['Explore','Information'],
    'brutalist-streetwear':['Index / 01','Help / 02'],
    'neon-gaming':['Store directory','Support desk'],
    'single-product':['Discover','Help']
};
export function StudioFooter({brandName,theme,storeLinks,supportLinks,LinkComponent,contactHref,socialLinks,shopVerification,showPlatformBranding}) {
    const [shop,help]=formats[theme.presentationVariant];
    const entry=studioLink(theme);
    const group=(title,links)=><nav aria-label={title}><h3>{title}</h3>{links.map(({href,label},i)=>
        <LinkSlot key={i} href={href} prefetch={false} LinkComponent={LinkComponent}>{label}</LinkSlot>)}</nav>;
    return <footer className="su-footer">
        <div><h2>{brandName}</h2><p>{theme.footer.text}</p>
            {shopVerification?.isVerified && <strong>{shopVerification.label || 'Verified seller'}</strong>}
            {contactHref && <a href={contactHref}>{theme.footer.contactLabel || 'Contact store'}</a>}
            {socialLinks.map(s=><a href={s.href} key={s.key} rel="noreferrer">{s.label}</a>)}
        </div>
        {group(shop,entry?[entry,...storeLinks]:storeLinks)}{group(help,supportLinks)}
        <small>© {new Date().getFullYear()} {brandName}.{showPlatformBranding!==false && ' Powered by Scaleup.'}</small>
    </footer>;
}
