import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isSafeThemeUrl, sanitizeThemeUrl } from '@scaleup/storefront-theme';
import { Check, ChevronRight, Files, FolderOpen, Globe, LayoutGrid, Link2, PanelsTopLeft, Search, ShoppingBag, Tags, X } from 'lucide-react';
import { BuilderButton, BuilderInput, inputClass } from '../builderUi.jsx';
import { getDestinationGroups, productLinkOptions } from '../storeBuilderLinks.js';

const icons = { Pages: Files, Products: ShoppingBag, Categories: Tags, Collections: FolderOpen, Sections: LayoutGrid, Policies: PanelsTopLeft, 'Custom URL': Globe };
const destinations = Object.keys(icons);
const LinkOptions = createContext({ groups: getDestinationGroups({}) });

export function LinkOptionsProvider({ theme, products, categories, categoryDetails, collections, onCollectionFound, onProductsFound, searchProducts, searchCollections, emptySections, children }) {
    const groups = useMemo(() => getDestinationGroups({ theme, products, categories, categoryDetails, collections, emptySections }),
        [theme, products, categories, categoryDetails, collections, emptySections]);
    return <LinkOptions.Provider value={{ groups, onCollectionFound, onProductsFound, searchProducts, searchCollections }}>{children}</LinkOptions.Provider>;
}

// Fetch only when the product picker is open. Keep this independent of the
// featured-products selector so it retains its own filters and checked items.
function PagedDestinations({ group, query, renderRows }) {
    const { searchProducts, searchCollections } = useContext(LinkOptions);
    const [page, setPage] = useState(1);
    const [results, setResults] = useState(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const timer = setTimeout(async () => {
            try {
                const load = group === 'Products' ? searchProducts : searchCollections;
                const { products, collections, pages } = await load({ query, page, signal });
                const rows = group === 'Products' ? productLinkOptions(products) : collections.map(collection => ({
                    url: '/collections/' + encodeURIComponent(collection.slug), label: collection.title, collection
                }));
                if (!signal.aborted) setResults({ rows, pages });
            } catch {
                if (!signal.aborted) setResults({ error: true });
            }
        }, query ? 240 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [group, query, page, attempt, searchProducts, searchCollections]);

    const changePage = next => { setPage(next); setResults(null); };
    if (!results) return <p role="status" className="p-4 text-center text-sm text-slate-500">Finding {group.toLowerCase()}…</p>;
    if (results.error) return <div className="space-y-2 p-4 text-center text-sm" role="alert">
        <p>Could not load {group.toLowerCase()}. Check your connection and try again.</p>
        <BuilderButton variant="secondary" onClick={() => { setResults(null); setAttempt(value => value + 1); }}>Try again</BuilderButton>
    </div>;
    return <>
        {renderRows(results.rows)}
        {results.pages > 1 && <div className="flex items-center justify-between gap-2 pt-3 text-sm">
            <BuilderButton disabled={page === 1} variant="secondary" onClick={() => changePage(page - 1)}>Back</BuilderButton>
            <span>{page} / {results.pages}</span>
            <BuilderButton disabled={page >= results.pages} variant="secondary" onClick={() => changePage(page + 1)}>Next</BuilderButton>
        </div>}
    </>;
}

function DestinationDialog({ label, value, initialGroup, onSelect, close, trigger, collectionsOnly = false }) {
    const dialog = useRef(null);
    const titleId = useId();
    const { groups, searchProducts, searchCollections } = useContext(LinkOptions);
    const [group, setGroup] = useState(initialGroup);
    const [query, setQuery] = useState('');
    const [custom, setCustom] = useState(value);
    const url = custom.trim();
    const valid = !!url && isSafeThemeUrl(url) && sanitizeThemeUrl(url) === url &&
        (!/^https?:/i.test(url) || URL.canParse(url));
    const filter = query.trim().toLowerCase();
    const Icon = icons[group];

    useLayoutEffect(() => {
        const node = dialog.current;
        // Tapping a button in WebKit does not necessarily give it focus.
        node.showModal();
        return () => {
            node.close();
            if (trigger.isConnected) trigger.focus({ preventScroll: true });
        };
    }, [trigger]);

    const renderRows = rows => rows.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
            {rows.map(item => (
                <button type="button" key={item.url} aria-pressed={item.url === value} aria-label={item.label} onClick={() => onSelect(item)}
                    className="flex min-h-14 min-w-0 items-center gap-2 rounded-xl border border-slate-200 p-2 text-left hover:border-indigo-300 focus-visible:outline-indigo-500 aria-pressed:border-indigo-500 aria-pressed:bg-indigo-50">
                    {item.image ? <img src={item.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> :
                        <span className="rounded-lg bg-slate-100 p-2.5 text-slate-600"><Icon aria-hidden="true" size={18} /></span>}
                    <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-semibold text-slate-900">{item.label}</span>
                        <span className="block truncate text-xs text-slate-500">{item.url}</span>
                    </span>
                    {item.url === value && <Check size={16} className="shrink-0 text-indigo-600" aria-hidden="true" />}
                </button>
            ))}
        </div>
    ) : <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
        {filter ? 'No matches. Try a different search.' : `No ${group.toLowerCase()} are available yet.`}
    </p>;

    return (
        <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close(); }}
            onKeyDown={event => {
                event.stopPropagation();
                if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') event.preventDefault();
            }}
            className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,38rem)] max-w-none overflow-y-auto rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-3">
                <div>
                    <p className="text-xs text-slate-500">{label}</p>
                    <h2 id={titleId} className="text-lg font-bold">{collectionsOnly ? 'Choose collection' : 'Choose destination'}</h2>
                </div>
                <button type="button" className="rounded-lg p-3 hover:bg-slate-100" onClick={close} aria-label="Close link picker"><X size={18} /></button>
            </div>
            <div className="space-y-4 p-4">
                {!collectionsOnly && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Destination type">
                    {destinations.map(type => {
                        const TypeIcon = icons[type];
                        return <button key={type} type="button" aria-pressed={group === type} onClick={() => { setGroup(type); setQuery(''); }}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 aria-pressed:bg-indigo-600 aria-pressed:text-white">
                            <TypeIcon size={14} aria-hidden="true" /> {type}
                        </button>;
                    })}
                </div>}
                {group === 'Custom URL' ? <>
                    <BuilderInput label="Custom URL" value={custom} onChange={event => setCustom(event.target.value)}
                        placeholder="https://example.com" help="Use a website, store path, anchor, email link or phone link."
                        error={url && !valid ? 'Enter a complete URL or a path beginning with /.' : ''}
                        onKeyDown={event => { if (event.key === 'Enter' && valid) { event.preventDefault(); onSelect({ url }); } }} />
                    <BuilderButton disabled={!valid} onClick={() => onSelect({ url })}>Use this link</BuilderButton>
                </> : <>
                    <label className="relative block">
                        <Search aria-hidden="true" className="absolute left-3 top-3 text-slate-400" size={16} />
                        <input type="search" className={`${inputClass} min-h-10 pl-9`} placeholder={`Search ${group.toLowerCase()}`}
                            aria-label={`Search ${group.toLowerCase()}`} value={query} onChange={event => setQuery(event.target.value)} />
                    </label>
                    {group === 'Sections' && <p className="text-xs text-slate-500">Only sections shown on both desktop and mobile are listed. Empty product rows are hidden.</p>}
                    {(group === 'Products' && searchProducts) || (group === 'Collections' && searchCollections && (collectionsOnly || groups.Collections.length >= 50))
                        ? <PagedDestinations key={group + filter} group={group} query={filter} renderRows={renderRows} /> :
                        renderRows(groups[group].filter(item => `${item.label} ${item.url}`.toLowerCase().includes(filter)))}
                </>}
            </div>
        </dialog>
    );
}

export function CollectionSearch({ disabled, onChange, selected }) {
    const [trigger, setTrigger] = useState(null);
    const { onCollectionFound } = useContext(LinkOptions);
    const close = () => setTrigger(null);
    return <>
        <BuilderButton disabled={disabled} variant="secondary" onClick={event => setTrigger(event.currentTarget)}>Search all collections</BuilderButton>
        {trigger && <DestinationDialog trigger={trigger} label="Product source" initialGroup="Collections" collectionsOnly close={close}
            value={selected ? '/collections/' + encodeURIComponent(selected.slug) : ''}
            onSelect={({ collection }) => { onCollectionFound(collection); onChange(collection._id); close(); }} />}
    </>;
}

export function LinkPicker({ label, value = '', onChange, disabled, path, optional = false }) {
    const { groups, onProductsFound, onCollectionFound } = useContext(LinkOptions);
    const [trigger, setTrigger] = useState(null);
    const target = value === '#products' ? '/#products' : value;
    const group = Object.keys(groups).find(key => groups[key].some(item => item.url === target));
    const selected = groups[group]?.find(item => item.url === target);
    const Icon = icons[group] || Link2;
    const close = () => setTrigger(null);
    const choose = item => {
        if (item.product) onProductsFound?.([item.product]);
        if (item.collection) onCollectionFound?.(item.collection);
        onChange(item.url);
        close();
    };
    return (
        <div className="min-w-0 space-y-1.5">
            <p className="text-sm font-semibold text-slate-800">{label}</p>
            <div className="flex items-center gap-1">
                <button type="button" disabled={disabled} aria-label={label} aria-haspopup="dialog" data-field-path={path}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-indigo-400 focus-visible:outline-indigo-500 disabled:opacity-60"
                    onClick={event => setTrigger(event.currentTarget)}>
                    <Icon size={16} className="shrink-0 text-indigo-600" aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-sm text-slate-900">
                        <span className="block truncate">{selected?.label || (value === '#' ? 'Menu heading' : value || 'Choose destination')}</span>
                        {selected && <span className="block truncate text-xs text-slate-500">{value}</span>}
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                </button>
                {optional && value && <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Clear ${label}`}
                    disabled={disabled} onClick={() => onChange('')}><X size={16} /></button>}
            </div>
            {trigger && <DestinationDialog trigger={trigger} label={label} value={value} initialGroup={group || (value && value !== '#' ? 'Custom URL' : 'Pages')}
                close={close} onSelect={choose} />}
        </div>
    );
}
