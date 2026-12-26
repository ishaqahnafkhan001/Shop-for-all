"use client";

import {getStorefrontPresentationVariant} from '@scaleup/storefront-theme';
import {useStorefrontTheme} from './StorefrontThemeProvider';
import { useSyncExternalStore } from "react";
import {
    getAnalyticsConsent,
    setAnalyticsConsent
} from "@/utils/analyticsTracker";

const subscribeToConsentChanges = (callback) => {
    if (typeof window === "undefined") return () => {};
    window.addEventListener("scaleup-analytics-consent-changed", callback);
    return () => window.removeEventListener("scaleup-analytics-consent-changed", callback);
};

const getServerConsentSnapshot = () => null;

export default function AnalyticsConsentBanner() {
    const {theme} = useStorefrontTheme();
    const atelier = getStorefrontPresentationVariant(theme) === 'atelier-editorial';
    const choice = useSyncExternalStore(
        subscribeToConsentChanges,
        getAnalyticsConsent,
        getServerConsentSnapshot
    );

    if (choice === null) return null;
    if (choice !== "unknown") return null;

    const choose = (value) => {
        setAnalyticsConsent(value);
    };

    return (
        <div role="region" aria-label="Analytics preferences" className={(atelier ? 'atelier-consent ' : '') + "sf-consent fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 mx-auto max-h-[80dvh] max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:p-3 lg:bottom-5 lg:p-5 lg:shadow-2xl"}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                    <p className="hidden text-sm font-black text-slate-950 sm:block">Help improve this store</p>
                    <p className="text-xs leading-4 text-slate-600 sm:mt-1 sm:text-sm">
                        Can we measure product interest, section views and clicks, and which clicks lead to orders?
                    </p>
                </div>
                <div className="flex shrink-0 gap-2 [&_button]:min-h-11 max-sm:[&_button]:grow">
                    <button
                        type="button"
                        onClick={() => choose("declined")}
                        className="rounded-full border border-slate-200 px-2 py-2 text-xs sm:px-4 font-bold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
                    >
                        Decline
                    </button>
                    <button
                        type="button"
                        onClick={() => choose("accepted")}
                        className="rounded-full bg-slate-950 px-2 py-2 text-xs sm:px-4 font-bold text-white transition hover:bg-slate-800 sm:text-sm"
                    >
                        Allow analytics
                    </button>
                </div>
            </div>
        </div>
    );
}
