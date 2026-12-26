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
    if (window.matchMedia('(max-width: 1279px)').matches) return 'tablet';
    return 'desktop';
}

export const usePreviewMode = (initialDevice, initialPage = 'home') => {
    // Follow the screen only until the merchant selects an explicit preview.
    const [device, setDevice] = useState(initialDevice);
    const [automaticDevice, setAutomaticDevice] = useState(defaultViewport);
    useEffect(() => {
        if (device) return;
        const sizes = ['(max-width: 1279px)', '(max-width: 767px)', '(max-width: 359px)'].map(query => window.matchMedia(query));
        const resize = () => setAutomaticDevice(defaultViewport());
        sizes.forEach(size => size.addEventListener('change', resize));
        return () => sizes.forEach(size => size.removeEventListener('change', resize));
    }, [device]);
    const [previewPage, setPreviewPage] = useState(initialPage);

    return {
        device: device || automaticDevice,
        setDevice,
        previewPage,
        setPreviewPage
    };
};
