import { useCallback, useEffect, useRef, useState } from 'react';
import API from '../api/api';
import { normalizeProduct } from '../utils/normalizeProduct';

const normalizeBootstrapData = (bootstrapData = {}) => {
    const rawProducts = bootstrapData.products || [];
    const rawSectionProducts = bootstrapData.sectionProducts || {};
    const sectionProducts = Object.entries(rawSectionProducts).reduce((acc, [sectionId, items]) => {
        acc[sectionId] = Array.isArray(items) ? items.map(normalizeProduct) : [];
        return acc;
    }, {});

    return {
        shop: bootstrapData.shop || null,
        products: rawProducts.map(normalizeProduct),
        categories: bootstrapData.categories?.filter(Boolean) || [],
        categoryDetails: bootstrapData.categoryDetails?.filter(category => category?.name) || [],
        banners: bootstrapData.banners || [],
        nextBannerAt: bootstrapData.nextBannerAt || null,
        nextSaleAt: bootstrapData.nextSaleAt || null,
        activeSalePopups: bootstrapData.activeSalePopups || [],
        sectionProducts,
        sectionReviews: bootstrapData.sectionReviews || {},
        serverNow: bootstrapData.serverNow || new Date().toISOString(),
        pagination: bootstrapData.pagination || { page: 1, pages: 1, total: 0 },
        loading: false,
        error: null
    };
};

const emptyShopData = {
    shop: null,
    products: [],
    categories: [],
    categoryDetails: [],
    banners: [],
    activeSalePopups: [],
    sectionProducts: {},
    sectionReviews: {},
    serverNow: '',
    pagination: { page: 1, pages: 1, total: 0 },
    loading: true,
    error: null
};

export const useShopData = (subdomain, filters, initialData = null) => {
    const {
        page = 1,
        customPage,
        sort,
        category,
        minPrice,
        maxPrice,
        minRating,
        stock,
        pitstop, vehicleId, assembly, fit,
        search
    } = filters;
    const hasInitialData = Boolean(initialData?.shop);
    const hasInitialError = Boolean(initialData?.error && !initialData?.shop);
    const [data, setData] = useState(() => (
        hasInitialData
            ? normalizeBootstrapData(initialData)
            : hasInitialError
                ? { ...emptyShopData, loading: false, error: initialData.error }
                : emptyShopData
    ));
    const hasBootstrappedRef = useRef(hasInitialData);
    const skippedInitialFetchRef = useRef(hasInitialData || hasInitialError);
    const subdomainRef = useRef(subdomain);
    const forceBootstrapRef = useRef(false);
    const [refreshKey, setRefreshKey] = useState(0);

    const refreshBootstrap = useCallback(() => {
        if (forceBootstrapRef.current) return;
        forceBootstrapRef.current = true;
        setRefreshKey(key => key + 1);
    }, []);

    // Standard campaigns have no countdown component. Refresh even when a
    // browser stays open across their start or end. Use the server clock.
    useEffect(() => {
        const serverTime = Date.parse(data.serverNow);
        const boundary = Math.min(...[data.nextBannerAt, data.nextSaleAt].map(Date.parse).filter(Number.isFinite));
        if (!Number.isFinite(boundary) || !Number.isFinite(serverTime)) return;
        const offset = serverTime - Date.now();
        let timer;
        const schedule = () => {
            const now = Date.now() + offset;
            if (now < boundary) {
                timer = window.setTimeout(schedule, Math.min(boundary - now, 2_147_483_647));
                return;
            }
            // A slow response must not keep an expired offer on screen.
            setData(previous => ({
                ...previous,
                banners: previous.banners.filter(banner => !banner.endsAt || Date.parse(banner.endsAt) > now)
            }));
            refreshBootstrap();
        };
        timer = window.setTimeout(schedule, 0);
        return () => window.clearTimeout(timer);
    }, [data.nextBannerAt, data.nextSaleAt, data.serverNow, refreshBootstrap]);

    // Use a stringified key to prevent unnecessary fetches if filters haven't actually changed
    useEffect(() => {
        let isMounted = true;
        const subdomainChanged = subdomainRef.current !== subdomain;

        if (subdomainChanged) {
            subdomainRef.current = subdomain;
            hasBootstrappedRef.current = false;
            skippedInitialFetchRef.current = false;
            setData(emptyShopData);
        }

        const params = {
            page,
            ...(customPage && { customPage }),
            limit: 9,
            sort,
            ...(category !== 'All' && { category }),
            ...(minPrice && { minPrice }),
            ...(maxPrice && { maxPrice }),
            ...(minRating && { minRating }),
            ...(stock && { stock }),
            ...(pitstop && { pitstop: '1', vehicleId, assembly, fit }),
            ...(search && { search }),
        };

        const fetchProductsOnly = async () => {
            setData(prev => ({ ...prev, loading: true }));
            try {
                const productsRes = await API.get(`/storefront/${subdomain}/products`, { params });

                if (!isMounted) return;

                const productData = productsRes.data || {};
                const rawProducts = productData.data || productData.products || [];

                setData(prev => ({
                    ...prev,
                    products: rawProducts.map(normalizeProduct),
                    categories: productData.categories?.filter(Boolean) || prev.categories,
                    categoryDetails: productData.categoryDetails?.filter(category => category?.name) || prev.categoryDetails,
                    pagination: productData.pagination || prev.pagination,
                    loading: false,
                    error: null
                }));
            } catch (err) {
                console.error("Storefront Product Fetch Error:", err);
                const errorMessage = err.response?.data?.error || "Unable to load products";
                if (isMounted) setData(prev => ({ ...prev, loading: false, error: errorMessage }));
            }
        };

        const fetchBootstrap = async () => {
            setData(prev => ({ ...prev, loading: true }));
            try {
                const bootstrapRes = await API.get(`/storefront/${subdomain}/bootstrap`, { params });

                if (!isMounted) return;
                hasBootstrappedRef.current = true;
                forceBootstrapRef.current = false;

                const bootstrapData = bootstrapRes.data?.data || {};
                setData(normalizeBootstrapData(bootstrapData));
            } catch (err) {
                console.error("Storefront Bootstrap Fetch Error:", err);
                if (isMounted) forceBootstrapRef.current = false;
                const errorMessage = err.response?.data?.error || "Store not found";
                if (isMounted) setData(prev => ({ ...prev, loading: false, error: errorMessage }));
            }
        };

        if (subdomain) {
            if (skippedInitialFetchRef.current) {
                skippedInitialFetchRef.current = false;
            } else if (forceBootstrapRef.current || customPage) {
                fetchBootstrap();
            } else if (hasBootstrappedRef.current) fetchProductsOnly();
            else fetchBootstrap();
        }

        return () => { isMounted = false; };
    }, [subdomain, page, customPage, sort, category, minPrice, maxPrice, minRating, stock, search, pitstop, vehicleId, assembly, fit, refreshKey]);

    return { ...data, refreshBootstrap };
};
