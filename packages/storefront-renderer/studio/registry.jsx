"use client";
import React, {useState,useEffect} from 'react';
import {Menu, ShoppingBag, Search, ArrowRight, List, LayoutGrid} from 'lucide-react';
import {EditorSelectionFrame, getHeroSlides, getReferenceThemeStyle, LinkSlot} from '../reference/referenceCore';
import {useStudio} from './context';
import {studioLink} from './journeyLinks';
import {Dialog} from './shop';
import {modules} from '#studio-components';

export const studios = Object.freeze({
    forma:{...modules.forma,bag:'Your designs',heading:'Product & print'},
    chapter:{...modules.chapter,bag:'Book bag',heading:'About this edition'},
    boxly:{...modules.boxly,bag:'Your gift boxes',heading:'Inside this gift'},
    pitstop:{...modules.pitstop,bag:'Parts cart',heading:'Part specifications'},
    jora:{...modules.jora,bag:'Your pieces',heading:'Details & measurements'},
    'express-market':{...modules['express-market'],bag:'Basket',heading:'Product information'},
    'nordic-living':{...modules['nordic-living'],bag:'Bag',heading:'Materials & measurements'},
    'brutalist-streetwear':{...modules['brutalist-streetwear'],bag:'Bag',heading:'Details / fit',stacked:true},
    'neon-gaming':{...modules['neon-gaming'],bag:'Cart',heading:'Technical specifications'},
    'single-product':{...modules['single-product'],bag:'Bag',heading:'Inside the product'}
});
const links = rows=>rows.flatMap(row=>[row,...(row.children || [])]);
export function StudioNav({theme,brandName,navLinks,onSearch,cartCount,LinkComponent,badges}) {
    const {settings,categories=[]} = useStudio(theme.presentationVariant,theme);
    const {Nav,bag,Tray} = studios[theme.presentationVariant];
    const [open,setOpen]=useState(false);
    const Link = props=><LinkSlot {...props} LinkComponent={LinkComponent}/>;
    const close=()=>setOpen(false);
    const entry=studioLink(theme);
    const brand=<Link href="/" className="su-brand">{theme.logoUrl?<img src={theme.logoUrl} alt={brandName}/>:brandName}</Link>;
    const search=<button className="su-search" onClick={onSearch} aria-label="Search products"><Search size={20}/><span>Search products</span></button>;
    const cart=<Link className="su-cart" href="/cart" aria-label={bag+' ('+cartCount+')'}><ShoppingBag size={19}/><span>{bag}</span> {cartCount}</Link>;
    const menu=<button className="su-menu" aria-label="Open navigation" onClick={()=>setOpen(true)}><Menu size={23}/></button>;
    const navigation=<nav>{navLinks.slice(0,3).map((n,i)=><Link key={i} href={n.url}>{n.label}</Link>)}</nav>;
    return <header className="su-nav"><Nav {...{theme,brand,search,cart,menu,navigation,settings,categories,Link}}/>
        {Tray && <Tray LinkComponent={LinkComponent}/>}
        {open && <Dialog title="Navigation" close={close}><nav className="su-drawer" onClick={close}>
            {brand}{badges}
            {entry && <Link href={entry.href}>{entry.label}</Link>}
            {links(navLinks).map((n,i)=><Link key={i} href={n.url}>{n.label}</Link>)}
            <Link href="/account">Account</Link><Link href="/track">Track order</Link>{cart}
        </nav></Dialog>}
    </header>;
}
export function StudioHome(props) {
    const {theme,products=[],editor,enabledSections,renderSection,afterHeroContent,sectionProducts={},categories=[],LinkComponent}=props;
    const {settings,setCategories,products:sample,inventory,load,setInventory}=useStudio(theme.presentationVariant,theme);
    const {Hero,Card,Workspace,Merchandise}=studios[theme.presentationVariant];
    const details = sample || sectionProducts.__studio || [];
    const find = p=>details.find(d=>d._id===p._id) || inventory?.[p._id] || p;
    const catalog = products.map(find);
    const categoryKey=JSON.stringify(categories);
    useEffect(()=>{setCategories?.(JSON.parse(categoryKey));},[categoryKey,setCategories]);
    const missing=catalog.filter(p=>!p.variants?.length).map(p=>p._id).join(',');
    useEffect(()=>{
        if(!missing || !load) return;
        let current=true;
        load(missing.split(',')).then(result=>{
            if(current) setInventory(prev=>({...prev,...Object.fromEntries(result.map(p=>[p._id,p]))}));
        }).catch(()=>{}); // A card action can still retrieve the product through the normal picker.
        return ()=>{current=false;};
    },[missing,load,setInventory]);
    const slides = theme.hero.hidden ? [] : getHeroSlides(theme.hero);
    const [position,setPosition]=useState(0);
    const selection=editor?.heroSelection;
    const slide=(selection ? slides.find(item=>item.id===selection.id) : slides[position]) || slides[0];
    const switcher=slides.length>1 && <div className="su-slides">{slides.map((s,i)=>
        <button type="button" key={s.id||i} aria-pressed={slide===s} onClick={event=>{
            if (editor) event.stopPropagation();
            if (selection) selection.select(s.id);
            else setPosition(i);
        }}>{s.title || i+1}</button>)}</div>;
    const data={...props,slide,slides,switcher,catalog,details,settings,Card,LinkComponent};
    return <div className="su-home" data-phone={settings.phone} data-height={theme.hero.height} data-homepage-composition={theme.presentationVariant} style={{...getReferenceThemeStyle(theme),'--tile-fit':settings.tileFit,'--scene-light':1-(theme.hero.overlayOpacity||0)/100}}>
        {theme.hero.hidden ? <h1 className="sr-only">{props.shopName}</h1> :
            <EditorSelectionFrame editor={editor} id="hero" label="Hero" slideId={slide?.id} locked>
                <Hero {...data}/>
            </EditorSelectionFrame>}
        {afterHeroContent}
        {enabledSections.map((section,i)=>{
            if(section.type==='CategoryList' && Merchandise) return <EditorSelectionFrame key={section.id} editor={editor} id={'section:'+section.id} label="Categories">
                <div id={'section-'+section.id} className={section.mobileSettings?.isVisible===false ?
                    (section.desktopSettings?.isVisible===false?'hidden':'hidden md:block'):
                    (section.desktopSettings?.isVisible===false?'md:hidden':'')}>
                    <Merchandise {...data} section={section}/>
                </div></EditorSelectionFrame>;
            return renderSection(section,i);
        })}
        {theme.allProducts?.isEnabled!==false && <EditorSelectionFrame editor={editor} id="allProducts" label="All Products" locked>
            <Workspace {...data} Catalog={Catalog}/>
        </EditorSelectionFrame>}
    </div>;
}
export function Categories({categories=[],filters,onCategoryChange}) {
    return <nav className="su-cats" aria-label="Product categories">{[...new Set(['All',...categories])].map(c=>
        <button aria-pressed={(filters?.category||'All')===c} key={c} onClick={()=>onCategoryChange?.(c)}>{c}<ArrowRight size={15}/></button>)}</nav>;
}
export function Catalog({theme,catalog,Card,LinkComponent,filters={},pagination={},priceInput={},catalogSearch='',loading,searchLabel='Search catalog',searchHint='Search catalog',
    onCatalogSearchChange=()=>{},onSortChange=()=>{},onStockChange,onMinPriceChange,onMaxPriceChange,onPriceApply,onCategoryChange,
    onPageChange,onClearFilters,onRatingChange,categories=[],list,setList,extra,rail,aside,settings}) {
    const [open,setOpen]=useState(false);
    return <section id="products" className="su-catalog">
        <div className="su-bar"><div><h2 tabIndex={-1}>{theme.allProducts.title || 'All Products'}</h2><p>{theme.allProducts.subtitle}</p></div>
            <div className="su-controls">
            <input value={catalogSearch} onChange={onCatalogSearchChange} aria-label={searchLabel} placeholder={searchHint}/>
            <select aria-label="Sort products" value={filters.sort} onChange={onSortChange}>
                <option value="newest">Newest</option><option value="priceAsc">Price low</option><option value="priceDesc">Price high</option>
                <option value="ratingDesc">Top rated</option><option value="nameAsc">A to Z</option></select>
            <button onClick={()=>setOpen(true)}>Filters</button>
            {setList && <button aria-label={list?'Grid view':'List view'} onClick={()=>setList(!list)}>{list?<LayoutGrid size={18}/>:<List size={18}/>}</button>}
            </div>
        </div>
        {open && <Dialog title="Filter products" close={()=>setOpen(false)}><div className="su-filters">
            <h2>Filters</h2><select aria-label="Category" value={filters.category} onChange={e=>onCategoryChange(e.target.value)}>
                {[...new Set(['All',...categories])].map(c=><option key={c}>{c}</option>)}</select>
            <label><input type="checkbox" checked={filters.stock==='in'} onChange={e=>onStockChange(e.target.checked?'in':'')}/> In stock</label>
            <label>Minimum price<input type="number" min="0" value={priceInput.min??''} onChange={onMinPriceChange}/></label>
            <label>Maximum price<input type="number" min="0" value={priceInput.max??''} onChange={onMaxPriceChange}/></label>
            <label>Minimum rating<select value={filters.minRating||0} onChange={e=>onRatingChange?.(+e.target.value)}>{[0,1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
            {extra}<button onClick={onClearFilters}>Clear filters</button>
            <button className="su-buy" onClick={()=>{onPriceApply?.();setOpen(false);}}>Show products</button>
        </div></Dialog>}
        <div className="su-workspace">{rail}<div aria-busy={Boolean(loading)}>
        {loading && <p role="status">Updating products…</p>}
        <div className={'su-grid '+(list?'su-list':'')} style={{'--columns':theme.layout.productColumnsDesktop,'--phone':theme.layout.productColumnsMobile}}>
            {catalog.map((product,index)=><Card key={product._id} {...{product,index,LinkComponent,settings}}/>)}
        </div>
        {!catalog.length && !loading && <div className="su-empty">No matching products. <button onClick={onClearFilters}>Clear filters</button></div>}
        {pagination.pages>1 && <div className="su-pages" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()}>
            <button type="button" disabled={loading || pagination.page<=1} onClick={()=>onPageChange?.(pagination.page-1)}>Previous</button>
            {pagination.page} / {pagination.pages}
            <button type="button" disabled={loading || pagination.page>=pagination.pages} onClick={()=>onPageChange?.(pagination.page+1)}>Next</button>
        </div>}
        </div>{aside}</div>
    </section>;
}
