"use client";

import { useEffect } from 'react';
import { canTrackAnalytics } from '@/utils/analyticsTracker';
import { rememberSectionClick } from '@/utils/sectionAttribution';

const selector = '[data-store-slide], section[id^="section-"], section#products';
const sectionKey = node => node.hasAttribute('data-store-slide')
    ? 'hero:' + node.dataset.storeSlide
    : node.id === 'products' ? 'catalog' : 'section:' + node.id.slice(8);

function randomToken() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
}

// This hook runs solely on published storefront pages. Track one visible
// impression per section or active slide per visit, including long lists.
export function useSectionAnalytics(subdomain, pageId, revision, enabled) {
    useEffect(() => {
        if (!enabled || !subdomain || !Number.isInteger(revision) || !window.IntersectionObserver ||
            !window.crypto?.getRandomValues || window.self !== window.top) return;
        let stop;
        function start() {
            const tokens = new Map();
            const visible = new Set();
            const pending = new Map();
            const observed = new Set();
            const timers = new Map();
            let flushTimer;
            const flush = () => {
                window.clearTimeout(flushTimer);
                if (!pending.size || !canTrackAnalytics()) return;
                const entries = Array.from(pending.values());
                pending.clear();
                // Use the existing same-origin, credential-free observation
                // endpoint. A navigation must not wait for the response.
                for (let i = 0; i < entries.length; i += 32) {
                    void fetch('/api/analytics/event', {
                        method: 'POST', credentials: 'omit', keepalive: true, referrerPolicy: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ eventType: 'section_activity', subdomain, revision, pageId,
                            observations: entries.slice(i, i + 32) })
                    }).catch(() => {});
                }
            };
            function record(node, clicked = false) {
                if (document.hidden || !node.isConnected || !canTrackAnalytics()) return;
                const key = sectionKey(node);
                if (!clicked && tokens.has(key)) return;
                const token = tokens.get(key) || randomToken();
                tokens.set(key, token);
                pending.set(key, { key, token, clicked });
                if (clicked) {
                    rememberSectionClick(subdomain, token);
                    flush();
                } else {
                    window.clearTimeout(flushTimer);
                    flushTimer = window.setTimeout(flush, 250);
                }
            }
            function watch(node) {
                window.clearTimeout(timers.get(node));
                timers.delete(node);
                if (!visible.has(node) || document.hidden || tokens.has(sectionKey(node))) return;
                timers.set(node, window.setTimeout(() => record(node), 500));
            }
            const observer = new IntersectionObserver(entries => {
                entries.forEach(({ target, isIntersecting, intersectionRatio }) => {
                    if (isIntersecting && intersectionRatio >= 0.01) visible.add(target);
                    else visible.delete(target);
                    watch(target);
                });
            }, { threshold: [0.01] });
            function refresh() {
                for (const node of observed) {
                    if (node.isConnected) continue;
                    visible.delete(node);
                    watch(node);
                    observer.unobserve(node);
                    observed.delete(node);
                }
                for (const node of document.querySelectorAll(selector)) {
                    if (observed.has(node)) continue;
                    observer.observe(node);
                    observed.add(node);
                }
            }
            const changes = new MutationObserver(records => {
                if (records.some(change => change.type === 'childList' &&
                    [...change.addedNodes, ...change.removedNodes].some(item => item.nodeType === 1))) refresh();
                for (const record of records) {
                    if (record.type === 'attributes') watch(record.target);
                }
            });
            changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-store-slide'] });
            refresh();
            const click = event => {
                if (!event.isTrusted || !event.target.closest?.('a[href],button:enabled,summary')) return;
                const section = event.target.closest(selector);
                // Carousel controls change visibility. Only its destinations
                // count as engagement with an individual main banner.
                if (section && (!section.hasAttribute('data-store-slide') || event.target.closest('a[href]'))) record(section, true);
            };
            const visibility = () => {
                if (document.hidden) flush();
                visible.forEach(watch);
            };
            document.addEventListener('visibilitychange', visibility);
            document.addEventListener('click', click, true);
            window.addEventListener('pagehide', flush);
            return () => {
                observer.disconnect();
                changes.disconnect();
                timers.forEach(timer => window.clearTimeout(timer));
                document.removeEventListener('visibilitychange', visibility);
                document.removeEventListener('click', click, true);
                window.removeEventListener('pagehide', flush);
                flush();
            };
        }
        const consent = () => {
            if (canTrackAnalytics()) stop ||= start();
            else {
                stop?.();
                stop = null;
                rememberSectionClick(subdomain, null);
            }
        };
        consent();
        window.addEventListener('storage', consent);
        window.addEventListener('scaleup-analytics-consent-changed', consent);
        return () => {
            window.removeEventListener('storage', consent);
            window.removeEventListener('scaleup-analytics-consent-changed', consent);
            stop?.();
        };
    }, [subdomain, pageId, revision, enabled]);
}
