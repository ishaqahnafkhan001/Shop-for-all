"use client";

const guidance = {
    pending: "We haven’t received a confirmation yet. Wait a moment, then check your order status.",
    retryable: "The store hasn’t confirmed your order yet. You can retry the original order with the same details.",
    conflict: "The order details have changed. Check the original order before placing another one.",
    signIn: "Sign in to the account you used at checkout, then return here to check the order.",
    expired: "Your verification has expired. Sign back in if you used an account, or verify the delivery phone again.",
    notPlaced: "The store confirmed this purchase did not go through. Review your cart before placing a new order.",
};

export function CheckoutRecovery({ state, saved, loading, onCheck, onRetry, onReset, onRecover }) {
    const notPlaced = state === "notPlaced";
    return (
        <main className="sf-checkout-page sf-page flex min-h-[70vh] items-center justify-center px-4 py-8">
            <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-[var(--sf-checkout-card-background)] p-6 sm:p-10">
                <h1 className="text-3xl font-bold text-[var(--sf-checkout-text)]">
                    {notPlaced ? "Order not placed" : "Awaiting order confirmation"}
                </h1>
                <p role="status" className="mt-4 text-slate-700">{guidance[state === "retryable" && !onRetry ? "pending" : state]}</p>
                {notPlaced ? (
                    <button type="button" className="sf-btn sf-btn-primary mt-6 w-full" disabled={loading} onClick={onReset}>
                        Return to checkout
                    </button>
                ) : (
                    <>
                        <p className="mt-3 text-sm text-slate-600">
                            Placing a new order could result in a duplicate. Contact the store if you need help.
                            {!saved && " Keep this tab open to retain the exact order reference."}
                        </p>
                        <button type="button" className="sf-btn sf-btn-primary mt-6 w-full" disabled={loading} onClick={onCheck}>
                            {loading ? "Please wait…" : "Check order status"}
                        </button>
                        {onRetry && (
                            <button type="button" className="sf-btn mt-3 w-full border" disabled={loading} onClick={onRetry}>
                                Retry the same order
                            </button>
                        )}
                        <button type="button" className="sf-btn mt-3 w-full border" disabled={loading} onClick={onRecover}>
                            Recover this order
                        </button>
                    </>
                )}
            </section>
        </main>
    );
}
