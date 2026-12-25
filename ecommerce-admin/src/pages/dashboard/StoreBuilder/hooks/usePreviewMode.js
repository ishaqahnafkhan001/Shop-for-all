import { useEffect, useState } from 'react';

export const previewPages = [
    { id: 'home', label: 'Home' },
    { id: 'product', label: 'Product' },
    { id: 'cart', label: 'Cart' },
    { id: 'checkout', label: 'Checkout' },
    { id: 'policy', label: 'Policy' }
];

function defaultViewport() {
    if (typeof window === 'undefined') return 'desktop';
    if (window.matchMedia('(max-width: 359px)').matches) return 'smallMobile';
    if (window.matchMedia('(max-width: 767px)').matches) return 'mobile';
    return 'desktop';
}

export const usePreviewMode = (initialDevice, initialPage = 'home') => {
    const [device, setDevice] = useState(() => initialDevice || defaultViewport());
    useEffect(() => {
        if (initialDevice) return;
        const sizes = ['(max-width: 767px)', '(max-width: 359px)'].map(query => window.matchMedia(query));
        const resize = () => setDevice(defaultViewport());
        sizes.forEach(size => size.addEventListener('change', resize));
        return () => sizes.forEach(size => size.removeEventListener('change', resize));
    }, [initialDevice]);
    const [previewPage, setPreviewPage] = useState(initialPage);

    return {
        device,
        setDevice,
        previewPage,
        setPreviewPage
    };
};
