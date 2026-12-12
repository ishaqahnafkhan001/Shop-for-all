"use client";

import { useState } from "react";

const guidance = {
    pending: "We haven’t received a confirmation yet. Wait a moment, then check your order status.",
    retryable: "The store hasn’t confirmed your order yet. You can retry the original order with the same details.",
    conflict: "The order details have changed. Check the original order before placing another one.",
    signIn: "Sign in to the account you used at checkout, then return here to check the order.",
    expired: "We can’t verify this order in your current session. Sign back in if you used an account, or contact the store.",
};

export function CheckoutRecovery({ state, saved, loading, onCheck, onRetry, onReset }) {
    const [checked, setChecked] = useState(false);
    return (
        <main className="sf-checkout-page sf-page flex min-h-[70vh] items-center justify-center px-4 py-8">
            <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-[var(--sf-checkout-card-background)] p-6 sm:p-10">
                <h1 className="text-3xl font-bold text-[var(--sf-checkout-text)]">Awaiting order confirmation</h1>
                <p role="status" className="mt-4 text-slate-700">{guidance[state === "retryable" && !onRetry ? "pending" : state]}</p>
                <p className="mt-3 text-sm text-slate-600">
                    Your cart is still here. Placing a new order could result in a duplicate.
                    {!saved && " Keep this tab open. This browser couldn’t save the order reference."}
                </p>
                <button type="button" className="sf-btn sf-btn-primary mt-6 w-full" disabled={loading} onClick={onCheck}>
                    {loading ? "Please wait…" : "Check order status"}
                </button>
                {onRetry && (
                    <button type="button" className="sf-btn mt-3 w-full border" disabled={loading} onClick={onRetry}>
                        Retry the same order
                    </button>
                )}
                <details className="mt-6 border-t border-slate-200 pt-4 text-sm">
                    <summary className="cursor-pointer font-semibold">Still waiting for confirmation?</summary>
                    <p className="mt-3">Contact the store before starting over. Returning to checkout won’t cancel an order.</p>
                    <label className="mt-4 flex items-start gap-2">
                        <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />
                        I confirmed with the store that no order was placed.
                    </label>
                    <button type="button" className="sf-btn mt-4 w-full border" disabled={loading || !checked} onClick={onReset}>
                        Return to checkout
                    </button>
                </details>
            </section>
        </main>
    );
}
