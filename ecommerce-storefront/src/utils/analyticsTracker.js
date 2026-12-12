"use client";

import API from '@/api/api';

const SESSION_KEY = 'scaleup_analytics_session_id';
export const ANALYTICS_CONSENT_KEY = 'scaleup_analytics_consent';

const getCurrentSubdomain = () => {
    if (typeof window === 'undefined') return '';

    const hostname = window.location.hostname.toLowerCase();
    const reservedHosts = ['localhost', '127.0.0.1', 'scaleup.codes', 'www.scaleup.codes', 'shop.scaleup.codes', 'admin.scaleup.codes'];

    if (hostname.includes('.localhost')) {
        const localSubdomain = hostname.split('.localhost')[0];
        return localSubdomain && localSubdomain !== 'localhost' ? localSubdomain : '';
    }

    if (hostname.endsWith('.scaleup.codes')) {
        const [subdomain] = hostname.split('.');
        return ['www', 'api', 'admin'].includes(subdomain) ? '' : subdomain;
    }

    return reservedHosts.includes(hostname) ? '' : hostname;
};

const getSessionId = () => {
    if (typeof window === 'undefined') return '';

    try {
        const existing = window.localStorage.getItem(SESSION_KEY);
        if (existing) return existing;

        const next = window.crypto?.randomUUID
            ? window.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

        window.localStorage.setItem(SESSION_KEY, next);
        return next;
    } catch {
        return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
};

export const getAnalyticsSessionId = getSessionId;

export const getAnalyticsConsent = () => {
    if (typeof window === 'undefined') return 'unknown';
    try {
        return window.localStorage.getItem(ANALYTICS_CONSENT_KEY) || 'unknown';
    } catch {
        return 'unknown';
    }
};

export const setAnalyticsConsent = (value) => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(
            ANALYTICS_CONSENT_KEY,
            value === 'accepted' ? 'accepted' : 'declined'
        );
        window.dispatchEvent(new CustomEvent('scaleup-analytics-consent-changed'));
    } catch {
        // Consent storage must never block storefront usage.
    }
};

export const canTrackAnalytics = () => getAnalyticsConsent() === 'accepted';

export const trackStorefrontEvent = async (event) => {
    if (typeof window === 'undefined' || !event?.eventType) return;
    if (!canTrackAnalytics()) return;

    try {
        const { eventType, product_id, variant_id, metadata } = event;
        await API.post('/analytics/event', {
            subdomain: event.subdomain || getCurrentSubdomain(),
            sessionId: getSessionId(),
            eventType,
            ...(eventType === 'search'
                ? { metadata: { query: metadata?.query, resultCount: metadata?.resultCount } }
                : { product_id, ...(variant_id && { variant_id }) })
        });
    } catch {
        // Analytics must never interrupt browsing, cart, or checkout.
    }
};
