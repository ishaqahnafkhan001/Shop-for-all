"use client";

import { useEffect, useState } from 'react';
import { SelectionGroups } from '@scaleup/storefront-renderer/presentation/SelectionSummary';

const money = value => '৳ ' + (value / 100).toFixed(2);

export default function CheckoutReview({ agreement, busy, onConfirm, onBack, onRefresh }) {
    const { quote, changed, payload } = agreement;
    const [expired, setExpired] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setExpired(true), Math.max(0, quote.expiresAt - Date.now()));
        return () => clearTimeout(timer);
    }, [quote.expiresAt]);
    return (
        <main className="mx-auto max-w-xl px-5 py-10 text-slate-900">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Cash on delivery</p>
                <h1 className="mt-2 text-2xl font-bold">Review your order</h1>
                {changed && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-950">
                    Your order details or price changed. Check the updated total before confirming.
                </p>}
                <p className="mt-3 text-sm">{payload.shipping.address.addressLine}, {quote.district}</p>
                <SelectionGroups items={quote.lines}/>
                <ul className="my-5 divide-y divide-slate-200">
                    {quote.lines.map((line, i) => (
                        <li key={i} className="flex items-start justify-between gap-4 py-3">
                            <div><p className="font-semibold">{line.title}</p>
                                <p className="text-sm text-slate-600">{line.attributes?.filter(a => a.name !== 'default')
                                    .map(a => a.name + ' ' + a.value).join(' · ')}</p>
                                <p className="text-sm">{line.quantity} × {money(line.unitPaisa)}</p>
                                {line.saleId && <p className="text-xs text-emerald-700">Sale price included</p>}
                                {line.discountPaisa > 0 && <p className="text-xs text-emerald-700">Coupon savings {money(line.discountPaisa)}</p>}
                            </div>
                            <strong>{money(line.quantity * line.unitPaisa - line.discountPaisa)}</strong>
                        </li>
                    ))}
                </ul>
                <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(quote.subtotalPaisa)}</dd></div>
                    {quote.promotionCode && <div className="flex justify-between"><dt>Coupon {quote.promotionCode}</dt>
                        <dd>{quote.discountPaisa ? '−' + money(quote.discountPaisa) : 'Free delivery'}</dd></div>}
                    <div className="flex justify-between"><dt>Delivery</dt><dd>{money(quote.shippingPaisa)}</dd></div>
                    <div className="flex justify-between"><dt>Tax</dt><dd>{money(quote.taxPaisa)}</dd></div>
                    <div className="flex justify-between border-t pt-4 text-xl font-bold"><dt>Amount due</dt><dd>{money(quote.totalPaisa)}</dd></div>
                </dl>
                <p role="status" className="my-4 text-sm text-slate-600">{expired ? 'This quote expired. Refresh prices before continuing.' :
                    'Valid until ' + new Date(quote.expiresAt).toLocaleTimeString() + '. Stock is checked again when you confirm.'}</p>
                <button type="button" disabled={busy} onClick={expired ? onRefresh : onConfirm}
                    className="min-h-12 w-full rounded-lg bg-slate-950 text-base font-bold text-white disabled:opacity-60">
                    {busy ? 'Checking your order…' : expired ? 'Refresh prices' : 'Confirm cash on delivery'}
                </button>
                <button type="button" disabled={busy} onClick={onBack} className="mt-2 min-h-11 w-full text-sm underline">Edit cart or address</button>
            </section>
        </main>
    );
}
