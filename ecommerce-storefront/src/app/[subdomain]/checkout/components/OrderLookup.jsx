"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import API from "@/api/api";
import { recoverOrder } from "../checkoutRecovery.mjs";

const messages = {
    denied: "We couldn’t verify a recent order in this session. Sign in to the account you used, or verify your guest order by phone.",
    codeSent: "Enter the six-digit code sent to the delivery phone.",
    invalid: "That code is incorrect or expired. Try again or request a new code.",
    limited: "Too many attempts. Wait a few minutes before trying again.",
    unavailable: "We couldn’t check the order. Try again or contact the store before placing another order.",
    pending: "The store is still checking the purchase. Wait for confirmation before ordering again.",
    notPlaced: "The store confirmed this purchase did not go through.",
};

export function OrderLookup({ subdomain, attempt, initial, onBack, onResolved }) {
    const [result, setResult] = useState(initial);
    const [phone, setPhone] = useState("");
    const [requestId, setRequestId] = useState("");
    const [otp, setOtp] = useState("");
    const [loading, setLoading] = useState(false);
    const [held, setHeld] = useState(initial.state === "pending");
    const busy = useRef(false);
    const complete = result.state === "confirmed" || result.state === "notPlaced";

    const check = async action => {
        if (busy.current) return;
        busy.current = true;
        setLoading(true);
        try {
            const next = await recoverOrder(API, subdomain, { attempt, action, phone, requestId, otp });
            if (next.state === "pending") setHeld(true);
            if (next.state === "codeSent") setRequestId(next.requestId);
            if (action === "verify") {
                setOtp("");
                if (next.state !== "invalid") setRequestId("");
            }
            setResult(next);
        } finally {
            busy.current = false;
            setLoading(false);
        }
    };

    return (
        <main className="sf-checkout-page sf-page mx-auto max-w-lg px-4 py-12">
            <section className="space-y-5 rounded-3xl border border-slate-200 bg-[var(--sf-checkout-card-background)] p-6 text-slate-700 sm:p-9">
                <h1 className="text-2xl font-bold text-[var(--sf-checkout-text)]">
                    {attempt ? "Order recovery" : "Most recent purchase"}
                </h1>
                {!attempt && (
                    <p className="text-sm">This check covers only the most recent matching purchase in the last 24 hours.
                        Contact the store to check a different purchase.</p>
                )}
                {result.state === "confirmed" ? (
                    <div role="status" className="space-y-2 rounded-xl bg-slate-50 p-4">
                        <h2 className="font-bold">Order confirmed</h2>
                        <p className="break-all">Full ID: {result.orderId}</p>
                        <p>BDT {result.total.toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                        <time dateTime={result.createdAt} className="block text-sm">
                            {new Date(result.createdAt).toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })} (Dhaka)
                        </time>
                        <p className="text-sm">Keep this ID and your delivery phone number for tracking. Your cart hasn’t changed.</p>
                    </div>
                ) : <p role="status">{messages[result.state]}</p>}
                {!complete && (
                    <>
                        {result.state !== "pending" && (
                            <form className="space-y-3" onSubmit={event => {
                                event.preventDefault();
                                check(requestId ? "verify" : "send");
                            }}>
                                <Link className="inline-block underline" href="/account">Sign in to your account</Link>
                                <label className="block">Delivery phone
                                    <input type="tel" required autoComplete="tel" value={phone} readOnly={Boolean(requestId)}
                                        disabled={loading} maxLength={24} onChange={event => setPhone(event.target.value)}
                                        className="mt-1 block w-full rounded-lg border p-3" />
                                </label>
                                {requestId && (
                                    <label className="block">Recovery code
                                        <input inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}"
                                            maxLength={6} disabled={loading} value={otp}
                                            onChange={event => setOtp(event.target.value.replace(/\D/g, ""))}
                                            className="mt-1 block w-full rounded-lg border p-3" />
                                    </label>
                                )}
                                <button type="submit" disabled={loading} className="sf-btn sf-btn-primary w-full">
                                    {requestId ? "Verify recovery code" : "Send recovery code"}
                                </button>
                                {requestId && (
                                    <button type="button" disabled={loading} onClick={() => {
                                        setRequestId(""); setOtp(""); setResult({ state: "denied" });
                                    }} className="underline">Change phone or request a new code</button>
                                )}
                                <p className="text-sm">Cookies must be enabled for verification. Never share the code with anyone.</p>
                            </form>
                        )}
                        {attempt && !held && result.state === "denied" && (
                            <button type="button" disabled={loading} className="sf-btn w-full border" onClick={() => check("close")}>
                                Stop this request if checkout never started
                            </button>
                        )}
                        <button type="button" disabled={loading} className="sf-btn w-full border" onClick={() => check("lookup")}>
                            Check again
                        </button>
                    </>
                )}
                {complete ? (
                    <button type="button" className="sf-btn sf-btn-primary w-full" onClick={onResolved}>
                        {result.state === "notPlaced" ? "Return to checkout" : "Done"}
                    </button>
                ) : (attempt || !held) && (
                    <button type="button" disabled={loading} onClick={onBack} className="underline">Back</button>
                )}
            </section>
        </main>
    );
}
