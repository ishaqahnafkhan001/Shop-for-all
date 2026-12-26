"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {getStorefrontPresentationVariant} from "@scaleup/storefront-theme";
import {useAtelierDialog} from "@scaleup/storefront-renderer";
import {useStorefrontTheme} from "@/components/storefront/StorefrontThemeProvider";
import { ArrowRight, Search, X } from "lucide-react";
import { trackStorefrontEvent } from "@/utils/analyticsTracker";
import {hasJourneySearch, JourneySearch} from "@scaleup/storefront-renderer/presentation/JourneySearch";
import SafeProductImage from "@/components/storefront/SafeProductImage";

export default function SearchModal({ subdomain, onClose, fetchProducts }) {
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    const {theme} = useStorefrontTheme();
    const atelier = getStorefrontPresentationVariant(theme) === 'atelier-editorial';
    const dialogRef = useAtelierDialog({ enabled: true, open: true, onClose });
    const search = query.trim();
    const products = result?.products || [];
    const total = result?.total;

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const timer = setTimeout(async () => {
            try {
                const data = await fetchProducts({ subdomain, search, page, limit: search ? 12 : 4, signal });
                if (!signal.aborted) setResult(data);
            } catch {
                if (!signal.aborted) setResult({ error: true });
            }
        }, search ? 250 : 0);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [fetchProducts, subdomain, search, page, attempt]);

    useEffect(() => {
        if (page !== 1 || search.length < 2 || total == null) return undefined;
        const timer = setTimeout(() => {
            trackStorefrontEvent({
                subdomain,
                eventType: 'search',
                metadata: { query: search, resultCount: total, location: 'search_modal' }
            });
        }, 700);
        return () => clearTimeout(timer);
    }, [search, total, page, subdomain]);

    const changePage = (nextPage) => {
        setPage(nextPage);
        setResult(null);
        dialogRef.current?.querySelector('input')?.focus();
    };

    if (hasJourneySearch(theme.presentationVariant)) {
        return <JourneySearch {...{theme,dialogRef,query,result,page,changePage,Link}} close={onClose}
            retry={()=>{setResult(null);setAttempt(value=>value+1);}}
            change={value=>{
                if(value.trim()!==search){setResult(null);setPage(1);}
                setQuery(value);
            }}/>;
    }

    return (
        <div ref={dialogRef} data-atelier-dialog={atelier ? "search" : undefined} role="dialog" aria-modal="true" aria-label="Search products" className="fixed inset-0 z-[100] flex items-start justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-4">
            <div className="mt-4 w-full max-w-3xl overflow-hidden rounded-[1.75rem] border border-white/20 bg-white shadow-2xl shadow-slate-950/30 sm:mt-10">

                {/* Header */}
                <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-[var(--sf-accent)] shadow-sm">
                        <Search size={19} />
                    </div>

                    <input
                        type="text"
                        aria-label="Search products"
                        placeholder="Search product titles and descriptions"
                        value={query}
                        onChange={(event) => {
                            const value = event.target.value;
                            if (value.trim() !== search) {
                                setResult(null);
                                setPage(1);
                            }
                            setQuery(value);
                        }}
                        className="min-w-0 flex-1 bg-transparent text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400"
                    />

                    <button
                        onClick={onClose}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-slate-500 transition hover:bg-white hover:text-slate-950"
                        aria-label="Close search"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Results */}
                <div className="max-h-[72vh] overflow-y-auto">

                    {!result && <p role="status" className="p-5 text-sm font-semibold">Searching products…</p>}
                    {result?.error && (
                        <div role="alert" className="p-5 text-center">
                            <p>Could not load products. Please try again.</p>
                            <button type="button" className="mt-2 rounded-full border px-4 py-2" onClick={() => {
                                setResult(null);
                                setAttempt(value => value + 1);
                            }}>Retry search</button>
                        </div>
                    )}
                    {!search && result && !result.error && (
                        <div className="grid gap-4 p-5 sm:p-6">
                            <div className="rounded-3xl bg-slate-950 p-5 text-white">
                                <p className="text-sm font-black">Find products faster</p>
                                <p className="mt-2 text-sm leading-6 text-white/58">
                                    Search product titles and descriptions across this store.
                                </p>
                            </div>
                            {products.length > 0 && (
                                <div>
                                    <p className="mb-3 text-xs font-black uppercase tracking-[0.16em] text-slate-400">Latest products</p>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {products.slice(0, 4).map((product) => (
                                            <Link
                                                key={product._id}
                                                href={`/products/${product.slug || product._id}`}
                                                onClick={onClose}
                                                className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 transition hover:border-[var(--sf-accent)] hover:bg-slate-50"
                                            >
                                                <SafeProductImage
                                                    src={product.imageUrl}
                                                    alt={product.title}
                                                    width={56}
                                                    height={56}
                                                    className="h-14 w-14 rounded-xl bg-slate-100 object-cover"
                                                    fallbackClassName="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-300"
                                                    iconClassName="h-5 w-5"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <p className="line-clamp-1 text-sm font-bold text-slate-950">{product.title}</p>
                                                    <p className="mt-1 text-xs font-semibold text-slate-500">{product.pricingHold ? 'Price unavailable' : `৳ ${product.finalPrice}`}</p>
                                                </div>
                                                <ArrowRight size={16} className="text-slate-300" />
                                            </Link>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {search && total === 0 && (
                        <div className="p-10 text-center">
                            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-3xl bg-slate-100 text-slate-400">
                                <Search size={24} />
                            </div>
                            <p className="font-bold text-slate-950">No products found</p>
                            <p className="mt-2 text-sm text-slate-500">Try a shorter keyword.</p>
                        </div>
                    )}

                    {search && total > 0 && <p className="px-5 pt-4 text-sm font-semibold" role="status">{total} {total === 1 ? 'result' : 'results'}</p>}
                    <div className="divide-y divide-slate-100">
                        {search && products.map((product) => (
                            <Link
                                key={product._id}
                                href={`/products/${product.slug || product._id}`}
                                onClick={onClose}
                                className="flex items-center gap-4 p-4 transition hover:bg-slate-50 sm:p-5"
                            >
                                <SafeProductImage
                                    src={product.imageUrl}
                                    alt={product.title}
                                    width={64}
                                    height={64}
                                    className="h-16 w-16 rounded-2xl bg-slate-100 object-cover"
                                    fallbackClassName="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-300"
                                    iconClassName="h-5 w-5"
                                />

                                <div className="flex-1 min-w-0">
                                    <h3 className="line-clamp-1 text-sm font-black text-slate-950">
                                        {product.title}
                                    </h3>

                                    <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                                        {product.category}
                                    </p>

                                    <p className="mt-2 text-sm font-black text-[var(--sf-accent)]">
                                        {product.pricingHold ? 'Price unavailable' : `৳ ${product.finalPrice}`}
                                    </p>
                                </div>

                                <ArrowRight size={18} className="text-slate-300" />
                            </Link>
                        ))}
                    </div>
                    {search && result?.pages > 1 && (
                        <nav aria-label="Search results" className="flex items-center justify-between gap-2 p-4 text-sm">
                            <button type="button" disabled={page === 1} onClick={() => changePage(page - 1)} className="rounded-full border px-4 py-2 disabled:opacity-50">Previous</button>
                            <span>Page {page} of {result.pages}</span>
                            <button type="button" disabled={page >= result.pages} onClick={() => changePage(page + 1)} className="rounded-full border px-4 py-2 disabled:opacity-50">Next</button>
                        </nav>
                    )}
                </div>
            </div>
        </div>
    );
}
