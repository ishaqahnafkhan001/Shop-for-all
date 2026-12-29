import { useEffect, useState } from 'react';
import API from '../api/api.js';

export function useProductSeoShop(user) {
    const tenant = user?.shop?._id || user?.shopId || user?.shop_id;
    const [context, setContext] = useState(null);
    useEffect(() => {
        if (!tenant) return;
        const controller = new AbortController();
        API.get('/admin/products/seo-context', { signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) setContext({ tenant, shop: data });
            })
            // A preview failure must never interrupt the product editor.
            .catch(() => {});
        return () => controller.abort();
    }, [tenant]);
    if (context?.tenant === tenant && context?.shop) return context.shop;
    return {
        shopName: user?.shop?.shopName || user?.shopName,
        subdomain: user?.shop?.subdomain || user?.subdomain,
        activePlanSlug: user?.planAccess?.planKey
    };
}
