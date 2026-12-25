"use client";

import { canTrackAnalytics } from './analyticsTracker';

const key = shop => 'scaleup:section-click:' + shop;
const maxAge = 30 * 60 * 1000;

// One random impression token scoped to this tab and shop. No cookies,
// customer identifiers, order details or checkout credentials are stored.
export function rememberSectionClick(shop, token) {
    try {
        if (!token || !canTrackAnalytics()) sessionStorage.removeItem(key(shop));
        else sessionStorage.setItem(key(shop), JSON.stringify({ token, at: Date.now() }));
    } catch { /* Optional in private or storage-disabled browsers. */ }
}

export function recentSectionClick(shop) {
    try {
        if (!canTrackAnalytics()) return undefined;
        const record = JSON.parse(sessionStorage.getItem(key(shop)));
        if (record && /^[a-f0-9]{32}$/.test(record.token) && Number.isFinite(record.at) &&
            record.at <= Date.now() && Date.now() - record.at < maxAge) return record.token;
        sessionStorage.removeItem(key(shop));
    } catch { /* Never interfere with checkout. */ }
    return undefined;
}
