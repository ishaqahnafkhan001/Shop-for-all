"use client";

import Link from 'next/link';
import { useState } from 'react';
import API from '@/api/api';
import { normalizeProduct } from '@/utils/normalizeProduct';
import { useCart } from '@/context/CartContext';
import SearchModal from '@/components/search/SearchModal';
import { useStorefrontTheme } from '@/components/storefront/StorefrontThemeProvider';
import { ReferenceStorefrontHeader } from './ReferenceStorefront';

async function searchStoreProducts({ subdomain, search, page, limit, signal }) {
    const { data } = await API.get(`/storefront/${encodeURIComponent(subdomain)}/products`, {
        params: { search: search || undefined, page, limit },
        signal,
    });
    const products = (data.products || data.data).map(normalizeProduct);
    return {
        products,
        total: data.pagination?.totalItems ?? products.length,
        pages: data.pagination?.totalPages ?? 1,
    };
}

export default function Navbar({ subdomain }) {
    const { cartCount } = useCart();
    const { settings: shopSettings, theme } = useStorefrontTheme();
    const [searchOpen, setSearchOpen] = useState(false);

    return (
        <>
            <ReferenceStorefrontHeader
                theme={theme}
                shopName={shopSettings?.shopName}
                subdomain={subdomain}
                trustedBadge={shopSettings?.trustedBadge}
                shopVerification={shopSettings?.shopVerification}
                cartCount={cartCount}
                onSearch={() => setSearchOpen(true)}
                LinkComponent={Link}
            />
            {searchOpen && (
                <SearchModal
                    key={subdomain}
                    subdomain={subdomain}
                    onClose={() => setSearchOpen(false)}
                    fetchProducts={searchStoreProducts}
                />
            )}
        </>
    );
}
