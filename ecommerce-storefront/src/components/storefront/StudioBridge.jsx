'use client';
import {useAuth} from '@/context/AuthContext';
import {useCallback, useMemo} from 'react';
import {StudioProvider} from '@scaleup/storefront-renderer/studio';
import {useCart} from '@/context/CartContext';
import {useStorefrontProductActions} from '@/hooks/useStorefrontProductActions';
import API from '@/api/api';

const pendingSession = { pending: true };

export default function StudioBridge({theme, subdomain, children}) {
    const {cartItems, updateQuantity, addSelection} = useCart();
    const actions = useStorefrontProductActions({subdomain});
    const {user, sessionResolved} = useAuth();
    const customerId = user?.role === 'Customer' ? user._id || user.id : null;
    const library = useMemo(() => {
        if (!sessionResolved) return pendingSession;
        if (!customerId) return null;
        const url = kind => {
            if (!['pitstop','chapter'].includes(kind)) throw new Error('Unsupported library.');
            return '/storefront/' + subdomain + '/library/' + kind;
        };
        return {
            id: customerId,
            read: async kind => {
                const {data} = await API.get(url(kind));
                if (data.customerId !== customerId) {
                    throw Object.assign(new Error('Account changed.'), { code: 'LIBRARY_ACCOUNT_CHANGED' });
                }
                return data.data;
            },
            save: async (kind, data, previous) => (await API.post(url(kind), {
                ...data, expectedLibrary: { customerId, data: previous }
            })).data.data,
        };
    }, [customerId, subdomain, sessionResolved]);
    const load = useCallback(async ids => {
        const result = await API.get('/storefront/' + subdomain + '/products/batch', {params:{ids:ids.join(',')}});
        return result.data.data;
    }, [subdomain]);
    const deliveryWindows = useCallback(async signal => {
        const response = await API.get('/storefront/' + subdomain + '/boxly/windows', {signal});
        return response.data.data;
    }, [subdomain]);
    const postStudio = useCallback(async (path, body) => {
        if (path !== 'forma/proof') throw new Error('Unsupported studio operation.');
        const response = await API.post('/storefront/' + subdomain + '/' + path, body);
        return response.data;
    }, [subdomain]);
    const readSamplePage = useCallback(async id => {
        const res = await API.get('/storefront/' + subdomain + '/chapter-pages/' + encodeURIComponent(id));
        return res.data.src;
    }, [subdomain]);
    return <StudioProvider library={library} readSamplePage={readSamplePage} subdomain={subdomain} addSelection={addSelection} postStudio={postStudio} deliveryWindows={deliveryWindows} theme={theme} cart={cartItems} change={updateQuantity} load={load}
        order={(product,options,buy) => (buy ? actions.buyNow : actions.addProductToCart)(product,options)}>
        {children}{actions.variantPicker}
    </StudioProvider>;
}
