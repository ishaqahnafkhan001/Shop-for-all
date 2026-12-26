'use strict';

// This contract classifies display URLs. It never authorizes a provider operation,
// dereferences a URL or accepts an evidence grant as proof of ownership.
const privatePath = /(?:^|\/)(?:api|authenticated|private|vendor[_-]?verifications?|verification|nid|support[_-]?(?:attachments?|tickets?)|return[_-]?(?:proofs?|evidence)|payment[_-]?proofs?|finance[_-]?evidence|s--[^/]*)(?:\/|$)/i;
const rendition = /^(?:cache|v|w|h|q|width|height|quality|fit|format|auto|crop|dpr|fm)$/;

function classifyPublicMedia(value, { local = false } = {}) {
    if (typeof value !== 'string' || !value || value.length > 2048 ||
        /[\x00-\x20\\#]/.test(value) || value.startsWith('//')) return null;
    try {
        const relative = value.startsWith('/');
        if (relative && !local) return null;
        if (!relative && !/^https?:\/\/[^/]/i.test(value)) return null;
        const url = new URL(value, 'https://assets.invalid');
        if (url.username || url.password || url.hash) return null;
        const path = decodeURIComponent(url.pathname);
        if (privatePath.test(path) || /[%\\?#\x00-\x1f]/.test(path)) return null;
        for (const [key, parameter] of url.searchParams) {
            if (!rendition.test(key) || !/^[A-Za-z0-9.,_-]{1,48}$/.test(parameter)) return null;
        }
        if (relative) return { managed: false };
        const host = url.hostname.toLowerCase().replace(/\.$/, '');
        const managed = host === 'res.cloudinary.com';
        if (/(^|\.)cloudinary\.com$/.test(host) && (!managed || url.hostname !== host || url.port ||
            url.protocol !== 'https:' || !/^\/[\w-]+\/(?:image|video)\/upload\/[^/]/.test(path))) return null;
        return { managed };
    } catch { return null; }
}

function visibleMedia(product) {
    const restriction = product?.entitlementMedia;
    const allowed = restriction?.restricted
        ? new Set(Array.isArray(restriction.visibleSources) ? restriction.visibleSources : [])
        : null;
    const visible = value => (!allowed || allowed.has(value)) && Boolean(classifyPublicMedia(value, { local: true }));
    const images = Array.isArray(product?.images) ? product.images.filter(visible) : [];
    const videos = Array.isArray(product?.videos) ? product.videos.filter(visible) : [];
    const coverMediaId = visible(product?.coverMediaId) ? product.coverMediaId : images[0] || videos[0] || '';
    return { images, videos, coverMediaId, visible };
}

module.exports = { classifyPublicMedia, visibleMedia };
